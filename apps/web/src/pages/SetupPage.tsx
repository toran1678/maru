import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { AuthUser } from "@maru/shared";
import { AuthLayout } from "../components/AuthLayout.js";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

export function SetupPage() {
  const navigate = useNavigate();
  const { setAuthenticatedUser } = useAuth();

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
    <AuthLayout
      title="우리 가족 공간 시작하기"
      subtitle="첫 관리자 계정을 만듭니다. 이후 가족 구성원은 이 계정에서 발급한 초대 링크로만 들어올 수 있습니다."
    >
      <form onSubmit={handleSubmit} className="maru-surface space-y-5 p-5">
        {error && (
          <div
            role="alert"
            className="rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-800"
          >
            {error}
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">이름</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: 홍길동"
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
            placeholder="예: 큰아들 또는 gil"
            className="maru-field"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold">
            비밀번호 또는 간편 PIN (4자 이상)
          </span>
          <input
            type="password"
            required
            minLength={4}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="4자 이상 입력"
            className="maru-field"
          />
        </label>

        <div className="space-y-2.5">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">생일 (선택)</span>
            <input
              type="date"
              value={birthday}
              onChange={(e) => setBirthday(e.target.value)}
              className="maru-field maru-tabular"
            />
          </label>
          {birthday && (
            <label className="flex min-h-11 items-center gap-2.5 text-sm text-[#191714]">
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
          disabled={submitting}
          className="maru-btn maru-btn-primary w-full"
        >
          {submitting ? "생성하는 중..." : "관리자 계정 만들기"}
        </button>
      </form>
    </AuthLayout>
  );
}
