import { useEffect } from "react";
import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import type { MediaItem } from "@maru/shared";
import { formatBytes } from "../lib/format.js";

export function MediaLightbox({
  items,
  index,
  onChangeIndex,
  onClose,
}: {
  items: MediaItem[];
  index: number;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
}) {
  const current = items[index];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && index > 0) onChangeIndex(index - 1);
      if (e.key === "ArrowRight" && index < items.length - 1) {
        onChangeIndex(index + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [index, items.length, onChangeIndex, onClose]);

  if (!current) return null;

  const dateLabel = new Date(current.takenAt ?? current.createdAt).toLocaleDateString(
    "ko-KR",
    { year: "numeric", month: "long", day: "numeric" }
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="사진 및 영상 크게 보기"
      className="fixed inset-0 z-50 flex flex-col bg-[#12100E] text-[#F6F3EC]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="maru-tabular text-sm font-semibold">
            {index + 1} / {items.length} · {dateLabel}
          </p>
          <p className="maru-tabular text-xs text-stone-400">
            원본 {formatBytes(current.sizeBytes)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href={current.originalUrl}
            download
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] bg-[#B84A24] px-3.5 text-sm font-semibold text-white transition hover:bg-[#9A3C1C]"
          >
            <Download className="h-4 w-4" />
            <span>원본 저장</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="inline-flex h-11 w-11 items-center justify-center rounded-[10px] bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-4">
        {current.type === "video" ? (
          <video
            key={current.id}
            src={current.streamUrl}
            controls
            playsInline
            autoPlay
            className="max-h-full max-w-full rounded-[10px] bg-black"
          />
        ) : (
          <img
            key={current.id}
            src={current.streamUrl}
            alt="가족 추억 사진"
            className="max-h-full max-w-full object-contain"
          />
        )}

        {index > 0 && (
          <button
            type="button"
            onClick={() => onChangeIndex(index - 1)}
            aria-label="이전 미디어"
            className="absolute left-3 flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {index < items.length - 1 && (
          <button
            type="button"
            onClick={() => onChangeIndex(index + 1)}
            aria-label="다음 미디어"
            className="absolute right-3 flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>
  );
}

