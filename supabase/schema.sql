-- =====================================================================
-- 팀 공유 캘린더 스키마
-- 사용법: Supabase 프로젝트의 SQL Editor 에 이 파일 전체를 붙여 넣고 Run.
--
--        ⚠⚠ 실행할 때마다 기존 테이블을 모두 지우고 처음부터 다시 만든다. 일정·팀·팀원·업무 종류·운영자 등록 데이터가 모두 사라진다.
--        (로그인 계정 auth.users 는 지우지 않는다. 계정까지 비우려면 delete.sql 을 쓴다)
--        지운 뒤에는 최고 운영자를 다시 등록해야 한다. 등록하는 SQL 은 아래 '운영자와 가입 코드' 설명에 있다.
--        함수 하나만 바꿔 반영하고 싶을 때는 이 파일 전체가 아니라 그 함수의 create or replace function 부분만 실행한다.
--        이 파일은 테이블·함수·트리거·정책만 만들고, 팀·일정 같은 데이터는 만들지 않는다. (샘플은 seed.sql, seed-browse.sql)
--
-- 구성
--   1. 팀            teams
--   2. 팀원          team_members  (가입 신청·승인 상태 포함)
--   3. 일정          schedules     (+ 상태 동기화 트리거)
--   4. 업무 종류     labels        (팀마다 이름·색·유형을 직접 관리)
--   5. 접근 제한     RLS (승인된 팀원만 팀 데이터를 읽고 쓴다)
--   6. 가입·승인     create_team / request_join(가입 코드) / approve_member / 운영자 관리 …
--   7. 실시간        Realtime (다른 팀원이 고치면 내 화면도 바로 바뀜)
--   0. 초기화      기존 테이블 삭제
-- =====================================================================

-- UUID 를 만드는 gen_random_uuid() 에 쓰는 확장
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- 0. 초기화: 기존 테이블을 모두 지운다 (딸린 정책·트리거·인덱스도 함께 사라진다)
--    예전 버전이 남긴 _bak_ 백업 테이블도 지운다. 함수는 아래에서 create or replace 로 다시 만든다.
-- ---------------------------------------------------------------------
drop table if exists public.comment_reactions, public.comment_notifications, public.schedule_assignment_notifications cascade;
drop table if exists public.schedule_comments cascade;
drop table if exists public.required_password_changes cascade;
drop table if exists public.team_drive_connections, public.team_drive_oauth_states, public.team_drive_files, public.team_drive_schedule_folders cascade;
drop table if exists public.schedules cascade;
drop table if exists public.labels cascade;
drop table if exists public.team_members cascade;
drop table if exists public.app_admins cascade;
drop table if exists public.team_codes cascade;
drop table if exists public.join_attempts cascade;
drop table if exists public.teams cascade;
drop table if exists public._bak_schedules, public._bak_labels, public._bak_team_members, public._bak_teams;

-- ---------------------------------------------------------------------
-- 1. 팀
--    팀은 여러 개일 수 있다. 가입한 사람이 팀을 고르거나(가입 신청) 새로 만든다. (6번 참고)
--    다른 테이블은 모두 team_id 로 팀을 구분한다. code 는 사람이 보고 구분하기 위한 짧은 팀 코드다.
-- ---------------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,                 -- 팀 이름 (같은 이름의 팀이 있을 수 있어서 code 로 구분한다)
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),  -- 짧은 팀 코드 (예: 3F2A9C)
  -- 로그인 없이 '둘러보기'로 일정을 읽게 열어 둔 팀인지. 둘러보기팀(코드 BROWSE) 하나만 true 다
  is_public boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,   -- 이 팀을 만든 사람(운영자·팀장). 첫 팀장이 들어오기 전까지 가입 코드를 다시 볼 수 있게 한다
  created_at timestamptz not null default now()
);
-- 둘러보기로 열 수 있는 팀은 하나뿐이다 (둘러보기팀 고정). 두 번째 팀을 켜려고 하면 오류가 난다
create unique index if not exists teams_one_public_idx on public.teams ((true)) where is_public;


-- ---------------------------------------------------------------------
-- 2. 팀원
--    로그인 계정(auth.users) 한 명당 한 행. 가입 신청한 사람도 여기에 들어오고
--    status 로 '승인 대기'와 '사용 가능'을 구분한다.
--    이 테이블은 직접 쓰기(insert/update/delete) 정책이 없다. 6번의 함수로만 바꿀 수 있다.
-- ---------------------------------------------------------------------
create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,  -- Supabase 로그인 계정
  display_name text not null,         -- 팀원에게 보이는 이름 (가입할 때 입력한 이름)
  job_title text,                     -- 직급(본인이 내 정보에서 자유롭게 입력, 선택). 팀 안에서의 정보라 새로 가입하면 비워진다
  avatar_url text,                    -- 프로필 사진 주소. 이메일 가입은 비어 있고, 나중에 구글·카카오 로그인이나 사진 업로드를 붙이면 채워진다
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),  -- owner = 팀장, admin = 팀장직무대행(팀장과 같은 권한. 단, 팀장 넘기기와 팀장을 대상으로 한 처리는 불가), member = 일반 팀원
  -- 가입 상태: pending = 팀장 승인 대기(팀 데이터를 못 봄), approved = 사용 가능,
  --           left = 팀을 떠남(행은 지우지 않는다. 옛 일정의 담당자 이름이 계속 보이게 하려는 것이고, 팀 데이터는 못 봄)
  status text not null default 'approved' check (status in ('pending', 'approved', 'left')),
  color text,                         -- (예약) 팀원별 색. 지금은 쓰지 않음
  primary key (team_id, user_id)
);
-- 한 사람은 한 팀에만 속할 수 있다: 승인 대기·승인 상태는 사람당 하나뿐이고, 떠난 기록(left)은 여러 개 남을 수 있다
create unique index if not exists team_members_one_team_idx on public.team_members (user_id) where status <> 'left';



-- ---------------------------------------------------------------------
-- 팀장은 팀마다 한 명 (동시에 가입·넘기기를 해도 두 명이 되지 않게)
create unique index if not exists team_members_one_owner_idx
  on public.team_members (team_id) where role = 'owner' and status = 'approved';

-- 3. 일정
--    달력·주간·보드에 나오는 모든 항목. 보드의 '할 일/진행 중/완료'도 이 테이블의 status 다.
-- ---------------------------------------------------------------------
create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  title text not null,                          -- 제목
  category text not null default 'etc',         -- 업무 종류. labels.id 값이 들어간다 ('deadline', 'work', 'etc' …)
  start_date date not null,                     -- 시작일
  end_date date not null,                       -- 종료일 (하루짜리는 시작일과 같음)
  start_time time,                              -- 시작 시각 (없으면 시간 미정)
  end_time time,                                -- 종료 시각
  is_all_day boolean not null default false,    -- 종일 여부 (달력에 막대로 표시)
  is_completed boolean not null default false,  -- 완료 여부. status 와 항상 같이 움직인다 (아래 트리거)
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),  -- 보드 단계
  assignee_ids uuid[] not null default '{}',    -- 담당자의 계정 id(team_members.user_id) 목록 (여러 명 가능). 이름이 아니라 id 라서 이름을 바꿔도 그대로다
  memo text,                                    -- 메모
  created_by uuid references auth.users(id) default auth.uid(),  -- 만든 사람 (자동으로 현재 로그인 계정)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),                 -- 트리거가 수정할 때마다 갱신
  check (end_date >= start_date)                -- 종료일이 시작일보다 빠를 수 없음
);

-- 달력에서 '이 팀의 이 기간 일정'을 빨리 찾기 위한 색인
create index if not exists schedules_team_date_idx on public.schedules (team_id, start_date, end_date);
-- 보드에서 '이 팀의 단계별 일정'을 빨리 찾기 위한 색인
create index if not exists schedules_team_status_idx on public.schedules (team_id, status);

-- 교육·행사·연차·휴가(기본 라벨 id)가 지금(한국 시간) 있어야 할 상태. 그 밖의 종류는 null.
--   시작 전 'todo', 시작했으면 'in_progress', 끝났으면 'done'. 종일이거나 시각이 없으면 시작일 0시에 시작해 종료일이 다 지나면 끝난다.
--   앱의 types.ts(autoStatus)와 같은 규칙이다.
drop function if exists public.is_auto_done_due(text, date, time, boolean);
create or replace function public.auto_schedule_status(category text, start_date date, start_time time, end_date date, end_time time, is_all_day boolean)
returns text language sql stable set search_path = public as $$
  select case
    when category not in ('edu', 'event', 'leave', 'vacation') then null
    when end_date + (case when is_all_day then time '24:00' else coalesce(end_time, time '24:00') end) <= (now() at time zone 'Asia/Seoul') then 'done'
    when start_date + (case when is_all_day then time '00:00' else coalesce(start_time, time '00:00') end) <= (now() at time zone 'Asia/Seoul') then 'in_progress'
    else 'todo'
  end;
$$;

-- 상태 동기화 트리거: status(보드)와 is_completed(체크박스)를 서로 맞추고 updated_at 을 갱신한다.
--   · 체크박스로 완료하면 status = 'done',  보드에서 완료로 옮기면 is_completed = true
--   · 완료를 해제하면 status 는 'todo' 로 돌아간다 (진행 중이던 것도 할 일로)
create or replace function public.sync_schedule_status()
returns trigger language plpgsql as $$
declare auto text := public.auto_schedule_status(new.category, new.start_date, new.start_time, new.end_date, new.end_time, new.is_all_day);
begin
  if tg_op = 'INSERT' then
    -- 교육·행사·연차·휴가는 이미 시작했거나 끝난 날짜로 만들면 그에 맞는 상태로 시작한다
    if new.status = 'todo' and not new.is_completed and auto is not null then
      new.status := auto;
    end if;
    -- 새로 만들 때: 둘 중 하나만 완료로 들어와도 둘 다 완료로 맞춤
    if new.status = 'done' then
      new.is_completed := true;
    elsif new.is_completed then
      new.status := 'done';
    end if;
  else
    if new.status is distinct from old.status then
      -- 보드에서 단계를 바꾼 경우 → 체크박스를 따라가게 함
      new.is_completed := (new.status = 'done');
    elsif new.is_completed is distinct from old.is_completed then
      -- 체크박스를 바꾼 경우 → 단계를 따라가게 함
      if new.is_completed then
        new.status := 'done';
      elsif old.status = 'done' then
        new.status := 'todo';
      end if;
    end if;
    -- 교육·행사·연차·휴가의 날짜·시각을 바꾸면 (상태를 직접 바꾼 게 아니면) 새 날짜에 맞는 상태로 다시 정한다
    if auto is not null
       and new.status is not distinct from old.status
       and (new.start_date, new.start_time, new.end_date, new.end_time, new.is_all_day)
           is distinct from (old.start_date, old.start_time, old.end_date, old.end_time, old.is_all_day) then
      new.status := auto;
      new.is_completed := (auto = 'done');
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists schedules_sync_status on public.schedules;
create trigger schedules_sync_status
  before insert or update on public.schedules
  for each row execute function public.sync_schedule_status();


-- ---------------------------------------------------------------------
-- 4. 업무 종류(라벨)
--    '마감', '업무', '회의', '연차' 같은 종류. 팀이 직접 추가·수정·삭제한다.
--    색과 동작(체크박스가 있는 할 일인지, 부재자 목록에 들어가는지)이 여기서 정해진다.
--    기본값(마감·업무·회의·방문·교육·행사·연차·휴가·기타)은 앱이 처음 접속할 때 채워 넣는다.
-- ---------------------------------------------------------------------
create table if not exists public.labels (
  team_id uuid not null references public.teams(id) on delete cascade,
  id text not null,                   -- 종류 id. schedules.category 에 이 값이 저장된다 ('etc' 는 삭제 불가인 기본 종류)
  name text not null,                 -- 화면에 보이는 이름
  color text not null default 'slate',  -- 색 이름 (red, orange, amber, green, teal, sky, blue, violet, pink, slate)
  -- 유형: task = 체크박스·D-day·보드 기본 표시, leave = 부재자 목록(시간 없으면 종일), normal = 일반
  kind text not null default 'normal' check (kind in ('normal', 'task', 'leave')),
  position int not null default 0,    -- 화면에 보이는 순서
  primary key (team_id, id)
);


