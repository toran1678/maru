import type { ReactNode } from "react";
import { NavLink, Link } from "react-router-dom";
import {
  CalendarHeart,
  Home,
  Images,
  MessageCircle,
  Newspaper,
  Shield,
  Type,
  UserCircle2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.js";

const NAV_ITEMS = [
  { to: "/feed", label: "피드", icon: Newspaper },
  { to: "/albums", label: "앨범", icon: Images },
  { to: "/calendar", label: "캘린더", icon: CalendarHeart },
  { to: "/chat", label: "채팅", icon: MessageCircle },
  { to: "/profile", label: "내 정보", icon: UserCircle2 },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { user, largeTextMode, toggleLargeTextMode } = useAuth();

  return (
    <div className="min-h-dvh bg-[#faf8f5] text-stone-900">
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#faf8f5]/95 backdrop-blur">
        <div className="mx-auto flex h-15 max-w-lg items-center justify-between px-4">
          <Link to="/feed" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
              <Home className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight">마루</span>
              <span className="ml-1.5 text-xs font-medium text-stone-500">
                우리 가족
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleLargeTextMode()}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                largeTextMode
                  ? "border-amber-500 bg-amber-50 text-amber-800"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              }`}
              aria-pressed={largeTextMode}
            >
              <Type className="h-4 w-4" />
              <span>{largeTextMode ? "기본 글씨" : "큰 글씨"}</span>
            </button>

            {user?.role === "admin" && (
              <Link
                to="/admin"
                className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                <Shield className="h-4 w-4 text-amber-600" />
                <span>관리</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 pt-4 pb-24">{children}</main>

      <nav
        aria-label="주 메뉴"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex min-h-15 flex-col items-center justify-center gap-1 py-2 text-xs font-medium transition ${
                  isActive
                    ? "text-amber-600"
                    : "text-stone-500 hover:text-stone-800"
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

