# 팀 달력 (ai-calendar)

팀 공유 업무·일정 캘린더 PWA. React + Vite + TypeScript + Tailwind + Supabase.

## 실행
```bash
npm install
npm run dev
```
`.env`에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 없으면 **Mock 모드**(localStorage)로 동작합니다.

## 고객 계정으로 새로 설치하기

SaaS가 아니라서 **고객마다 고객의 계정에 따로 설치**합니다. 새로 설치하면 데이터는 비어 있습니다(기존 데이터를 옮기는 절차는 없습니다).

### 0. 먼저 확인 (우리 운영 환경을 건드리지 않기)
- 고객에게 받을 계정: **Supabase**, **Cloudflare**, Drive를 쓰면 **Google 계정**
- ⚠️ 저장소의 `supabase/.temp/`에는 **우리 운영 프로젝트 연결 정보**가 들어 있습니다. 고객용 사본에서는 이 폴더를 지우고, `supabase` 명령에는 항상 고객의 `--project-ref`를 붙입니다.
- ⚠️ `.env`를 고객 값으로 바꾸기 전에는 빌드·배포하지 않습니다. 우리 DB를 가리키는 앱이 배포됩니다.
- ⚠️ `supabase/schema.sql`은 **실행할 때마다 테이블을 모두 지우고 다시 만듭니다.** 쓰고 있는 DB에는 실행하지 마세요.

### 1. 코드 준비
고객용 폴더에 새로 받고 `npm install` 합니다. 버전 번호가 git 커밋 개수로 정해지므로 이력 전체를 받습니다(`--depth` 사용 안 함).

### 2. DB 만들기
고객의 Supabase에서 새 프로젝트를 만들고, SQL Editor에 `supabase/schema.sql` 전체를 붙여 넣고 실행합니다. 테이블, 함수, 트리거, 권한 정책, Realtime, 사진 저장 공간이 한 번에 만들어집니다. 둘러보기 화면에 내용이 필요하면 이어서 `supabase/seed-browse.sql`을 실행합니다.

### 3. 대시보드 설정 (SQL로는 안 되는 것)
- **이메일 확인 끄기:** Authentication → Sign In / Providers → Email에서 `Confirm email`을 끕니다.
- **가입 훅 연결:** Authentication → Hooks → `Before User Created`에서 `hook_before_user_created`를 고릅니다.
- **2단계 인증:** Multi-Factor 설정에서 TOTP가 켜져 있는지 확인합니다.
- **주소:** Authentication → URL Configuration의 Site URL과 Redirect URLs를 고객 앱 주소로 바꿉니다.
- **보안 인증(Turnstile):** 고객의 Cloudflare에서 Turnstile 위젯을 만들고 **고객 앱 도메인을 등록**합니다. Authentication → Attack Protection에서 CAPTCHA를 Turnstile로 켠 뒤 Secret Key를 넣습니다.

### 4. 앱 환경변수
`.env.example`을 `.env`로 복사해 고객 값을 넣습니다.

| 이름 | 값 |
|---|---|
| `VITE_SUPABASE_URL` | 고객 프로젝트 URL |
| `VITE_SUPABASE_ANON_KEY` | anon(publishable) 키 |
| `VITE_TURNSTILE_SITE_KEY` | Turnstile Site Key. **비어 있으면 로그인할 수 없습니다** |
| `VITE_COPYRIGHT_HOLDER` | (선택) 저작권 표시. 비우면 `아이티해결단` |
| `VITE_CONTACT_EMAIL` | (선택) 문의 연락처. **비우면 우리 담당자 이메일이 표시됩니다** |

### 5. 코드에서 바꿀 값
| 파일 | 바꿀 것 |
|---|---|
| `index.html` | `og:image` 주소(지금은 우리 주소), 앱 이름을 바꾸면 제목과 `og:` 문구 |
| `wrangler.jsonc` | `name` (고객 Cloudflare의 Worker 이름이자 기본 주소) |
| `src/lib/appInfo.ts`, `vite.config.ts` | 앱 이름을 바꿀 때 |
| `public/` | 아이콘·`og-image.png`를 바꿀 때 |

