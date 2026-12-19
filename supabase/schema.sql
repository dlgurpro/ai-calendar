-- =====================================================================
-- 팀 공유 캘린더 스키마
-- 사용법: Supabase 프로젝트의 SQL Editor 에 이 파일 전체를 붙여 넣고 Run.
--        여러 번 실행해도 안전하게 작성되어 있다. (if not exists / drop … if exists / or replace)
--        스키마를 고친 뒤에는 이미 만든 DB 에서 이 파일을 다시 실행해야 반영된다.
--
-- 구성
--   1. 팀            teams
--   2. 팀원          team_members  (가입 신청·승인 상태 포함)
--   3. 일정          schedules     (+ 상태 동기화 트리거)
--   4. 업무 종류     labels        (팀마다 이름·색·유형을 직접 관리)
--   5. 접근 제한     RLS (승인된 팀원만 팀 데이터를 읽고 쓴다)
--   6. 가입·승인     create_team / request_join / approve_member …
--   7. 실시간        Realtime (다른 팀원이 고치면 내 화면도 바로 바뀜)
-- =====================================================================

-- UUID 를 만드는 gen_random_uuid() 에 쓰는 확장
create extension if not exists "pgcrypto";


-- ---------------------------------------------------------------------
-- 1. 팀
--    이 앱은 시스템당 팀이 하나다. 맨 처음 가입한 사람이 만든다. (6번 create_team 참고)
-- ---------------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,                 -- 팀 이름
  -- 예전 '초대 코드 참여' 방식에서 쓰던 값. 지금은 쓰지 않지만 기존 DB 와의 호환을 위해 남겨 둠
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  created_at timestamptz not null default now()
);
-- 로그인 없이 '둘러보기'로 일정을 읽게 열어 둘지. 기본은 꺼져 있고(false) 팀장이 직접 켠다. 5번 맨 아래 참고
alter table public.teams add column if not exists is_public boolean not null default false;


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
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),  -- owner = 팀장, admin = 관리자(가입 승인·거절 가능), member = 일반 팀원
  color text,                         -- (예약) 팀원별 색. 지금은 쓰지 않음
  primary key (team_id, user_id)
);

-- 이미 만들어 둔 DB 를 위해: 허용하는 역할에 'admin'(관리자)을 추가한다. (여러 번 실행해도 안전)
alter table public.team_members drop constraint if exists team_members_role_check;
alter table public.team_members add constraint team_members_role_check check (role in ('owner', 'admin', 'member'));

-- 프로필 사진 주소. 이메일 가입은 비어 있고, 나중에 구글·카카오 로그인이나 사진 업로드를 붙이면 채워진다
alter table public.team_members add column if not exists avatar_url text;

-- 가입 상태: pending = 팀장 승인 대기(팀 데이터를 못 봄), approved = 사용 가능
-- 이 컬럼을 추가하기 전부터 있던 팀원은 기본값 때문에 모두 approved 가 된다.
alter table public.team_members add column if not exists status text not null default 'approved';
alter table public.team_members drop constraint if exists team_members_status_check;
alter table public.team_members add constraint team_members_status_check check (status in ('pending', 'approved'));


-- ---------------------------------------------------------------------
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

-- [마이그레이션] 예전 버전 DB 에 이미 schedules 가 있는 경우를 위한 보정. 새 DB 에서는 아무 일도 안 한다.
-- category 를 팀이 만든 업무 종류(라벨) id 로 쓰기 위해, 예전의 고정 값 제약을 없앤다.
alter table public.schedules drop constraint if exists schedules_category_check;
-- status 컬럼이 없던 예전 DB 에 추가하고, 이미 완료된 일정은 'done' 으로 맞춘다.
alter table public.schedules
  add column if not exists status text not null default 'todo'
  check (status in ('todo', 'in_progress', 'done'));
update public.schedules set status = 'done' where is_completed and status <> 'done';

-- [마이그레이션] 담당자를 이름(assignee_names)이 아니라 계정 id(assignee_ids)로 저장하도록 바뀌었다.
--   · assignee_ids 열을 추가하고, 예전 이름을 같은 팀의 팀원 이름과 맞춰서 id 로 옮긴다.
--   · 팀원 이름과 맞지 않는 이름(팀을 떠났거나 직접 적은 이름)은 옮길 수 없어서 담당자 없음이 된다.
--   · 옮긴 직후 예전 assignee_names 열을 지운다 (앱은 더 이상 쓰지 않는다). 지우면 되돌릴 수 없다.
--   · 여러 번 실행해도 안전하다. (이미 id 가 들어 있는 일정은 건드리지 않고, 열이 없으면 아무 일도 안 한다)
alter table public.schedules add column if not exists assignee_ids uuid[] not null default '{}';
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'schedules' and column_name = 'assignee_names') then
    update public.schedules s
       set assignee_ids = coalesce((
             select array_agg(m.user_id) from public.team_members m
              where m.team_id = s.team_id and m.display_name = any (s.assignee_names)
           ), '{}')
     where cardinality(s.assignee_ids) = 0 and cardinality(s.assignee_names) > 0;
    alter table public.schedules drop column assignee_names;
  end if;
