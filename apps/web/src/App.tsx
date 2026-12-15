import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell.js";
import { AuthProvider, useAuth } from "./context/AuthContext.js";
import { ChatProvider } from "./context/ChatContext.js";
import { AdminPage } from "./pages/AdminPage.js";
import { AlbumsPage } from "./pages/AlbumsPage.js";
import { CalendarPage } from "./pages/CalendarPage.js";
import { ChatPage } from "./pages/ChatPage.js";
import { FeedPage } from "./pages/FeedPage.js";
import { InviteRegisterPage } from "./pages/InviteRegisterPage.js";
import { LoginPage } from "./pages/LoginPage.js";
import { ProfilePage } from "./pages/ProfilePage.js";
import { SetupPage } from "./pages/SetupPage.js";

function AppRoutes() {
  const { user, needsSetup, loading, authError, reloadAuth } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F3EC] text-[15px] text-[#625C53]">
        마루 공간을 불러오는 중...
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F6F3EC] px-5 text-[#191714]">
        <div className="maru-surface w-full max-w-sm space-y-4 p-6 text-center">
          <h1 className="text-lg font-bold">서버 연결 확인 필요</h1>
          <p className="text-[15px] text-[#625C53]">{authError}</p>
          <button
            type="button"
            onClick={() => void reloadAuth()}
            className="maru-btn maru-btn-primary w-full"
          >
            다시 연결하기
          </button>
        </div>
      </div>
    );
  }

  if (needsSetup) {
    return (
      <Routes>
        <Route path="/setup" element={<SetupPage />} />
        <Route path="*" element={<Navigate to="/setup" replace />} />
      </Routes>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/invite/:code" element={<InviteRegisterPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <ChatProvider>
      <AppShell>
        <Routes>
          <Route path="/feed" element={<FeedPage />} />
          <Route path="/albums" element={<AlbumsPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/feed" replace />} />
        </Routes>
      </AppShell>
    </ChatProvider>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
