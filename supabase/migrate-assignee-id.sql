-- =====================================================================
-- 담당자 id 전환 마이그레이션 (이미 만들어 둔 DB 용)
--   · schema.sql 전체를 다시 실행하지 않고, 이번에 바뀐 부분만 한 번에 적용한다.
--   · 여러 번 실행해도 안전하다. 단, assignee_names 열은 id 로 옮긴 직후 지워지며 되돌릴 수 없다.
--   · 순서 1: 담당자 컬럼 / 2: 둘러보기 공개 설정 / 3: 상태·담당자 변경 제한 + 둘러보기 읽기 권한 / 4: 이름 바꾸기 함수
-- =====================================================================

-- 1. 담당자 컬럼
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

-- 2. 둘러보기 공개 설정 (기본 꺼짐)
-- 로그인 없이 '둘러보기'로 일정을 읽게 열어 둘지. 기본은 꺼져 있고(false) 팀장이 직접 켠다. 5번 맨 아래 참고
alter table public.teams add column if not exists is_public boolean not null default false;

-- 3. 상태·담당자 변경 제한 + 둘러보기 읽기 권한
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

-- 4. 이름 바꾸기 (예전 함수는 지워진 assignee_names 열을 고치려 해서 오류가 나므로 새 버전으로 교체)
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

-- 둘러보기를 켜려면 따로 실행: update public.teams set is_public = true;
