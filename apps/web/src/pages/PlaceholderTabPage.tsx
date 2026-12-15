import type { ReactNode } from "react";
import { useAuth } from "../context/AuthContext.js";

export function PlaceholderTabPage({
  title,
  stage,
  description,
  icon,
}: {
  title: string;
  stage: string;
  description: string;
  icon: ReactNode;
}) {
  const { user } = useAuth();

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-xs">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
          {icon}
        </div>
        <span className="inline-block rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
          {stage} 구현 예정
        </span>
        <h1 className="mt-2 text-xl font-bold">{title}</h1>
        <p className="mt-1.5 text-sm text-stone-600">{description}</p>
      </section>

      {user && (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-700">
          <p className="font-semibold">
            안녕하세요, {user.nickname}님! 로그인 세션이 정상적으로 유지되고 있습니다.
          </p>
          {user.role === "admin" && (
            <p className="mt-1 text-xs text-stone-500">
              상단의 <strong>관리</strong> 버튼에서 가족 초대 링크를 만들어 공유할 수 있습니다.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

