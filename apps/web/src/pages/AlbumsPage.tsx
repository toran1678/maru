import { useCallback, useEffect, useState } from "react";
import { Play } from "lucide-react";
import type {
  AlbumPeriodSummary,
  AlbumsResponse,
  FamilyAuthorItem,
  MediaItem,
} from "@maru/shared";
import { MediaLightbox } from "../components/MediaLightbox.js";
import { ApiError, apiFetch } from "../lib/api.js";
import { formatDuration } from "../lib/format.js";

export function AlbumsPage() {
  const [members, setMembers] = useState<FamilyAuthorItem[]>([]);
  const [periods, setPeriods] = useState<AlbumPeriodSummary[]>([]);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [selectedPeriod, setSelectedPeriod] = useState<string>("");
  const [selectedAuthor, setSelectedAuthor] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    apiFetch<{ members: FamilyAuthorItem[] }>("/api/family/members")
      .then((res) => setMembers(res.members))
      .catch(() => {
        // Non-fatal
      });
  }, []);

  const buildAlbumQuery = useCallback(
    (cursor?: string | null) => {
      const params = new URLSearchParams();
      if (selectedAuthor) params.set("authorId", selectedAuthor);
      if (selectedPeriod) {
        const [y, m] = selectedPeriod.split("-");
        if (y && m) {
          params.set("year", y);
          params.set("month", m);
        }
      }
      if (cursor) params.set("cursor", cursor);
      const qs = params.toString();
      return qs ? `/api/albums?${qs}` : "/api/albums";
    },
    [selectedAuthor, selectedPeriod]
  );

  const loadAlbums = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AlbumsResponse>(buildAlbumQuery());
      setItems(res.items);
      setNextCursor(res.nextCursor);
      setPeriods(res.periods);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "앨범을 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [buildAlbumQuery]);

  useEffect(() => {
    void loadAlbums();
  }, [loadAlbums]);

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await apiFetch<AlbumsResponse>(buildAlbumQuery(nextCursor));
      setItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="space-y-4" data-enter="">
      <div className="space-y-1">
        <h1 className="text-[1.5rem] font-bold tracking-[-0.02em]">추억 앨범</h1>
        <p className="text-sm text-[#625C53]">
          사진이나 영상을 누르면 크게 보고 원본 파일을 기기에 저장할 수 있습니다.
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedPeriod("")}
            className={`min-h-10 rounded-full px-3.5 text-[13px] font-semibold transition ${
              selectedPeriod === ""
                ? "bg-[#B84A24] text-white"
                : "border border-[#191714]/16 bg-white text-[#191714]"
            }`}
          >
            전체 기간
          </button>
          {periods.map((p) => {
            const key = `${p.year}-${p.month}`;
            return (
              <button
                key={key}
                type="button"
                onClick={() =>
                  setSelectedPeriod((prev) => (prev === key ? "" : key))
                }
                className={`maru-tabular min-h-10 rounded-full px-3.5 text-[13px] font-semibold transition ${
                  selectedPeriod === key
                    ? "bg-[#B84A24] text-white"
                    : "border border-[#191714]/16 bg-white text-[#191714]"
                }`}
              >
                {p.year}년 {p.month}월 ({p.count})
              </button>
            );
          })}
        </div>

        {members.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedAuthor("")}
              className={`min-h-9 rounded-full px-3 text-[13px] font-medium ${
                selectedAuthor === ""
                  ? "bg-[#EFEAE0] font-semibold text-[#191714]"
                  : "text-[#625C53]"
              }`}
            >
              올린 사람: 전체
            </button>
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  setSelectedAuthor((prev) => (prev === m.id ? "" : m.id))
                }
                className={`min-h-9 rounded-full px-3 text-[13px] font-medium ${
                  selectedAuthor === m.id
                    ? "bg-[#EFEAE0] font-semibold text-[#191714]"
                    : "text-[#625C53]"
                }`}
              >
                {m.nickname}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="maru-surface p-6 text-center text-[15px] text-[#625C53]">
          사진첩을 불러오는 중...
        </div>
      ) : items.length === 0 ? (
        <div className="maru-surface p-6 text-center">
          <p className="text-base font-bold">아직 앨범에 사진이 없습니다</p>
          <p className="mt-1 text-sm text-[#625C53]">
            피드에서 사진이나 영상을 올리면 자동으로 월별 앨범에 모입니다.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="group relative aspect-square overflow-hidden rounded-[8px] border border-[#191714]/10 bg-[#EFEAE0]"
              >
                {item.type === "video" &&
                (item.status === "pending" || item.status === "processing") ? (
                  <div className="flex h-full w-full items-center justify-center text-xs text-[#625C53]">
                    영상 처리 중
                  </div>
                ) : (
                  <img
                    src={item.thumbnailUrl}
                    alt="가족 앨범 항목"
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                )}

                {item.type === "video" && (
                  <div className="absolute right-1.5 bottom-1.5 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">
                    <Play className="h-3 w-3 fill-white" />
                    <span className="maru-tabular">
                      {formatDuration(item.durationSeconds)}
                    </span>
                  </div>
                )}
              </button>
            ))}
          </div>

          {nextCursor && (
            <button
              type="button"
              onClick={() => void handleLoadMore()}
              disabled={loadingMore}
              className="maru-btn maru-btn-secondary w-full"
            >
              {loadingMore ? "불러오는 중..." : "사진 더 보기"}
            </button>
          )}
        </>
      )}

      {lightboxIndex !== null && (
        <MediaLightbox
          items={items}
          index={lightboxIndex}
          onChangeIndex={(next) => setLightboxIndex(next)}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}

