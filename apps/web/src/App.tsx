import { useEffect, useState } from "react";
import { Home, ShieldCheck, Database, CalendarHeart, MessageCircle } from "lucide-react";
import type { HealthResponse } from "@maru/shared";

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then(async (res) => {
        const data = (await res.json()) as HealthResponse;
        setHealth(data);
      })
      .catch(() => {
        setError("API 서버에 아직 연결되지 않았습니다.");
      });
  }, []);

  return (
    <div className="min-h-dvh bg-[#faf8f5] text-stone-900">
      <main className="mx-auto flex max-w-md flex-col gap-5 px-5 py-10">
        <header className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-sm">
            <Home className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">마루 (Maru)</h1>
            <p className="text-sm text-stone-600">
              우리 가족만을 위한 프라이빗 추억 아카이브
            </p>
          </div>
        </header>

        <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <h2 className="mb-3 text-base font-semibold text-stone-800">
            시스템 연결 상태
          </h2>
          {health ? (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-stone-600">API 서버</span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-medium text-emerald-800">
                  {health.status}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-stone-600">PostgreSQL</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-medium ${
                    health.database === "connected"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {health.database}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-sm text-stone-500">
              {error ?? "서버 상태를 확인하는 중..."}
            </p>
          )}
        </section>

        <section className="grid grid-cols-1 gap-3 text-sm">
          <div className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">1단계 기반 구축 완료</p>
              <p className="text-stone-600">
                초대 코드 기반 회원가입 및 장기 로그인 세션 구현 대기
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white p-4">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">원본 사진·영상 아카이브</p>
              <p className="text-stone-600">
                청크 업로드 및 sharp / FFmpeg 비동기 파이프라인 연결 예정
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white p-4">
            <CalendarHeart className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">공유 캘린더 · 양/음력 기념일 · 채팅</p>
              <p className="text-stone-600">
                피드/캘린더/PWA 푸시 구현 후 실시간 가족 채팅 연동
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white p-4">
            <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">부모님 맞춤 큰 글씨 UI</p>
              <p className="text-stone-600">
                모바일 홈 화면 추가(PWA) 및 확대 글씨 모드 지원 예정
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

