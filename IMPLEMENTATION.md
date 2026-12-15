# Maru (마루) 구현 설계서 (`IMPLEMENTATION.md`)

> 우리 가족만을 위한 프라이빗 커뮤니티 & 추억 아카이브 (모바일 우선 PWA · Windows 홈서버 Docker 셀프 호스팅)

---

## 1. 설계 원칙

1. **Zero Friction (최소한의 진입 장벽)**
   - 앱스토어 설치 없이 링크 접속 후 **"홈 화면에 추가"**(PWA)로 즉시 사용
   - 부모님 세대를 위한 **큰 글씨 모드(`large_text_mode`)**, 넉넉한 버튼(최소 44px 터치 영역), 장기 자동 로그인 유지
2. **Privacy by Default (완전 폐쇄형 보안)**
   - 공개 회원가입 없음 — 관리자가 발급한 **초대 링크/코드**로만 가입
   - 검색엔진 색인 차단(`robots.txt`, `<meta name="robots">`, Caddy `X-Robots-Tag`)
   - Cloudflare Tunnel(`cloudflared`)로 홈서버 IP 비노출 및 HTTPS 적용
   - 모든 사진·영상은 정적 공개 경로가 아닌 **인증된 API 스트리밍**으로만 제공
3. **Data Ownership & Safety (데이터 주권과 무결성)**
   - 원본 사진·영상은 변형 없이 `originals/`에 보존
   - 피드 로딩을 위해 이미지(WebP 썸네일, EXIF 회전 보정) 및 영상(H.264 MP4 + 썸네일)을 비동기 생성
   - DB 덤프 + 미디어 폴더를 `rclone crypt`로 암호화하여 일일 증분 백업

---

## 2. 확정 기술 스택 & 모노레포 구조

- **Frontend (`apps/web`)**: React 19, Vite, TypeScript, Tailwind CSS v4, `vite-plugin-pwa`, `socket.io-client`, `lucide-react`
- **Backend (`apps/api`)**: Node.js 22, Fastify 5, TypeScript, Socket.IO 4, Drizzle ORM, PostgreSQL 16, `pg-boss`(비동기 미디어/알림 큐), `sharp`, `ffmpeg`, `argon2`, `web-push`
- **Shared (`packages/shared`)**: 공용 타입, 상수, Zod 스키마 (`@maru/shared`)
- **Infra (`docker/`)**: Docker Compose, Caddy (리버스 프록시 + 정적 PWA 서빙), `cloudflared` (Cloudflare Tunnel)

```text
maru/
├── apps/
│   ├── api/                 # Fastify API + Socket.IO + Drizzle + pg-boss 워커
│   │   ├── drizzle/         # SQL 마이그레이션 파일
│   │   └── src/
│   │       ├── config/      # 환경 변수 로더 (.env 자동 로드)
│   │       └── db/          # Drizzle 스키마 및 DB 연결
│   └── web/                 # React + Vite PWA 프론트엔드
├── packages/
│   └── shared/              # 공용 상수/타입/Zod 스키마
├── docker/
│   ├── api.Dockerfile
│   ├── web.Dockerfile
│   └── caddy/Caddyfile
├── docker-compose.yml       # 운영 스택 (postgres, api, web/caddy, cloudflared)
├── docker-compose.dev.yml   # 로컬 개발용 PostgreSQL (기본 5433 포트)
├── IMPLEMENTATION.md        # 아키텍처 및 구현 설계 (본 문서)
└── TASKS.md                 # 단계별 구현 체크리스트 및 진행 현황
```

---

## 3. 영역별 상세 구현 설계

### 3.1 인증, 초대 & 관리자 기능 (2단계)
- **최초 관리자 셋업**: `users` 테이블이 비어 있을 때만 `POST /api/auth/setup` 허용 → 첫 관리자 계정 생성 + 기본 `전체 가족` 채팅방 자동 생성.
- **초대 기반 가입**:
  - 관리자가 `POST /api/admin/invites`로 랜덤 초대 코드(메모, 만료일 지정) 발급 → `/invite/:code` 링크 공유.
  - 가입 시 `닉네임(로그인 ID)`, `이름`, `비밀번호(또는 4~6자리 PIN)`, `생일(양/음력)` 입력.
  - 닉네임은 가족 내 로그인 식별자로 사용(`unique`), `argon2`로 비밀번호 해시.
  - 브루트포스 방지를 위해 로그인/가입 엔드포인트에 엄격한 Rate Limit 적용.
- **장기 로그인 세션**:
  - 짧은 수명의 Access Token(15분) + 긴 수명의 Rotating Refresh Token(90일)을 `HttpOnly`, `SameSite=Lax`, `Secure`(운영) 쿠키로 발급.
  - Refresh Token 해시는 `refresh_tokens` 테이블에 저장하여 관리자 **계정 비활성화** 또는 **비밀번호 초기화** 시 즉시 모든 세션 폐기 가능.
