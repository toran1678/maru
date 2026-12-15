import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  CalendarHeart,
  Images,
  MessageCircle,
  Newspaper,
  Shield,
  Type,
  UserCircle2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.js";
import { useChat } from "../context/ChatContext.js";
import { MaruLogo } from "./MaruLogo.js";

const NAV_ITEMS = [
  { to: "/feed", label: "피드", icon: Newspaper },
  { to: "/albums", label: "앨범", icon: Images },
  { to: "/calendar", label: "캘린더", icon: CalendarHeart },
  { to: "/chat", label: "채팅", icon: MessageCircle },
  { to: "/profile", label: "내 정보", icon: UserCircle2 },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user, largeTextMode, toggleLargeTextMode } = useAuth();
  const { totalUnread } = useChat();

  return (
    <div className="min-h-dvh bg-[#F6F3EC] text-[#191714]">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-4 focus:z-50 focus:rounded-[10px] focus:bg-[#B84A24] focus:px-3.5 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        본문으로 바로가기
      </a>

      <header className="sticky top-0 z-30 border-b border-[#191714]/12 bg-[#F6F3EC]">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-5">
          <Link
            to="/feed"
            className="flex min-h-11 items-center gap-2.5 pr-2"
          >
            <MaruLogo size={32} />
            <span className="text-[19px] font-bold tracking-tight">마루</span>
          </Link>

          <div className="flex items-center gap-2">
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

            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="maru-btn maru-btn-compact maru-btn-secondary"
              >
                <Shield className="h-4 w-4 text-[#B84A24]" />
                <span>관리</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="app-main" className="mx-auto max-w-lg px-5 pt-5 pb-28">
        {children}
      </main>

      <nav
        aria-label="주 메뉴"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#191714]/12 bg-white pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `relative flex min-h-16 flex-col items-center justify-center gap-1 py-2 text-[13px] font-medium transition-colors ${
                  isActive
                    ? "font-semibold text-[#B84A24]"
                    : "text-[#625C53] hover:text-[#191714]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 h-[2px] w-8 bg-[#B84A24]"
                    />
                  )}
                  <div className="relative">
                    <Icon className="h-5 w-5" />
                    {to === "/chat" && totalUnread > 0 && (
                      <span className="maru-tabular absolute -top-1.5 -right-3 flex min-w-4.5 items-center justify-center rounded-full bg-[#B84A24] px-1 text-[10px] leading-4 font-bold text-white">
                        {totalUnread > 99 ? "99+" : totalUnread}
                      </span>
                    )}
                  </div>
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
