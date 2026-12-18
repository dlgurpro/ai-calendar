# 팀 달력 (ai-calendar) 작업 규칙

React + Vite + TypeScript + Tailwind + Supabase 로 만든 팀 공유 캘린더 PWA. 응답과 커밋 메시지는 한국어로 쓴다.

## 명령어
| 명령 | 용도 |
|---|---|
| `npm run dev` | 개발 서버 (Supabase 환경변수가 없으면 Mock 모드로 localStorage 사용) |
| `npx tsc --noEmit -p .` | 타입 검사 |
| `npm run build` | 프로덕션 빌드 (`tsc -b && vite build`) |
| `npm run test:parser` | 자연어 파서 테스트 (`scripts/parser-cases.ts`) |

## 커밋 규칙 (사용자가 승인함 · 2026-12-18)
**커밋은 묻지 않고 알아서 자동으로 한다.** 푸시는 자동이 아니다.

- **언제**: 요청한 작업 한 덩어리가 끝나고 검증을 통과하면 바로 커밋한다. 마지막에 "커밋할까요?"라고 묻지 않는다.
  - 검증: 코드를 고쳤다면 `npx tsc --noEmit -p .` 통과. 파서(`src/lib/parser.ts`)를 고쳤다면 `npm run test:parser` 도 통과.
  - 검증이 실패한 상태, 작업이 반쯤 끝난 상태로는 커밋하지 않는다.
- **푸시는 사용자가 요청할 때만** 한다. 푸시는 밖으로 나가는 동작이라 자동 승인에 포함되지 않는다. 푸시 전에 `gh auth status` 로 활성 계정이 `dlgurpro` 인지 확인한다.
- **나누기**: 가능하면 기능 단위로 나눠서 커밋한다. 한 파일이 여러 기능에 얽혀서 나눌 수 없으면 한 커밋으로 묶고, 메시지 본문에 무엇이 들어갔는지 적는다.
- **메시지**: 한국어. 첫 줄은 "무엇을 했는지" 한 문장, 필요하면 빈 줄 뒤에 이유와 주요 변경을 항목으로 적는다. 마지막 줄에 Claude 공동 작성자 표기(`Co-Authored-By: …`)를 붙인다.
- **커밋하지 않는 것**: `.env` 등 키·비밀번호가 든 파일, `node_modules`, `dist`. 스테이징할 때 `git add -A` 대신 파일을 지정하거나 `git status` 로 확인한 뒤 추가한다.
- **하지 않는 것**: `git push --force`, `git reset --hard`, 이미 푸시한 커밋의 `--amend`·rebase 는 사용자가 직접 요청할 때만.
- **git 정체성**: 이 저장소의 로컬 `user.email` 은 `dlgurpro@gmail.com`, 이름은 전역 설정을 쓴다. 바꾸지 않는다.

## 프로젝트 규칙 (코드만 봐서는 알기 어려운 것)
- **담당자 필수**: 일정을 `할 일` 밖(`진행 중`·`완료`)으로 바꾸려면 담당자(`assignee_names`)가 있어야 한다. 보드 이동(드래그·`<` `>`·체크박스), 일정 상세 창의 상태 버튼, 달력·패널의 완료 체크박스가 모두 해당한다. 또 일정 상세 창에서는 상태와 상관없이 담당자 없이 저장할 수 없다("담당자를 선택하세요" 안내, 지정하지 않으려면 취소로 닫는다). 버튼은 삭제·취소·저장 순서. 담당자가 없으면 `AssigneePrompt` 로 먼저 정하게 한다. `할 일` 로 되돌리는 건 자유. 새로운 상태 변경 경로를 만들면 같은 규칙을 적용한다.
- **업무 종류는 팀별 라벨**: 색은 라벨(`labels` 테이블, `src/lib/types.ts` 의 `DEFAULT_LABELS`)이 정한다. `schedules.category` 에는 라벨 id 가 들어간다. 기본 id `deadline`·`work`·`leave`·`etc` 는 기존 데이터와 호환되므로 바꾸지 않는다. `etc`(기타)는 삭제 불가이고, 라벨을 지우면 그 일정은 `etc` 로 옮겨진다.
- **라벨 유형이 동작을 정한다**: `task`(체크박스·D-day·보드 기본 표시), `leave`(부재자 목록, 시간 없으면 종일), `normal`. 종류 이름으로 `category === 'deadline'` 같은 비교를 하지 말고 `useLabels().kindOf()` 를 쓴다.
- **Tailwind 클래스는 문자열을 통째로 적는다**: 라벨 색(`COLORS`)처럼 `bg-${color}-500` 형태로 조립하면 빌드에서 사라진다.
- **스키마를 바꾸면**: `supabase/schema.sql` 을 수정하고, 이미 만든 DB 는 SQL Editor 에서 다시 실행해야 한다는 걸 사용자에게 알린다. (재실행해도 안전하게 `if not exists` / `drop … if exists` 로 쓴다.)
- **월간 뷰 밀도**: 한 주 높이에 따라 글씨·막대 크기를 3단계로 줄이고(`MonthView.tsx` 의 `density`), 칸에 안 들어가는 일정은 `+N` 으로 접는다. 창이 작아져도 스크롤 없이 한 화면에 맞아야 한다(아주 낮은 창만 예외).
- **자연어 파서**: `parseInput` 은 순수 함수로 유지한다(나중에 AI 서버 호출로 보강할 수 있게). 표현을 추가·수정하면 `scripts/parser-cases.ts` 에 케이스를 같이 추가한다. AI(Claude API) 연동은 비용 때문에 보류 중이며, 붙인다면 정규식 파서를 예비로 남기는 하이브리드로 한다.
- **담당자 아바타(사진)는 추후 처리**: 지금 보드 카드는 담당자 이름만 글자로 보여준다. 사진·아바타는 사용자가 나중에 하기로 했으니 먼저 만들지 않는다.
- **가입·승인**: 이메일+비밀번호로 가입하며 확인 메일은 보내지 않는다(Supabase 'Confirm email' 꺼 둠). 최초 가입자가 팀장(`create_team`)이고, 이후 가입자는 `request_join` 으로 승인 대기(`status='pending'`)가 되어 팀 데이터를 못 읽고, 팀장이 `InviteModal` 에서 승인(`approve_member`)해야 쓸 수 있다. 팀 데이터 접근은 `is_team_member`(승인된 사람만)로 막는다. 역할은 `owner`(팀장)·`admin`(관리자)·`member`: 관리자는 가입 승인·거절만 하고(`is_team_admin`), 관리자 지정·해제(`set_member_role`)·팀장 넘기기(`transfer_owner`)·비밀번호 초기화는 팀장만 한다. 팀장은 항상 한 명이다. 구글·카카오 버튼은 비활성(추후).
- **오늘의 브리핑**: 앱을 하루 처음 열면 자동으로 뜨는 카드(`BriefingModal`). 담당자와 상관없이 팀 전체 기준이고(내 이름은 인사말에만 쓴다), 줄마다 담당자 이름을 보여준다. 내용 계산은 순수 함수 `buildBriefing`(`src/lib/briefing.ts`)이고 `npm run test:briefing` 으로 시험한다. 닫으면 오늘은 다시 안 뜨고(`localStorage` `briefing-last`), '다시 보지 않기'는 자동 표시를 끈다(`briefing-off`). 상단 바 버튼으로는 언제든 연다.
- **스크롤바**: 평소엔 보이지 않고 마우스를 올릴 때만 연하게 보이게 전역 CSS(`src/index.css`)로 처리했다. 개별 요소에서 스크롤바를 다시 꾸미지 않는다.