-- ---------------------------------------------------------------------
-- 5. 접근 제한 (RLS: Row Level Security)
--    브라우저에는 공개 키(anon)가 들어 있어서 누구나 DB 에 요청을 보낼 수 있다.
--    그래서 '누가 어떤 행을 볼 수 있는지'를 DB 가 직접 판단한다. 화면에서 숨기는 것과는 다르다.
--    원칙: 팀장에게 승인받은 팀원만 이 팀의 데이터를 읽고 쓴다.
-- ---------------------------------------------------------------------

-- 지금 로그인한 사람이 이 팀의 '승인된' 팀원인가?  (승인 대기 중인 사람은 false)
-- security definer: team_members 자체의 접근 제한에 막히지 않고 확인하기 위해 함수 소유자 권한으로 실행
create or replace function public.is_team_member(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = tid and user_id = auth.uid() and status = 'approved');
$$;

-- 지금 로그인한 사람이 이 팀의 팀장인가?
-- is_team_owner: 팀장 권한이 있는가 (팀장 또는 팀장직무대행). 팀장 본인만 할 수 있는 일(팀장 넘기기)은 role = 'owner' 로 따로 검사한다.
create or replace function public.is_team_owner(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = tid and user_id = auth.uid() and role in ('owner', 'admin') and status = 'approved');
$$;

-- 지금 로그인한 사람이 이 팀의 팀장 또는 관리자인가? (가입 신청을 보고 승인·거절할 수 있는 사람)
create or replace function public.is_team_admin(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = tid and user_id = auth.uid() and role in ('owner', 'admin') and status = 'approved');
$$;

-- 테이블마다 접근 제한을 켠다. (켜 두고 정책을 안 만들면 아무도 접근 못 한다)
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.schedules enable row level security;
alter table public.labels enable row level security;

-- 테이블 권한: Supabase 는 새로 만든 테이블에 API 권한을 자동으로 주지 않으므로 여기서 직접 준다.
--   권한이 없으면 'permission denied' 가 난다. 어떤 행을 볼 수 있는지는 아래 정책(RLS)이 따로 제한한다.
--   팀·팀원은 읽기만 준다(쓰기는 6번의 함수로만). anon 읽기는 둘러보기용이다.
grant select on public.teams, public.team_members to authenticated;
grant select, insert, update, delete on public.schedules, public.labels to authenticated;
grant select on public.schedules, public.labels to anon;

-- 팀 정보: 승인된 팀원만 읽는다. (쓰기 정책 없음 → 팀 생성은 create_team 함수로만)
drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select using (public.is_team_member(id));

-- 팀원 목록 읽기:
--   · 내 행은 항상 (승인 대기 중인지 화면이 알아야 하므로)
--   · 팀장·관리자는 신청자까지 전부 (승인·거절하려면 봐야 하므로)
--   · 승인된 팀원은 다른 승인된 팀원과 떠난 팀원까지 (담당자 선택 목록용, 옛 일정의 담당자 이름 표시용. 신청자는 팀장만 보인다)
drop policy if exists members_select on public.team_members;
create policy members_select on public.team_members for select using (
  user_id = auth.uid()
  or public.is_team_admin(team_id)
  or (status in ('approved', 'left') and public.is_team_member(team_id))
);

-- 일정: 승인된 팀원은 이 팀의 일정을 보고, 만들고, 고치고, 지울 수 있다.
drop policy if exists schedules_select on public.schedules;
drop policy if exists schedules_insert on public.schedules;
drop policy if exists schedules_update on public.schedules;
drop policy if exists schedules_delete on public.schedules;
create policy schedules_select on public.schedules for select using (public.is_team_member(team_id));
create policy schedules_insert on public.schedules for insert with check (public.is_team_member(team_id));
-- using = 고칠 수 있는 행의 조건, with check = 고친 뒤 결과가 만족해야 하는 조건 (다른 팀으로 옮기지 못하게)
create policy schedules_update on public.schedules for update
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy schedules_delete on public.schedules for delete using (public.is_team_member(team_id));

-- 업무 종류: 승인된 팀원 모두 보고 추가·수정·삭제할 수 있다.
create or replace function public.move_schedules_of_deleted_label()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- 팀을 지우는 중이면 그대로 둔다
  if not exists (select 1 from public.teams where id = old.team_id) then return old; end if;
  if old.id = 'etc' then raise exception '기타 종류는 지울 수 없어요' using errcode = '42501'; end if;
  update public.schedules set category = 'etc' where team_id = old.team_id and category = old.id;
  return old;
end $$;
revoke all on function public.move_schedules_of_deleted_label() from public;
drop trigger if exists labels_move_schedules on public.labels;
create trigger labels_move_schedules before delete on public.labels
  for each row execute function public.move_schedules_of_deleted_label();

drop policy if exists labels_all on public.labels;
create policy labels_all on public.labels for all
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));

-- 상태·담당자 변경 제한: 담당자가 정해진 일정의 상태(보드 단계·완료)와 담당자는 그 일정의 담당자와 팀장만 바꿀 수 있다.
--   · 담당자가 아직 없는 일정은 누구나 (담당자를 정하며 상태를 바꾸는 흐름이 필요해서)
--   · 제목·날짜·메모 같은 다른 항목은 팀원 누구나 고칠 수 있다
--   · 로그인 정보가 없는 호출(SQL Editor 에서 직접 실행하는 샘플 데이터 등)은 검사하지 않는다
create or replace function public.guard_schedule_assignee()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null then return new; end if;
  -- 교육·행사·연차·휴가를 시각에 맞는 상태로 바꾸는 것은 담당자가 아니어도 된다 (자동 처리. 담당자는 그대로여야 한다)
  if new.assignee_ids is not distinct from old.assignee_ids
     and new.is_completed is not distinct from old.is_completed
     and new.status is distinct from old.status
     and (new.status = 'done' or old.status = 'todo')
     and new.status = public.auto_schedule_status(old.category, old.start_date, old.start_time, old.end_date, old.end_time, old.is_all_day) then
    return new;
  end if;
  if new.status is distinct from old.status
     or new.is_completed is distinct from old.is_completed
     or new.assignee_ids is distinct from old.assignee_ids then
    if cardinality(old.assignee_ids) > 0
       and not coalesce(auth.uid() = any (old.assignee_ids), false)
       and not public.is_team_owner(old.team_id) then
      raise exception '담당자와 팀장·팀장직무대행만 상태·담당자를 바꿀 수 있어요' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- 이름이 sync 트리거(schedules_sync_status)보다 알파벳 앞이라, 클라이언트가 보낸 값 그대로를 먼저 검사한다
drop trigger if exists schedules_guard_assignee on public.schedules;
create trigger schedules_guard_assignee
  before update on public.schedules
  for each row execute function public.guard_schedule_assignee();

-- 교육·행사·연차·휴가의 상태를 시각에 맞춘다(시작 → 진행 중, 종료 → 완료). 앱이 열릴 때와 열려 있는 동안 주기적으로 부른다.
--   앞으로만 넘긴다(직접 먼저 완료한 것은 되돌리지 않는다). 내 팀의 일정만 바꾸고, 바꾼 수를 돌려준다.
create or replace function public.complete_past_schedules()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update public.schedules s
     set status = public.auto_schedule_status(s.category, s.start_date, s.start_time, s.end_date, s.end_time, s.is_all_day)
   where public.is_team_member(s.team_id)
     and case public.auto_schedule_status(s.category, s.start_date, s.start_time, s.end_date, s.end_time, s.is_all_day)
           when 'done' then s.status <> 'done'
           when 'in_progress' then s.status = 'todo'
           else false
         end;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.complete_past_schedules() from public, anon;
grant execute on function public.complete_past_schedules() to authenticated;

-- 둘러보기(로그인 없이 읽기 전용): teams.is_public 이 켜진 팀만 일정과 업무 종류를 읽을 수 있다.
--   · 읽기만 열린다. 쓰기 정책은 없으므로 로그인하지 않은 사람은 아무것도 추가·수정·삭제할 수 없다.
--   · 팀 이름은 열지 않는다. 팀원 이름·사진은 아래 함수로 이름과 사진만 열고 이메일·역할은 숨긴다.
--   · 켜기: update public.teams set is_public = true;   끄기: update public.teams set is_public = false;
create or replace function public.is_public_team(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.teams where id = tid and is_public);
$$;

-- 둘러보기로 들어갈 팀의 id (공개된 팀이 없으면 null)
create or replace function public.public_team_id()
returns uuid language sql security definer stable set search_path = public as $$
  select id from public.teams where is_public order by created_at limit 1;
$$;

-- 공개된 팀의 팀원 이름·사진 (일정에 담당자 이름을 보여주려고. 떠난 팀원은 is_left = true)
drop function if exists public.public_team_members(uuid);
create or replace function public.public_team_members(tid uuid)
returns table (user_id uuid, display_name text, avatar_url text, is_left boolean)
language sql security definer stable set search_path = public as $$
  select m.user_id, m.display_name, m.avatar_url, (m.status = 'left')
    from public.team_members m
   where m.team_id = tid and m.status in ('approved', 'left') and public.is_public_team(tid)
   order by m.display_name;
$$;
grant execute on function public.is_public_team(uuid), public.public_team_id(), public.public_team_members(uuid) to anon, authenticated;

drop policy if exists schedules_public_select on public.schedules;
create policy schedules_public_select on public.schedules for select to anon using (public.is_public_team(team_id));
drop policy if exists labels_public_select on public.labels;
create policy labels_public_select on public.labels for select to anon using (public.is_public_team(team_id));


-- ---------------------------------------------------------------------
-- 6. 가입 구조: 팀을 고르거나 새로 만들고, 고른 팀은 팀장 승인
--
--   흐름
--     ① 이메일+비밀번호로 가입한다. 확인 메일은 보내지 않는다.
--        (Supabase 대시보드 Authentication → Sign In / Providers → Email 의 'Confirm email' 을 꺼 둔다)
--     ② 로그인한 사람이 아직 어느 팀에도 없으면 가입 코드를 넣어 가입 신청한다. (팀 목록은 공개하지 않는다)
--        · 새 팀: 운영자와 팀장이 create_team 으로 만든다. 팀장은 정하지 않고, 처음 가입 신청한 사람이 팀장이 된다.
--        · 가입 신청: request_join(가입 코드) 으로 '승인 대기(pending)'가 된다. 이 상태로는 팀 데이터를 못 본다.
--     ③ 팀장이 approve_member 로 승인하면 'approved' 가 되어 쓸 수 있다. reject_member 는 신청을 지운다.
--     ④ 팀을 옮기려면 leave_team 으로 지금 팀을 떠난 뒤(②로 돌아감) 다른 팀의 가입 코드를 넣는다. (한 번에 하려면 switch_team)
--        떠난 기록은 지우지 않고 status = 'left' 로 남겨서, 옛 팀 일정의 담당자 이름이 계속 보이게 한다.
--   한 사람은 한 팀에만 속한다. (team_members_one_team_idx)
--
--   아래 함수들은 모두 security definer(함수 소유자 권한)로 실행된다. team_members 에 직접 쓰기 정책이
--   없으므로, 가입·승인은 반드시 이 함수들을 거치고 함수 안에서 권한을 검사한다.
--   이름은 클라이언트가 보내지 않고 서버가 계정 정보에서 직접 꺼내므로 위조할 수 없다.
-- ---------------------------------------------------------------------

