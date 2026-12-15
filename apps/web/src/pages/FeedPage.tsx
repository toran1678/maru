import { useCallback, useEffect, useState } from "react";
import { Pencil, Pin, Play, Trash2 } from "lucide-react";
import type {
  FamilyAuthorItem,
  FeedResponse,
  MediaItem,
  PostItem,
  ReactionKey,
  ReactionSummary,
} from "@maru/shared";
import { CommentSection } from "../components/CommentSection.js";
import { MediaLightbox } from "../components/MediaLightbox.js";
import { PostComposer } from "../components/PostComposer.js";
import { ReactionBar } from "../components/ReactionBar.js";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";
import { formatDuration, formatRelativeKorean } from "../lib/format.js";

function MediaTile({
  item,
  overlayText,
  onClick,
  tall,
}: {
  item: MediaItem;
  overlayText?: string;
  onClick: () => void;
  tall?: boolean;
}) {
  const isProcessing = item.status === "pending" || item.status === "processing";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative block w-full overflow-hidden rounded-[10px] border border-[#191714]/10 bg-[#EFEAE0] text-left ${
        tall ? "max-h-96 min-h-56" : "aspect-square"
      }`}
    >
      {item.type === "video" && isProcessing ? (
        <div className="flex h-full min-h-40 w-full flex-col items-center justify-center gap-1.5 text-sm text-[#625C53]">
          <Play className="h-7 w-7 text-[#B84A24]" />
          <span>영상 처리 중...</span>
        </div>
      ) : item.type === "video" && item.status === "ready" ? (
        <img
          src={item.thumbnailUrl}
          alt="가족 동영상 썸네일"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <img
          src={item.thumbnailUrl}
          alt="가족 사진"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      )}

      {item.type === "video" && (
        <div className="absolute right-2.5 bottom-2.5 flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
          <Play className="h-3.5 w-3.5 fill-white" />
          <span className="maru-tabular">{formatDuration(item.durationSeconds)}</span>
        </div>
      )}

      {overlayText && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-xl font-bold text-white">
          {overlayText}
        </div>
      )}
    </button>
  );
}

export function FeedPage() {
  const { user } = useAuth();
  const [members, setMembers] = useState<FamilyAuthorItem[]>([]);
  const [selectedAuthor, setSelectedAuthor] = useState<string>("");
  const [selectedMonth, setSelectedMonth] = useState<string>("");

  const [posts, setPosts] = useState<PostItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [lightboxState, setLightboxState] = useState<{
    items: MediaItem[];
    index: number;
  } | null>(null);

  useEffect(() => {
    apiFetch<{ members: FamilyAuthorItem[] }>("/api/family/members")
      .then((res) => setMembers(res.members))
      .catch(() => {
        // Non-fatal
      });
  }, []);

  const buildFeedQuery = useCallback(
    (cursor?: string | null) => {
      const params = new URLSearchParams();
      if (selectedAuthor) params.set("authorId", selectedAuthor);
      if (selectedMonth) {
        const [y, m] = selectedMonth.split("-");
        if (y && m) {
          params.set("year", y);
          params.set("month", String(Number.parseInt(m, 10)));
        }
      }
      if (cursor) params.set("cursor", cursor);
      const qs = params.toString();
      return qs ? `/api/posts?${qs}` : "/api/posts";
    },
    [selectedAuthor, selectedMonth]
  );

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<FeedResponse>(buildFeedQuery());
      setPosts(res.posts);
      setNextCursor(res.nextCursor);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "피드를 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, [buildFeedQuery]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  // Poll processing media items so thumbnails appear once sharp/ffmpeg finishes
  useEffect(() => {
    const processingIds = posts.flatMap((p) =>
      p.media
        .filter((m) => m.status === "pending" || m.status === "processing")
        .map((m) => m.id)
    );
    if (processingIds.length === 0) return;

    const timer = setInterval(() => {
      void Promise.all(
        processingIds.map((id) =>
          apiFetch<{ media: MediaItem }>(`/api/media/${id}`).catch(() => null)
        )
      ).then((results) => {
        const updates = new Map<string, MediaItem>();
        for (const r of results) {
          if (r?.media) updates.set(r.media.id, r.media);
        }
        if (updates.size === 0) return;

        setPosts((prev) =>
          prev.map((post) => ({
            ...post,
            media: post.media.map((m) => updates.get(m.id) ?? m),
          }))
        );
      });
    }, 2500);

    return () => clearInterval(timer);
  }, [posts]);

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await apiFetch<FeedResponse>(buildFeedQuery(nextCursor));
      setPosts((prev) => [...prev, ...res.posts]);
      setNextCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleSaveEdit(postId: string) {
    try {
      const res = await apiFetch<{ post: PostItem }>(`/api/posts/${postId}`, {
        method: "PATCH",
        body: JSON.stringify({ content: editingContent }),
      });
      setPosts((prev) => prev.map((p) => (p.id === postId ? res.post : p)));
      setEditingPostId(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "게시글 수정에 실패했습니다."
      );
    }
  }

  async function handleDeletePost(postId: string) {
    if (!window.confirm("이 게시글과 첨부된 사진·영상을 삭제할까요?")) return;
    try {
      await apiFetch(`/api/posts/${postId}`, { method: "DELETE" });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "게시글 삭제에 실패했습니다."
      );
    }
  }

  async function handleTogglePin(post: PostItem) {
    try {
      const res = await apiFetch<{ post: PostItem }>(
        `/api/posts/${post.id}/pin`,
        {
          method: "PATCH",
          body: JSON.stringify({ isPinned: !post.isPinned }),
        }
      );
      setPosts((prev) => {
        const updated = prev.map((p) => (p.id === post.id ? res.post : p));
        return [...updated].sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
      });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "공지 고정 변경에 실패했습니다."
      );
    }
  }

  async function handleToggleReaction(postId: string, emoji: ReactionKey) {
    const res = await apiFetch<{ reactions: ReactionSummary[] }>(
      `/api/posts/${postId}/reactions`,
      {
        method: "POST",
        body: JSON.stringify({ emoji }),
      }
    );
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, reactions: res.reactions } : p))
    );
  }

  return (
    <div className="space-y-4" data-enter="">
      <PostComposer
        onCreated={(newPost) => {
          setPosts((prev) => {
            const pinned = prev.filter((p) => p.isPinned);
            const rest = prev.filter((p) => !p.isPinned);
            return [...pinned, newPost, ...rest];
          });
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-1 flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedAuthor("")}
            className={`min-h-10 rounded-full px-3.5 text-[13px] font-semibold transition ${
              selectedAuthor === ""
                ? "bg-[#B84A24] text-white"
                : "border border-[#191714]/16 bg-white text-[#191714]"
            }`}
          >
            전체
          </button>
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() =>
                setSelectedAuthor((prev) => (prev === m.id ? "" : m.id))
              }
              className={`min-h-10 rounded-full px-3.5 text-[13px] font-semibold transition ${
                selectedAuthor === m.id
                  ? "bg-[#B84A24] text-white"
                  : "border border-[#191714]/16 bg-white text-[#191714]"
              }`}
            >
              {m.nickname}
            </button>
          ))}
        </div>

        <input
          type="month"
          aria-label="월별 필터"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="maru-tabular min-h-10 rounded-[10px] border border-[#191714]/20 bg-white px-2.5 text-[13px] text-[#191714]"
        />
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
          가족 소식을 불러오는 중...
        </div>
      ) : posts.length === 0 ? (
        <div className="maru-surface p-6 text-center">
          <p className="text-base font-bold">아직 올라온 소식이 없습니다</p>
          <p className="mt-1 text-sm text-[#625C53]">
            위 입력창에서 첫 번째 사진이나 인사를 남겨보세요.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isAuthor = user?.id === post.author.id;
            const isAdmin = user?.role === "admin";
            const visibleMedia = post.media.slice(0, 4);
            const extraCount = post.media.length - 4;

            return (
              <article key={post.id} className="maru-surface space-y-3.5 p-5">
                {post.isPinned && (
                  <div className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#F9EBE5] px-2.5 py-1 text-[13px] font-semibold text-[#843115]">
                    <Pin className="h-3.5 w-3.5" />
                    <span>고정된 가족 공지</span>
                  </div>
                )}

                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#F9EBE5] text-sm font-bold text-[#843115]">
                      {post.author.nickname.slice(0, 2)}
                    </div>
                    <div>
                      <p className="font-bold text-[#191714]">
                        {post.author.nickname}
                      </p>
                      <p className="maru-tabular text-[13px] text-[#625C53]">
                        {formatRelativeKorean(post.createdAt)}
                      </p>
                    </div>
                  </div>

                  {(isAuthor || isAdmin) && (
                    <div className="flex items-center gap-1">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(post)}
                          aria-label={post.isPinned ? "공지 고정 해제" : "공지 고정"}
                          className={`inline-flex h-10 w-10 items-center justify-center rounded-[8px] ${
                            post.isPinned
                              ? "bg-[#F9EBE5] text-[#B84A24]"
                              : "text-[#625C53] hover:bg-[#EFEAE0]"
                          }`}
                        >
                          <Pin className="h-4 w-4" />
                        </button>
                      )}
                      {isAuthor && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPostId(post.id);
                            setEditingContent(post.content);
                          }}
                          aria-label="글 수정"
                          className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-[#625C53] hover:bg-[#EFEAE0]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeletePost(post.id)}
                        aria-label="글 삭제"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-[#625C53] hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {editingPostId === post.id ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={editingContent}
                      onChange={(e) => setEditingContent(e.target.value)}
                      className="w-full rounded-[10px] border border-[#191714]/24 bg-white p-3 text-base focus:border-[#B84A24] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPostId(null)}
                        className="maru-btn maru-btn-compact maru-btn-secondary"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(post.id)}
                        className="maru-btn maru-btn-compact maru-btn-primary"
                      >
                        수정 저장
                      </button>
                    </div>
                  </div>
                ) : (
                  post.content && (
                    <p className="whitespace-pre-wrap text-[16px] leading-relaxed text-[#191714]">
                      {post.content}
                    </p>
                  )
                )}

                {post.media.length > 0 && (
                  <div
                    className={`grid gap-2 ${
                      post.media.length === 1 ? "grid-cols-1" : "grid-cols-2"
                    }`}
                  >
                    {visibleMedia.map((m, idx) => (
                      <MediaTile
                        key={m.id}
                        item={m}
                        tall={post.media.length === 1}
                        overlayText={
                          idx === 3 && extraCount > 0 ? `+${extraCount}` : undefined
                        }
                        onClick={() =>
                          setLightboxState({ items: post.media, index: idx })
                        }
                      />
                    ))}
                  </div>
                )}

                <ReactionBar
                  reactions={post.reactions}
                  onToggle={(emoji) => handleToggleReaction(post.id, emoji)}
                />

                <CommentSection
                  postId={post.id}
                  initialCount={post.commentCount}
                  onCountChange={(nextCount) =>
                    setPosts((prev) =>
                      prev.map((p) =>
                        p.id === post.id ? { ...p, commentCount: nextCount } : p
                      )
                    )
                  }
                />
              </article>
            );
          })}

          {nextCursor && (
            <button
              type="button"
              onClick={() => void handleLoadMore()}
              disabled={loadingMore}
              className="maru-btn maru-btn-secondary w-full"
            >
              {loadingMore ? "불러오는 중..." : "이전 소식 더 보기"}
            </button>
          )}
        </div>
      )}

      {lightboxState && (
        <MediaLightbox
          items={lightboxState.items}
          index={lightboxState.index}
          onChangeIndex={(next) =>
            setLightboxState((prev) => (prev ? { ...prev, index: next } : null))
          }
          onClose={() => setLightboxState(null)}
        />
      )}
    </div>
  );
}

