import type { ReactNode } from "react";
import { Type } from "lucide-react";
import { useAuth } from "../context/AuthContext.js";
import { MaruLogo } from "./MaruLogo.js";

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { largeTextMode, toggleLargeTextMode } = useAuth();

  return (
    <div className="min-h-dvh bg-[#F6F3EC] text-[#191714]">
      <a
        href="#auth-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-4 focus:z-50 focus:rounded-[10px] focus:bg-[#B84A24] focus:px-3.5 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        본문으로 바로가기
      </a>

      <header className="border-b border-[#191714]/12 bg-[#F6F3EC]">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <MaruLogo size={32} />
            <span className="text-[19px] font-bold tracking-tight">마루</span>
          </div>

          <button
            type="button"
            onClick={() => void toggleLargeTextMode()}
            aria-pressed={largeTextMode}
            className={`maru-btn maru-btn-compact ${
              largeTextMode
                ? "border-[#B84A24] bg-[#F9EBE5] text-[#843115]"
                : "maru-btn-secondary"
            }`}
          >
            <Type className="h-4 w-4" />
            <span>{largeTextMode ? "기본 글씨" : "큰 글씨"}</span>
          </button>
        </div>
      </header>

      <main id="auth-main" className="mx-auto max-w-md px-5 pt-8 pb-14" data-enter="">
        <div className="mb-6 space-y-1.5">
          <h1 className="text-[1.625rem] leading-tight font-bold tracking-[-0.02em]">
            {title}
          </h1>
          <p className="text-[15px] leading-relaxed text-[#625C53]">{subtitle}</p>
        </div>

        {children}

        <footer className="mt-8 border-t border-[#191714]/12 pt-4 text-[13px] text-[#625C53]">
          외부 검색엔진 비공개 · 가족 초대 전용 공간
        </footer>
      </main>
    </div>
  );
}

