-- =====================================================================
-- 둘러보기팀 샘플 일정 (supabase/seed-browse.sql)
--   · 로그인 없이 '둘러보기'로 들어온 사람이 보는 '둘러보기팀'(코드 BROWSE)에 2026년 11월·12월 일정을 월마다 20건씩, 모두 40건 넣는다
--   · 순서: 팀(둘러보기팀) → 팀원(홍길동, 고정 id 00000000-0000-4000-8000-0000000000a1) → 일정. 일정의 담당자는 모두 홍길동의 id 다. 종일 일정은 없다
--   · 실제 팀의 데이터와 무관하다. 실행하면 둘러보기팀의 기존 일정은 지우고 다시 넣으므로 여러 번 실행해도 결과는 같다
--   · 먼저 schema.sql 을 실행해 테이블이 만들어져 있어야 한다. 이 파일이 팀과 팀원까지 만든다
-- 사용법: Supabase 대시보드 → SQL Editor 에 전체를 붙여 넣고 Run
-- =====================================================================
do $$
declare
  hid constant uuid := '00000000-0000-4000-8000-0000000000a1';   -- 홍길동의 계정 id (고정)
  tid uuid;
begin
  -- 1) 팀: 둘러보기팀(코드 BROWSE). 로그인 없이 읽게 열리는 팀은 이것 하나뿐이다
  update public.teams set is_public = false where is_public and code <> 'BROWSE';
  insert into public.teams (name, code, is_public) values ('둘러보기팀', 'BROWSE', true)
    on conflict (code) do update set name = excluded.name, is_public = true;
  select id into tid from public.teams where code = 'BROWSE';

  -- 2) 팀원: 홍길동 한 명. 비밀번호가 없는 계정이라 아무도 이 이름으로 로그인할 수 없다
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (hid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'browse-demo@example.invalid', '', now(),
            '{"provider":"email","providers":["email"]}', '{"full_name":"홍길동"}', now(), now())
    on conflict (id) do nothing;
  insert into public.team_members (team_id, user_id, display_name, role, status)
    values (tid, hid, '홍길동', 'owner', 'approved')
    on conflict (team_id, user_id) do update set display_name = '홍길동', status = 'approved';

  -- 3) 일정: 담당자는 모두 홍길동의 id
  delete from public.schedules where team_id = tid;

  insert into public.schedules
    (team_id, title, category, start_date, end_date, start_time, end_time, is_all_day, status, assignee_ids, memo)
  values
    (tid, '비품 구매', 'etc', '2026-11-02', '2026-11-02', '14:30', '16:30', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '사례 수퍼비전', 'meeting', '2026-11-02', '2026-11-02', '13:30', '14:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '지역 순회 방문', 'visit', '2026-11-02', '2026-11-02', '15:30', '17:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '지역 박람회 참여', 'event', '2026-11-03', '2026-11-05', '09:00', '16:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '사례 수퍼비전', 'meeting', '2026-11-04', '2026-11-04', '13:00', '15:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '월례회의', 'meeting', '2026-11-08', '2026-11-08', '10:00', '11:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '실적 보고 마감', 'deadline', '2026-11-12', '2026-11-12', '14:00', '16:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '지역 순회 방문', 'visit', '2026-11-12', '2026-11-12', '10:00', '11:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '서비스 연계 점검', 'work', '2026-11-14', '2026-11-14', '11:30', '13:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '가정방문 상담', 'visit', '2026-11-16', '2026-11-16', '09:30', '11:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '지역 박람회 참여', 'event', '2026-11-17', '2026-11-18', '09:00', '16:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '운영위원회 자료 마감', 'deadline', '2026-11-18', '2026-11-18', '11:00', '13:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '프로그램 평가 회의', 'meeting', '2026-11-18', '2026-11-18', '10:00', '12:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '사무실 정리', 'etc', '2026-11-19', '2026-11-19', '13:30', '15:30', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '송년 행사 준비', 'event', '2026-11-19', '2026-11-19', '13:00', '14:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '협력기관 방문', 'visit', '2026-11-19', '2026-11-19', '10:00', '12:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '가정방문 상담', 'visit', '2026-11-21', '2026-11-21', '15:00', '16:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '현장 실사 점검', 'work', '2026-11-21', '2026-11-23', '09:00', '16:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '가정방문 상담', 'visit', '2026-11-23', '2026-11-23', '13:30', '15:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '프로그램 평가 회의', 'meeting', '2026-11-24', '2026-11-24', '10:00', '12:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '사무실 정리', 'etc', '2026-12-01', '2026-12-01', '16:30', '17:30', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '서비스 연계 점검', 'work', '2026-12-03', '2026-12-03', '13:30', '15:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '신규 사례 초기상담', 'work', '2026-12-04', '2026-12-04', '10:00', '12:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '기관 협력 회의', 'meeting', '2026-12-05', '2026-12-05', '09:00', '10:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '직무 심화 교육', 'edu', '2026-12-05', '2026-12-06', '09:00', '18:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '사례 수퍼비전', 'meeting', '2026-12-06', '2026-12-06', '14:00', '16:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '사례 기록 정리', 'work', '2026-12-09', '2026-12-09', '15:30', '17:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '월간 보고서 마감', 'deadline', '2026-12-13', '2026-12-13', '12:30', '13:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '월례회의', 'meeting', '2026-12-13', '2026-12-13', '10:30', '12:30', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '종사자 워크숍', 'event', '2026-12-18', '2026-12-18', '13:00', '15:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '프로그램 평가 회의', 'meeting', '2026-12-18', '2026-12-18', '14:00', '16:00', false, 'done', array[hid], '[샘플] 둘러보기용'),
    (tid, '사례 기록 정리', 'work', '2026-12-19', '2026-12-19', '09:30', '11:30', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '기관 협력 회의', 'meeting', '2026-12-20', '2026-12-20', '14:30', '16:00', false, 'in_progress', array[hid], '[샘플] 둘러보기용'),
    (tid, '집중 사례 점검', 'work', '2026-12-22', '2026-12-24', '09:30', '16:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '직무 교육', 'edu', '2026-12-26', '2026-12-26', '12:30', '14:30', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '프로그램 운영 준비', 'work', '2026-12-26', '2026-12-26', '16:30', '18:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '직무 심화 교육', 'edu', '2026-12-27', '2026-12-29', '10:00', '16:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '협력기관 합동 방문', 'visit', '2026-12-27', '2026-12-28', '09:30', '18:00', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '서비스 연계 점검', 'work', '2026-12-28', '2026-12-28', '11:30', '12:30', false, 'todo', array[hid], '[샘플] 둘러보기용'),
    (tid, '월례회의', 'meeting', '2026-12-28', '2026-12-28', '16:30', '18:00', false, 'todo', array[hid], '[샘플] 둘러보기용');
end $$;
