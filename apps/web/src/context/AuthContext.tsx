import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { AuthStatusResponse, AuthUser } from "@maru/shared";
import { apiFetch } from "../lib/api.js";

interface AuthContextValue {
  user: AuthUser | null;
  needsSetup: boolean;
  loading: boolean;
  authError: string | null;
  largeTextMode: boolean;
  toggleLargeTextMode: () => Promise<void>;
  setAuthenticatedUser: (user: AuthUser) => void;
  reloadAuth: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const LARGE_TEXT_STORAGE_KEY = "maru_large_text";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [largeTextLocal, setLargeTextLocal] = useState<boolean>(() => {
    return localStorage.getItem(LARGE_TEXT_STORAGE_KEY) === "true";
  });

  const largeTextMode = user ? user.largeTextMode : largeTextLocal;

  useEffect(() => {
    document.documentElement.dataset.largeText = largeTextMode ? "true" : "false";
  }, [largeTextMode]);

  const reloadAuth = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const status = await apiFetch<AuthStatusResponse>("/api/auth/status");
      setNeedsSetup(status.needsSetup);

      if (status.needsSetup) {
        setUser(null);
        return;
      }

      try {
        const me = await apiFetch<{ user: AuthUser }>("/api/auth/me");
        setUser(me.user);
        localStorage.setItem(
          LARGE_TEXT_STORAGE_KEY,
          me.user.largeTextMode ? "true" : "false"
        );
      } catch {
        setUser(null);
      }
    } catch (err) {
      setUser(null);
      setAuthError(
        err instanceof Error
          ? err.message
          : "서버와 연결할 수 없습니다. API 서버 실행 상태를 확인해 주세요."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadAuth();
  }, [reloadAuth]);

  const setAuthenticatedUser = useCallback((nextUser: AuthUser) => {
    setUser(nextUser);
    setNeedsSetup(false);
    localStorage.setItem(
      LARGE_TEXT_STORAGE_KEY,
      nextUser.largeTextMode ? "true" : "false"
    );
  }, []);

  const toggleLargeTextMode = useCallback(async () => {
    const next = !largeTextMode;
    localStorage.setItem(LARGE_TEXT_STORAGE_KEY, next ? "true" : "false");
    setLargeTextLocal(next);

    if (user) {
      setUser({ ...user, largeTextMode: next });
      try {
        const updated = await apiFetch<{ user: AuthUser }>("/api/auth/me", {
          method: "PATCH",
          body: JSON.stringify({ largeTextMode: next }),
        });
        setUser(updated.user);
      } catch {
        // Optimistic toggle remains locally even if request temporarily fails
      }
    }
  }, [largeTextMode, user]);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        needsSetup,
        loading,
        authError,
        largeTextMode,
        toggleLargeTextMode,
        setAuthenticatedUser,
        reloadAuth,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