end $$;

-- 달력에서 '이 팀의 이 기간 일정'을 빨리 찾기 위한 색인
create index if not exists schedules_team_date_idx on public.schedules (team_id, start_date, end_date);
-- 보드에서 '이 팀의 단계별 일정'을 빨리 찾기 위한 색인
create index if not exists schedules_team_status_idx on public.schedules (team_id, status);

-- 상태 동기화 트리거: status(보드)와 is_completed(체크박스)를 서로 맞추고 updated_at 을 갱신한다.
--   · 체크박스로 완료하면 status = 'done',  보드에서 완료로 옮기면 is_completed = true
--   · 완료를 해제하면 status 는 'todo' 로 돌아간다 (진행 중이던 것도 할 일로)
create or replace function public.sync_schedule_status()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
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
create or replace function public.is_team_owner(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = tid and user_id = auth.uid() and role = 'owner' and status = 'approved');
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

-- 팀 정보: 승인된 팀원만 읽는다. (쓰기 정책 없음 → 팀 생성은 create_team 함수로만)
drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select using (public.is_team_member(id));

-- 팀원 목록 읽기:
--   · 내 행은 항상 (승인 대기 중인지 화면이 알아야 하므로)
--   · 팀장·관리자는 신청자까지 전부 (승인·거절하려면 봐야 하므로)
--   · 승인된 팀원은 다른 승인된 팀원만 (담당자 선택 목록용. 신청자는 팀장만 보인다)
drop policy if exists members_select on public.team_members;
create policy members_select on public.team_members for select using (
  user_id = auth.uid()
  or public.is_team_admin(team_id)
  or (status = 'approved' and public.is_team_member(team_id))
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
  if new.status is distinct from old.status
     or new.is_completed is distinct from old.is_completed
     or new.assignee_ids is distinct from old.assignee_ids then
    if cardinality(old.assignee_ids) > 0
       and not (auth.uid() = any (old.assignee_ids))
       and not public.is_team_owner(old.team_id) then
      raise exception '담당자와 팀장만 상태·담당자를 바꿀 수 있어요' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- 이름이 sync 트리거(schedules_sync_status)보다 알파벳 앞이라, 클라이언트가 보낸 값 그대로를 먼저 검사한다
drop trigger if exists schedules_guard_assignee on public.schedules;
create trigger schedules_guard_assignee
  before update on public.schedules
  for each row execute function public.guard_schedule_assignee();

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

-- 공개된 팀의 승인된 팀원 이름·사진 (일정에 담당자 이름을 보여주려고)
create or replace function public.public_team_members(tid uuid)
returns table (user_id uuid, display_name text, avatar_url text)
language sql security definer stable set search_path = public as $$
  select m.user_id, m.display_name, m.avatar_url
    from public.team_members m
   where m.team_id = tid and m.status = 'approved' and public.is_public_team(tid)
   order by m.display_name;
$$;
grant execute on function public.is_public_team(uuid), public.public_team_id(), public.public_team_members(uuid) to anon, authenticated;

drop policy if exists schedules_public_select on public.schedules;
create policy schedules_public_select on public.schedules for select to anon using (public.is_public_team(team_id));
drop policy if exists labels_public_select on public.labels;
create policy labels_public_select on public.labels for select to anon using (public.is_public_team(team_id));


-- ---------------------------------------------------------------------
-- 6. 가입 구조: 팀장이 처음 가입해 팀을 만들고, 나머지는 가입 신청 → 팀장 승인
--
--   흐름
--     ① 이메일+비밀번호로 가입한다. 확인 메일은 보내지 않는다.
--        (Supabase 대시보드 Authentication → Sign In / Providers → Email 의 'Confirm email' 을 꺼 둔다)
--     ② 팀이 아직 없으면 → 그 사람이 create_team 으로 팀을 만들고 팀장(owner)이 된다.
--     ③ 팀이 이미 있으면 → request_join 으로 '승인 대기(pending)'가 된다. 이 상태로는 팀 데이터를 못 본다.
--     ④ 팀장이 approve_member 로 승인하면 'approved' 가 되어 쓸 수 있다. reject_member 는 신청을 지운다.
--
--   아래 함수들은 모두 security definer(함수 소유자 권한)로 실행된다. team_members 에 직접 쓰기 정책이
--   없으므로, 가입·승인은 반드시 이 함수들을 거치고 함수 안에서 권한을 검사한다.
--   이름은 클라이언트가 보내지 않고 서버가 계정 정보에서 직접 꺼내므로 위조할 수 없다.
-- ---------------------------------------------------------------------

-- 예전 방식(초대 코드 참여)의 함수 정리. 시그니처가 다르면 or replace 로 덮어쓸 수 없어서 먼저 지운다.
drop function if exists public.create_team(text, text);
drop function if exists public.join_team(text, text);
drop function if exists public.join_team(text);
drop function if exists public.reset_invite_code();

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

-- 아직 팀이 하나도 없는지 확인한다. (= 지금 가입한 사람이 첫 가입자인지)
-- 팀이 있는지 true/false 만 알려주고 팀 내용은 알려주지 않는다.
create or replace function public.team_exists()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.teams);
$$;