- **관리자 권한**:
  - 초대 코드 생성/조회/만료 처리
  - 가족 구성원 목록 조회, 계정 활성/비활성화(`is_active`), 임시 비밀번호(또는 PIN) 초기화

### 3.2 피드 & 미디어 파이프라인 (3단계)
- **Cloudflare Tunnel 100MB 제한 대응 (청크 업로드)**:
  - `POST /api/media/upload/init` → 업로드 세션 생성
  - `PUT /api/media/upload/:uploadId/chunk` → 최대 50MB 미만 청크 단위로 순차 전송
  - `POST /api/media/upload/:uploadId/complete` → 파일 병합 후 `originals/`에 저장하고 `pg-boss` 작업 큐에 등록
- **비동기 미디어 처리 워커 (`pg-boss`)**:
  - **이미지**: `sharp`로 EXIF `Orientation` 자동 회전 보정 → 메타데이터(`width`, `height`, `takenAt`) 추출 → `thumbnails/`에 WebP 썸네일(예: max 800px) 생성 → `media.status = 'ready'`
  - **영상**: `ffmpeg`로 첫 프레임/중간 프레임 WebP 썸네일 추출 → 스트리밍 호환 H.264/AAC MP4(`processed/`, `-movflags +faststart`) 변환 → `durationSeconds` 저장
- **보안 미디어 서빙**:
  - `GET /api/media/:id/thumbnail`, `GET /api/media/:id/stream` (HTTP `Range` 지원), `GET /api/media/:id/original` (`Content-Disposition: attachment` 원본 다운로드)
  - 모든 엔드포인트에서 로그인 세션 쿠키 검증 필수.
- **피드 & 소통**:
  - 최신순 타임라인 (공지 고정글 `is_pinned` 상단 노출), 작성자 필터, 월별/연도별 앨범 모아보기(`takenAt ?? createdAt` 기준).
  - 1단계 대댓글(`comments.parent_id`), 6종 SVG 이모지 리액션(`REACTION_KEYS`) 토글.

### 3.3 공유 캘린더(양/음력) & PWA / Web Push (4단계)
- **양력 / 음력 기념일 계산**:
  - `korean-lunar-calendar` 패키지를 사용해 `calendar_type === 'lunar'` 및 `is_leap_month`(윤달) 일정을 조회 연도 기준으로 양력 날짜로 변환.
  - `users.birthday` + `birthday_is_lunar`도 캘린더에 자동 반영하여 가족 생일 누락 방지.
  - 오늘 기준 `D-Day` 계산 및 다가오는 기념일 상단 카드 표시.
- **PWA & Web Push**:
  - `vite-plugin-pwa`의 Service Worker에 `push` 및 `notificationclick` 핸들러 구성.
  - `push_subscriptions`에 브라우저별 VAPID 구독 저장, `users.push_preferences`로 알림 종류별(`posts`, `comments`, `events`, `chat`) 개인 On/Off 지원.
  - 매일 오전 스케줄러(예: `pg-boss` cron)로 `D-3`, `당일` 기념일 푸시 발송.

### 3.4 실시간 가족 채팅 (5단계)
- **방 구조**: 기본 `전체 가족` 채팅방(`type = 'family'`)에 모든 신규 멤버 자동 합류 + 여행/생신 등 목적별 소그룹방(`type = 'group'`) 생성 지원.
- **Socket.IO 인증 & 실시간 동기화**:
  - WebSocket 핸드셰이크 시 쿠키의 Access/Refresh 토큰 검증 후 가입된 `room:{roomId}` 조인.
  - `chat_members.last_read_message_id` 업데이트로 방별 안 읽은 메시지 수 배지 계산.
- **채팅 미디어 & 피드 연동**:
  - 채팅에서 보낸 사진/영상도 동일한 `media` 파이프라인(`post_id = null`) 사용.
  - **"피드/앨범에 올리기"** 버튼 클릭 시 해당 `media_id`를 참조하거나 복제해 새 게시글 생성 가능.
  - 소켓 미접속 멤버에게 오프라인 Web Push 알림 발송.

### 3.5 홈서버 운영 & 암호화 백업 (6단계)
- **로컬 데이터 경로 분리**: Windows 호스트의 영구 경로(예: `D:\maru-data\postgres`, `D:\maru-data\media`)를 `docker-compose.yml`에 바인드 마운트.
- **자동 백업 스크립트 (`scripts/backup.ps1`)**:
  1. `docker exec maru-postgres pg_dump`로 일일 DB 덤프 생성
  2. DB 덤프 + `media/originals`를 `rclone sync/copy`로 암호화 리모트(`rclone crypt`)에 증분 백업 (외장하드 및 클라우드)
  3. Windows 작업 스케줄러 등록 (매일 새벽 3시) 및 복구 절차 문서화

