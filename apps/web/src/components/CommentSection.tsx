import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CornerDownRight, Trash2 } from "lucide-react";
import type { CommentItem } from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";
import { formatRelativeKorean } from "../lib/format.js";

export function CommentSection({
  postId,
  initialCount,
  onCountChange,
}: {
  postId: string;
  initialCount: number;
  onCountChange: (count: number) => void;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState("");
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadComments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ comments: CommentItem[] }>(
        `/api/posts/${postId}/comments`
      );
      setComments(res.comments);
      onCountChange(res.comments.length);
    } catch {
      setError("댓글을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [onCountChange, postId]);

  useEffect(() => {
    if (open) {
      void loadComments();
    }
  }, [loadComments, open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ comment: CommentItem }>(
        `/api/posts/${postId}/comments`,
        {
          method: "POST",
          body: JSON.stringify({
            content: content.trim(),
            parentId: replyTo ? (replyTo.parentId ?? replyTo.id) : null,
          }),
        }
      );
      const next = [...comments, res.comment];
      setComments(next);
      onCountChange(next.length);
      setContent("");
      setReplyTo(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "댓글 작성에 실패했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(commentId: string) {
    try {
      await apiFetch(`/api/comments/${commentId}`, { method: "DELETE" });
      const next = comments.filter(
        (c) => c.id !== commentId && c.parentId !== commentId
      );
      setComments(next);
      onCountChange(next.length);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "댓글 삭제에 실패했습니다."
      );
    }
  }

  const topLevel = comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<string, CommentItem[]>();
  for (const c of comments) {
    if (!c.parentId) continue;
    const list = repliesByParent.get(c.parentId) ?? [];
    list.push(c);
    repliesByParent.set(c.parentId, list);
  }

  return (
    <div className="border-t border-[#191714]/10 pt-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-10 items-center text-sm font-semibold text-[#625C53] hover:text-[#191714]"
      >
        {open ? "댓글 접기" : `댓글 ${initialCount}개 · 작성하기`}
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          {loading ? (
            <p className="text-sm text-[#625C53]">댓글을 불러오는 중...</p>
          ) : topLevel.length === 0 ? (
            <p className="text-sm text-[#625C53]">첫 번째 댓글을 남겨보세요.</p>
          ) : (
            <div className="space-y-3">
              {topLevel.map((comment) => {
                const replies = repliesByParent.get(comment.id) ?? [];
                const canDelete =
                  user?.id === comment.author.id || user?.role === "admin";

                return (
                  <div key={comment.id} className="space-y-2">
                    <div className="rounded-[10px] bg-[#F6F3EC] px-3.5 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[13px]">
                          <span className="font-bold text-[#191714]">
                            {comment.author.nickname}
                          </span>
                          <span className="text-[#625C53]">
                            {formatRelativeKorean(comment.createdAt)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReplyTo(comment)}
                            className="min-h-8 px-1.5 text-[13px] font-semibold text-[#B84A24]"
                          >
                            답글
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(comment.id)}
                              aria-label="댓글 삭제"
                              className="inline-flex min-h-8 items-center px-1 text-[#625C53] hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed">
                        {comment.content}
                      </p>
                    </div>

                    {replies.map((reply) => {
                      const canDeleteReply =
                        user?.id === reply.author.id || user?.role === "admin";
                      return (
                        <div
                          key={reply.id}
                          className="ml-5 flex items-start gap-2 rounded-[10px] bg-[#EFEAE0]/75 px-3.5 py-2.5"
                        >
                          <CornerDownRight className="mt-1 h-4 w-4 shrink-0 text-[#625C53]" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2 text-[13px]">
                              <div className="flex items-center gap-2">
                                <span className="font-bold">
                                  {reply.author.nickname}
                                </span>
                                <span className="text-[#625C53]">
                                  {formatRelativeKorean(reply.createdAt)}
                                </span>
                              </div>
                              {canDeleteReply && (
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(reply.id)}
                                  aria-label="답글 삭제"
                                  className="inline-flex min-h-8 items-center px-1 text-[#625C53] hover:text-red-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed">
                              {reply.content}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {error && <p className="text-sm font-medium text-red-700">{error}</p>}

          <form onSubmit={handleSubmit} className="space-y-2">
            {replyTo && (
              <div className="flex items-center justify-between rounded-[8px] bg-[#F9EBE5] px-3 py-1.5 text-[13px] text-[#843115]">
                <span>
                  <strong>{replyTo.author.nickname}</strong>님에게 답글 작성 중
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="font-semibold underline"
                >
                  취소
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={
                  replyTo ? "답글을 입력하세요..." : "따뜻한 댓글을 남겨보세요..."
                }
                className="maru-field min-h-11 flex-1"
              />
              <button
                type="submit"
                disabled={submitting || !content.trim()}
                className="maru-btn maru-btn-compact maru-btn-primary shrink-0"
              >
                {submitting ? "등록 중" : "등록"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

