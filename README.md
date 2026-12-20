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
