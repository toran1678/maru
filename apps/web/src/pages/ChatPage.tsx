import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  ImagePlus,
  MessageSquarePlus,
  Play,
  Send,
  Users,
} from "lucide-react";
import type {
  ChatMessageItem,
  ChatMessagesResponse,
  ChatRoomSummary,
  FamilyAuthorItem,
  MediaItem,
} from "@maru/shared";
import { MediaLightbox } from "../components/MediaLightbox.js";
import { useAuth } from "../context/AuthContext.js";
import { useChat } from "../context/ChatContext.js";
import { ApiError, apiFetch } from "../lib/api.js";
import { formatDuration, formatRelativeKorean } from "../lib/format.js";
import { uploadMediaFile } from "../lib/upload.js";

export function ChatPage() {
  const { user } = useAuth();
  const { socket, rooms, loadingRooms, refreshRooms } = useChat();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeRoomId = searchParams.get("room");

  // Group room creation state
  const [createOpen, setCreateOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [familyMembers, setFamilyMembers] = useState<FamilyAuthorItem[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Active room state
  const [roomDetail, setRoomDetail] = useState<ChatMessagesResponse["room"] | null>(
    null
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [savedToFeedIds, setSavedToFeedIds] = useState<Set<string>>(new Set());
  const [lightboxMedia, setLightboxMedia] = useState<MediaItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const markRoomRead = useCallback(
    async (roomId: string, messageId?: string) => {
      try {
        await apiFetch(`/api/chat/rooms/${roomId}/read`, {
          method: "POST",
          body: JSON.stringify(messageId ? { messageId } : {}),
        });
        void refreshRooms();
      } catch {
        // Non-fatal
      }
    },
    [refreshRooms]
  );

  const loadRoomMessages = useCallback(
    async (roomId: string) => {
      setLoadingMessages(true);
      setError(null);
      try {
        const res = await apiFetch<ChatMessagesResponse>(
          `/api/chat/rooms/${roomId}/messages`
        );
        setRoomDetail(res.room);
        setMessages(res.messages);
        setNextCursor(res.nextCursor);
        const latest = res.messages[res.messages.length - 1];
        if (latest) {
          void markRoomRead(roomId, latest.id);
        }
        setTimeout(() => {
          bottomRef.current?.scrollIntoView({ behavior: "auto" });
        }, 30);
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : "대화 내용을 불러오지 못했습니다."
        );
      } finally {
        setLoadingMessages(false);
      }
    },
    [markRoomRead]
  );

  useEffect(() => {
    if (activeRoomId) {
      socket?.emit("chat:join", activeRoomId);
      void loadRoomMessages(activeRoomId);
    } else {
      setRoomDetail(null);
      setMessages([]);
      setNextCursor(null);
    }
  }, [activeRoomId, loadRoomMessages, socket]);

  // Listen to real-time incoming messages
  useEffect(() => {
    if (!socket || !activeRoomId) return;

    const handleIncoming = (msg: ChatMessageItem) => {
      if (msg.roomId !== activeRoomId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      if (msg.sender.id !== user?.id) {
        void markRoomRead(activeRoomId, msg.id);
      }
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 30);
    };

    socket.on("chat:message", handleIncoming);
    return () => {
      socket.off("chat:message", handleIncoming);
    };
  }, [activeRoomId, markRoomRead, socket, user?.id]);

  // Poll processing chat media until thumbnails are ready
  useEffect(() => {
    const processingIds = messages
      .map((m) => m.media)
      .filter(
        (m): m is MediaItem =>
          Boolean(m) && (m!.status === "pending" || m!.status === "processing")
      )
      .map((m) => m.id);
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
        setMessages((prev) =>
          prev.map((m) =>
            m.media && updates.has(m.media.id)
              ? { ...m, media: updates.get(m.media.id)! }
              : m
          )
        );
      });
    }, 2500);

    return () => clearInterval(timer);
  }, [messages]);

  async function openCreateRoomForm() {
    setCreateOpen((prev) => !prev);
    if (familyMembers.length === 0) {
      try {
        const res = await apiFetch<{ members: FamilyAuthorItem[] }>(
          "/api/family/members"
        );
        setFamilyMembers(res.members.filter((m) => m.id !== user?.id));
      } catch {
        // ignore
      }
    }
  }

  async function handleCreateGroupRoom(e: FormEvent) {
    e.preventDefault();
    if (!groupName.trim() || selectedMemberIds.length === 0) return;
    setCreatingRoom(true);
    setError(null);
    try {
      const res = await apiFetch<{ room: ChatRoomSummary }>("/api/chat/rooms", {
        method: "POST",
        body: JSON.stringify({
          name: groupName.trim(),
          memberIds: selectedMemberIds,
        }),
      });
      setGroupName("");
      setSelectedMemberIds([]);
      setCreateOpen(false);
      await refreshRooms();
      setSearchParams({ room: res.room.id });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "채팅방을 만들지 못했습니다."
      );
    } finally {
      setCreatingRoom(false);
    }
  }

  async function handleLoadOlder() {
    if (!activeRoomId || !nextCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await apiFetch<ChatMessagesResponse>(
        `/api/chat/rooms/${activeRoomId}/messages?cursor=${encodeURIComponent(nextCursor)}`
      );
      setMessages((prev) => [...res.messages, ...prev]);
      setNextCursor(res.nextCursor);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function sendChatMessage(payload: { content?: string; mediaId?: string }) {
    if (!activeRoomId) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiFetch<{ message: ChatMessageItem }>(
        `/api/chat/rooms/${activeRoomId}/messages`,
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 30);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "메시지 전송에 실패했습니다."
      );
    } finally {
      setSending(false);
    }
  }

  async function handleSendText(e: FormEvent) {
    e.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || sending) return;
    setTextInput("");
    await sendChatMessage({ content: trimmed });
  }

  async function handleAttachFiles(files: FileList | null) {
    if (!files || files.length === 0 || !activeRoomId) return;
    setError(null);
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
          continue;
        }
        setUploadProgress(0);
        const uploaded = await uploadMediaFile(file, (pct) =>
          setUploadProgress(pct)
        );
        await sendChatMessage({ mediaId: uploaded.id });
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "사진·영상 전송에 실패했습니다."
      );
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSaveToFeed(messageId: string) {
    try {
      await apiFetch(`/api/chat/messages/${messageId}/save-to-feed`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setSavedToFeedIds((prev) => new Set(prev).add(messageId));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "피드 저장에 실패했습니다."
      );
    }
  }

  // ------------------------------------------
  // Room List View
  // ------------------------------------------
  if (!activeRoomId) {
    return (
      <div className="space-y-5" data-enter="">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[1.5rem] font-bold tracking-[-0.02em]">
              가족 채팅
            </h1>
            <p className="text-sm text-[#625C53]">
              실시간 대화와 사진·영상 공유
            </p>
          </div>

          <button
            type="button"
            onClick={() => void openCreateRoomForm()}
            className="maru-btn maru-btn-compact maru-btn-primary shrink-0"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>소그룹방</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {createOpen && (
          <form
            onSubmit={handleCreateGroupRoom}
            className="maru-surface space-y-4 p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">새 소그룹 채팅방 만들기</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-sm font-semibold text-[#625C53] underline"
              >
                닫기
              </button>
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold">방 이름</span>
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="예: 제주도 여행 준비방"
                className="maru-field"
              />
            </label>

            <div className="space-y-2">
              <p className="text-sm font-semibold">초대할 가족 선택</p>
              {familyMembers.length === 0 ? (
                <p className="text-sm text-[#625C53]">
                  아직 초대할 다른 가족 구성원이 없습니다.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {familyMembers.map((m) => {
                    const checked = selectedMemberIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setSelectedMemberIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== m.id)
                              : [...prev, m.id]
                          )
                        }
                        className={`min-h-10 rounded-full px-3.5 text-sm font-semibold transition ${
                          checked
                            ? "bg-[#B84A24] text-white"
                            : "border border-[#191714]/16 bg-white text-[#191714]"
                        }`}
                      >
                        {m.nickname} ({m.name})
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={creatingRoom || selectedMemberIds.length === 0}
              className="maru-btn maru-btn-primary w-full"
            >
              {creatingRoom ? "만드는 중..." : "채팅방 만들기"}
            </button>
          </form>
        )}

        <section className="maru-surface overflow-hidden">
          {loadingRooms && rooms.length === 0 ? (
            <p className="p-5 text-sm text-[#625C53]">채팅방을 불러오는 중...</p>
          ) : rooms.length === 0 ? (
            <p className="p-5 text-sm text-[#625C53]">참여 중인 채팅방이 없습니다.</p>
          ) : (
            <div className="maru-rows">
              {rooms.map((room) => {
                const lastPreview = room.lastMessage
                  ? room.lastMessage.content
                    ? room.lastMessage.content
                    : room.lastMessage.media?.type === "video"
                      ? "동영상을 보냈습니다."
                      : "사진을 보냈습니다."
                  : "아직 대화가 없습니다. 첫 인사를 남겨보세요.";

                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setSearchParams({ room: room.id })}
                    className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-[#F6F3EC]"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-base font-bold">
                          {room.name}
                        </span>
                        {room.type === "family" && (
                          <span className="shrink-0 rounded-[6px] bg-[#F9EBE5] px-2 py-0.5 text-[12px] font-semibold text-[#843115]">
                            전체방
                          </span>
                        )}
                        <span className="maru-tabular inline-flex items-center gap-1 text-[13px] text-[#625C53]">
                          <Users className="h-3.5 w-3.5" />
                          {room.memberCount}
                        </span>
                      </div>
                      <p className="truncate text-sm text-[#625C53]">
                        {room.lastMessage
                          ? `${room.lastMessage.sender.nickname}: ${lastPreview}`
                          : lastPreview}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="maru-tabular text-[12px] text-[#625C53]">
                        {formatRelativeKorean(
                          room.lastMessage?.createdAt ?? room.createdAt
                        )}
                      </span>
                      {room.unreadCount > 0 && (
                        <span className="maru-tabular flex min-w-6 items-center justify-center rounded-full bg-[#B84A24] px-2 py-0.5 text-xs font-bold text-white">
                          {room.unreadCount}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  // ------------------------------------------
  // Active Chat Room View
  // ------------------------------------------
  return (
    <div className="flex min-h-[calc(100dvh-10.5rem)] flex-col gap-3" data-enter="">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => void handleAttachFiles(e.target.files)}
      />

      <div className="maru-surface flex items-center justify-between gap-2 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            aria-label="채팅방 목록으로"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] hover:bg-[#EFEAE0]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold">
              {roomDetail?.name ?? "채팅방"}
            </h1>
            {roomDetail && (
              <p className="truncate text-[13px] text-[#625C53]">
                {roomDetail.members.map((m) => m.nickname).join(", ")}
              </p>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800"
        >
          {error}
        </div>
      )}

      <div className="maru-surface flex-1 space-y-3 overflow-y-auto p-4">
        {nextCursor && (
          <div className="text-center">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void handleLoadOlder()}
              className="maru-btn maru-btn-compact maru-btn-secondary"
            >
              {loadingOlder ? "불러오는 중..." : "이전 대화 더 보기"}
            </button>
          </div>
        )}

        {loadingMessages ? (
          <p className="py-6 text-center text-sm text-[#625C53]">
            대화를 불러오는 중...
          </p>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-[#625C53]">
            아직 대화가 없습니다. 가족들에게 인사를 건네보세요.
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender.id === user?.id;
            const isSaved = savedToFeedIds.has(msg.id);

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  isMine ? "items-end" : "items-start"
                }`}
              >
                {!isMine && (
                  <span className="mb-1 text-[13px] font-semibold text-[#625C53]">
                    {msg.sender.nickname}
                  </span>
                )}

                <div
                  className={`max-w-[82%] space-y-2 rounded-[14px] px-3.5 py-2.5 ${
                    isMine
                      ? msg.media && !msg.content
                        ? "border border-[#191714]/12 bg-white text-[#191714]"
                        : "bg-[#B84A24] text-white"
                      : "bg-[#EFEAE0] text-[#191714]"
                  }`}
                >
                  {msg.media && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setLightboxMedia(msg.media)}
                        className="relative block overflow-hidden rounded-[10px] bg-black/10"
                      >
                        <img
                          src={msg.media.thumbnailUrl}
                          alt="채팅 첨부 미디어"
                          className="max-h-60 w-auto rounded-[10px] object-cover"
                        />
                        {msg.media.type === "video" && (
                          <div className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">
                            <Play className="h-3 w-3 fill-white" />
                            <span>
                              {formatDuration(msg.media.durationSeconds)}
                            </span>
                          </div>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isSaved}
                        onClick={() => void handleSaveToFeed(msg.id)}
                        className={`inline-flex min-h-9 items-center gap-1 rounded-[8px] px-2.5 text-[12px] font-semibold ${
                          isSaved
                            ? "bg-emerald-50 text-emerald-800"
                            : isMine && msg.content
                              ? "bg-white/15 text-white hover:bg-white/25"
                              : "bg-white text-[#191714] hover:bg-[#F6F3EC]"
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>피드·앨범에 저장됨</span>
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3.5 w-3.5" />
                            <span>피드·앨범에 올리기</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {msg.content && (
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                      {msg.content}
                    </p>
                  )}
                </div>

                <span className="maru-tabular mt-1 text-[12px] text-[#625C53]">
                  {new Date(msg.createdAt).toLocaleTimeString("ko-KR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            );
          })
        )}

        <div ref={bottomRef} />
      </div>

      {uploadProgress !== null && (
        <div className="maru-surface-alt px-4 py-2 text-center text-sm font-semibold text-[#843115]">
          사진·영상 전송 중... {uploadProgress}%
        </div>
      )}

      <form
        onSubmit={handleSendText}
        className="maru-surface flex items-center gap-2 p-2.5"
      >
        <button
          type="button"
          disabled={uploadProgress !== null}
          onClick={() => fileInputRef.current?.click()}
          aria-label="사진 또는 영상 보내기"
          className="maru-btn maru-btn-compact maru-btn-secondary shrink-0 px-3"
        >
          <ImagePlus className="h-5 w-5 text-[#B84A24]" />
        </button>

        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder="가족에게 보낼 메시지..."
          className="maru-field min-h-11 flex-1"
        />

        <button
          type="submit"
          disabled={sending || !textInput.trim()}
          aria-label="메시지 보내기"
          className="maru-btn maru-btn-compact maru-btn-primary shrink-0 px-4"
        >
          <Send className="h-4 w-4" />
          <span>전송</span>
        </button>
      </form>

      {lightboxMedia && (
        <MediaLightbox
          items={[lightboxMedia]}
          index={0}
          onChangeIndex={() => {}}
          onClose={() => setLightboxMedia(null)}
        />
      )}
    </div>
  );
}

