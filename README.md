# 마루 (Maru)

우리 가족만을 위한 프라이빗 커뮤니티 & 추억 아카이브 (모바일 우선 PWA · 홈서버 셀프 호스팅)

## 구조

- `apps/web` — React (Vite) + Tailwind CSS + `vite-plugin-pwa` 모바일 우선 프론트엔드
- `apps/api` — Fastify + Socket.IO + Drizzle ORM + PostgreSQL 백엔드
- `packages/shared` — 공용 타입, 상수, Zod 스키마
- `docker/` — API/Web Dockerfile 및 Caddy 리버스 프록시(`noindex` 헤더 포함)

## 로컬 개발 시작하기

1. 환경 변수 파일 준비:
   ```powershell
   copy .env.example .env
   ```
2. PostgreSQL 개발 DB 실행:
   ```powershell
   pnpm dev:db
   ```
3. 의존성 설치 및 DB 마이그레이션:
   ```powershell
   pnpm install
   pnpm db:generate
   pnpm db:migrate
   ```
4. API + Web 동시 실행:
   ```powershell
   pnpm dev
   ```
   - Web: `http://localhost:5173`
   - API Health: `http://localhost:4000/api/health`

## 홈서버 전체 실행 (Docker Compose)

```powershell
docker compose up -d --build
```
Cloudflare Tunnel까지 함께 실행할 경우 `.env`에 `CLOUDFLARE_TUNNEL_TOKEN`을 설정한 뒤:
```powershell
docker compose --profile tunnel up -d --build
```

