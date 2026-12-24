# 팀 달력 (ai-calendar)

팀 공유 업무·일정 캘린더 PWA. React + Vite + TypeScript + Tailwind + Supabase.

## 실행
```bash
npm install
npm run dev
```
`.env`에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 없으면 **Mock 모드**(localStorage)로 동작합니다.

## 새 DB 설치 방법

새 Supabase 프로젝트에 처음 설치할 때 아래 순서대로 합니다.

> ⚠️ `supabase/schema.sql`은 **실행할 때마다 테이블을 모두 지우고 다시 만듭니다.** 쓰고 있는 DB에는 실행하지 마세요.

### 1. DB 만들기
SQL Editor에 `supabase/schema.sql` 전체를 붙여 넣고 실행합니다. 테이블, 함수, 트리거, 권한 정책, Realtime, 사진 저장 공간이 한 번에 만들어집니다. 둘러보기 화면에 내용이 필요하면 이어서 `supabase/seed-browse.sql`을 실행합니다.

### 2. 대시보드 설정 (SQL로는 안 되는 것)
- **이메일 확인 끄기:** Authentication → Sign In / Providers → Email에서 `Confirm email`을 끕니다.
- **가입 훅 연결:** Authentication → Hooks → `Before User Created`에서 `hook_before_user_created`를 고릅니다. 가입 코드가 틀리면 계정이 만들어지지 않습니다.
- **2단계 인증:** Authentication의 Multi-Factor 설정에서 TOTP가 켜져 있는지 확인합니다.
- **보안 인증(Turnstile):** Cloudflare에서 Turnstile 위젯을 만들고, Authentication → Attack Protection에서 CAPTCHA를 Turnstile로 켠 뒤 Secret Key를 넣습니다. Site Key는 3번에서 씁니다.

### 3. 앱 환경변수
`.env.example`을 `.env`로 복사해 새 프로젝트의 값을 넣습니다. 배포 환경의 빌드 변수도 같이 바꿉니다.

| 이름 | 값 |
|---|---|
| `VITE_SUPABASE_URL` | 프로젝트 URL |
| `VITE_SUPABASE_ANON_KEY` | anon(publishable) 키 |
| `VITE_TURNSTILE_SITE_KEY` | Turnstile Site Key. **비어 있으면 로그인할 수 없습니다** |

### 4. 최고 운영자 등록
1. 앱에서 가입합니다. 운영자가 한 명도 없을 때는 가입 코드 칸에 아무 값이나 넣으면 됩니다.
2. SQL Editor에서 한 번 실행합니다.
   ```sql
   insert into public.app_admins (user_id, is_root)
   select id, true from auth.users where email = '최고운영자@이메일';
   ```
3. 앱을 새로고침하면 운영자 화면이 나옵니다.

### 5. 팀 만들기
운영자 화면의 '새 팀 만들기'로 팀을 만들고, 가입 코드를 팀장이 될 사람에게 알려 줍니다. **그 코드로 처음 가입한 사람이 팀장**이 됩니다. 이후 팀원은 팀장이나 팀장직무대행이 승인해야 사용할 수 있습니다.

### 6. Drive 연동 (선택)
팀 공용 Drive를 쓰면 `team-drive` 함수를 배포하고 Secrets를 넣습니다. Google 콜백을 받아야 해서 JWT 검증을 끕니다(로그인 확인은 함수 안에서 합니다).
```bash
npx supabase functions deploy team-drive --no-verify-jwt --project-ref <프로젝트 ref>
```
Secrets와 Google OAuth 설정은 아래 [Google Drive 팀 연결 운영](#google-drive-팀-연결-운영)을 보세요. 리디렉션 URI는 `https://<프로젝트 ref>.supabase.co/functions/v1/team-drive`입니다.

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

팀 공용 Drive 연결은 `team-drive` Supabase Edge Function과 `team_drive_*` 테이블을 사용한다. 기존 이메일 로그인 계정으로 팀원 권한을 확인하며 팀장·팀장직무대행이 Google 계정을 연결한다. 현재 파일당 업로드 제한은 3MB이며 큰 JPEG·PNG·WebP 이미지는 자동 축소한다.

Edge Function Secrets에 `DRIVE_CLIENT_ID`, `DRIVE_CLIENT_SECRET`, `DRIVE_TOKEN_KEY`, `DRIVE_APP_ORIGIN`을 설정한다. `DRIVE_TOKEN_KEY`는 `openssl rand -base64 32`로 생성한 32바이트 키의 Base64 값이며, 기존 연결 정보를 읽으려면 같은 키를 유지해야 한다. 로컬 테스트의 `DRIVE_APP_ORIGIN`은 `http://localhost:5173`이다. Client Secret과 키는 소스에 저장하지 않는다.

Google OAuth 클라이언트의 승인된 리디렉션 URI에는 `https://fxalbvedmjrlfekcigrk.supabase.co/functions/v1/team-drive`를 등록한다. 로컬 실행은 `npm run dev`로 시작한다. 연결 후 업로드, 다운로드, 이름 변경, 삭제를 테스트한다. 현재 함수는 파일 내용 수정은 지원하지 않는다.

2026-12-21 확인 기준 `team-drive` 함수는 프로젝트 `fxalbvedmjrlfekcigrk`에 배포됐고 위 네 Secrets의 이름이 등록됐다. 실제 Google 계정 연결과 파일 CRUD는 아직 검증되지 않았다.

연결이 `?drive=failed`로 끝난 사례가 있어 OAuth 콜백의 단계별 성공·실패 로그를 추가했다. 함수 로그의 `drive_oauth` 이벤트에서 `stage`와 `reason`을 확인한다. 인증 정보와 OAuth 코드는 기록하지 않는다. 현재 실패 원인은 재연결 후 로그 확인이 필요하며 해결 여부는 미확인이다.

최근 재연결에서는 Google 토큰 교환까지 성공했으나 `token_encryption` 단계에서 `drive_key_invalid_base64`가 기록됐다. 등록된 키가 Base64로 디코딩되지 않아 배포 환경의 암호화·복호화 및 DB 저장 테스트는 아직 수행하지 못했다. 키를 교체하기 전에 기존 연결 데이터와 키 보관 여부를 확인한다.

