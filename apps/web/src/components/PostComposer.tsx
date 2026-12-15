import { useRef, useState, type FormEvent } from "react";
import { Film, ImagePlus, X } from "lucide-react";
import type { PostItem } from "@maru/shared";
import { ApiError, apiFetch } from "../lib/api.js";
import { uploadMediaFile } from "../lib/upload.js";

interface DraftMedia {
  localId: string;
  file: File;
  previewUrl: string;
  isVideo: boolean;
  progress: number;
}

export function PostComposer({
  onCreated,
}: {
  onCreated: (post: PostItem) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [content, setContent] = useState("");
  const [drafts, setDrafts] = useState<DraftMedia[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleSelectFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setExpanded(true);
    const additions: DraftMedia[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
        continue;
      }
      additions.push({
        localId: `${file.name}-${file.size}-${Math.random()}`,
        file,
        previewUrl: URL.createObjectURL(file),
        isVideo: file.type.startsWith("video/"),
        progress: 0,
      });
    }
    setDrafts((prev) => [...prev, ...additions].slice(0, 30));
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function removeDraft(localId: string) {
    setDrafts((prev) => {
      const target = prev.find((d) => d.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((d) => d.localId !== localId);
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!content.trim() && drafts.length === 0) {
      setError("글을 쓰거나 사진·영상을 하나 이상 선택해 주세요.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const mediaIds: string[] = [];
      for (const draft of drafts) {
        const uploaded = await uploadMediaFile(draft.file, (pct) => {
          setDrafts((prev) =>
            prev.map((item) =>
              item.localId === draft.localId ? { ...item, progress: pct } : item
            )
          );
        });
        mediaIds.push(uploaded.id);
      }

      const res = await apiFetch<{ post: PostItem }>("/api/posts", {
        method: "POST",
        body: JSON.stringify({
          content: content.trim(),
          mediaIds,
        }),
      });

      for (const d of drafts) {
        URL.revokeObjectURL(d.previewUrl);
      }
      setDrafts([]);
      setContent("");
      setExpanded(false);
      onCreated(res.post);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "게시글 올리기에 실패했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="maru-surface p-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => handleSelectFiles(e.target.files)}
      />

      {!expanded ? (
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="maru-field flex-1 text-left text-[#625C53]"
          >
            오늘 가족에게 전하고 싶은 이야기가 있나요?
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="maru-btn maru-btn-primary shrink-0 px-4"
          >
            <ImagePlus className="h-5 w-5" />
            <span>사진·영상</span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <textarea
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="오늘 있었던 일, 사진에 담긴 이야기를 적어주세요..."
            className="w-full rounded-[10px] border border-[#191714]/24 bg-white p-3.5 text-base leading-relaxed text-[#191714] focus:border-[#B84A24] focus:outline-none"
          />

          {drafts.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {drafts.map((d) => (
                <div
                  key={d.localId}
                  className="relative aspect-square overflow-hidden rounded-[10px] border border-[#191714]/12 bg-[#EFEAE0]"
                >
                  {d.isVideo ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-[#625C53]">
                      <Film className="h-6 w-6 text-[#B84A24]" />
                      <span className="line-clamp-2 break-all">{d.file.name}</span>
                    </div>
                  ) : (
                    <img
                      src={d.previewUrl}
                      alt={d.file.name}
                      className="h-full w-full object-cover"
                    />
                  )}

                  {submitting && d.progress > 0 && d.progress < 100 && (
                    <div className="absolute inset-x-0 bottom-0 bg-black/65 px-2 py-1 text-center text-xs font-semibold text-white">
                      {d.progress}%
                    </div>
                  )}

                  {!submitting && (
                    <button
                      type="button"
                      onClick={() => removeDraft(d.localId)}
                      aria-label="선택 취소"
                      className="absolute top-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/65 text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => fileInputRef.current?.click()}
              className="maru-btn maru-btn-compact maru-btn-secondary"
            >
              <ImagePlus className="h-4 w-4 text-[#B84A24]" />
              <span>사진·영상 추가</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  for (const d of drafts) URL.revokeObjectURL(d.previewUrl);
                  setDrafts([]);
                  setContent("");
                  setError(null);
                  setExpanded(false);
                }}
                className="maru-btn maru-btn-compact maru-btn-secondary"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="maru-btn maru-btn-compact maru-btn-primary"
              >
                {submitting ? "올리는 중..." : "피드에 올리기"}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}