-- 내 계정의 표시 이름과 사진 주소를 돌려준다.
-- 이름: 가입할 때 넣은 이름(full_name) → 소셜 로그인이 주는 이름 → 이메일 앞부분 → '이름 없음' 순서로 사용
-- 사진: 소셜 로그인이 주는 사진 주소(없으면 null)
create or replace function public.auth_profile()
returns table (display_name text, avatar_url text)
language sql security definer stable set search_path = public, auth as $$
  select
    coalesce(
      nullif(u.raw_user_meta_data->>'full_name', ''),
      nullif(u.raw_user_meta_data->>'name', ''),
      nullif(u.raw_user_meta_data->>'nickname', ''),
      nullif(u.raw_user_meta_data->>'preferred_username', ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      '이름 없음'
    ),
    coalesce(
      nullif(u.raw_user_meta_data->>'avatar_url', ''),
      nullif(u.raw_user_meta_data->>'picture', ''),
      nullif(u.raw_user_meta_data->>'profile_image', '')
    )
  from auth.users u where u.id = auth.uid();
$$;

-- 예전 함수 정리 (시그니처가 바뀌면 or replace 로 덮어쓸 수 없어서 먼저 지운다)
drop function if exists public.team_exists();
drop function if exists public.request_join();
drop function if exists public.list_teams();   -- 가입 코드 방식으로 바뀌어 팀 목록 공개 함수는 없앴다

-- 지금 어느 팀에든 속해 있는가(승인 대기 포함)? 떠난 기록(left)은 세지 않는다.
create or replace function public.in_a_team()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where user_id = auth.uid() and status <> 'left');
$$;

-- ---------------------------------------------------------------------
-- 운영자와 가입 코드
--   · 운영자는 팀 안의 직책이 아니라 팀과 별개로 붙는 권한이다. 팀장·팀원이면서 운영자일 수도, 팀 없는 운영자 전용 계정일 수도 있다.
--   · 최고 운영자(is_root)는 한 명뿐이고 앱에서 해제할 수 없다. 처음 한 번 SQL Editor 에서 등록한다 (이메일은 이 SQL 에만 적는다):
--       insert into public.app_admins (user_id, is_root) select id, true from auth.users where email = '최고운영자@이메일';
--   · 운영자 지정·해제는 운영자와 팀장이 앱에서 한다(add_operator / remove_operator). 최고 운영자는 해제되지 않는다.
--   · 이메일이 아니라 계정 id 로 저장하므로, 나중에 같은 이메일로 다시 가입해도 운영자가 되지 않는다.
--   · 접근 제한(RLS)을 켜고 정책을 만들지 않아 앱(API)에서는 이 테이블을 직접 읽거나 쓸 수 없다. 함수로만 다룬다.
--   · 운영자가 보는 것은 팀 이름·가입 코드·팀원 수뿐이다. 다른 팀의 일정·팀원 데이터는 볼 수 없다.
--   · 가입 코드: 팀마다 하나(team_codes). 코드를 알아야 그 팀에 가입 신청할 수 있다. 팀 목록은 공개하지 않는다.
--     코드는 한 번 쓰면(가입 신청·팀 옮기기가 성공하면) 바로 새 코드로 바뀐다. 새 팀원마다 팀장이 새 코드를 알려 준다.
--     코드가 틀리면 계정이 만들어지지 않게 하려면 대시보드에서 'Before User Created' 훅에 hook_before_user_created 를 연결한다.
--     (연결하지 않아도 코드 없이는 팀에 가입 신청할 수 없다. 다만 코드 없이 계정만 만들어질 수는 있다)
-- ---------------------------------------------------------------------
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  is_root boolean not null default false     -- 최고 운영자. 한 명만, 앱에서는 해제 불가
);
create unique index if not exists app_admins_one_root_idx on public.app_admins ((true)) where is_root;
alter table public.app_admins enable row level security;

-- 팀 가입 코드: 팀마다 하나. 앱(API)에서는 직접 읽지 못하고 아래 함수로만 본다.
create table if not exists public.team_codes (
  team_id uuid primary key references public.teams(id) on delete cascade,
  code text not null unique
);
alter table public.team_codes enable row level security;

-- 가입 코드 시도 기록: 틀린 코드를 연달아 넣는 것을 막는다(10분에 5번까지). 앱에서는 읽지도 쓰지도 못한다.
create table if not exists public.join_attempts (
  user_id uuid not null,
  tried_at timestamptz not null default now()
);
create index if not exists join_attempts_user_idx on public.join_attempts (user_id, tried_at);
alter table public.join_attempts enable row level security;

-- 새 가입 코드: 예) 3F2A-9C41D7 (16진수 10자리)
create or replace function public.new_join_code()
returns text language sql volatile set search_path = public, extensions as $$
  select upper(encode(gen_random_bytes(2), 'hex')) || '-' || upper(encode(gen_random_bytes(3), 'hex'));
$$;

-- 가입 코드 비교용: 대소문자, 하이픈, 공백을 무시한다 (3f2a-9c41d7 / 3F2A9C41D7 / 3F2A 9C41D7 모두 같은 코드)
create or replace function public.norm_join_code(t text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(upper(coalesce(t, '')), '[^A-Z0-9]', '', 'g');
$$;

-- 팀을 만들면 가입 코드가 자동으로 생긴다
create or replace function public.teams_make_code()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.team_codes (team_id, code) values (new.id, public.new_join_code());
  return new;
end $$;
drop trigger if exists teams_make_code on public.teams;
create trigger teams_make_code after insert on public.teams for each row execute function public.teams_make_code();

create or replace function public.is_app_admin()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid())
$$;

-- 지금 승인된 팀장인가? (운영자 지정과 팀 만들기는 운영자 또는 팀장이 한다)
create or replace function public.is_any_owner()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where user_id = auth.uid() and role in ('owner', 'admin') and status = 'approved')
$$;

create or replace function public.can_manage_operators()
returns boolean language sql security definer stable set search_path = public as $$
  select public.is_app_admin() or public.is_any_owner()
$$;

-- 팀 만들기: 운영자와 팀장이 할 수 있다. 팀만 만들고 만든 사람은 그 팀의 팀원이 되지 않는다. 가입 코드가 함께 생겨 돌려준다.
--   팀장은 정하지 않는다. 그 코드로 처음 가입 신청한 사람이 팀장이 된다.
drop function if exists public.create_team(text);
create or replace function public.create_team(team_name text)
returns table (new_team_id uuid, new_code text)
language plpgsql security definer set search_path = public as $$
declare tid uuid; c text; nm text := btrim(coalesce(team_name, ''));
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;  -- 로그인 안 한 요청은 거절
  if not public.can_manage_operators() then raise exception 'only the operator or an owner can create teams'; end if;
  if nm = '' then raise exception 'name is empty'; end if;
  if char_length(nm) > 30 then raise exception 'name too long'; end if;
  insert into public.teams (name, created_by) values (nm, auth.uid()) returning id into tid;
  select tc.code into c from public.team_codes tc where tc.team_id = tid;
  return query select tid, c;
end $$;

-- 모든 팀의 이름·가입 코드·팀원 수: 운영자만 본다. (둘러보기팀은 뺀다)
create or replace function public.list_teams_admin()
returns table (id uuid, name text, code text, member_count bigint)
language sql security definer stable set search_path = public as $$
  select t.id, t.name, tc.code,
         (select count(*) from public.team_members m where m.team_id = t.id and m.status = 'approved')
    from public.teams t join public.team_codes tc on tc.team_id = t.id
   where public.is_app_admin() and not t.is_public
   order by t.created_at;
$$;

-- 내가 만든 팀 중 첫 팀장이 아직 들어오지 않은 팀의 이름·가입 코드. (만들 때 한 번 보고 놓쳤어도 다시 볼 수 있게)
--   첫 팀장이 들어오면 이 목록에서 빠진다. 그 뒤 코드는 그 팀의 팀장과 운영자만 본다.
create or replace function public.list_created_teams()
returns table (id uuid, name text, code text)
language sql security definer stable set search_path = public as $$
  select t.id, t.name, tc.code
    from public.teams t join public.team_codes tc on tc.team_id = t.id
   where t.created_by = auth.uid() and not t.is_public
     and not exists (select 1 from public.team_members m where m.team_id = t.id and m.status = 'approved')
   order by t.created_at desc;
$$;

-- 내 팀의 가입 코드: 그 팀의 팀장만 본다.
create or replace function public.my_team_code()
returns text language sql security definer stable set search_path = public as $$
  select tc.code from public.team_codes tc
    join public.team_members m on m.team_id = tc.team_id
   where m.user_id = auth.uid() and m.role in ('owner', 'admin') and m.status = 'approved' limit 1;
$$;

-- 가입 코드 새로 만들기: 운영자는 아무 팀(target_team)이나, 팀장은 자기 팀만. 예전 코드는 바로 쓸 수 없게 된다. 이미 가입한 팀원에게는 영향이 없다.
create or replace function public.regenerate_team_code(target_team uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare tid uuid; c text;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if public.is_app_admin() and target_team is not null then
    tid := target_team;
  elsif target_team is not null and exists (select 1 from public.teams t where t.id = target_team and t.created_by = auth.uid()
        and not exists (select 1 from public.team_members m where m.team_id = t.id and m.status = 'approved')) then
    tid := target_team;   -- 내가 만든 팀이고 아직 팀원이 한 명도 없을 때
  else
    select team_id into tid from public.team_members where user_id = auth.uid() and role in ('owner', 'admin') and status = 'approved';
  end if;
  if tid is null then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.teams where id = tid and not is_public) then raise exception 'no such team'; end if;
  c := public.new_join_code();
  update public.team_codes set code = c where team_id = tid;
  return c;
end $$;

-- 운영자 목록: 운영자와 팀장이 본다.
create or replace function public.list_operators()
returns table (user_id uuid, email text, display_name text, is_root boolean)
language sql security definer stable set search_path = public, auth as $$
  select a.user_id, u.email::text,
         coalesce((select m.display_name from public.team_members m where m.user_id = a.user_id order by (m.status = 'left') limit 1),
                  nullif(u.raw_user_meta_data->>'full_name', ''), split_part(coalesce(u.email, ''), '@', 1)),
         a.is_root
    from public.app_admins a join auth.users u on u.id = a.user_id
   where public.can_manage_operators()
   order by a.is_root desc, u.email;
$$;

