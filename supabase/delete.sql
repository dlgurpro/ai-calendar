-- =====================================================================
-- 데이터 전체 삭제 (supabase/delete.sql)  ·  개발·시험용, 되돌릴 수 없음
--   · 테이블·함수·정책 같은 구조는 그대로 두고, 안에 든 데이터만 지운다
--   · 지우는 것: 일정, 업무 종류, 팀원, 팀, 운영자 등록, 로그인 계정 전부, 예전 백업 테이블
--   · 지운 뒤 기본 팀 '상담 사례 관리 팀'(CASE01)만 빈 팀으로 다시 만든다
-- 사용법: Supabase 대시보드 → SQL Editor 에 전체를 붙여 넣고 Run
-- 지운 뒤 시작하는 순서:
--   1) 앱에서 운영자 이메일로 가입 (팀 선택 화면에서 어느 팀에도 가입 신청하지 않는다)
--   2) insert into public.app_admins (user_id) select id from auth.users where email = '운영자 이메일';
--   3) seed-browse.sql 실행 (둘러보기팀·홍길동·샘플 일정)
--   4) 평소 쓸 계정을 따로 가입 → 'CASE01' 에 가입 신청하면 첫 신청자가 팀장
--   5) (선택) seed.sql 실행
-- =====================================================================

-- 예전 백업 테이블 삭제
drop table if exists public._bak_schedules, public._bak_labels, public._bak_team_members, public._bak_teams;

-- 앱 데이터 삭제: 팀을 비우면 딸린 일정·업무 종류·팀원도 함께 지워진다
truncate table public.schedules, public.labels, public.team_members, public.teams cascade;

-- 로그인 계정 삭제 (운영자 등록 app_admins 도 함께 지워진다)
--   운영자 계정만 남기고 싶으면 아래 줄 대신 이 줄을 쓴다:
--   delete from auth.users where id not in (select user_id from public.app_admins);
delete from auth.users;

-- 기본 팀 다시 만들기 (승인된 팀원이 없는 빈 팀)
insert into public.teams (name, code) values ('상담 사례 관리 팀', 'CASE01')
  on conflict (code) do nothing;

-- 확인: 팀 1, 나머지는 모두 0
select (select count(*) from public.teams) as 팀, (select count(*) from public.team_members) as 팀원,
       (select count(*) from public.schedules) as 일정, (select count(*) from public.labels) as 업무종류,
       (select count(*) from auth.users) as 계정, (select count(*) from public.app_admins) as 운영자;
