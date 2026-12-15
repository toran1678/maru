import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { LogOut, Shield, Type, UserCheck } from "lucide-react";
import type { AuthUser } from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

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

  if (!user) return null;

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
    <div className="space-y-4">
      <section className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-lg font-bold text-amber-800">
            {user.nickname.slice(0, 2)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold">{user.nickname}</h1>
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                {user.role === "admin" ? "가족 관리자" : "가족 구성원"}
              </span>
            </div>
            <p className="text-sm text-stone-600">{user.name}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-200 px-3.5 text-sm font-semibold text-stone-700 hover:bg-stone-50"
        >
          <LogOut className="h-4 w-4" />
          <span>로그아웃</span>
        </button>
      </section>

      {user.role === "admin" && (
        <Link
          to="/admin"
          className="flex min-h-14 items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-amber-950 transition hover:bg-amber-100"
        >
          <div className="flex items-center gap-3">
            <Shield className="h-5 w-5 text-amber-600" />
            <div>
              <p className="font-bold">가족 초대 및 관리자 메뉴</p>
              <p className="text-xs text-amber-800">
                초대 링크 발급, 구성원 활성화/비활성화, 비밀번호 초기화
              </p>
            </div>
          </div>
          <span className="text-sm font-bold text-amber-700">열기 →</span>
        </Link>
      )}

      <section className="flex items-center justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-3">
          <Type className="h-5 w-5 text-amber-600" />
          <div>
            <p className="font-semibold">큰 글씨 모드</p>
            <p className="text-xs text-stone-500">
              화면 전체 글씨와 버튼 크기를 키웁니다
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void toggleLargeTextMode()}
          className={`min-h-11 rounded-xl px-4 text-sm font-bold transition ${
            largeTextMode
              ? "bg-amber-500 text-white"
              : "bg-stone-100 text-stone-700"
          }`}
        >
          {largeTextMode ? "켜짐" : "꺼짐"}
        </button>
      </section>

      <form
        onSubmit={handleSaveProfile}
        className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <UserCheck className="h-5 w-5 text-amber-600" />
          <h2 className="text-base font-bold">기본 정보 수정</h2>
        </div>

        {profileMsg && (
          <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
            {profileMsg}
          </div>
        )}
        {profileErr && (
          <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
            {profileErr}
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-sm font-semibold text-stone-700">이름</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-semibold text-stone-700">
            닉네임 (로그인 ID)
          </span>
          <input
            type="text"
            required
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
          />
        </label>

        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-sm font-semibold text-stone-700">생일</span>
            <input
              type="date"
              value={birthday}
              onChange={(e) => setBirthday(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
            />
          </label>
          {birthday && (
            <label className="flex items-center gap-2 text-sm text-stone-700">
              <input
                type="checkbox"
                checked={birthdayIsLunar}
                onChange={(e) => setBirthdayIsLunar(e.target.checked)}
                className="h-5 w-5 accent-amber-500"
              />
              <span>음력 생일입니다</span>
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="min-h-12 w-full rounded-xl bg-stone-900 px-4 text-sm font-bold text-white transition hover:bg-stone-800 disabled:opacity-50"
        >
          {savingProfile ? "저장 중..." : "정보 저장"}
        </button>
      </form>

      <form
        onSubmit={handleChangePassword}
        className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
      >
        <h2 className="text-base font-bold">비밀번호 / PIN 변경</h2>

        {pwMsg && (
          <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
            {pwMsg}
          </div>
        )}
        {pwErr && (
          <div className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
            {pwErr}
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-sm font-semibold text-stone-700">현재 비밀번호</span>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-semibold text-stone-700">
            새 비밀번호 / PIN (4자 이상)
          </span>
          <input
            type="password"
            required
            minLength={4}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
          />
        </label>

        <button
          type="submit"
          disabled={savingPw}
          className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 transition hover:bg-stone-50 disabled:opacity-50"
        >
          {savingPw ? "변경 중..." : "비밀번호 변경"}
        </button>
      </form>
    </div>
  );
}

