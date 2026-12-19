-- =====================================================================
-- 데이터 전체 삭제 (supabase/delete.sql)  ·  개발·시험용, 되돌릴 수 없음
--   · 테이블·함수·정책 같은 구조는 그대로 두고, 안에 든 데이터만 지운다
--   · 지우는 것: 일정, 업무 종류, 팀원, 팀(기본 팀 CASE01 포함), 운영자 등록, 로그인 계정 전부, 예전 백업 테이블
--   · 팀도 하나도 남지 않는다. 팀은 운영자가 새로 만든다
-- 사용법: Supabase 대시보드 → SQL Editor 에 전체를 붙여 넣고 Run
-- 지운 뒤 시작하는 순서:
--   1) 앱에서 운영자 이메일로 가입 (팀 선택 화면에서 어느 팀에도 가입 신청하지 않는다)
--   2) insert into public.app_admins (user_id) select id from auth.users where email = '운영자 이메일';
--   3) seed-browse.sql 실행 (둘러보기팀·홍길동·샘플 일정)
--   4) 운영자로 로그인해 팀을 만든다
--   5) 평소 쓸 계정을 따로 가입 → 그 팀에 가입 신청하면 첫 신청자가 팀장
--   6) (선택) seed.sql 실행
-- =====================================================================

-- 예전 백업 테이블 삭제 (구조에 속하지 않는 임시 복사본이라 테이블째 지운다)
drop table if exists public._bak_schedules, public._bak_labels, public._bak_team_members, public._bak_teams;

-- public 스키마의 모든 테이블을 비운다 (테이블 목록을 직접 찾아서 지우므로 빠지는 테이블이 없다)
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('truncate table public.%I restart identity cascade', r.tablename);
  end loop;
end $$;

-- 로그인 계정 삭제 (계정에 딸린 로그인 기록·세션도 함께 지워진다)
delete from auth.users;

-- 확인: 모든 테이블의 행 수가 0 이어야 한다
select table_name as 테이블,
       (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', table_name), false, true, '')))[1]::text::int as 행수
  from information_schema.tables
 where table_schema = 'public' and table_type = 'BASE TABLE'
 union all select 'auth.users', count(*) from auth.users
 order by 1;
