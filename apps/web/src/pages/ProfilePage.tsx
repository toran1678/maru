import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bell, LogOut, Shield, Type } from "lucide-react";
import type { AuthUser, PushPreferences, PushStatusResponse } from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";
import {
  getActivePushSubscription,
  isPushSupported,
  subscribeDeviceToPush,
  unsubscribeDeviceFromPush,
} from "../lib/push.js";

export function ProfilePage() {
  const { user, setAuthenticatedUser, largeTextMode, toggleLargeTextMode, logout } =
    useAuth();

  const [name, setName] = useState(user?.name ?? "");
  const [nickname, setNickname] = useState(user?.nickname ?? "");
  const [birthday, setBirthday] = useState(user?.birthday ?? "");
  const [birthdayIsLunar, setBirthdayIsLunar] = useState(
    user?.birthdayIsLunar ?? false
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const [pushStatus, setPushStatus] = useState<PushStatusResponse | null>(null);
  const [deviceSubscribed, setDeviceSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<PushStatusResponse>("/api/push/status")
      .then((res) => setPushStatus(res))
      .catch(() => {});

    getActivePushSubscription()
      .then((sub) => setDeviceSubscribed(Boolean(sub)))
      .catch(() => {});
  }, []);

  if (!user) return null;

  async function handleToggleDevicePush() {
    if (!pushStatus?.vapidPublicKey) return;
    setPushBusy(true);
    setPushMsg(null);
    try {
      if (deviceSubscribed) {
        await unsubscribeDeviceFromPush();
        setDeviceSubscribed(false);
        setPushMsg("이 기기의 웹 푸시 알림을 껐습니다.");
      } else {
        await subscribeDeviceToPush(pushStatus.vapidPublicKey);
        setDeviceSubscribed(true);
        setPushMsg("이 기기에서 가족 알림을 받도록 설정했습니다.");
      }
    } catch (err) {
      setPushMsg(
        err instanceof Error ? err.message : "알림 설정을 변경하지 못했습니다."
      );
    } finally {
      setPushBusy(false);
    }
  }

  async function handleTogglePushPref(key: keyof PushPreferences) {
    if (!user) return;
    const nextPrefs: PushPreferences = {
      ...user.pushPreferences,
      [key]: !user.pushPreferences[key],
    };
    setAuthenticatedUser({ ...user, pushPreferences: nextPrefs });
    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ pushPreferences: nextPrefs }),
      });
      setAuthenticatedUser(res.user);
    } catch {
      // Revert on failure
      setAuthenticatedUser(user);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          name,
          nickname,
          birthday: birthday || null,
          birthdayIsLunar,
        }),
      });
      setAuthenticatedUser(res.user);
      setProfileMsg("내 정보를 저장했습니다.");
    } catch (err) {
      setProfileErr(
        err instanceof ApiError ? err.message : "정보 수정에 실패했습니다."
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    setSavingPw(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      setAuthenticatedUser(res.user);
      setCurrentPassword("");
      setNewPassword("");
      setPwMsg("비밀번호가 변경되었습니다.");
    } catch (err) {
      setPwErr(
        err instanceof ApiError ? err.message : "비밀번호 변경에 실패했습니다."
      );
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="space-y-5" data-enter="">
      <section className="maru-surface flex items-center justify-between gap-3 p-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-[#F9EBE5] text-base font-bold text-[#843115]">
            {user.nickname.slice(0, 2)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-bold tracking-tight">
                {user.nickname}
              </h1>
              <span className="shrink-0 rounded-[6px] bg-[#EFEAE0] px-2 py-0.5 text-[13px] font-medium text-[#191714]">
                {user.role === "admin" ? "관리자" : "가족"}
              </span>
            </div>
            <p className="truncate text-sm text-[#625C53]">{user.name}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="maru-btn maru-btn-compact maru-btn-secondary shrink-0"
        >
          <LogOut className="h-4 w-4" />
          <span>로그아웃</span>
        </button>
      </section>

      {user.role === "admin" && (
        <Link
          to="/admin"
          className="maru-surface maru-card-link flex min-h-16 items-center justify-between gap-3 bg-[#F9EBE5]/60 px-5 py-4"
        >
          <div className="flex items-center gap-3">
            <Shield className="h-5 w-5 shrink-0 text-[#B84A24]" />
            <div>
              <p className="font-bold text-[#191714]">가족 초대 및 관리자 메뉴</p>
              <p className="text-[13px] text-[#625C53]">
                초대 링크 발급, 계정 활성화, 임시 비밀번호 설정
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-[#B84A24]" />
        </Link>
      )}

      <section className="maru-surface flex items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-3">
          <Type className="h-5 w-5 shrink-0 text-[#B84A24]" />
          <div>
            <p className="font-semibold">큰 글씨 모드</p>
            <p className="text-[13px] text-[#625C53]">
              글자와 버튼 크기를 한 단계 키웁니다
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void toggleLargeTextMode()}
          aria-pressed={largeTextMode}
          className={`maru-btn maru-btn-compact shrink-0 ${
            largeTextMode ? "maru-btn-primary" : "maru-btn-secondary"
          }`}
        >
          {largeTextMode ? "켜짐" : "꺼짐"}
        </button>
      </section>

      <section className="maru-surface overflow-hidden">
        <div className="flex items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-3">
            <Bell className="h-5 w-5 shrink-0 text-[#B84A24]" />
            <div>
              <p className="font-semibold">푸시 알림 받기</p>
              <p className="text-[13px] text-[#625C53]">
                {!isPushSupported()
                  ? "현재 브라우저에서 웹 푸시를 지원하지 않습니다"
                  : pushStatus && !pushStatus.configured
                    ? "서버에 VAPID 키가 아직 설정되지 않았습니다"
                    : deviceSubscribed
                      ? "이 기기에서 알림을 받고 있습니다"
                      : "새 소식·댓글·기념일 알림을 받아보세요"}
              </p>
            </div>
          </div>
          {isPushSupported() && pushStatus?.configured && (
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleToggleDevicePush()}
              className={`maru-btn maru-btn-compact shrink-0 ${
                deviceSubscribed ? "maru-btn-primary" : "maru-btn-secondary"
              }`}
            >
              {pushBusy ? "처리 중" : deviceSubscribed ? "알림 켜짐" : "알림 켜기"}
            </button>
          )}
        </div>

        {pushMsg && (
          <div className="border-t border-[#191714]/10 bg-[#F9EBE5]/60 px-5 py-2.5 text-sm font-medium text-[#843115]">
            {pushMsg}
          </div>
        )}

        <div className="maru-rows border-t border-[#191714]/12">
          {(
            [
              ["posts", "새 게시글 알림"],
              ["comments", "내 글 댓글 · 공감 알림"],
              ["events", "기념일 · 생일 (D-3 / 당일)"],
              ["chat", "가족 채팅 메시지 알림"],
            ] as Array<[keyof PushPreferences, string]>
          ).map(([key, label]) => {
            const enabled = user.pushPreferences[key];
            return (
              <div
                key={key}
                className="flex items-center justify-between px-5 py-3.5"
              >
                <span className="text-[15px]">{label}</span>
                <button
                  type="button"
                  onClick={() => void handleTogglePushPref(key)}
                  aria-pressed={enabled}
                  className={`maru-btn maru-btn-compact min-h-10 ${
                    enabled ? "maru-btn-primary" : "maru-btn-secondary"
                  }`}
                >
                  {enabled ? "받음" : "끔"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <form onSubmit={handleSaveProfile} className="maru-surface space-y-4 p-5">
        <h2 className="text-base font-bold tracking-tight">기본 정보 수정</h2>

        {profileMsg && (
          <div className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-900">
            {profileMsg}
          </div>
        )}
        {profileErr && (
          <div className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
            {profileErr}
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">이름</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="maru-field"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">닉네임 (로그인 ID)</span>
          <input
            type="text"
            required
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            className="maru-field"
          />
        </label>

        <div className="space-y-2.5">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">생일</span>
            <input
              type="date"
              value={birthday}
              onChange={(e) => setBirthday(e.target.value)}
              className="maru-field maru-tabular"
            />
          </label>
          {birthday && (
            <label className="flex min-h-11 items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={birthdayIsLunar}
                onChange={(e) => setBirthdayIsLunar(e.target.checked)}
                className="h-5 w-5 accent-[#B84A24]"
              />
              <span>음력 생일입니다</span>
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="maru-btn maru-btn-primary w-full"
        >
          {savingProfile ? "저장하는 중..." : "내 정보 저장하기"}
        </button>
      </form>

      <form onSubmit={handleChangePassword} className="maru-surface space-y-4 p-5">
        <h2 className="text-base font-bold tracking-tight">비밀번호 · PIN 변경</h2>

        {pwMsg && (
          <div className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-900">
            {pwMsg}
          </div>
        )}
        {pwErr && (
          <div className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
            {pwErr}
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">현재 비밀번호</span>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="maru-field"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">새 비밀번호 · PIN (4자 이상)</span>
          <input
            type="password"
            required
            minLength={4}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="maru-field"
          />
        </label>

        <button
          type="submit"
          disabled={savingPw}
          className="maru-btn maru-btn-secondary w-full"
        >
          {savingPw ? "변경하는 중..." : "비밀번호 변경하기"}
        </button>
      </form>
    </div>
  );
}
