import { Navigate, Route, Routes } from "react-router-dom";
import { CalendarHeart, Images, MessageCircle, Newspaper } from "lucide-react";
import { AppShell } from "./components/AppShell.js";
import { AuthProvider, useAuth } from "./context/AuthContext.js";
import { AdminPage } from "./pages/AdminPage.js";
import { InviteRegisterPage } from "./pages/InviteRegisterPage.js";
import { LoginPage } from "./pages/LoginPage.js";
import { PlaceholderTabPage } from "./pages/PlaceholderTabPage.js";
import { ProfilePage } from "./pages/ProfilePage.js";
import { SetupPage } from "./pages/SetupPage.js";

function AppRoutes() {
  const { user, needsSetup, loading, authError, reloadAuth } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#faf8f5] text-stone-600">
        마루 공간을 불러오는 중...
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#faf8f5] px-4 text-stone-900">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-xs">
          <h1 className="text-lg font-bold">서버 연결 확인 필요</h1>
          <p className="text-sm text-stone-600">{authError}</p>
          <button
            type="button"
            onClick={() => void reloadAuth()}
            className="min-h-12 w-full rounded-xl bg-amber-500 px-4 text-sm font-bold text-white"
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
    <AppShell>
      <Routes>
        <Route
          path="/feed"
          element={
            <PlaceholderTabPage
              title="가족 피드"
              stage="3단계"
              description="우리 가족의 일상 글, 다중 사진·영상 업로드, 댓글과 이모지 반응이 이곳에 표시됩니다."
              icon={<Newspaper className="h-6 w-6" />}
            />
          }
        />
        <Route
          path="/albums"
          element={
            <PlaceholderTabPage
              title="추억 앨범"
              stage="3단계"
              description="월별·연도별 사진과 영상을 모아보고 원본 화질로 저장할 수 있습니다."
              icon={<Images className="h-6 w-6" />}
            />
          }
        />
        <Route
          path="/calendar"
          element={
            <PlaceholderTabPage
              title="공유 캘린더 & 기념일"
              stage="4단계"
              description="가족 모임 일정과 양력·음력 생일, 기념일 D-Day 알림이 이곳에 연결됩니다."
              icon={<CalendarHeart className="h-6 w-6" />}
            />
          }
        />
        <Route
          path="/chat"
          element={
            <PlaceholderTabPage
              title="가족 채팅"
              stage="5단계"
              description="전체 가족방과 소그룹방에서 실시간 대화 및 사진 공유를 할 수 있습니다."
              icon={<MessageCircle className="h-6 w-6" />}
            />
          }
        />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/feed" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
