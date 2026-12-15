import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { AuthUser, InviteValidationResponse } from "@maru/shared";
import { AuthLayout } from "../components/AuthLayout.js";
import { useAuth } from "../context/AuthContext.js";
import { ApiError, apiFetch } from "../lib/api.js";

export function InviteRegisterPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const { setAuthenticatedUser } = useAuth();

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
    <AuthLayout
      title="초대장으로 들어오기"
      subtitle={`초대 코드 ${code.toUpperCase()} 확인 후 이름과 비밀번호를 정하면 바로 이용할 수 있습니다.`}
    >
      {checking ? (
        <div className="maru-surface p-6 text-center text-[15px] text-[#625C53]">
          초대 링크를 확인하고 있습니다...
        </div>
      ) : !inviteInfo?.valid ? (
        <div className="maru-surface space-y-4 p-5">
          <div className="space-y-1">
            <h2 className="text-lg font-bold">사용할 수 없는 초대 링크입니다</h2>
            <p className="text-[15px] text-[#625C53]">
              {inviteInfo?.reason === "used"
                ? "이미 다른 가족이 사용한 1회용 초대 링크입니다."
                : inviteInfo?.reason === "expired"
                  ? "유효 기간이 지난 초대 링크입니다. 가족 관리자에게 새 링크를 요청해 주세요."
                  : "초대 코드를 찾을 수 없습니다. 링크 주소를 다시 확인해 주세요."}
            </p>
          </div>
          <Link to="/login" className="maru-btn maru-btn-primary w-full">
            로그인 화면으로 이동
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="maru-surface space-y-5 p-5">
          {inviteInfo.note && (
            <div className="maru-surface-alt px-3.5 py-2.5 text-sm font-medium text-[#191714]">
              초대 메모: {inviteInfo.note}
            </div>
          )}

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
              placeholder="예: 김영희"
              className="maru-field"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">
              가족 안에서 부를 닉네임 (로그인 ID)
            </span>
            <input
              type="text"
              required
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="예: 엄마, 아빠, 막내"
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
              placeholder="기억하기 쉬운 4자리 이상"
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
            disabled={submitting}
            className="maru-btn maru-btn-primary w-full"
          >
            {submitting ? "가입 처리 중..." : "가입하고 입장하기"}
          </button>

          <p className="text-center text-sm text-[#625C53]">
            이미 계정이 있다면{" "}
            <Link to="/login" className="font-semibold text-[#B84A24] underline">
              로그인하기
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
