import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import {
  Check,
  Copy,
  HardDrive,
  KeyRound,
  Link2,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import type {
  AdminSystemStatusResponse,
  AdminUserItem,
  InviteListItem,
} from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";
import { formatBytes } from "../lib/format.js";

export function AdminPage() {
  const { user } = useAuth();

  const [invites, setInvites] = useState<InviteListItem[]>([]);
  const [members, setMembers] = useState<AdminUserItem[]>([]);
  const [systemStatus, setSystemStatus] =
    useState<AdminSystemStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [note, setNote] = useState("");
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invRes, userRes, sysRes] = await Promise.all([
        apiFetch<{ invites: InviteListItem[] }>("/api/admin/invites"),
        apiFetch<{ users: AdminUserItem[] }>("/api/admin/users"),
        apiFetch<AdminSystemStatusResponse>("/api/admin/system-status").catch(
          () => null
        ),
      ]);
      setInvites(invRes.invites);
      setMembers(userRes.users);
      setSystemStatus(sysRes);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "관리자 데이터를 불러오지 못했습니다."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") {
      void loadData();
    }
  }, [loadData, user?.role]);

  if (!user || user.role !== "admin") {
    return <Navigate to="/feed" replace />;
  }

  async function handleCreateInvite(e: FormEvent) {
    e.preventDefault();
    setCreatingInvite(true);
    setActionMessage(null);
    setError(null);
    try {
      const res = await apiFetch<{ invite: InviteListItem }>("/api/admin/invites", {
        method: "POST",
        body: JSON.stringify({
          note: note.trim() || undefined,
          expiresInDays,
        }),
      });
      setInvites((prev) => [res.invite, ...prev]);
      setNote("");
      setActionMessage("새 초대 링크를 만들었습니다.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "초대 링크 발급에 실패했습니다."
      );
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleCopyInvite(invite: InviteListItem) {
    const url = `${window.location.origin}/invite/${invite.code}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(invite.id);
    setTimeout(() => setCopiedId((prev) => (prev === invite.id ? null : prev)), 2000);
  }

  async function handleDeleteInvite(id: string) {
    setError(null);
    try {
      await apiFetch(`/api/admin/invites/${id}`, { method: "DELETE" });
      setInvites((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "초대 삭제에 실패했습니다."
      );
    }
  }

  async function handleToggleActive(member: AdminUserItem) {
    setError(null);
    setActionMessage(null);
    try {
      const res = await apiFetch<{ user: AdminUserItem }>(
        `/api/admin/users/${member.id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ isActive: !member.isActive }),
        }
      );
      setMembers((prev) => prev.map((m) => (m.id === member.id ? res.user : m)));
      setActionMessage(
        `${member.nickname} 계정을 ${res.user.isActive ? "활성화" : "비활성화"}했습니다.`
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "계정 상태 변경에 실패했습니다."
      );
    }
  }

  async function handleResetPassword(e: FormEvent, memberId: string) {
    e.preventDefault();
    setError(null);
    setActionMessage(null);
    try {
      await apiFetch(`/api/admin/users/${memberId}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      setResetTargetId(null);
      setResetPassword("");
      setActionMessage("임시 비밀번호를 적용했습니다. 기존 로그인 세션은 해제됩니다.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "비밀번호 초기화에 실패했습니다."
      );
    }
  }

  return (
    <div className="space-y-5" data-enter="">
      <div className="space-y-1">
        <h1 className="text-[1.5rem] font-bold tracking-[-0.02em]">가족 관리</h1>
        <p className="text-sm text-[#625C53]">
          1회용 초대 링크를 발급하고 구성원 계정을 관리합니다.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {error}
        </div>
      )}
      {actionMessage && (
        <div className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {actionMessage}
        </div>
      )}

      <section className="maru-surface overflow-hidden">
        <div className="space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Link2 className="h-5 w-5 text-[#B84A24]" />
            <h2 className="text-base font-bold tracking-tight">
              1회용 초대 링크 발급
            </h2>
          </div>

          <form onSubmit={handleCreateInvite} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="누구에게 보낼지 메모 (예: 엄마)"
                className="maru-field sm:col-span-2"
              />
              <select
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(Number(e.target.value))}
                className="maru-field"
              >
                <option value={1}>1일 유효</option>
                <option value={3}>3일 유효</option>
                <option value={7}>7일 유효</option>
                <option value={30}>30일 유효</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={creatingInvite}
              className="maru-btn maru-btn-primary w-full"
            >
              {creatingInvite ? "발급하는 중..." : "새 초대 링크 만들기"}
            </button>
          </form>
        </div>

        <div className="maru-rows border-t border-[#191714]/12">
          {loading ? (
            <p className="px-5 py-4 text-sm text-[#625C53]">불러오는 중...</p>
          ) : invites.length === 0 ? (
            <p className="px-5 py-4 text-sm text-[#625C53]">
              아직 발급한 초대 링크가 없습니다.
            </p>
          ) : (
            invites.map((invite) => {
              const isUsed = invite.usedAt !== null;
              const isExpired =
                !isUsed && new Date(invite.expiresAt).getTime() <= Date.now();

              return (
                <div
                  key={invite.id}
                  className="flex items-center justify-between gap-3 px-5 py-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="maru-tabular font-mono text-[15px] font-bold tracking-wider">
                        {invite.code}
                      </span>
                      {isUsed ? (
                        <span className="rounded-[6px] bg-[#EFEAE0] px-2 py-0.5 text-[13px] font-medium text-[#625C53]">
                          사용됨 ({invite.usedBy?.nickname ?? "가입자"})
                        </span>
                      ) : isExpired ? (
                        <span className="rounded-[6px] bg-red-50 px-2 py-0.5 text-[13px] font-medium text-red-700">
                          만료됨
                        </span>
                      ) : (
                        <span className="rounded-[6px] bg-emerald-50 px-2 py-0.5 text-[13px] font-medium text-emerald-800">
                          사용 가능
                        </span>
                      )}
                    </div>
                    <p className="maru-tabular truncate text-[13px] text-[#625C53]">
                      {invite.note ? `${invite.note} · ` : ""}
                      만료 {new Date(invite.expiresAt).toLocaleDateString("ko-KR")}
                    </p>
                  </div>

                  {!isUsed && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isExpired && (
                        <button
                          type="button"
                          onClick={() => void handleCopyInvite(invite)}
                          className="maru-btn maru-btn-compact maru-btn-secondary"
                        >
                          {copiedId === invite.id ? (
                            <>
                              <Check className="h-4 w-4 text-emerald-700" />
                              <span>복사됨</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-4 w-4" />
                              <span>링크 복사</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteInvite(invite.id)}
                        className="maru-btn maru-btn-compact maru-btn-secondary px-3 text-[#625C53] hover:text-red-700"
                        aria-label="초대 삭제"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      <section className="maru-surface overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#B84A24]" />
            <h2 className="text-base font-bold tracking-tight">가족 구성원</h2>
          </div>
          <span className="maru-tabular text-sm font-semibold text-[#625C53]">
            {members.length}명
          </span>
        </div>

        <div className="maru-rows border-t border-[#191714]/12">
          {members.map((member) => {
            const isSelf = member.id === user.id;
            const isResetting = resetTargetId === member.id;

            return (
              <div key={member.id} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold">{member.nickname}</span>
                      <span className="text-sm text-[#625C53]">
                        ({member.name})
                      </span>
                      {member.role === "admin" && (
                        <span className="rounded-[6px] bg-[#F9EBE5] px-2 py-0.5 text-[13px] font-semibold text-[#843115]">
                          관리자
                        </span>
                      )}
                      {!member.isActive && (
                        <span className="rounded-[6px] bg-red-50 px-2 py-0.5 text-[13px] font-semibold text-red-700">
                          비활성
                        </span>
                      )}
                    </div>
                    <p className="maru-tabular mt-0.5 text-[13px] text-[#625C53]">
                      가입일 {new Date(member.createdAt).toLocaleDateString("ko-KR")}
                    </p>
                  </div>

                  {!isSelf && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setResetTargetId(isResetting ? null : member.id);
                          setResetPassword("");
                        }}
                        className="maru-btn maru-btn-compact maru-btn-secondary"
                      >
                        <KeyRound className="h-4 w-4" />
                        <span>비밀번호 초기화</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleActive(member)}
                        className={`maru-btn maru-btn-compact ${
                          member.isActive ? "maru-btn-danger" : "maru-btn-secondary"
                        }`}
                      >
                        {member.isActive ? (
                          <>
                            <UserX className="h-4 w-4" />
                            <span>비활성화</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-4 w-4" />
                            <span>활성화</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                {isResetting && (
                  <form
                    onSubmit={(e) => void handleResetPassword(e, member.id)}
                    className="flex gap-2 pt-1"
                  >
                    <input
                      type="text"
                      required
                      minLength={4}
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="새 임시 비밀번호 · PIN (4자 이상)"
                      className="maru-field min-h-11 flex-1"
                    />
                    <button
                      type="submit"
                      className="maru-btn maru-btn-compact maru-btn-primary shrink-0"
                    >
                      적용하기
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {systemStatus && (
        <section className="maru-surface overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-4">
            <HardDrive className="h-5 w-5 text-[#B84A24]" />
            <h2 className="text-base font-bold tracking-tight">
              서버 및 백업 상태
            </h2>
          </div>

          <div className="maru-rows border-t border-[#191714]/12 text-sm">
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-[#625C53]">데이터베이스</span>
              <span className="font-semibold">
                {systemStatus.database === "connected" ? "정상 연결" : "연결 끊김"}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-[#625C53]">보관 미디어</span>
              <span className="maru-tabular font-semibold">
                {systemStatus.mediaFileCount}개 ·{" "}
                {formatBytes(systemStatus.mediaTotalBytes)}
              </span>
            </div>
            <div className="flex items-center justify-between px-5 py-3">
              <span className="text-[#625C53]">영상 변환(FFmpeg) / 푸시(VAPID)</span>
              <span className="font-semibold">
                {systemStatus.ffmpegAvailable ? "FFmpeg 활성" : "FFmpeg 미설치"} ·{" "}
                {systemStatus.vapidConfigured ? "푸시 활성" : "푸시 미설정"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-[#625C53]">최근 자동 백업</span>
              <span className="maru-tabular text-right font-semibold">
                {systemStatus.backup
                  ? `${systemStatus.backup.status === "ok" ? "성공" : "실패"} (${new Date(
                      systemStatus.backup.lastBackupAt
                    ).toLocaleString("ko-KR")})`
                  : "백업 기록 없음"}
              </span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
