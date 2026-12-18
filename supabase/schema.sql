-- 팀 공유 캘린더 스키마 (Supabase SQL Editor에서 실행)

create extension if not exists "pgcrypto";

-- 1. 팀 ---------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  created_at timestamptz not null default now()
);

-- 2. 팀 멤버 ----------------------------------------------------------
create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null,
  role text not null default 'member' check (role in ('owner', 'member')),
  color text,
  primary key (team_id, user_id)
);
-- 로그인(구글/카카오) 계정의 프로필 사진
alter table public.team_members add column if not exists avatar_url text;
-- 가입 신청 상태: pending(팀장 승인 대기) → approved(사용 가능). 기존 팀원은 모두 approved
alter table public.team_members add column if not exists status text not null default 'approved';
alter table public.team_members drop constraint if exists team_members_status_check;
alter table public.team_members add constraint team_members_status_check check (status in ('pending', 'approved'));

-- 3. 일정 -------------------------------------------------------------
create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  title text not null,
  category text not null default 'etc', -- 라벨 id (labels.id)
  start_date date not null,
  end_date date not null,
  start_time time,
  end_time time,
  is_all_day boolean not null default false,
  is_completed boolean not null default false,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  assignee_names text[] not null default '{}',
  memo text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

-- 기존 DB에 이미 schedules 테이블이 있는 경우의 마이그레이션
-- (category를 라벨 id로 쓰기 위해 고정 값 제약 제거)
alter table public.schedules drop constraint if exists schedules_category_check;
alter table public.schedules
  add column if not exists status text not null default 'todo'
  check (status in ('todo', 'in_progress', 'done'));
update public.schedules set status = 'done' where is_completed and status <> 'done';

create index if not exists schedules_team_date_idx on public.schedules (team_id, start_date, end_date);
create index if not exists schedules_team_status_idx on public.schedules (team_id, status);

-- status <-> is_completed 양방향 동기화 + updated_at 갱신
create or replace function public.sync_schedule_status()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'done' then
      new.is_completed := true;
    elsif new.is_completed then
      new.status := 'done';
    end if;
  else
    if new.status is distinct from old.status then
      new.is_completed := (new.status = 'done');
    elsif new.is_completed is distinct from old.is_completed then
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

-- 3-1. 업무 종류(라벨): 팀마다 이름·색·유형을 직접 관리 ---------------------
create table if not exists public.labels (
  team_id uuid not null references public.teams(id) on delete cascade,
  id text not null,
  name text not null,
  color text not null default 'slate',
  kind text not null default 'normal' check (kind in ('normal', 'task', 'leave')),
  position int not null default 0,
  primary key (team_id, id)
);

-- 4. RLS --------------------------------------------------------------
create or replace function public.is_team_member(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = tid and user_id = auth.uid() and status = 'approved');
$$;

create or replace function public.is_team_owner(tid uuid)
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.team_members where team_id = tid and user_id = auth.uid() and role = 'owner' and status = 'approved');
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.schedules enable row level security;
alter table public.labels enable row level security;

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select using (public.is_team_member(id));

drop policy if exists members_select on public.team_members;
-- 내 행(승인 대기 중인지 확인용) + 승인된 팀원 목록 + 팀장은 신청자까지 모두
create policy members_select on public.team_members for select using (
  user_id = auth.uid()
  or public.is_team_owner(team_id)
  or (status = 'approved' and public.is_team_member(team_id))
);

drop policy if exists schedules_select on public.schedules;
drop policy if exists schedules_insert on public.schedules;
drop policy if exists schedules_update on public.schedules;
drop policy if exists schedules_delete on public.schedules;
create policy schedules_select on public.schedules for select using (public.is_team_member(team_id));
create policy schedules_insert on public.schedules for insert with check (public.is_team_member(team_id));
create policy schedules_update on public.schedules for update
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));
create policy schedules_delete on public.schedules for delete using (public.is_team_member(team_id));

drop policy if exists labels_all on public.labels;
create policy labels_all on public.labels for all
  using (public.is_team_member(team_id)) with check (public.is_team_member(team_id));

-- 6. 가입 구조: 팀장이 처음 가입해 팀을 만들고, 나머지는 가입 신청 → 팀장 승인 ------------------
-- 이메일+비밀번호로 가입하며 확인 메일은 보내지 않는다 (Authentication → Email 의 'Confirm email' 을 꺼 둔다).
-- 신청한 사람은 status='pending' 이라 팀 데이터를 읽을 수 없고, 팀장이 승인하면 'approved' 가 되어 쓸 수 있다.
-- 이름은 가입할 때 넣은 값(user_metadata.full_name)을 서버가 꺼낸다. (구글·카카오를 붙이면 이름·사진도 같은 함수가 읽음)
drop function if exists public.create_team(text, text);
drop function if exists public.join_team(text, text);
drop function if exists public.join_team(text);
drop function if exists public.reset_invite_code();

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

-- 아직 팀이 하나도 없는지(=지금 가입한 사람이 첫 가입자인지) 확인. true/false만 돌려준다.
create or replace function public.team_exists()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.teams);
$$;

-- 팀 생성: 시스템에 팀이 없을 때만 가능 → 최초 가입자가 팀장(owner)이 되고 바로 승인 상태
create or replace function public.create_team(team_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; p record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(7001); -- 동시에 두 명이 첫 가입자가 되는 것을 막음
  if exists (select 1 from public.teams) then
    raise exception 'team already exists: approval is required';
  end if;
  select * into p from public.auth_profile();
  insert into public.teams (name) values (team_name) returning id into tid;
  insert into public.team_members (team_id, user_id, display_name, avatar_url, role, status)
    values (tid, auth.uid(), p.display_name, p.avatar_url, 'owner', 'approved');
  return tid;
end $$;

-- 가입 신청: 이미 팀이 있을 때 로그인한 사람이 승인 대기(pending)로 등록됨. 이미 신청했거나 팀원이면 그대로 둠
create or replace function public.request_join()
returns void language plpgsql security definer set search_path = public as $$
declare tid uuid; p record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into tid from public.teams order by created_at limit 1;
  if tid is null then raise exception 'no team yet'; end if;
  select * into p from public.auth_profile();
  insert into public.team_members (team_id, user_id, display_name, avatar_url, role, status)
    values (tid, auth.uid(), p.display_name, p.avatar_url, 'member', 'pending')
    on conflict (team_id, user_id) do nothing;
end $$;

-- 팀장이 신청자를 승인
create or replace function public.approve_member(member_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.team_members set status = 'approved'
    where user_id = member_user_id and status = 'pending'
      and public.is_team_owner(team_id);
  if not found then raise exception 'only the owner can approve a pending request'; end if;
end $$;

-- 팀장이 신청을 거절(신청 기록 삭제). 승인된 팀원은 지우지 않음
create or replace function public.reject_member(member_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.team_members
    where user_id = member_user_id and status = 'pending'
      and public.is_team_owner(team_id);
end $$;

-- 로그인할 때마다 호출: 이름·사진이 바뀌었으면 팀원 정보도 갱신
create or replace function public.sync_my_profile()
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then return; end if;
  select * into p from public.auth_profile();
  update public.team_members set display_name = p.display_name, avatar_url = p.avatar_url where user_id = auth.uid();
end $$;

-- 5. Realtime ---------------------------------------------------------
alter table public.schedules replica identity full;
alter table public.labels replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.schedules;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.labels;
exception when duplicate_object then null;
end $$;
do $$ begin
  alter publication supabase_realtime add table public.team_members;
exception when duplicate_object then null;
end $$;
