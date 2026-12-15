import { Navigate, Route, Routes } from "react-router-dom";
import { CalendarHeart, MessageCircle } from "lucide-react";
import { AppShell } from "./components/AppShell.js";
import { AuthProvider, useAuth } from "./context/AuthContext.js";
import { AdminPage } from "./pages/AdminPage.js";
import { AlbumsPage } from "./pages/AlbumsPage.js";
import { FeedPage } from "./pages/FeedPage.js";
import { InviteRegisterPage } from "./pages/InviteRegisterPage.js";
import { LoginPage } from "./pages/LoginPage.js";
import { PlaceholderTabPage } from "./pages/PlaceholderTabPage.js";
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
    <AppShell>
      <Routes>
        <Route path="/feed" element={<FeedPage />} />
        <Route path="/albums" element={<AlbumsPage />} />
        <Route
          path="/calendar"
          element={
            <PlaceholderTabPage
              title="공유 캘린더"
              stage="4단계"
              description="가족 모임과 양력·음력 생일, 기념일을 함께 기록합니다."
              features={[
                "월간·주간 일정 조회 및 등록",
                "음력·윤달 생일 매년 자동 변환 및 D-Day 표시",
                "다가오는 기념일 D-3 · 당일 웹 푸시 알림",
              ]}
              icon={<CalendarHeart className="h-5 w-5" />}
            />
          }
        />
        <Route
          path="/chat"
          element={
            <PlaceholderTabPage
              title="가족 채팅"
              stage="5단계"
              description="전체 가족방과 여행·행사별 소그룹방에서 실시간으로 대화합니다."
              features={[
                "전체 가족방 자동 참여 및 소그룹방 개설",
                "안 읽은 메시지 배지 및 오프라인 웹 푸시 알림",
                "채팅에서 주고받은 사진·영상 피드/앨범 저장",
              ]}
              icon={<MessageCircle className="h-5 w-5" />}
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
