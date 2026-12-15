# Maru (마루) 작업 현황 (`TASKS.md`)

> 진행 순서는 확정된 계획에 따라 **1단계(기반) → 2단계(인증/관리자) → 3단계(피드/미디어) → 4단계(캘린더/PWA/푸시) → 5단계(실시간 채팅) → 6단계(홈서버 배포/백업)** 로 순차 진행합니다.

---

## 1단계: 프로젝트 기반 & DB 스키마 ✅ 완료

- [x] 모노레포 워크스페이스 구성 (`pnpm-workspace.yaml`, `packages/shared`, `apps/api`, `apps/web`)
- [x] Docker Compose & Caddy(`noindex` 보안 헤더 포함) 구성
- [x] PostgreSQL 개발 컨테이너 포트 분리 (`5433`) 및 루트 `.env` 자동 로드 적용
- [x] Drizzle ORM 12개 테이블 스키마 작성 및 초기 마이그레이션 생성/적용 (`0000_robust_leper_queen.sql`)
- [x] Fastify 헬스체크 API + React/Vite PWA 초기 셸 생성 및 `pnpm build` / `pnpm typecheck` 검증

---

## 2단계: 초대 기반 인증 & 관리자 기능 ✅ 완료

### Backend (`apps/api`)
- [x] 비밀번호/PIN 해싱 유틸 (`argon2`) 및 JWT Access/Refresh 쿠키 발급·검증·로테이션 모듈
- [x] 인증 미들웨어 (`requireAuth`, `requireAdmin`) 및 로그인 시도 Rate Limit 강화
- [x] `GET /api/auth/status` (최초 관리자 셋업 필요 여부 확인) & `POST /api/auth/setup` (첫 관리자 + 전체 가족방 생성)
- [x] `GET /api/invites/:code` (초대 코드 유효성 확인) & `POST /api/auth/register` (초대 코드 가입)
- [x] `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/me` (프로필/큰 글씨 모드/알림 설정)
- [x] 관리자 API: 초대 링크 생성·목록·삭제, 구성원 목록·활성/비활성화·비밀번호 초기화

### Frontend (`apps/web`)
- [x] 모바일 퍼스트 레이아웃 셸 (상단 헤더 + 하단 탭 바: 피드 / 앨범 / 캘린더 / 채팅 / 내 정보)
- [x] 큰 글씨 모드(`large_text_mode`) 전역 스타일 토글
- [x] 최초 관리자 셋업 화면 (`/setup`)
- [x] 초대 링크 가입 화면 (`/invite/:code`) & 로그인 화면 (`/login`)
- [x] 내 프로필 설정 & 관리자 메뉴 (초대 링크 복사 버튼, 가족 계정 관리, 임시 비밀번호 발급)

---

## 3단계: 가족 피드 & 미디어 파이프라인 ✅ 완료

### Backend (`apps/api`)
- [x] 청크 업로드 API (`init`, `chunk`, `complete`) + 로컬 `originals/` 저장
- [x] `pg-boss` 비동기 워커 연동: `sharp`(EXIF 회전 보정 + WebP 썸네일) & `ffmpeg`(H.264 MP4 + 썸네일)
- [x] 인증된 미디어 스트리밍 (`thumbnail`, `stream` Range 지원, `original` 다운로드)
- [x] 게시글 CRUD (`POST/GET/PATCH/DELETE /api/posts`), 관리자 공지 고정(`is_pinned`)
- [x] 작성자별 / 월별 / 연도별 앨범 조회 API
- [x] 댓글/대댓글(`comments`) 및 SVG 이모지 리액션(`reactions`) 토글 API

### Frontend (`apps/web`)
- [x] 가족 피드 타임라인 (고정 공지 배너, 작성자/기간 필터, 무한 스크롤)
- [x] 글 작성 모달/화면 (다중 사진·영상 선택, 청크 업로드 진행률 표시)
- [x] 미디어 라이트박스 뷰어 (확대, 좌우 스와이프, **원본 사진/영상 저장** 버튼)
- [x] 월별·연도별 앨범 그리드 뷰
- [x] 댓글·대댓글 스레드 및 SVG 이모지 리액션 바

---

## 4단계: 공유 캘린더(양/음력) & PWA / Web Push ✅ 완료

### Backend (`apps/api`)
- [x] 양/음력 변환 유틸 (`korean-lunar-calendar`) 및 연간 반복·D-Day 계산 로직
- [x] `events` CRUD API (가족 생일 자동 포함 옵션)
- [x] `web-push` VAPID 발송 모듈 + `push_subscriptions` 등록/해제 API
- [x] 새 글, 댓글/반응 시 푸시 발송 트리거 & `D-3` / `당일` 기념일 일일 스케줄러

### Frontend (`apps/web`)
- [x] 월간/주간 공유 캘린더 UI + 다가오는 기념일 `D-Day` 배너
- [x] 일정/기념일 등록 폼 (양력/음력/윤달/매년 반복 선택)
- [x] Service Worker 커스텀 푸시 수신/클릭 이동(`injectManifest` 전환) & 알림 권한/종류별 On/Off UI

---

## 5단계: 실시간 가족 채팅 ✅ 완료

### Backend (`apps/api`)
- [x] Socket.IO 인증 핸드셰이크 및 방 조인/메시지 브로드캐스트
- [x] 채팅방 목록(안 읽은 메시지 수 포함), 소그룹방 생성·멤버 초대, 메시지 히스토리(커서 페이지네이션) API
- [x] 읽음 처리(`last_read_message_id` 갱신) 및 오프라인 멤버 Web Push 발송
- [x] 채팅 미디어 업로드 & "피드/앨범으로 저장" API

### Frontend (`apps/web`)
- [x] 채팅방 목록 화면 (하단 탭 안 읽음 배지 연동)
- [x] 실시간 채팅방 UI (텍스트, 사진/영상 전송, 이미지 미리보기, 피드로 저장 버튼)

---

## 6단계: Windows 홈서버 배포 & 백업/복구 검증 ✅ 구축 완료 (현장 적용 대기)

- [x] `docker-compose.yml` 프로덕션 구성, API 부팅 시 자동 DB 마이그레이션 및 서버/백업 상태 대시보드(`GET /api/admin/system-status`)
- [x] Cloudflare Tunnel(`cloudflared`) 프로필 연동 및 배포 가이드([DEPLOYMENT.md](./DEPLOYMENT.md)) 작성
- [x] `scripts/backup.ps1` (`pg_dump` + `rclone crypt` + `.backup-status.json`), `scripts/restore.ps1`, `scripts/register-backup-task.ps1` 작성
- [ ] 실제 홈서버 환경에서 `cloudflared` 토큰 연결, `rclone crypt` 리모트 생성, 복구 리허설 및 가족 선초대 피드백 반영 (운영 PC 적용 시 체크)

