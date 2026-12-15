import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, Home, Sparkles, Type } from "lucide-react";
import type { AuthUser, InviteValidationResponse } from "@maru/shared";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

export function InviteRegisterPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const { setAuthenticatedUser, largeTextMode, toggleLargeTextMode } = useAuth();

  const [checking, setChecking] = useState(true);
  const [inviteInfo, setInviteInfo] = useState<InviteValidationResponse | null>(null);

  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [password, setPassword] = useState("");
  const [birthday, setBirthday] = useState("");
  const [birthdayIsLunar, setBirthdayIsLunar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setChecking(true);
    apiFetch<InviteValidationResponse>(`/api/invites/${encodeURIComponent(code)}`)
      .then((res) => setInviteInfo(res))
      .catch(() => setInviteInfo({ valid: false, reason: "not_found" }))
      .finally(() => setChecking(false));
  }, [code]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          code,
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
        err instanceof ApiError ? err.message : "가입 처리 중 오류가 발생했습니다."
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
              <h1 className="text-2xl font-bold">마루 가족 초대</h1>
              <p className="text-sm text-stone-600">초대 코드: {code.toUpperCase()}</p>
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

        {checking ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-stone-600">
            초대 링크를 확인하고 있습니다...
          </div>
        ) : !inviteInfo?.valid ? (
          <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 text-center">
            <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
            <div className="space-y-1">
              <h2 className="text-lg font-bold">사용할 수 없는 초대 링크입니다</h2>
              <p className="text-sm text-stone-600">
                {inviteInfo?.reason === "used"
                  ? "이미 다른 가족이 사용한 1회용 초대 링크입니다."
                  : inviteInfo?.reason === "expired"
                    ? "유효 기간이 지난 초대 링크입니다. 가족 관리자에게 새 링크를 요청해 주세요."
                    : "초대 코드를 찾을 수 없습니다. 링크 주소를 다시 확인해 주세요."}
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-stone-900 px-4 font-semibold text-white"
            >
              이미 계정이 있다면 로그인하기
            </Link>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
          >
            <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 p-3.5 text-sm text-amber-900">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">
                  우리 가족 프라이빗 공간에 오신 것을 환영합니다!
                </p>
                {inviteInfo.note && (
                  <p className="mt-0.5 text-amber-800">초대 메모: {inviteInfo.note}</p>
                )}
              </div>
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
                placeholder="예: 김영희"
                className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-stone-700">
                가족 안에서 부를 닉네임 (로그인 ID)
              </span>
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="예: 엄마, 아빠, 막내"
                className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-stone-700">
                비밀번호 또는 간편 숫자 PIN (4자 이상)
              </span>
              <input
                type="password"
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="기억하기 쉬운 4자리 이상"
                className="min-h-12 w-full rounded-xl border border-stone-300 px-3.5 text-base focus:border-amber-500 focus:outline-none"
              />
            </label>

            <div className="space-y-2">
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-stone-700">
                  생일 (선택)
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
              {submitting ? "가입 중..." : "가입하고 입장하기"}
            </button>

            <p className="text-center text-sm text-stone-600">
              이미 계정이 있으신가요?{" "}
              <Link to="/login" className="font-semibold text-amber-700 underline">
                로그인하기
              </Link>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

