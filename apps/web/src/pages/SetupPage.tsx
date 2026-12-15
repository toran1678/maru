import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Home, ShieldCheck, Type } from "lucide-react";
import type { AuthUser } from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

export function SetupPage() {
  const navigate = useNavigate();
  const { setAuthenticatedUser, largeTextMode, toggleLargeTextMode } = useAuth();

  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [birthday, setBirthday] = useState("");
  const [birthdayIsLunar, setBirthdayIsLunar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/setup", {
        method: "POST",
        body: JSON.stringify({
          name,
          nickname,
          password,
          birthday: birthday || null,
          birthdayIsLunar,
        }),
      });
      setAuthenticatedUser(res.user);
      navigate("/feed", { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "초기 설정 중 오류가 발생했습니다."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#faf8f5] px-4 py-8 text-stone-900">
      <div className="mx-auto max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-sm">
              <Home className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">마루 시작하기</h1>
              <p className="text-sm text-stone-600">첫 가족 관리자 계정을 만듭니다</p>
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
            <span>{largeTextMode ? "기본" : "큰 글씨"}</span>
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
        >
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <p>
              이 계정은 가족 초대 링크 발급, 계정 관리, 공지 고정을 담당하는 최초
              관리자가 됩니다.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-stone-700">이름</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 홍길동"
              className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-stone-700">
              닉네임 (로그인 시 사용)
            </span>
            <input
              type="text"
              required
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="예: 큰아들 또는 gil"
              className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-stone-700">
              비밀번호 또는 간편 PIN (4자 이상)
            </span>
            <input
              type="password"
              required
              minLength={4}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="4자 이상 입력"
              className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
            />
          </label>

          <div className="space-y-2">
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-stone-700">
                생일 (선택 — 가족 캘린더 표시용)
              </span>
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
                  className="h-5 w-5 rounded border-stone-300 accent-amber-500"
                />
                <span>음력 생일입니다</span>
              </label>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-13 w-full rounded-xl bg-amber-500 px-4 text-base font-bold text-white shadow-xs transition hover:bg-amber-600 disabled:opacity-50"
          >
            {submitting ? "생성 중..." : "가족 공간 시작하기"}
          </button>
        </form>
      </div>
    </div>
  );
}

