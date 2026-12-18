# 팀 캘린더 (AI Calendar)

팀 공유 업무·일정 캘린더 PWA. React + Vite + TypeScript + Tailwind + Supabase.

## 실행
```bash
npm install
npm run dev
```
`.env`에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 없으면 **Mock 모드**(localStorage)로 동작합니다.

## Supabase 연결
1. `supabase/schema.sql`을 SQL Editor에서 실행 (RLS, Realtime, `status`↔`is_completed` 동기화 트리거 포함)
2. `.env.example`을 `.env`로 복사해 값 입력
3. 앱에서 가입 → 팀 생성(또는 초대코드로 참여)

## 기능
- 월간 / 주간 / **보드(칸반)** 뷰, 연속 막대·컬러 점, 완료 체크, 카테고리 필터, 다크모드
- 보드: 할 일 · 진행 중 · 완료 드래그 앤 드롭 (완료로 이동 시 달력에서도 완료 처리), D-day 배지
- 자연어/음성 입력 (`src/lib/parser.ts`, ko-KR Web Speech API)

## 배포
GitHub → Cloudflare Pages (빌드: `npm run build`, 출력: `dist`)