-- 운영자 지정: 운영자와 팀장이 한다. 가입한 이메일로 찾는다. (팀원·팀장 신분은 그대로)
create or replace function public.add_operator(target_email text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.can_manage_operators() then raise exception 'not allowed'; end if;
  select id into uid from auth.users where lower(email) = lower(btrim(coalesce(target_email, '')));
  if uid is null then raise exception 'no such user'; end if;
  insert into public.app_admins (user_id) values (uid) on conflict (user_id) do nothing;
end $$;

-- 운영자 해제: 운영자와 팀장이 한다. 최고 운영자는 해제할 수 없다. (자기 자신을 해제하는 것은 가능)
create or replace function public.remove_operator(target_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.can_manage_operators() then raise exception 'not allowed'; end if;
  if exists (select 1 from public.app_admins where user_id = target_user and is_root) then
    raise exception 'cannot remove the root operator';
  end if;
  delete from public.app_admins where user_id = target_user;
end $$;

-- 가입 코드로 팀 찾기: 틀린 코드를 연달아 넣으면(10분에 5번) 잠깐 막는다. 맞으면 팀 id, 틀리면 null.
--   틀린 시도를 기록해야 하므로 틀렸을 때는 오류를 내지 않고 null 을 돌려준다.(오류를 내면 기록도 함께 취소된다)
create or replace function public.join_code_team(code_in text)
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; c text := public.norm_join_code(code_in);
begin
  if (select count(*) from public.join_attempts where user_id = auth.uid() and tried_at > now() - interval '10 minutes') >= 5 then
    raise exception 'too many attempts';
  end if;
  select tc.team_id into tid from public.team_codes tc join public.teams t on t.id = tc.team_id where public.norm_join_code(tc.code) = c and not t.is_public;
  if tid is null then
    delete from public.join_attempts where tried_at < now() - interval '1 day';
    insert into public.join_attempts (user_id) values (auth.uid());
  end if;
  return tid;
end $$;

-- (안에서만 쓰는 함수) 가입 신청 처리: 승인된 팀원이 아직 없는 빈 팀이면 바로 팀장, 아니면 승인 대기.
create or replace function public.join_team_by_id(target_team uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.teams where id = target_team) then raise exception 'no such team'; end if;
  if exists (select 1 from public.teams where id = target_team and is_public) then raise exception 'the browse team cannot be joined'; end if;
  if public.in_a_team() then raise exception 'already in a team: leave it first'; end if;
  select * into p from public.auth_profile();
  -- 승인해 줄 사람이 아무도 없는 빈 팀에는 처음 들어온 사람이 바로 팀장이 된다
  if not exists (select 1 from public.team_members where team_id = target_team and status = 'approved') then
    insert into public.team_members (team_id, user_id, display_name, avatar_url, role, status)
      values (target_team, auth.uid(), p.display_name, p.avatar_url, 'owner', 'approved')
      on conflict (team_id, user_id) do update
        set status = 'approved', role = 'owner', job_title = null, display_name = excluded.display_name, avatar_url = excluded.avatar_url;
    return;
  end if;
  insert into public.team_members (team_id, user_id, display_name, avatar_url, role, status)
    values (target_team, auth.uid(), p.display_name, p.avatar_url, 'member', 'pending')
    on conflict (team_id, user_id) do update
      set status = 'pending', role = 'member', job_title = null, display_name = excluded.display_name, avatar_url = excluded.avatar_url;
end $$;

-- 가입 신청: 가입 코드를 넣어야 한다. 'ok' 또는 'invalid'(코드가 맞지 않음)를 돌려준다. 가입이 되면 그 팀의 코드는 새 코드로 바뀐다.
drop function if exists public.request_join(uuid);
create or replace function public.request_join(join_code text)
returns text language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  tid := public.join_code_team(join_code);
  if tid is null then return 'invalid'; end if;
  perform public.join_team_by_id(tid);
  update public.team_codes set code = public.new_join_code() where team_id = tid;   -- 한 번 쓰인 코드는 새 코드로 바뀐다
  return 'ok';
end $$;

-- 가입 코드가 맞는지만 확인한다 (true / false). 가입 화면이 계정을 만들기 '전에' 부른다. 로그인하지 않은 사람도 부를 수 있다.
--   · 맞는 팀이 있는지만 알려 주고, 팀 이름이나 다른 정보는 돌려주지 않는다. 틀린 코드면 화면이 계정을 만들지 않고 다시 입력하게 한다.
--   · 화면을 거치지 않는 요청까지 막는 건 아래 훅(hook_before_user_created)의 일이다.
create or replace function public.check_join_code(code_in text)
returns boolean language sql security definer stable set search_path = public as $$
  select not exists (select 1 from public.app_admins) or exists (
    select 1 from public.team_codes tc join public.teams t on t.id = tc.team_id
     where public.norm_join_code(tc.code) = public.norm_join_code(code_in) and not t.is_public
  );
$$;
revoke execute on function public.check_join_code(text) from public;
grant execute on function public.check_join_code(text) to anon, authenticated;

-- 가입 직전 검사(Before User Created 훅): 가입 요청에 담긴 가입 코드가 맞아야 계정이 만들어진다.
--   · 코드는 가입 요청의 user_metadata.join_code 로 온다. 틀리거나 없으면 가입을 거절한다.
--   · 운영자가 한 명도 없는 처음에는 코드 없이 가입할 수 있다. (최고 운영자 계정을 만들기 위해서)
--   · 대시보드 Authentication → Hooks → Before User Created 에서 이 함수를 고른다.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c text := public.norm_join_code(event->'user'->'user_metadata'->>'join_code');
begin
  if not exists (select 1 from public.app_admins) then return '{}'::jsonb; end if;
  if exists (select 1 from public.team_codes tc join public.teams t on t.id = tc.team_id where public.norm_join_code(tc.code) = c and not t.is_public) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', '가입 코드가 맞지 않아요.'));
end $$;

-- 함수 실행 권한: 안에서만 쓰는 함수와 훅은 앱(API)에서 부르지 못하게 한다.
revoke execute on function public.new_join_code(), public.teams_make_code(), public.join_code_team(text), public.join_team_by_id(uuid),
  public.hook_before_user_created(jsonb) from public, anon, authenticated;
do $$ begin
  grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
exception when undefined_object then null;   -- supabase_auth_admin 이 없는 환경(Supabase 가 아닌 곳)에서는 건너뛴다
end $$;
revoke execute on function public.create_team(text), public.list_teams_admin(), public.my_team_code(), public.regenerate_team_code(uuid),
  public.list_operators(), public.add_operator(text), public.remove_operator(uuid), public.request_join(text), public.list_created_teams() from public, anon;
grant execute on function public.create_team(text), public.list_teams_admin(), public.my_team_code(), public.regenerate_team_code(uuid),
  public.list_operators(), public.add_operator(text), public.remove_operator(uuid), public.request_join(text), public.list_created_teams() to authenticated;

-- 팀 떠나기: 승인 대기 중이면 신청을 취소(행 삭제)하고, 승인된 팀원이면 status = 'left' 로 바꾼다.
--   · 떠나도 그 팀 일정에 지정된 담당자(내 id)는 그대로 남는다. 바꾸려면 그 팀의 팀장이 바꾼다.
--   · 팀장은 먼저 팀장을 넘겨야(transfer_owner) 떠날 수 있다. 팀장은 항상 한 명이어야 해서다.
create or replace function public.leave_team()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into r from public.team_members where user_id = auth.uid() and status <> 'left';
  if not found then return; end if;
  if r.status = 'pending' then
    delete from public.team_members where team_id = r.team_id and user_id = auth.uid();
  elsif r.role = 'owner' then
    raise exception 'the owner must transfer ownership first';
  else
    update public.team_members set status = 'left', role = 'member' where team_id = r.team_id and user_id = auth.uid();
  end if;
end $$;

-- 팀 옮기기(본인): 옮길 팀의 가입 코드를 넣으면 지금 팀을 떠나는 것과 그 팀에 가입 신청하는 것을 한 번에 처리한다.
--   · 코드가 틀리면 아무것도 바꾸지 않고 'invalid' 를 돌려준다. 맞으면 'ok'. 운영자 권한 등 다른 권한은 그대로다.
--   · handover_to 를 주면 떠나는 팀에서 내가 맡은 완료되지 않은 일정을 그 사람(그 팀의 승인된 팀원)에게 넘긴다.
--   · 중간에 실패하면(팀장이라 못 떠나는 경우 등) 전체가 취소되어 원래 팀에 그대로 남는다.
drop function if exists public.switch_team(uuid);
drop function if exists public.switch_team(text);
create or replace function public.switch_team(join_code text, handover_to uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare tid uuid; cur uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  tid := public.join_code_team(join_code);
  if tid is null then return 'invalid'; end if;
  select team_id into cur from public.team_members where user_id = auth.uid() and status <> 'left';
  if cur = tid then raise exception 'already in this team'; end if;
  if handover_to is not null and cur is not null then perform public.handover_open_schedules(cur, auth.uid(), handover_to); end if;
  perform public.leave_team();
  perform public.join_team_by_id(tid);
  update public.team_codes set code = public.new_join_code() where team_id = tid;   -- 한 번 쓰인 코드는 새 코드로 바뀐다
  return 'ok';
end $$;
revoke execute on function public.switch_team(text, uuid) from public, anon;
grant execute on function public.switch_team(text, uuid) to authenticated;

-- 신청 승인: 팀장·관리자만 가능. 승인 대기 중인 사람을 사용 가능(approved)으로 바꾼다.
create or replace function public.approve_member(member_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.team_members set status = 'approved'
    where user_id = member_user_id and status = 'pending'
      and public.is_team_admin(team_id);   -- 호출한 사람이 팀장 또는 관리자여야 함
  -- 바뀐 행이 없으면(권한이 없거나, 대기 중인 신청이 없으면) 오류
  if not found then raise exception 'only an owner or admin can approve a pending request'; end if;
end $$;

-- 신청 거절: 팀장·관리자만 가능. 승인 대기 중인 신청 기록을 지운다. (이미 승인된 팀원은 지우지 않는다)
create or replace function public.reject_member(member_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.team_members
    where user_id = member_user_id and status = 'pending'
      and public.is_team_admin(team_id);
end $$;

-- 내 정보 동기화: 로그인할 때마다 호출한다. 계정의 이름·사진이 바뀌었으면 팀원 정보에도 반영한다.
create or replace function public.sync_my_profile()
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then return; end if;
  select * into p from public.auth_profile();
  update public.team_members set display_name = p.display_name, avatar_url = p.avatar_url
    where user_id = auth.uid() and status <> 'left';  -- 떠난 팀의 기록(옛 이름)은 그대로 둔다
end $$;


-- 내 이름 바꾸기: 팀원 목록의 이름을 바꾼다. (일정의 담당자는 이름이 아니라 계정 id 로 저장하므로 일정은 건드리지 않는다)
-- 클라이언트는 먼저 계정 정보(full_name)를 바꾼 뒤 이 함수를 호출한다. (sync_my_profile 이 예전 이름으로 되돌리지 않게)
create or replace function public.rename_me(new_name text)
returns void language plpgsql security definer set search_path = public as $$
declare m record; nm text := btrim(new_name);
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if nm is null or nm = '' then raise exception 'name is empty'; end if;
  select team_id, display_name into m from public.team_members where user_id = auth.uid() and status = 'approved';
  if not found then raise exception 'not an approved member'; end if;
  if nm = m.display_name then return; end if;
  -- 같은 팀에 같은 이름이 있으면 화면에서 사람이 구분되지 않으므로 거절
  if exists (select 1 from public.team_members where team_id = m.team_id and display_name = nm and user_id <> auth.uid() and status <> 'left') then
    raise exception 'name already used';
  end if;
  update public.team_members set display_name = nm where user_id = auth.uid() and status <> 'left';
end $$;

-- 내 직급 바꾸기: 본인이 내 정보에서 자유롭게 입력한다(선택). 20자까지, 비우면 직급이 없어진다. 같은 팀의 팀원에게 보인다.
create or replace function public.set_my_job_title(new_title text)
returns void language plpgsql security definer set search_path = public as $$
declare t text := nullif(btrim(coalesce(new_title, '')), '');
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if t is not null and char_length(t) > 20 then raise exception 'title too long'; end if;
  update public.team_members set job_title = t where user_id = auth.uid() and status = 'approved';
  if not found then raise exception 'not an approved member'; end if;
end $$;
revoke execute on function public.set_my_job_title(text) from public, anon;
grant execute on function public.set_my_job_title(text) to authenticated;

-- 내 프로필 사진(아바타) 저장: 사진 파일은 Storage 의 avatar-images 저장 공간(아래 '프로필 사진 저장 공간')에 올리고,
--   그 주소를 이 함수로 팀원 행에 남긴다. null 이면 사진을 지운다. 주소는 내 폴더(내 계정 id)의 파일이어야 한다.
--   클라이언트는 계정 정보(avatar_url)도 함께 바꾼다(sync_my_profile 이 예전 사진으로 되돌리지 않게).
create or replace function public.set_my_avatar(new_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if new_url is not null and (char_length(new_url) > 500 or position('/avatar-images/' || auth.uid()::text || '/' in new_url) = 0) then
    raise exception 'invalid avatar url';
  end if;
  update public.team_members set avatar_url = new_url where user_id = auth.uid() and status <> 'left';
end $$;
revoke execute on function public.set_my_avatar(text) from public, anon;
grant execute on function public.set_my_avatar(text) to authenticated;

-- 팀원 역할 바꾸기: 팀장만 가능. 승인된 팀원을 관리자(admin)로 올리거나 일반 팀원(member)으로 내린다.
--   · 관리자는 가입 신청을 승인·거절할 수 있다. 비밀번호 초기화·역할 변경은 팀장만 한다.
--   · 팀장 자신과 팀장 역할은 바꿀 수 없다. (팀장을 넘기려면 transfer_owner 를 쓴다)
create or replace function public.set_member_role(member_user_id uuid, new_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if new_role not in ('admin', 'member') then raise exception 'invalid role'; end if;
  if member_user_id = auth.uid() then raise exception 'cannot change own role'; end if;
  update public.team_members set role = new_role
    where user_id = member_user_id and status = 'approved' and role <> 'owner'
      and public.is_team_owner(team_id);
  if not found then raise exception 'only the owner can change an approved member role'; end if;
end $$;

-- (안에서만 쓰는 함수) 일정 인계: 한 팀에서 from_user 가 맡은 '완료되지 않은'(할 일·진행 중) 일정의 담당자를 to_user 로 바꾼다.
--   · to_user 가 이미 담당이면 중복 없이 한 번만 남는다. 완료된 지난 일정은 기록으로 남겨 이름을 그대로 둔다.
--   · to_user 는 그 팀의 승인된 팀원이어야 한다. 바꾼 일정 수를 돌려준다.
create or replace function public.handover_open_schedules(tid uuid, from_user uuid, to_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if to_user = from_user
     or not exists (select 1 from public.team_members where team_id = tid and user_id = to_user and status = 'approved') then
    raise exception 'invalid handover target';
  end if;
  update public.schedules
     set assignee_ids = (select array_agg(distinct x) from unnest(array_remove(assignee_ids, from_user) || to_user) x)
   where team_id = tid and from_user = any (assignee_ids) and status <> 'done';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.handover_open_schedules(uuid, uuid, uuid) from public, anon, authenticated;

-- 퇴사 처리: 팀장만 가능. 승인된 팀원을 팀에서 뺀다. 행을 지우지 않고 status = 'left' 로 바꾼다(옛 일정의 담당자 이름이 계속 보이게).
--   · 팀장 자신은 처리할 수 없다(팀장 넘기기를 먼저). 최고 운영자는 퇴사 처리할 수 없다.
--   · 그 사람의 운영자 권한(app_admins)도 함께 해제한다. (팀 변경(move_member_out)은 운영자 권한을 그대로 둔다)
--   · handover_to 를 주면 그 사람이 맡은 완료되지 않은 일정을 그 사람(승인된 팀원)에게 넘긴다. 안 주면 담당자가 그대로 남고
--     나중에 팀원 관리 창의 '나간 팀원' 목록에서 넘길 수 있다(hand_over_schedules).
--   · 처리된 사람은 다음에 앱을 열면 가입 코드 입력 화면이 나온다. 다시 들어오려면 새 가입 코드가 필요하다.
drop function if exists public.remove_member(uuid);
drop function if exists public.remove_member(uuid, uuid);
create or replace function public.dismiss_member(member_user_id uuid, handover_to uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if member_user_id = auth.uid() then raise exception 'cannot remove yourself'; end if;
  select team_id into tid from public.team_members
    where user_id = member_user_id and status = 'approved' and role <> 'owner' and user_id <> auth.uid() and public.is_team_owner(team_id);
  if tid is null then raise exception 'only the owner can remove an approved member'; end if;
  if exists (select 1 from public.app_admins where user_id = member_user_id and is_root) then
    raise exception 'cannot dismiss the root operator';
  end if;
  if handover_to is not null then perform public.handover_open_schedules(tid, member_user_id, handover_to); end if;
  update public.team_members set status = 'left', role = 'member' where team_id = tid and user_id = member_user_id;
  delete from public.app_admins where user_id = member_user_id and not is_root;
end $$;
revoke execute on function public.dismiss_member(uuid, uuid) from public, anon;
grant execute on function public.dismiss_member(uuid, uuid) to authenticated;

-- 팀 변경(팀장이 하는 것): 팀장만 가능. 승인된 팀원을 팀에서 뺀다(status = 'left'). 운영자 권한 등 다른 권한은 그대로 둔다.
--   · 팀장 자신은 대상이 아니다. handover_to 를 주면 그 사람의 완료되지 않은 일정을 그 사람(승인된 팀원)에게 넘긴다.
--   · 빠진 사람은 새 팀의 가입 코드를 팀장이나 운영자에게 받아 직접 입력하고, 새 팀에서는 승인을 기다린다(일반 가입과 같다).
create or replace function public.move_member_out(member_user_id uuid, handover_to uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if member_user_id = auth.uid() then raise exception 'cannot remove yourself'; end if;
  select team_id into tid from public.team_members
    where user_id = member_user_id and status = 'approved' and role <> 'owner' and user_id <> auth.uid() and public.is_team_owner(team_id);
  if tid is null then raise exception 'only the owner can remove an approved member'; end if;
  if handover_to is not null then perform public.handover_open_schedules(tid, member_user_id, handover_to); end if;
  update public.team_members set status = 'left', role = 'member' where team_id = tid and user_id = member_user_id;
end $$;
revoke execute on function public.move_member_out(uuid, uuid) from public, anon;
grant execute on function public.move_member_out(uuid, uuid) to authenticated;

-- 나간 팀원의 일정 인계: 팀장만 가능. 이미 팀을 나간(left) 사람이 맡은 완료되지 않은 일정을 팀원 한 명에게 한 번에 넘긴다.
--   바꾼 일정 수를 돌려준다. (퇴사 처리·팀 변경 때 못 넘긴 일정을 나중에 넘기는 용도)
create or replace function public.hand_over_schedules(from_user uuid, to_user uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select team_id into tid from public.team_members
    where user_id = from_user and status = 'left' and public.is_team_owner(team_id);
  if tid is null then raise exception 'only the owner can hand over a former member''s schedules'; end if;
  return public.handover_open_schedules(tid, from_user, to_user);
end $$;
revoke execute on function public.hand_over_schedules(uuid, uuid) from public, anon;
grant execute on function public.hand_over_schedules(uuid, uuid) to authenticated;

-- 팀장 넘기기: 팀장만 가능. 승인된 팀원 한 명을 새 팀장으로 올리고, 지금 팀장은 일반 팀원이 된다.
-- 팀장은 항상 한 명이다. 한 번에 처리하므로 팀장이 없는 순간은 생기지 않는다.
create or replace function public.transfer_owner(member_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare tid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select team_id into tid from public.team_members where user_id = auth.uid() and role = 'owner' and status = 'approved';
  if tid is null then raise exception 'only the owner can transfer ownership'; end if;
  if member_user_id = auth.uid() then raise exception 'already the owner'; end if;
  if not exists (select 1 from public.team_members where team_id = tid and user_id = member_user_id and status = 'approved') then
    raise exception 'the new owner must be an approved member';
  end if;
  -- 팀장 한 명 제약(team_members_one_owner_idx)이 있으므로 내려놓은 다음 올린다
  update public.team_members set role = 'member' where team_id = tid and user_id = auth.uid();
  update public.team_members set role = 'owner' where team_id = tid and user_id = member_user_id;
end $$;

-- 팀장 지정(운영자): 운영자·최고 운영자만 가능. 팀과 새 팀장의 이메일을 받아 그 팀의 팀장을 바꾼다. (팀장이 말없이 나가는 등 팀장 넘기기를 할 사람이 없을 때)
--   · 새 팀장은 그 팀의 승인된 팀원이어야 한다. 이메일이 틀렸거나 그 팀의 승인된 팀원이 아니면 한 가지 오류('check email')로만 알려
--     다른 팀의 팀원이나 가입 여부가 드러나지 않게 한다. 운영자는 다른 팀의 팀원 목록을 볼 수 없다.
--   · dismiss_old 를 반드시 정한다: true 면 기존 팀장을 퇴사 처리(status = 'left', 운영자 권한 해제)하고, false 면 일반 팀원으로 남긴다.
--     기존 팀장이 최고 운영자이면 퇴사 처리할 수 없다. 퇴사 처리된 팀장의 미완료 일정은 새 팀장이 '나간 팀원' 목록에서 넘긴다.
--   · 이미 팀장인 사람을 지정하면 아무것도 바꾸지 않고 'already' 를, 바꿨으면 'ok' 를 돌려준다.
create or replace function public.designate_owner(target_team uuid, new_owner_email text, dismiss_old boolean)
returns text language plpgsql security definer set search_path = public as $$
declare uid uuid; old_owner uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.is_app_admin() then raise exception 'not allowed'; end if;
  if dismiss_old is null then raise exception 'choose how to handle the old owner'; end if;
  select id into uid from auth.users where lower(email) = lower(btrim(coalesce(new_owner_email, '')));
  if uid is null or not exists (
    select 1 from public.team_members m join public.teams t on t.id = m.team_id
     where m.team_id = target_team and m.user_id = uid and m.status = 'approved' and not t.is_public
  ) then raise exception 'check email'; end if;
  select user_id into old_owner from public.team_members where team_id = target_team and role = 'owner' and status = 'approved';
  if old_owner = uid then return 'already'; end if;
  if old_owner is not null then
    if dismiss_old then
      if exists (select 1 from public.app_admins where user_id = old_owner and is_root) then
        raise exception 'cannot dismiss the root operator';
      end if;
      update public.team_members set status = 'left', role = 'member' where team_id = target_team and user_id = old_owner;
      delete from public.app_admins where user_id = old_owner and not is_root;
    else
      update public.team_members set role = 'member' where team_id = target_team and user_id = old_owner;
    end if;
  end if;
  update public.team_members set role = 'owner' where team_id = target_team and user_id = uid;
  return 'ok';
end $$;
revoke execute on function public.designate_owner(uuid, text, boolean) from public, anon;
grant execute on function public.designate_owner(uuid, text, boolean) to authenticated;

-- 팀 이름 바꾸기: 팀장만 가능. (teams 테이블은 직접 쓰기 정책이 없으므로 이 함수로만 바꾼다)
create or replace function public.rename_team(new_name text)
returns void language plpgsql security definer set search_path = public as $$
declare nm text := btrim(coalesce(new_name, ''));
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if nm = '' then raise exception 'name is empty'; end if;
  if char_length(nm) > 30 then raise exception 'name too long'; end if;
  update public.teams set name = nm
    where id = (select team_id from public.team_members where user_id = auth.uid() and role in ('owner', 'admin') and status = 'approved');
  if not found then raise exception 'only the owner can rename the team'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 6-2. 프로필 사진 저장 공간 (Supabase Storage)
--    · avatar-images 저장 공간(bucket)에 사진을 올린다. 파일은 내 계정 id 폴더 안에만 올리고 지울 수 있다. (예: <내 id>/avatar.jpg)
--    · 사진 주소를 아는 사람은 누구나 볼 수 있다(공개 저장 공간). 사진만 공개되고 팀원 목록은 열리지 않는다.
--    · 파일 크기는 100KB 까지, 형식은 jpg·png·webp 로 제한한다. (앱이 올리기 전에 동그라미 안쪽만 잘라 최대 320×320 으로 줄이고 100KB 미만으로 맞춘다)
--    · Supabase 가 아닌 곳에는 storage 스키마가 없으므로 오류가 나도 건너뛴다.
-- ---------------------------------------------------------------------
do $$ begin
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatar-images', 'avatar-images', true, 102400, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set public = true, file_size_limit = 102400, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

  drop policy if exists avatar_images_select on storage.objects;
  create policy avatar_images_select on storage.objects for select using (bucket_id = 'avatar-images');
  drop policy if exists avatar_images_insert on storage.objects;
  create policy avatar_images_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'avatar-images' and (storage.foldername(name))[1] = auth.uid()::text);
  drop policy if exists avatar_images_update on storage.objects;
  create policy avatar_images_update on storage.objects for update to authenticated
    using (bucket_id = 'avatar-images' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'avatar-images' and (storage.foldername(name))[1] = auth.uid()::text);   -- 같은 이름으로 덮어쓸 때도 내 폴더인지 확인
  drop policy if exists avatar_images_delete on storage.objects;
  create policy avatar_images_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatar-images' and (storage.foldername(name))[1] = auth.uid()::text);
exception when undefined_table or invalid_schema_name or insufficient_privilege then null;
end $$;

-- ---------------------------------------------------------------------
-- 7. 실시간(Realtime)
--    한 팀원이 일정·업무 종류·팀원 목록을 바꾸면 다른 팀원의 화면에도 바로 반영된다.
--    replica identity full: 삭제·수정 이벤트에 이전 값까지 실어 보내서 화면이 어떤 행인지 알 수 있게 한다.
-- ---------------------------------------------------------------------
alter table public.schedules replica identity full;
alter table public.labels replica identity full;

-- 이미 등록돼 있으면 오류(duplicate_object)가 나므로 무시하고 넘어간다 → 여러 번 실행해도 안전
do $$ begin
  alter publication supabase_realtime add table public.schedules;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.labels;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.team_members;  -- 가입 신청·승인이 바로 보이게
exception when duplicate_object then null;
end $$;

-- ---------------------------------------------------------------------
-- 일정 댓글 및 담당자 알림 (기존 팀에는 이 블록만 별도로 실행)
-- ---------------------------------------------------------------------
-- 일정 댓글과 담당자 알림: 기존 일정 데이터를 보존하는 추가 마이그레이션
-- 기존 Supabase 프로젝트의 SQL Editor에서 이 파일 전체를 실행하세요.
-- 재실행할 때 테이블과 댓글 데이터는 유지하고, 정책과 함수는 최신 내용으로 교체합니다.

-- 댓글은 저장된 일정에 연결됩니다. 일정을 삭제하면 해당 댓글도 함께 삭제됩니다.
-- 작성자는 로그인 계정 ID로 저장하며 댓글은 공백을 제외하고 1~2,000자여야 합니다.
create table if not exists public.schedule_comments (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
-- 일정 상세에서 댓글을 작성 시간순으로 빠르게 불러오기 위한 인덱스
create index if not exists schedule_comments_schedule_idx on public.schedule_comments(schedule_id, created_at);
-- 댓글마다 담당자별 알림을 저장합니다. 읽기 전에는 read_at이 NULL입니다.
-- 댓글이 삭제되면 연결된 알림도 삭제되며, 같은 담당자에게 중복 알림을 만들지 않습니다.
create table if not exists public.comment_notifications (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.schedule_comments(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique(comment_id, recipient_id)
);
-- 내 알림을 최신순으로 조회하기 위한 인덱스
create index if not exists comment_notifications_recipient_idx on public.comment_notifications(recipient_id, created_at desc);
-- 행 단위 보안을 켜고 앱에 필요한 최소 테이블 권한만 허용합니다.
-- 알림은 사용자가 직접 만들거나 수정할 수 없습니다.
alter table public.schedule_comments enable row level security;
alter table public.comment_notifications enable row level security;
grant select, insert on public.schedule_comments to authenticated;
grant select on public.comment_notifications to authenticated;
-- 승인된 같은 팀원만 해당 일정의 댓글을 볼 수 있습니다.
drop policy if exists comments_select on public.schedule_comments;
create policy comments_select on public.schedule_comments for select to authenticated using (exists (select 1 from public.schedules s where s.id = schedule_id and public.is_team_member(s.team_id)));
-- 같은 팀 일정에만 댓글을 작성할 수 있고 작성자 ID는 로그인 계정과 같아야 합니다.
drop policy if exists comments_insert on public.schedule_comments;
create policy comments_insert on public.schedule_comments for insert to authenticated with check (author_id = auth.uid() and exists (select 1 from public.schedules s where s.id = schedule_id and public.is_team_member(s.team_id)));
-- 알림은 수신자 본인만 볼 수 있고, 해당 일정의 팀원 자격도 유지해야 합니다.
drop policy if exists comment_notifications_select on public.comment_notifications;
create policy comment_notifications_select on public.comment_notifications for select to authenticated using (recipient_id = auth.uid() and exists (select 1 from public.schedule_comments c join public.schedules s on s.id = c.schedule_id where c.id = comment_id and public.is_team_member(s.team_id)));
-- 댓글이 저장되면 일정의 현재 담당자 중 승인된 팀원에게 알림을 만듭니다.
-- 댓글 작성자 자신은 제외하고 중복 담당자에게는 알림을 한 번만 만듭니다.
-- SECURITY DEFINER는 사용자에게 알림 테이블 직접 쓰기 권한을 주지 않기 위해 사용합니다.
create or replace function public.notify_schedule_comment() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.comment_notifications(comment_id, recipient_id)
  select distinct new.id, m.user_id from public.schedules s
  cross join lateral unnest(s.assignee_ids) as a(user_id)
  join public.team_members m on m.team_id = s.team_id and m.user_id = a.user_id and m.status = 'approved'
  where s.id = new.schedule_id and m.user_id <> new.author_id
  on conflict do nothing;
  return new;
end $$;
-- 알림 생성 함수는 클라이언트가 직접 실행하지 않고 아래 트리거가 실행합니다.
revoke all on function public.notify_schedule_comment() from public;
-- 댓글 한 건이 등록될 때마다 알림 생성 함수를 실행합니다.
drop trigger if exists schedule_comment_notify on public.schedule_comments;
create trigger schedule_comment_notify after insert on public.schedule_comments for each row execute function public.notify_schedule_comment();
-- 알림을 확인하면 최초 확인 시간을 기록합니다.
-- 로그인한 수신자 본인의 알림만, 해당 팀의 구성원인 동안 읽음 처리할 수 있습니다.
create or replace function public.read_comment_notification(notification_id uuid) returns void language sql security definer set search_path = public, pg_temp as $$
  update public.comment_notifications n set read_at = coalesce(n.read_at, now())
  where n.id = notification_id and n.recipient_id = auth.uid()
    and exists (select 1 from public.schedule_comments c join public.schedules s on s.id = c.schedule_id where c.id = n.comment_id and public.is_team_member(s.team_id));
$$;
-- 읽음 처리는 로그인 사용자에게만 허용합니다.
revoke all on function public.read_comment_notification(uuid) from public, anon;
grant execute on function public.read_comment_notification(uuid) to authenticated;

-- 사용자가 자기 댓글 알림을 직접 삭제합니다.
create or replace function public.delete_comment_notification(notification_id uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from public.comment_notifications n
  where n.id = notification_id and n.recipient_id = auth.uid()
    and exists (
      select 1 from public.schedule_comments c
      join public.schedules s on s.id = c.schedule_id
      where c.id = n.comment_id and public.is_team_member(s.team_id)
    );
$$;
revoke all on function public.delete_comment_notification(uuid) from public, anon;
grant execute on function public.delete_comment_notification(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 댓글 대댓글과 이모지 반응
-- ---------------------------------------------------------------------
-- 댓글 대댓글과 이모지 반응을 추가합니다. 기존 댓글과 알림은 유지합니다.
-- 먼저 일정 댓글 및 알림 SQL이 적용되어 있어야 합니다.

-- 원댓글 ID: NULL이면 원댓글, 값이 있으면 해당 댓글의 대댓글입니다.
-- 원댓글이 삭제되면 그 아래 대댓글도 삭제됩니다.
alter table public.schedule_comments
  add column if not exists parent_id uuid references public.schedule_comments(id) on delete cascade;
create index if not exists schedule_comments_parent_idx on public.schedule_comments(parent_id);

-- 대댓글의 부모는 반드시 같은 일정의 원댓글이어야 합니다.
-- 다른 일정 댓글이나 또 다른 대댓글 아래로 연결하는 것을 막습니다.
create or replace function public.validate_comment_parent()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.schedule_comments p
    where p.id = new.parent_id and p.schedule_id = new.schedule_id and p.parent_id is null
  ) then
    raise exception '같은 일정의 원댓글에만 답글을 달 수 있습니다.';
  end if;
  return new;
end $$;
revoke all on function public.validate_comment_parent() from public;
drop trigger if exists schedule_comment_validate_parent on public.schedule_comments;
create trigger schedule_comment_validate_parent before insert or update of parent_id, schedule_id
  on public.schedule_comments for each row execute function public.validate_comment_parent();

-- 반응은 댓글·사용자·이모지 조합당 하나만 저장합니다.
-- 댓글이 삭제되면 관련 반응도 삭제됩니다.
create table if not exists public.comment_reactions (
  comment_id uuid not null references public.schedule_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('👍', '❤️', '😊', '🎉', '🙏')),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id, emoji)
);
create index if not exists comment_reactions_comment_idx on public.comment_reactions(comment_id);
alter table public.comment_reactions enable row level security;
grant select, insert, delete on public.comment_reactions to authenticated;

-- 댓글이 속한 일정의 승인된 팀원만 반응을 볼 수 있습니다.
drop policy if exists comment_reactions_select on public.comment_reactions;
create policy comment_reactions_select on public.comment_reactions for select to authenticated
  using (exists (select 1 from public.schedule_comments c join public.schedules s on s.id = c.schedule_id
    where c.id = comment_id and public.is_team_member(s.team_id)));
-- 본인 계정으로만 같은 팀의 댓글에 반응을 추가할 수 있습니다.
drop policy if exists comment_reactions_insert on public.comment_reactions;
create policy comment_reactions_insert on public.comment_reactions for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.schedule_comments c join public.schedules s on s.id = c.schedule_id
    where c.id = comment_id and public.is_team_member(s.team_id)));
-- 본인의 반응만 취소할 수 있으며 팀원 자격이 필요합니다.
drop policy if exists comment_reactions_delete on public.comment_reactions;
create policy comment_reactions_delete on public.comment_reactions for delete to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.schedule_comments c join public.schedules s on s.id = c.schedule_id
    where c.id = comment_id and public.is_team_member(s.team_id)));

-- 대댓글도 기존 댓글 알림 규칙에 따라 일정 담당자에게 알립니다.
-- 이모지 반응은 별도의 알림을 만들지 않습니다.

-- ---------------------------------------------------------------------
-- 댓글 작성자 수정 및 삭제 권한
-- ---------------------------------------------------------------------
-- 댓글 작성자 본인만 내용 수정과 삭제를 할 수 있도록 허용합니다.
-- 기존 댓글과 알림 데이터는 유지합니다.
-- 댓글은 등록 후 한 시간 이내에만 수정하거나 삭제할 수 있습니다.
-- 댓글 내용만 수정할 수 있고 작성자·일정·부모 댓글 등은 변경할 수 없습니다.
-- 작성 시간을 임의로 지정하지 못하게 댓글 생성 시 입력 열을 제한합니다.
revoke insert on public.schedule_comments from authenticated;
grant insert (schedule_id, author_id, body, parent_id) on public.schedule_comments to authenticated;
-- 기본 권한으로 열려 있는 열 전체 update 를 거두고 본문만 연다 (작성 시각을 고쳐 1시간 제한을 피하지 못하게)
revoke update on public.schedule_comments from anon, authenticated;
grant update (body) on public.schedule_comments to authenticated;
grant delete on public.schedule_comments to authenticated;

-- 승인된 팀원인 작성자만 등록 후 한 시간 안에 댓글을 수정할 수 있습니다.
drop policy if exists comments_update_own on public.schedule_comments;
create policy comments_update_own on public.schedule_comments for update to authenticated
  using (author_id = auth.uid() and created_at > now() - interval '1 hour' and exists (
    select 1 from public.schedules s where s.id = schedule_id and public.is_team_member(s.team_id)
  ))
  with check (author_id = auth.uid() and created_at > now() - interval '1 hour' and exists (
    select 1 from public.schedules s where s.id = schedule_id and public.is_team_member(s.team_id)
  ));

-- 승인된 팀원인 작성자만 등록 후 한 시간 안에 댓글을 삭제할 수 있습니다.
-- 원댓글을 삭제하면 연결된 대댓글·이모지 반응·알림도 함께 삭제됩니다.
drop policy if exists comments_delete_own on public.schedule_comments;
create policy comments_delete_own on public.schedule_comments for delete to authenticated
  using (author_id = auth.uid() and created_at > now() - interval '1 hour' and exists (
    select 1 from public.schedules s where s.id = schedule_id and public.is_team_member(s.team_id)
  ));


-- ---------------------------------------------------------------------
-- 새 일정 담당자 알림
-- ---------------------------------------------------------------------
-- 새 일정에 담당자로 지정된 팀원에게 보내는 앱 안 알림입니다.
-- 기존 일정에는 소급하지 않으며, 일정이 삭제되면 알림도 삭제됩니다.
create table if not exists public.schedule_assignment_notifications (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid references public.schedules(id) on delete set null,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null default 'created' check (event_type in ('created', 'updated', 'deleted')),
  schedule_title text,
  schedule_summary text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists schedule_assignment_notifications_recipient_idx
  on public.schedule_assignment_notifications(recipient_id, created_at desc);

-- 수신자 본인이 현재 해당 팀의 승인된 팀원일 때만 알림을 볼 수 있습니다.
alter table public.schedule_assignment_notifications enable row level security;
grant select on public.schedule_assignment_notifications to authenticated;
drop policy if exists schedule_assignment_notifications_select on public.schedule_assignment_notifications;
create policy schedule_assignment_notifications_select on public.schedule_assignment_notifications
  for select to authenticated using (
  recipient_id = auth.uid() and (
    schedule_id is null or exists (
      select 1 from public.schedules s where s.id = schedule_id and public.is_team_member(s.team_id)
    )
  )
  );

-- 새 일정의 담당자 중 승인된 팀원에게 알림을 만듭니다.
-- 자신이 만든 일정에 자신이 담당자인 경우도 알립니다.
create or replace function public.label_name(tid uuid, label_id text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select l.name from public.labels l where l.team_id = tid and l.id = label_id), '기타');
$$;
revoke all on function public.label_name(uuid, text) from public, anon, authenticated;

create or replace function public.notify_schedule_assignees()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.schedule_assignment_notifications(schedule_id, recipient_id, event_type, schedule_title, schedule_summary)
  select distinct new.id, m.user_id, 'created', new.title,
    concat_ws(' · ', new.title, public.label_name(new.team_id, new.category),
      new.start_date::text || case when new.end_date = new.start_date then '' else ' – ' || new.end_date::text end,
      case when new.is_all_day then '종일' else concat_ws('–', to_char(new.start_time, 'HH24:MI'), to_char(new.end_time, 'HH24:MI')) end,
      nullif(btrim(new.memo), ''))
  from unnest(new.assignee_ids) as a(user_id)
  join public.team_members m on m.team_id = new.team_id and m.user_id = a.user_id and m.status = 'approved';
  return new;
end $$;
revoke all on function public.notify_schedule_assignees() from public;
drop trigger if exists schedule_notify_new_assignees on public.schedules;
create trigger schedule_notify_new_assignees after insert on public.schedules
  for each row execute function public.notify_schedule_assignees();

-- 일정 내용이나 담당자가 바뀌면 수정 후 현재 담당자에게 새 알림을 보냅니다.
create or replace function public.notify_schedule_assignees_updated()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  changes text[] := '{}';
begin
  if old.title is distinct from new.title then
    changes := array_append(changes, '제목' || ': ' || (coalesce(nullif(old.title::text, ''), '없음')) || ' → ' || (coalesce(nullif(new.title::text, ''), '없음')));
  end if;
  if old.status is distinct from new.status then
    changes := array_append(changes, '상태' || ': ' || (case old.status when 'todo' then '할 일' when 'in_progress' then '진행 중' when 'done' then '완료' else coalesce(old.status::text, '없음') end) || ' → ' || (case new.status when 'todo' then '할 일' when 'in_progress' then '진행 중' when 'done' then '완료' else coalesce(new.status::text, '없음') end));
  end if;
  if old.category is distinct from new.category then
    changes := array_append(changes, '일정 종류' || ': ' || (coalesce((select l.name from public.labels l where l.team_id = old.team_id and l.id = old.category), old.category::text, '없음')) || ' → ' || (coalesce((select l.name from public.labels l where l.team_id = new.team_id and l.id = new.category), new.category::text, '없음')));
  end if;
  if old.start_date is distinct from new.start_date then
    changes := array_append(changes, '시작일' || ': ' || (coalesce(nullif(old.start_date::text, ''), '없음')) || ' → ' || (coalesce(nullif(new.start_date::text, ''), '없음')));
  end if;
  if old.end_date is distinct from new.end_date then
    changes := array_append(changes, '종료일' || ': ' || (coalesce(nullif(old.end_date::text, ''), '없음')) || ' → ' || (coalesce(nullif(new.end_date::text, ''), '없음')));
  end if;
  if old.start_time is distinct from new.start_time then
    changes := array_append(changes, '시작 시간' || ': ' || (coalesce(to_char(old.start_time, 'HH24:MI'), '없음')) || ' → ' || (coalesce(to_char(new.start_time, 'HH24:MI'), '없음')));
  end if;
  if old.end_time is distinct from new.end_time then
    changes := array_append(changes, '종료 시간' || ': ' || (coalesce(to_char(old.end_time, 'HH24:MI'), '없음')) || ' → ' || (coalesce(to_char(new.end_time, 'HH24:MI'), '없음')));
  end if;
  if old.is_all_day is distinct from new.is_all_day then
    changes := array_append(changes, '종일' || ': ' || (case when old.is_all_day then '종일' else '종일 아님' end) || ' → ' || (case when new.is_all_day then '종일' else '종일 아님' end));
  end if;
  if old.assignee_ids is distinct from new.assignee_ids then
    changes := array_append(changes, '담당자' || ': ' || (coalesce((select string_agg(coalesce(m.display_name, '(알 수 없는 팀원)'), ', ' order by a.ord) from unnest(old.assignee_ids) with ordinality as a(user_id, ord) left join public.team_members m on m.team_id = old.team_id and m.user_id = a.user_id), '없음')) || ' → ' || (coalesce((select string_agg(coalesce(m.display_name, '(알 수 없는 팀원)'), ', ' order by a.ord) from unnest(new.assignee_ids) with ordinality as a(user_id, ord) left join public.team_members m on m.team_id = new.team_id and m.user_id = a.user_id), '없음')));
  end if;
  if old.memo is distinct from new.memo then
    changes := array_append(changes, '메모' || ': ' || (coalesce(nullif(old.memo::text, ''), '없음')) || ' → ' || (coalesce(nullif(new.memo::text, ''), '없음')));
  end if;
  if cardinality(changes) = 0 then
    return new;
  end if;
  insert into public.schedule_assignment_notifications(schedule_id, recipient_id, event_type, schedule_title, schedule_summary)
  select distinct new.id, m.user_id, 'updated', new.title, array_to_string(changes, E'\n')
  from (select unnest(old.assignee_ids) as user_id union select unnest(new.assignee_ids) as user_id) a
  join public.team_members m on m.team_id = new.team_id and m.user_id = a.user_id and m.status = 'approved';
  return new;
end $$;
revoke all on function public.notify_schedule_assignees_updated() from public;
drop trigger if exists schedule_notify_updated_assignees on public.schedules;
create trigger schedule_notify_updated_assignees after update on public.schedules
  for each row execute function public.notify_schedule_assignees_updated();

-- 삭제 전 기존 알림에 일정 스냅샷을 저장하고 담당자에게 삭제 알림도 보냅니다.
create or replace function public.notify_schedule_assignees_deleted()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.schedule_assignment_notifications n
  set schedule_title = coalesce(n.schedule_title, old.title),
      schedule_summary = coalesce(n.schedule_summary, concat_ws(' · ',
        old.title,
        public.label_name(old.team_id, old.category),
        old.start_date::text || case when old.end_date = old.start_date then '' else ' – ' || old.end_date::text end,
        case when old.is_all_day then '종일' else concat_ws('–', to_char(old.start_time, 'HH24:MI'), to_char(old.end_time, 'HH24:MI')) end,
        nullif(btrim(old.memo), '')
      ))
  where n.schedule_id = old.id;

  insert into public.schedule_assignment_notifications(schedule_id, recipient_id, event_type, schedule_title, schedule_summary)
  select null, m.user_id, 'deleted', old.title,
    concat_ws(' · ',
      old.title,
      public.label_name(old.team_id, old.category),
      old.start_date::text || case when old.end_date = old.start_date then '' else ' – ' || old.end_date::text end,
      case when old.is_all_day then '종일' else concat_ws('–', to_char(old.start_time, 'HH24:MI'), to_char(old.end_time, 'HH24:MI')) end,
      nullif(btrim(old.memo), '')
    )
  from unnest(old.assignee_ids) as a(user_id)
  join public.team_members m on m.team_id = old.team_id and m.user_id = a.user_id and m.status = 'approved';
  return old;
end $$;
revoke all on function public.notify_schedule_assignees_deleted() from public;
drop trigger if exists schedule_notify_deleted_assignees on public.schedules;
create trigger schedule_notify_deleted_assignees before delete on public.schedules
  for each row execute function public.notify_schedule_assignees_deleted();

-- 현재 팀의 수신자 본인만 해당 알림을 읽음 처리할 수 있습니다.
create or replace function public.read_schedule_assignment_notification(notification_id uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  update public.schedule_assignment_notifications n set read_at = coalesce(n.read_at, now())
  where n.id = notification_id and n.recipient_id = auth.uid()
    and (n.schedule_id is null or exists (select 1 from public.schedules s where s.id = n.schedule_id and public.is_team_member(s.team_id)));
$$;
revoke all on function public.read_schedule_assignment_notification(uuid) from public, anon;
grant execute on function public.read_schedule_assignment_notification(uuid) to authenticated;

-- 사용자가 자기 일정 알림을 직접 삭제합니다.
create or replace function public.delete_schedule_assignment_notification(notification_id uuid)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from public.schedule_assignment_notifications n
  where n.id = notification_id and n.recipient_id = auth.uid()
    and (n.schedule_id is null or exists (
      select 1 from public.schedules s
      where s.id = n.schedule_id and public.is_team_member(s.team_id)
    ));
$$;
revoke all on function public.delete_schedule_assignment_notification(uuid) from public, anon;
grant execute on function public.delete_schedule_assignment_notification(uuid) to authenticated;

-- 확인한 댓글·일정 알림을 현재 사용자 것만 모두 삭제합니다.
create or replace function public.delete_read_notifications()
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.comment_notifications
  where recipient_id = auth.uid() and read_at is not null;
  delete from public.schedule_assignment_notifications
  where recipient_id = auth.uid() and read_at is not null;
end $$;
revoke all on function public.delete_read_notifications() from public, anon;
grant execute on function public.delete_read_notifications() to authenticated;

-- 알림 배지와 목록이 변경 즉시 갱신되도록 Realtime publication에 포함합니다.
do $publication$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comment_notifications') then
      alter publication supabase_realtime add table public.comment_notifications;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'schedule_assignment_notifications') then
      alter publication supabase_realtime add table public.schedule_assignment_notifications;
    end if;
  end if;
end
$publication$;


-- ---------------------------------------------------------------------
-- 8. API 캐시 새로고침
--    함수를 새로 만들거나 바꾼 뒤 앱이 바로 인식하게 한다.
--    (안 하면 "Could not find the function ... in the schema cache" 오류가 잠시 날 수 있다)
-- ---------------------------------------------------------------------
notify pgrst, 'reload schema';
-- ---------------------------------------------------------------------
-- 9. 선택형 TOTP 인증과 데이터 접근 제한
--    인증기 등록은 사용자가 내 정보에서 선택한다. 등록된 인증기가 없는 계정은
--    비밀번호 로그인으로 사용하고, 인증기가 등록된 계정은 현재 세션이 AAL2인
--    경우에 일정 데이터에 접근한다. 이 구간은 재실행할 수 있다.
-- ---------------------------------------------------------------------
begin;

-- 현재 사용자의 검증된 TOTP 등록 여부와 JWT의 인증 수준을 확인한다.
-- auth.mfa_factors를 조회하므로 함수 소유자 권한으로 실행한다.
create or replace function public.totp_session_allowed()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false)
    or not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = auth.uid() and f.status = 'verified' and f.factor_type = 'totp'
    );
$$;
revoke all on function public.totp_session_allowed() from public;
grant execute on function public.totp_session_allowed() to authenticated;

-- REST RPC에는 소유자 권한 함수도 있으므로 요청 시작 시 검사합니다.
create or replace function public.check_calendar_totp()
returns void language plpgsql stable security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if not public.totp_session_allowed() then
      raise insufficient_privilege using message = 'Authenticator verification required';
    end if;
  end if;
end;
$$;
grant execute on function public.check_calendar_totp() to authenticated, anon, service_role;

-- 기존 PostgREST 사전 요청 훅이 있으면 덮어쓰지 않고 중단한다. 이 경우 기존
-- 훅과 검사를 통합해야 한다. 주요 앱 테이블에는 별도의 제한적 RLS 정책을
-- 적용해 PostgREST 외 경로에서도 인증 수준을 확인한다.
do $$
declare
  rel text;
begin
  if exists (
    select 1 from pg_db_role_setting settings, unnest(settings.setconfig) as opt(setting)
    where settings.setrole = 'authenticator'::regrole
      and settings.setdatabase in (0, (select oid from pg_database where datname = current_database()))
      and split_part(setting, '=', 1) = 'pgrst.db_pre_request'
      and split_part(setting, '=', 2) not in ('', 'public.check_calendar_totp')
  ) then
    raise exception '기존 PostgREST 요청 훅에 check_calendar_totp 검사를 통합해 주세요.';
  end if;
  foreach rel in array array['teams','team_members','schedules','labels','app_admins','team_codes','join_attempts',
    'schedule_comments','comment_reactions','comment_notifications','schedule_assignment_notifications']
  loop
    execute format('drop policy if exists calendar_totp on public.%I', rel);
    execute format('create policy calendar_totp on public.%I as restrictive for all to authenticated
      using ((select public.totp_session_allowed())) with check ((select public.totp_session_allowed()))', rel);
  end loop;
end;
$$;
-- 아바타 버킷에 대한 인증된 사용자의 접근에도 같은 검사를 적용한다.
drop policy if exists calendar_avatar_totp on storage.objects;
create policy calendar_avatar_totp on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'avatar-images' or (select public.totp_session_allowed()))
  with check (bucket_id <> 'avatar-images' or (select public.totp_session_allowed()));
-- REST 요청마다 검사 함수를 실행하도록 PostgREST 설정을 연결한다.
alter role authenticator set pgrst.db_pre_request = 'public.check_calendar_totp';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
commit;
-- ---------------------------------------------------------------------
-- 10. 운영자·팀장·관리자의 계정 초기화
--    비밀번호를 지정한 임시 비밀번호로 바꾸고 TOTP 인증기와 세션을 삭제한다.
--    최고 운영자는 이메일로 대상을 지정하고, 팀장은 같은 팀의 승인된
--    팀원(운영자 제외)을 대상으로 지정한다. 관리자·일반 운영자는 할 수 없다. 자신의 계정은 이 기능으로 초기화할 수 없다.
--    초기화 함수 호출 내의 변경은 하나의 트랜잭션으로 처리된다.
-- ---------------------------------------------------------------------
-- 운영자 화면에서 이메일로 계정을 찾아 공통 초기화 함수를 호출한다.
-- 서버에서도 최고 운영자 권한과 TOTP 인증 상태를 확인한다. 팀장이 스스로 운영자가
-- 될 수 있으므로(add_operator) 일반 운영자에게는 열지 않는다.
create or replace function public.operator_reset_password(target_email text, new_password text)
returns void language plpgsql security definer set search_path = public, auth as $$
declare target_id uuid;
begin
  if auth.uid() is null or not public.totp_session_allowed()
     or not exists (select 1 from public.app_admins where user_id = auth.uid() and is_root) then
    raise exception 'not allowed';
  end if;
  select id into target_id from auth.users where lower(email) = lower(btrim(target_email));
  if target_id is null then raise exception 'no such user'; end if;
  perform public.reset_member_password(target_id, new_password);
end $$;
revoke all on function public.operator_reset_password(text, text) from public, anon;
grant execute on function public.operator_reset_password(text, text) to authenticated;
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- 11. 임시 비밀번호 로그인 후 변경 강제
--    초기화된 계정의 변경 필요 상태를 서버에 보관한다. 로그인한 사용자가
--    새 비밀번호를 설정하기 전에는 앱 데이터 접근을 제한한다. 변경 상태 조회와
--    새 비밀번호 저장 요청은 허용한다. 9번 TOTP 함수가 먼저 만들어져야 한다.
-- ---------------------------------------------------------------------
begin;
-- 변경이 필요한 사용자만 한 행씩 보관한다. 앱 사용자는 테이블을 직접 읽거나
-- 수정하지 않고 아래의 제한된 함수를 통해 자신의 상태를 확인한다.
create table if not exists public.required_password_changes (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.required_password_changes enable row level security;
revoke all on public.required_password_changes from public, anon, authenticated;

-- 현재 로그인한 사용자에게 비밀번호 변경이 필요한지 반환한다.
create or replace function public.password_change_required()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.required_password_changes where user_id = auth.uid());
$$;
revoke all on function public.password_change_required() from public, anon;
grant execute on function public.password_change_required() to authenticated;

-- 본인이 새 비밀번호를 설정한다. 기존 임시 비밀번호와 같은 값은 허용하지 않으며
-- 비밀번호 저장과 변경 필요 기록 삭제를 같은 함수 호출에서 처리한다.
create or replace function public.change_required_password(new_password text)
returns void language plpgsql security definer set search_path = public, auth, extensions as $$
declare current_hash text;
begin
  if auth.uid() is null or not public.totp_session_allowed() then raise exception 'not allowed'; end if;
  if length(coalesce(new_password, '')) < 6 then raise exception 'password too short'; end if;
  if not exists (select 1 from public.required_password_changes where user_id = auth.uid()) then raise exception 'password change not required'; end if;
  -- 해시 비교는 본인 행을 먼저 읽어서 한다. where 절에 crypt 를 함께 쓰면 비밀번호가 빈 다른 계정(샘플 계정)의
  -- 행에도 계산이 걸려 'invalid salt' 오류가 날 수 있다.
  select encrypted_password into current_hash from auth.users where id = auth.uid();
  if coalesce(current_hash, '') <> '' and current_hash = crypt(new_password, current_hash) then
    raise exception 'password must be different';
  end if;
  update auth.users set encrypted_password = crypt(new_password, gen_salt('bf')), updated_at = now()
    where id = auth.uid();
  delete from public.required_password_changes where user_id = auth.uid();
end $$;
revoke all on function public.change_required_password(text) from public, anon;
grant execute on function public.change_required_password(text) to authenticated;

-- 9번의 사전 요청 함수를 확장한다. 변경이 필요한 계정에는 상태 조회와
-- 비밀번호 변경 RPC만 허용하고 나머지 PostgREST 요청을 차단한다.
create or replace function public.check_calendar_totp()
returns void language plpgsql stable security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if not public.totp_session_allowed() then
      raise insufficient_privilege using message = 'Authenticator verification required';
    end if;
    if public.password_change_required()
       and coalesce(current_setting('request.path', true), '') not in
         ('/rpc/password_change_required', '/rpc/change_required_password') then
      raise insufficient_privilege using message = 'Password change required';
    end if;
  end if;
end $$;

-- 계정 초기화 함수. 대상의 비밀번호를 바꾸고 변경 필요 기록을 남긴 다음,
-- 등록된 TOTP 인증기와 기존 세션을 삭제한다. 함수 실행 중 오류가 발생하면
-- 해당 함수 호출의 변경이 함께 롤백된다.
create or replace function public.reset_member_password(member_user_id uuid, new_password text)
returns void language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.totp_session_allowed() or public.password_change_required() then raise exception 'not allowed'; end if;
  if length(coalesce(new_password, '')) < 6 then raise exception 'password too short'; end if;
  if member_user_id = auth.uid() then raise exception 'cannot reset own account'; end if;
  -- 최고 운영자가 아니면: 자기 팀의 승인 팀원만, 팀장만, 운영자 계정은 제외
  if not exists (select 1 from public.app_admins where user_id = auth.uid() and is_root) then
    if exists (select 1 from public.app_admins where user_id = member_user_id)
       or not exists (
         select 1 from public.team_members m
         where m.user_id = member_user_id and m.status = 'approved' and m.role <> 'owner' and public.is_team_owner(m.team_id)
       ) then raise exception 'not allowed'; end if;
  end if;
  update auth.users set encrypted_password = crypt(new_password, gen_salt('bf')), updated_at = now()
    where id = member_user_id;
  if not found then raise exception 'no such user'; end if;
  insert into public.required_password_changes(user_id) values (member_user_id) on conflict do nothing;
  delete from auth.mfa_factors where user_id = member_user_id and factor_type = 'totp';
  delete from auth.sessions where user_id = member_user_id;
end $$;
revoke all on function public.reset_member_password(uuid, text) from public, anon;
grant execute on function public.reset_member_password(uuid, text) to authenticated;

-- 주요 앱 테이블에 제한적 RLS 정책을 추가한다. PostgREST 사전 요청 검사는
-- REST 요청에 적용되며, 이 정책은 테이블의 다른 접근 경로에도 적용된다.
do $$
declare rel text;
begin
  foreach rel in array array['teams','team_members','schedules','labels','app_admins','team_codes','join_attempts',
    'schedule_comments','comment_reactions','comment_notifications','schedule_assignment_notifications']
  loop
    execute format('drop policy if exists require_changed_password on public.%I', rel);
    execute format('create policy require_changed_password on public.%I as restrictive for all to authenticated using (not (select public.password_change_required())) with check (not (select public.password_change_required()))', rel);
  end loop;
end $$;
-- 아바타 버킷도 비밀번호 변경이 필요한 동안 접근을 제한한다.
drop policy if exists require_changed_password on storage.objects;
create policy require_changed_password on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'avatar-images' or not (select public.password_change_required()))
  with check (bucket_id <> 'avatar-images' or not (select public.password_change_required()));
-- 변경한 함수가 API 스키마 캐시에 반영되도록 알린다.
notify pgrst, 'reload schema';
commit;

-- ---------------------------------------------------------------------
-- Google Drive 팀 공용 저장소
-- 실제 파일은 Google Drive에 저장하고 연결 정보와 파일 식별자만 관리한다.
-- ---------------------------------------------------------------------
-- Google Drive 인증 정보와 파일 목록은 서버 측 서비스 역할로만 접근한다.
-- 브라우저에는 Edge Function이 팀원 권한을 확인한 뒤 필요한 정보만 전달한다.
create table if not exists public.team_drive_connections (
  team_id uuid primary key references public.teams(id) on delete cascade,
  google_email text not null,
  encrypted_refresh_token text not null,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now()
);

create table if not exists public.team_drive_oauth_states (
  state_hash text primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists public.team_drive_files (
  team_id uuid not null references public.teams(id) on delete cascade,
  file_id text not null,
  schedule_id uuid references public.schedules(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (team_id, file_id)
);

alter table public.team_drive_connections enable row level security;
alter table public.team_drive_oauth_states enable row level security;
alter table public.team_drive_files enable row level security;
revoke all on public.team_drive_connections, public.team_drive_oauth_states, public.team_drive_files from public, anon, authenticated;
grant select, insert, update, delete on public.team_drive_connections, public.team_drive_oauth_states, public.team_drive_files to service_role;

-- 기존 Drive 파일은 일정 지정 없이 유지한다.
alter table public.team_drive_files add column if not exists schedule_id uuid references public.schedules(id) on delete set null;

-- 일정마다 Google Drive 폴더 ID를 보관한다.
create table if not exists public.team_drive_schedule_folders (
  schedule_id uuid primary key references public.schedules(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  folder_id text not null
);
alter table public.team_drive_schedule_folders enable row level security;
revoke all on public.team_drive_schedule_folders from public, anon, authenticated;
grant select, insert, update, delete on public.team_drive_schedule_folders to service_role;
