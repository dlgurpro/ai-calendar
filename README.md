# 팀 달력 (ai-calendar)

팀 공유 업무·일정 캘린더 PWA. React + Vite + TypeScript + Tailwind + Supabase.

## 실행
```bash
npm install
npm run dev
```
`.env`에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 없으면 **Mock 모드**(localStorage)로 동작합니다.

## Supabase 연결
1. `supabase/schema.sql`을 SQL Editor에서 실행 (RLS, Realtime, `status`↔`is_completed` 동기화 트리거, 업무 종류 `labels` 테이블 포함). 스키마가 바뀌면 다시 실행하세요.
2. `.env.example`을 `.env`로 복사해 값 입력
3. Supabase 의 Authentication → Email 에서 "Confirm email" 을 끈다(확인 메일을 보내지 않음). 앱에서 맨 처음 가입한 사람이 팀장이 되어 팀을 만들고, 이후 가입한 팀원은 팀장이 승인해야 사용할 수 있다

기존 팀에 댓글·담당자 알림 기능을 추가하려면 Supabase SQL Editor에서 `supabase/migrations/20261220_schedule_comments.sql`을 실행하세요. 기존 데이터를 보존하는 추가 마이그레이션입니다. 댓글과 알림은 앱이 열려 있을 때 최대 약 15초 간격으로 새로고침됩니다. 기기 푸시 알림은 지원하지 않습니다.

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
GitHub → Cloudflare Pages (빌드: `npm run build`, 출력: `dist`)
# Google Drive 팀 연결 운영

팀 공용 Drive 연결은 `team-drive` Supabase Edge Function과 `team_drive_*` 테이블을 사용한다. 기존 이메일 로그인 계정으로 팀원 권한을 확인하며 팀장·팀장직무대행이 Google 계정을 연결한다. 현재 파일당 업로드 제한은 3MB이며 큰 JPEG·PNG·WebP 이미지는 자동 축소한다.

Edge Function Secrets에 `DRIVE_CLIENT_ID`, `DRIVE_CLIENT_SECRET`, `DRIVE_TOKEN_KEY`, `DRIVE_APP_ORIGIN`을 설정한다. `DRIVE_TOKEN_KEY`는 `openssl rand -base64 32`로 생성한 32바이트 키의 Base64 값이며, 기존 연결 정보를 읽으려면 같은 키를 유지해야 한다. 로컬 테스트의 `DRIVE_APP_ORIGIN`은 `http://localhost:5173`이다. Client Secret과 키는 소스에 저장하지 않는다.

Google OAuth 클라이언트의 승인된 리디렉션 URI에는 `https://fxalbvedmjrlfekcigrk.supabase.co/functions/v1/team-drive`를 등록한다. 로컬 실행은 `npm run dev`로 시작한다. 연결 후 업로드, 다운로드, 이름 변경, 삭제를 테스트한다. 현재 함수는 파일 내용 수정은 지원하지 않는다.

2026-12-21 확인 기준 `team-drive` 함수는 프로젝트 `fxalbvedmjrlfekcigrk`에 배포됐고 위 네 Secrets의 이름이 등록됐다. 실제 Google 계정 연결과 파일 CRUD는 아직 검증되지 않았다.

연결이 `?drive=failed`로 끝난 사례가 있어 OAuth 콜백의 단계별 성공·실패 로그를 추가했다. 함수 로그의 `drive_oauth` 이벤트에서 `stage`와 `reason`을 확인한다. 인증 정보와 OAuth 코드는 기록하지 않는다. 현재 실패 원인은 재연결 후 로그 확인이 필요하며 해결 여부는 미확인이다.

최근 재연결에서는 Google 토큰 교환까지 성공했으나 `token_encryption` 단계에서 `drive_key_invalid_base64`가 기록됐다. 등록된 키가 Base64로 디코딩되지 않아 배포 환경의 암호화·복호화 및 DB 저장 테스트는 아직 수행하지 못했다. 키를 교체하기 전에 기존 연결 데이터와 키 보관 여부를 확인한다.