### 6. 앱 배포
```bash
npx wrangler login      # 고객 Cloudflare 계정으로 로그인
npx wrangler whoami     # 고객 계정인지 확인
npm run build && npx wrangler deploy
```
고객 도메인을 쓰면 Cloudflare 대시보드의 Worker 설정에서 연결합니다. 작업이 끝나면 `npx wrangler logout` 합니다.

### 7. 최고 운영자 등록
1. 앱에서 가입합니다. 운영자가 한 명도 없을 때는 가입 코드 칸에 아무 값이나 넣으면 됩니다.
2. SQL Editor에서 한 번 실행합니다.
   ```sql
   insert into public.app_admins (user_id, is_root)
   select id, true from auth.users where email = '최고운영자@이메일';
   ```
3. 앱을 새로고침하면 운영자 화면이 나옵니다.

### 8. 팀 만들기
운영자 화면의 '새 팀 만들기'로 팀을 만들고, 가입 코드를 팀장이 될 사람에게 알려 줍니다. **그 코드로 처음 가입한 사람이 팀장**이 됩니다. 이후 팀원은 팀장이나 팀장직무대행이 승인해야 사용할 수 있습니다.

### 9. Drive 연동 (선택)
고객의 Google 계정으로 [Google Cloud Console](https://console.cloud.google.com)에서 설정합니다.
1. 프로젝트를 만들고 **Google Drive API**를 사용 설정합니다.
2. OAuth 동의 화면을 '외부'로 만들고 범위에 `drive.file`을 추가합니다.
3. 웹 OAuth 클라이언트를 만들고 승인된 리디렉션 URI에 `https://<고객 ref>.supabase.co/functions/v1/team-drive`를 등록합니다.
4. **게시 상태를 '프로덕션'으로 바꿉니다.** '테스트' 상태에서는 연결이 보통 7일 뒤 끊깁니다.
5. Supabase의 Edge Function Secrets에 넣습니다.

   | 이름 | 값 |
   |---|---|
   | `DRIVE_CLIENT_ID`, `DRIVE_CLIENT_SECRET` | 3번에서 만든 값 |
   | `DRIVE_TOKEN_KEY` | `openssl rand -base64 32`로 **고객마다 새로** 생성 |
   | `DRIVE_APP_ORIGIN` | 고객 앱 주소 (끝에 `/` 없이) |

6. 함수를 배포합니다. Google 콜백을 받아야 해서 JWT 검증을 끕니다(로그인 확인은 함수 안에서 합니다).
   ```bash
   npx supabase login     # 고객 Supabase 계정
   npx supabase functions deploy team-drive --no-verify-jwt --project-ref <고객 ref>
   ```

### 10. 설치 확인
- [ ] 가입, 승인, 로그인
- [ ] 일정 등록·수정·삭제, 다른 기기에 반영
- [ ] 프로필 사진 저장
- [ ] 앱 정보 창의 저작권·연락처
- [ ] (Drive) 연결, 업로드, 다운로드, 삭제

### 고객에게 코드를 넘길 때 빼야 하는 것
우리 계정과 내부 기록이 들어 있습니다: `.env`, `supabase/.temp/`, `CLAUDE.md`, `docs/teamdal-google-drive-setup.html`, `docs/test-report-*.md`, 이 README 아래쪽의 'Google Drive 팀 연결 운영', git 이력.

## 기능
- 월간 / 주간 / **보드(칸반)** 뷰, 연속 막대·컬러 점, 완료 체크, 카테고리 필터, 다크모드
- 보드: 할 일 · 진행 중 · 완료 드래그 앤 드롭 (완료로 이동 시 달력에서도 완료 처리), D-day 배지
- 업무 종류(라벨): 종류마다 이름·색·유형(일정/할 일/부재)을 팀이 직접 관리 (상단 필터 칩 끝의 톱니 아이콘)
- 담당자 필수: `진행 중`·`완료`로 바꾸려면 담당자가 있어야 합니다 (보드, 일정 상세, 체크박스 공통). 담당자는 여러 명 가능
- 자연어/음성 입력 (`src/lib/parser.ts`, ko-KR Web Speech API): `1월 1일부터 8일까지 이혁 휴가`, `내일 오후 2시~4시 회의` 같은 기간·시간 범위, 요일·상대 날짜 지원. 전송하면 마이크가 꺼집니다
- 반응형: 창 높이에 맞춰 월간 칸 크기가 줄고 넘치는 일정은 `+N`, 폰에서는 주간이 목록으로·보드가 좌우 스크롤

## 테스트
```bash
npm run test:parser   # 자연어 파서 (scripts/parser-cases.ts)
```

## 배포
Cloudflare Workers 정적 배포 (빌드: `npm run build`, 설정: `wrangler.jsonc`, 출력: `dist`)
# Google Drive 팀 연결 운영

> 아래는 **우리 운영 환경**의 기록입니다. 고객 설치는 위의 "고객 계정으로 새로 설치하기"를 따릅니다.

팀 공용 Drive 연결은 `team-drive` Supabase Edge Function과 `team_drive_*` 테이블을 사용한다. 기존 이메일 로그인 계정으로 팀원 권한을 확인하며 팀장·팀장직무대행이 Google 계정을 연결한다. 현재 파일당 업로드 제한은 3MB이며 큰 JPEG·PNG·WebP 이미지는 자동 축소한다.

Edge Function Secrets에 `DRIVE_CLIENT_ID`, `DRIVE_CLIENT_SECRET`, `DRIVE_TOKEN_KEY`, `DRIVE_APP_ORIGIN`을 설정한다. `DRIVE_TOKEN_KEY`는 `openssl rand -base64 32`로 생성한 32바이트 키의 Base64 값이며, 기존 연결 정보를 읽으려면 같은 키를 유지해야 한다. 로컬 테스트의 `DRIVE_APP_ORIGIN`은 `http://localhost:5173`이다. Client Secret과 키는 소스에 저장하지 않는다.

Google OAuth 클라이언트의 승인된 리디렉션 URI에는 `https://fxalbvedmjrlfekcigrk.supabase.co/functions/v1/team-drive`를 등록한다. 로컬 실행은 `npm run dev`로 시작한다. 연결 후 업로드, 다운로드, 이름 변경, 삭제를 테스트한다. 현재 함수는 파일 내용 수정은 지원하지 않는다.

2026-12-21 확인 기준 `team-drive` 함수는 프로젝트 `fxalbvedmjrlfekcigrk`에 배포됐고 위 네 Secrets의 이름이 등록됐다. 실제 Google 계정 연결과 파일 CRUD는 아직 검증되지 않았다.

연결이 `?drive=failed`로 끝난 사례가 있어 OAuth 콜백의 단계별 성공·실패 로그를 추가했다. 함수 로그의 `drive_oauth` 이벤트에서 `stage`와 `reason`을 확인한다. 인증 정보와 OAuth 코드는 기록하지 않는다. 현재 실패 원인은 재연결 후 로그 확인이 필요하며 해결 여부는 미확인이다.

최근 재연결에서는 Google 토큰 교환까지 성공했으나 `token_encryption` 단계에서 `drive_key_invalid_base64`가 기록됐다. 등록된 키가 Base64로 디코딩되지 않아 배포 환경의 암호화·복호화 및 DB 저장 테스트는 아직 수행하지 못했다. 키를 교체하기 전에 기존 연결 데이터와 키 보관 여부를 확인한다.

