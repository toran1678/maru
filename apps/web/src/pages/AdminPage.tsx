import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import type { AdminUserItem, InviteListItem } from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

export function AdminPage() {
  const { user } = useAuth();

  const [invites, setInvites] = useState<InviteListItem[]>([]);
  const [members, setMembers] = useState<AdminUserItem[]>([]);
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
      const [invRes, userRes] = await Promise.all([
        apiFetch<{ invites: InviteListItem[] }>("/api/admin/invites"),
        apiFetch<{ users: AdminUserItem[] }>("/api/admin/users"),
      ]);
      setInvites(invRes.invites);
      setMembers(userRes.users);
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
      setActionMessage("새 초대 링크를 발급했습니다.");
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
      setActionMessage("임시 비밀번호를 설정했습니다. 기존 로그인 세션은 해제됩니다.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "비밀번호 초기화에 실패했습니다."
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2.5">
        <Shield className="h-6 w-6 text-amber-600" />
        <div>
          <h1 className="text-xl font-bold">가족 관리자</h1>
          <p className="text-xs text-stone-600">
            초대 링크 발급 및 가족 구성원 계정 관리
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      )}
      {actionMessage && (
        <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {actionMessage}
        </div>
      )}

      <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Link2 className="h-5 w-5 text-amber-600" />
          <h2 className="text-base font-bold">1회용 가족 초대 링크 발급</h2>
        </div>

        <form onSubmit={handleCreateInvite} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="메모 (예: 엄마, 큰이모)"
              className="min-h-12 rounded-xl border border-stone-300 px-3.5 text-sm focus:border-amber-500 focus:outline-none sm:col-span-2"
            />
            <select
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(Number(e.target.value))}
              className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-sm focus:border-amber-500 focus:outline-none"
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
            className="min-h-12 w-full rounded-xl bg-amber-500 px-4 text-sm font-bold text-white transition hover:bg-amber-600 disabled:opacity-50"
          >
            {creatingInvite ? "발급 중..." : "새 초대 링크 만들기"}
          </button>
        </form>

        <div className="space-y-2.5 pt-1">
          {loading ? (
            <p className="text-sm text-stone-500">불러오는 중...</p>
          ) : invites.length === 0 ? (
            <p className="text-sm text-stone-500">아직 발급한 초대 링크가 없습니다.</p>
          ) : (
            invites.map((invite) => {
              const isUsed = invite.usedAt !== null;
              const isExpired =
                !isUsed && new Date(invite.expiresAt).getTime() <= Date.now();

              return (
                <div
                  key={invite.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold tracking-wider">
                        {invite.code}
                      </span>
                      {isUsed ? (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-700">
                          사용됨 ({invite.usedBy?.nickname ?? "가입자"})
                        </span>
                      ) : isExpired ? (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                          만료됨
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          사용 가능
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-stone-600">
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
                          className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                        >
                          {copiedId === invite.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              <span>복사됨</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>링크 복사</span>
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteInvite(invite.id)}
                        className="inline-flex min-h-10 items-center justify-center rounded-lg border border-stone-300 bg-white px-2.5 text-stone-500 hover:text-red-600"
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

      <section className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-amber-600" />
          <h2 className="text-base font-bold">
            가족 구성원 ({members.length}명)
          </h2>
        </div>

        <div className="space-y-3">
          {members.map((member) => {
            const isSelf = member.id === user.id;
            const isResetting = resetTargetId === member.id;

            return (
              <div
                key={member.id}
                className="space-y-3 rounded-xl border border-stone-200 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{member.nickname}</span>
                      <span className="text-sm text-stone-600">({member.name})</span>
                      {member.role === "admin" && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          관리자
                        </span>
                      )}
                      {!member.isActive && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                          비활성
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500">
                      가입일 {new Date(member.createdAt).toLocaleDateString("ko-KR")}
                    </p>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setResetTargetId(isResetting ? null : member.id);
                          setResetPassword("");
                        }}
                        className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>비밀번호 초기화</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleActive(member)}
                        className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                          member.isActive
                            ? "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                            : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        }`}
                      >
                        {member.isActive ? (
                          <>
                            <UserX className="h-3.5 w-3.5" />
                            <span>비활성화</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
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
                    className="flex gap-2 border-t border-stone-100 pt-3"
                  >
                    <input
                      type="text"
                      required
                      minLength={4}
                      value={resetPassword}
                      onChange={(e) => setResetPassword(e.target.value)}
                      placeholder="새 임시 비밀번호 / PIN (4자 이상)"
                      className="min-h-10 flex-1 rounded-lg border border-stone-300 px-3 text-sm focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-10 rounded-lg bg-stone-900 px-3 text-xs font-bold text-white"
                    >
                      적용
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

