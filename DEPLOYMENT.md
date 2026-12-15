# 마루 (Maru) Windows 홈서버 배포 & 백업 가이드

이 문서는 개인 Windows PC(Docker Desktop WSL2)에서 **마루**를 운영하고, **Cloudflare Tunnel**로 외부 HTTPS 접속을 열며, **rclone 암호화 백업 및 복구**까지 검증하는 절차를 안내합니다.

---

## 1. Windows PC 기본 설정 (무인 운영)

1. **Docker Desktop 자동 실행**
   - Docker Desktop → **Settings → General → Start Docker Desktop when you sign in to your computer** 활성화
   - WSL2 기반 엔진 사용 (`Use the WSL 2 based engine`)
2. **Windows 부팅 시 자동 로그인 & 절전 방지**
   - 전원 옵션에서 **절전 모드: 안 함**으로 설정
   - 정전 복구 후 자동 켜짐은 메인보드 BIOS(`AC Power Loss -> Power On`)에서 설정 가능

---

## 2. 운영 `.env` 준비

`.env.example`을 복사해 운영용 `.env`를 작성합니다.

```powershell
copy .env.example .env
```

반드시 변경해야 할 항목:
- `POSTGRES_PASSWORD`: 강력한 DB 비밀번호
- `APP_ORIGIN`: 실제 접속할 도메인 (예: `https://maru.example.com`)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET`: 각각 최소 32자 이상 랜덤 문자열
  ```powershell
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- `PG_DATA_PATH`, `MEDIA_DATA_PATH`, `BACKUP_LOCAL_DIR`: Windows 영구 경로 권장
  ```dotenv
  PG_DATA_PATH=D:/maru-data/postgres
  MEDIA_DATA_PATH=D:/maru-data/media
  BACKUP_LOCAL_DIR=D:/maru-data/backups
  ```
- **Web Push VAPID 키 생성** (PWA 알림 사용 시):
  ```powershell
  npx web-push generate-vapid-keys
  ```
  출력된 Public/Private Key를 `.env`의 `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`에 입력합니다.

---

## 3. Docker Compose 빌드 및 실행

```powershell
docker compose up -d --build
```

- API 컨테이너(`maru-api`)는 시작 시 `drizzle` 마이그레이션을 자동 적용합니다.
- 로컬 확인: `http://localhost:8080` 접속 → 최초 관리자 설정(`/setup`) 진행
- 상태 확인:
  ```powershell
  docker compose ps
  docker compose logs -f api
  ```

---

## 4. Cloudflare Tunnel 연결 (포트포워딩 없음 · 집 IP 보호)

1. [Cloudflare Zero Trust](https://one.dash.cloudflare.com/) → **Networks → Tunnels → Create a tunnel (Cloudflared)**
2. 터널 생성 후 발급된 **Token**을 `.env`의 `CLOUDFLARE_TUNNEL_TOKEN=`에 입력
3. Cloudflare 대시보드의 **Public Hostname**에 도메인 추가:
   - Subdomain / Domain: 예) `maru.yourdomain.com`
   - Service Type: `HTTP`
   - URL: `web:80`
4. 터널 컨테이너 포함 재실행:
   ```powershell
   docker compose --profile tunnel up -d
   ```
5. 확인 사항:
   - 모바일 브라우저에서 `https://maru.yourdomain.com` 접속 → **"홈 화면에 추가"**(PWA 설치)
   - 큰 동영상 업로드 시 프론트엔드가 **10MB 청크**로 분할 전송하므로 Cloudflare 무료 플랜 100MB 요청 제한에 걸리지 않습니다.
   - `https://maru.yourdomain.com/robots.txt`에서 `Disallow: /` 응답 및 `X-Robots-Tag: noindex` 헤더 확인

---

## 5. `rclone crypt` 암호화 백업 설정 & 자동 스케줄러

### 5.1 rclone 설치 및 암호화 리모트(`maru-crypt`) 생성
```powershell
winget install Rclone.Rclone
rclone config
```
1. 원격 스토리지 리모트(예: `gdrive` 또는 `onedrive`) 생성
2. `New remote` → 이름 `maru-crypt` → 타입 `crypt` 선택 → 대상 경로 `gdrive:maru-backup` → 비밀번호(암호화 키 + salt) 설정
   > **주의**: `rclone config`의 암호화 비밀번호는 별도 비밀번호 관리자/종이에 안전히 보관하세요. 분실 시 백업 파일을 복호화할 수 없습니다.
3. `.env`에 반영:
   ```dotenv
   RCLONE_REMOTE=maru-crypt:
   ```

### 5.2 수동 백업 테스트 및 매일 새벽 3시 스케줄러 등록
```powershell
# 1) 즉시 백업 테스트 (외장하드 병행 시 -ExternalBackupPath 지정 가능)
powershell -ExecutionPolicy Bypass -File .\scripts\backup.ps1

# 2) Windows 작업 스케줄러에 매일 새벽 3시 자동 백업 등록
powershell -ExecutionPolicy Bypass -File .\scripts\register-backup-task.ps1
```
백업이 완료되면 관리자 메뉴(`/admin`)의 **서버 및 백업 상태** 카드에서 최근 백업 성공 시각을 바로 확인할 수 있습니다.

---

## 6. 백업 복구 리허설 (필수 점검)

재해 시 실제 복구가 되는지 아래 명령으로 테스트할 수 있습니다:

```powershell
# 최근 덤프 파일로 DB 및 원본 미디어 복구 (-Force 생략 시 확인 프롬프트 표시)
powershell -ExecutionPolicy Bypass -File .\scripts\restore.ps1 `
  -DumpFile D:\maru-data\backups\db\maru-20261215-030000.dump `
  -RestoreMediaFrom maru-crypt:media/originals
```

---

## 7. 가족 선초대 체크리스트

- [ ] 관리자 계정 로그인 후 `/admin`에서 가족 2~3명용 1회용 초대 링크 발급
- [ ] 부모님 스마트폰에서 링크 접속 → **큰 글씨** 토글 사용감 및 홈 화면 추가(PWA) 확인
- [ ] 고화질 사진/짧은 동영상 업로드 속도 및 원본 저장 동작 확인
- [ ] 알림 설정에서 푸시 알림 수신 확인

