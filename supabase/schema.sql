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
  select exists (select 1 from public.team_members where team_id = tid and user_id = auth.uid());
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.schedules enable row level security;
alter table public.labels enable row level security;

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams for select using (public.is_team_member(id));

drop policy if exists members_select on public.team_members;
create policy members_select on public.team_members for select using (public.is_team_member(team_id));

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

-- 6. 가입 구조: 최초 가입자(팀장)가 팀을 만들고, 나머지는 초대코드로만 참여 -------------
-- 로그인은 Supabase 이메일+비밀번호(가입 시 확인 메일 필수)를 쓰고, 이름은 가입할 때 넣은 값(user_metadata.full_name)을
-- 서버가 직접 꺼낸다. 구글·카카오 로그인을 나중에 붙이면 거기서 오는 이름·사진(avatar_url)도 같은 함수가 읽는다.
drop function if exists public.create_team(text, text);
drop function if exists public.join_team(text, text);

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

-- 아직 팀이 하나도 없는지(=지금 가입한 사람이 첫 가입자인지) 확인. 값은 true/false만 돌려준다.
create or replace function public.team_exists()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.teams);
$$;

-- 팀 생성: 시스템에 팀이 없을 때만 가능 → 최초 가입자가 팀장(owner)이 된다.
create or replace function public.create_team(team_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; p record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  perform pg_advisory_xact_lock(7001); -- 동시에 두 명이 첫 가입자가 되는 것을 막음
  if exists (select 1 from public.teams) then
    raise exception 'team already exists: an invite is required';
  end if;
  select * into p from public.auth_profile();
  insert into public.teams (name) values (team_name) returning id into tid;
  insert into public.team_members (team_id, user_id, display_name, avatar_url, role)
    values (tid, auth.uid(), p.display_name, p.avatar_url, 'owner');
  return tid;
end $$;

-- 초대코드로 참여
create or replace function public.join_team(code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare tid uuid; p record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into tid from public.teams where invite_code = code;
  if tid is null then raise exception 'invalid invite code'; end if;
  select * into p from public.auth_profile();
  insert into public.team_members (team_id, user_id, display_name, avatar_url)
    values (tid, auth.uid(), p.display_name, p.avatar_url)
    on conflict (team_id, user_id) do update set display_name = excluded.display_name, avatar_url = excluded.avatar_url;
  return tid;
end $$;

-- 로그인할 때마다 호출: 구글/카카오에서 이름·사진이 바뀌었으면 팀원 정보도 갱신
create or replace function public.sync_my_profile()
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if auth.uid() is null then return; end if;
  select * into p from public.auth_profile();
  update public.team_members set display_name = p.display_name, avatar_url = p.avatar_url where user_id = auth.uid();
end $$;

-- 초대코드 새로 만들기 (팀장만). 이미 퍼진 코드를 못 쓰게 할 때 사용
create or replace function public.reset_invite_code()
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  update public.teams set invite_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
    where id in (select team_id from public.team_members where user_id = auth.uid() and role = 'owner')
    returning invite_code into c;
  if c is null then raise exception 'only the owner can reset the invite code'; end if;
  return c;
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
