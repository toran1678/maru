import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound } from "lucide-react";
import type { AuthUser } from "@maru/shared";
import { AuthLayout } from "../components/AuthLayout.js";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

export function LoginPage() {
  const navigate = useNavigate();
  const { setAuthenticatedUser } = useAuth();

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
    <AuthLayout
      title="가족 로그인"
      subtitle="한 번 로그인하면 90일 동안 자동 로그인이 유지됩니다."
    >
      <div className="space-y-4">
        <form onSubmit={handleLogin} className="maru-surface space-y-5 p-5">
          {error && (
            <div
              role="alert"
              className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-800"
            >
              {error}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">닉네임</span>
            <input
              type="text"
              required
              autoComplete="username"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="가입할 때 정한 닉네임"
              className="maru-field"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">비밀번호 또는 간편 PIN</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호 또는 PIN 입력"
              className="maru-field"
            />
          </label>

          <p className="text-[13px] text-[#625C53]">
            비밀번호를 잊으셨다면 가족 관리자에게 임시 비밀번호 초기화를 요청하세요.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="maru-btn maru-btn-primary w-full"
          >
            {submitting ? "로그인하는 중..." : "마루에 로그인하기"}
          </button>
        </form>

        <div className="maru-surface p-4">
          {!showCodeBox ? (
            <button
              type="button"
              onClick={() => setShowCodeBox(true)}
              className="maru-btn maru-btn-secondary w-full"
            >
              <KeyRound className="h-4 w-4 text-[#B84A24]" />
              <span>초대 코드 입력해 가입하기</span>
            </button>
          ) : (
            <form onSubmit={handleGoInvite} className="flex gap-2">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="초대 코드 8자리"
                className="maru-field maru-tabular flex-1 uppercase"
              />
              <button
                type="submit"
                className="maru-btn maru-btn-primary shrink-0"
              >
                열기
              </button>
            </form>
          )}
        </div>
      </div>
    </AuthLayout>
  );
}
