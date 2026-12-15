import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Home, KeyRound, Type } from "lucide-react";
import type { AuthUser } from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

export function LoginPage() {
  const navigate = useNavigate();
  const { setAuthenticatedUser, largeTextMode, toggleLargeTextMode } = useAuth();

  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCodeBox, setShowCodeBox] = useState(false);
  const [inviteCode, setInviteCode] = useState("");

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ nickname, password }),
      });
      setAuthenticatedUser(res.user);
      navigate("/feed", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "로그인에 실패했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleGoInvite(e: FormEvent) {
    e.preventDefault();
    const trimmed = inviteCode.trim().toUpperCase();
    if (!trimmed) return;
    navigate(`/invite/${encodeURIComponent(trimmed)}`);
  }

  return (
    <div className="min-h-dvh bg-[#faf8f5] px-4 py-10 text-stone-900">
      <div className="mx-auto max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-sm">
              <Home className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">마루 (Maru)</h1>
              <p className="text-sm text-stone-600">우리 가족만의 프라이빗 공간</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void toggleLargeTextMode()}
            className={`inline-flex min-h-10 items-center gap-1 rounded-xl border px-3 text-xs font-semibold ${
              largeTextMode
                ? "border-amber-500 bg-amber-50 text-amber-800"
                : "border-stone-200 bg-white text-stone-700"
            }`}
          >
            <Type className="h-4 w-4" />
            <span>{largeTextMode ? "기본 글씨" : "큰 글씨"}</span>
          </button>
        </div>

        <form
          onSubmit={handleLogin}
          className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <h2 className="text-lg font-bold">가족 로그인</h2>

          {error && (
            <div className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-stone-700">닉네임</span>
            <input
              type="text"
              required
              autoComplete="username"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="가입할 때 정한 닉네임"
              className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-stone-700">
              비밀번호 또는 간편 PIN
            </span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호 또는 PIN 입력"
              className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
            />
          </label>

          <p className="text-xs text-stone-500">
            한 번 로그인하면 90일 동안 자동 로그인이 유지됩니다. 비밀번호를 잊으셨다면
            가족 관리자에게 초기화를 요청해 주세요.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-13 w-full rounded-xl bg-amber-500 px-4 text-base font-bold text-white shadow-xs transition hover:bg-amber-600 disabled:opacity-50"
          >
            {submitting ? "로그인 중..." : "로그인"}
          </button>
        </form>

        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          {!showCodeBox ? (
            <button
              type="button"
              onClick={() => setShowCodeBox(true)}
              className="flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold text-stone-700 hover:text-amber-700"
            >
              <KeyRound className="h-4 w-4" />
              <span>초대 코드가 있으신가요? 직접 입력해 가입하기</span>
            </button>
          ) : (
            <form onSubmit={handleGoInvite} className="flex gap-2">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="초대 코드 8자리"
                className="min-h-11 flex-1 rounded-xl border border-stone-300 px-3 text-base uppercase focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-11 rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white"
              >
                이동
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