-- 팀 만들기: 시스템에 팀이 하나도 없을 때만 가능하다. → 최초 가입자가 팀장(owner)이 되고 바로 승인 상태가 된다.
create or replace function public.create_team(team_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; p record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;  -- 로그인 안 한 요청은 거절
  perform pg_advisory_xact_lock(7001);  -- 두 명이 동시에 '첫 가입자'가 되어 팀이 둘 생기는 것을 막는 잠금
  if exists (select 1 from public.teams) then
    raise exception 'team already exists: approval is required';  -- 이미 팀이 있으면 가입 신청을 해야 함
  end if;
  select * into p from public.auth_profile();
  insert into public.teams (name) values (team_name) returning id into tid;
  insert into public.team_members (team_id, user_id, display_name, avatar_url, role, status)
    values (tid, auth.uid(), p.display_name, p.avatar_url, 'owner', 'approved');
  return tid;
end $$;

-- 가입 신청: 이미 팀이 있을 때, 로그인한 사람을 '승인 대기(pending)'로 등록한다.
-- 이미 신청했거나 이미 팀원이면 아무 일도 하지 않는다. (on conflict do nothing)
create or replace function public.request_join()
returns void language plpgsql security definer set search_path = public as $$
declare tid uuid; p record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into tid from public.teams order by created_at limit 1;  -- 팀은 하나뿐이므로 가장 오래된 팀
  if tid is null then raise exception 'no team yet'; end if;
  select * into p from public.auth_profile();
  insert into public.team_members (team_id, user_id, display_name, avatar_url, role, status)
    values (tid, auth.uid(), p.display_name, p.avatar_url, 'member', 'pending')
    on conflict (team_id, user_id) do nothing;
end $$;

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

-- 팀원 비밀번호 초기화: 팀장만 가능. 메일 없이 팀장이 임시 비밀번호를 정해 주는 방식이다.
--   · 대상은 같은 팀의 '승인된 팀원·관리자'만 (팀장 자신, 신청자는 불가)
--   · 비밀번호는 Supabase 로그인(GoTrue)과 같은 bcrypt 형식으로 auth.users 에 저장한다
--   · 바꾸면 그 사람의 기존 로그인 세션을 모두 지워 다시 로그인하게 한다
--   · 이 함수는 auth 스키마를 직접 수정하므로 팀장 권한 검사를 반드시 통과해야만 동작한다
create or replace function public.reset_member_password(member_user_id uuid, new_password text)
returns void language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if length(coalesce(new_password, '')) < 6 then raise exception 'password too short'; end if;
  if not exists (
    select 1 from public.team_members m
    where m.user_id = member_user_id and m.status = 'approved' and m.role <> 'owner'
      and public.is_team_owner(m.team_id)
  ) then
    raise exception 'only the owner can reset a member password';
  end if;
  update auth.users set encrypted_password = crypt(new_password, gen_salt('bf')), updated_at = now()
    where id = member_user_id;
  delete from auth.sessions where user_id = member_user_id;
end $$;

-- 내 정보 동기화: 로그인할 때마다 호출한다. 계정의 이름·사진이 바뀌었으면 팀원 정보에도 반영한다.
create or replace function public.sync_my_profile()
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then return; end if;
  select * into p from public.auth_profile();
  update public.team_members set display_name = p.display_name, avatar_url = p.avatar_url where user_id = auth.uid();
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
  if exists (select 1 from public.team_members where team_id = m.team_id and display_name = nm and user_id <> auth.uid()) then
    raise exception 'name already used';
  end if;
  update public.team_members set display_name = nm where user_id = auth.uid();
end $$;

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
  update public.team_members set role = 'owner' where team_id = tid and user_id = member_user_id;
  update public.team_members set role = 'member' where team_id = tid and user_id = auth.uid();
end $$;

-- 팀 이름 바꾸기: 팀장만 가능. (teams 테이블은 직접 쓰기 정책이 없으므로 이 함수로만 바꾼다)
create or replace function public.rename_team(new_name text)
returns void language plpgsql security definer set search_path = public as $$
declare nm text := btrim(coalesce(new_name, ''));
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if nm = '' then raise exception 'name is empty'; end if;
  if char_length(nm) > 30 then raise exception 'name too long'; end if;
  update public.teams set name = nm
    where id = (select team_id from public.team_members where user_id = auth.uid() and role = 'owner' and status = 'approved');
  if not found then raise exception 'only the owner can rename the team'; end if;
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
-- 8. API 캐시 새로고침
--    함수를 새로 만들거나 바꾼 뒤 앱이 바로 인식하게 한다.
--    (안 하면 "Could not find the function ... in the schema cache" 오류가 잠시 날 수 있다)
-- ---------------------------------------------------------------------
notify pgrst, 'reload schema';
