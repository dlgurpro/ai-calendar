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
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),  -- owner = 팀장, admin = 관리자(가입 승인·거절 가능), member = 일반 팀원
  -- 가입 상태: pending = 팀장 승인 대기(팀 데이터를 못 봄), approved = 사용 가능,
  --           left = 팀을 떠남(행은 지우지 않는다. 옛 일정의 담당자 이름이 계속 보이게 하려는 것이고, 팀 데이터는 못 봄)
  status text not null default 'approved' check (status in ('pending', 'approved', 'left')),
  color text,                         -- (예약) 팀원별 색. 지금은 쓰지 않음
  primary key (team_id, user_id)
);
-- 한 사람은 한 팀에만 속할 수 있다: 승인 대기·승인 상태는 사람당 하나뿐이고, 떠난 기록(left)은 여러 개 남을 수 있다
create unique index if not exists team_members_one_team_idx on public.team_members (user_id) where status <> 'left';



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
--     ② 로그인한 사람이 아직 어느 팀에도 없으면 팀 목록(list_teams)에서 팀을 고르거나 새 팀을 만든다.
--        · 새 팀: 운영자(app_admins)만 create_team 으로 만든다. 팀장은 정하지 않고, 처음 가입 신청한 사람이 팀장이 된다.
--        · 기존 팀: request_join 으로 '승인 대기(pending)'가 된다. 이 상태로는 팀 데이터를 못 본다.
--     ③ 팀장이 approve_member 로 승인하면 'approved' 가 되어 쓸 수 있다. reject_member 는 신청을 지운다.
--     ④ 팀을 옮기려면 leave_team 으로 지금 팀을 떠난 뒤(②로 돌아감) 다른 팀을 고른다.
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
  select exists (select 1 from public.team_members where user_id = auth.uid() and role = 'owner' and status = 'approved')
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
   where m.user_id = auth.uid() and m.role = 'owner' and m.status = 'approved' limit 1;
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
    select team_id into tid from public.team_members where user_id = auth.uid() and role = 'owner' and status = 'approved';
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

-- 최고 운영자인가? (둘러보기 팀의 가상 팀원 프로필을 고치는 일은 최고 운영자만 한다)
create or replace function public.is_root_operator()
returns boolean language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid() and is_root)
$$;
revoke execute on function public.is_root_operator() from public, anon;
grant execute on function public.is_root_operator() to authenticated;

-- 이 폴더(계정 id)가 둘러보기 팀의 가상 팀원이고 호출한 사람이 최고 운영자인가? (프로필 사진 저장 공간 규칙에서 쓴다)
create or replace function public.can_edit_browse_avatar(folder text)
returns boolean language sql security definer stable set search_path = public as $$
  select public.is_root_operator() and exists (
    select 1 from public.team_members m join public.teams t on t.id = m.team_id
     where t.is_public and m.user_id::text = folder)
$$;
revoke execute on function public.can_edit_browse_avatar(text) from public, anon;
grant execute on function public.can_edit_browse_avatar(text) to authenticated;

-- 둘러보기 팀의 가상 팀원(홍길동)의 이름·직급·사진: 최고 운영자만 본다. 이 가상 팀원은 로그인할 수 없는 계정이라 운영자 도구에서 대신 고친다.
create or replace function public.browse_member_admin()
returns table (user_id uuid, display_name text, job_title text, avatar_url text)
language sql security definer stable set search_path = public as $$
  select m.user_id, m.display_name, m.job_title, m.avatar_url
    from public.team_members m join public.teams t on t.id = m.team_id
   where t.is_public and m.status = 'approved' and public.is_root_operator()
   order by m.display_name limit 1;
$$;
revoke execute on function public.browse_member_admin() from public, anon;
grant execute on function public.browse_member_admin() to authenticated;

-- 둘러보기 팀의 가상 팀원 프로필 수정: 최고 운영자만. 실제 팀의 사용자 정보는 고칠 수 없다.
--   · 이름은 비울 수 없고 20자까지, 직급은 20자까지(비우면 없어짐), 사진 주소는 null(지움)이거나 그 팀원의 사진 폴더의 파일이어야 한다.
create or replace function public.update_browse_member(new_name text, new_job_title text, new_avatar_url text)
returns void language plpgsql security definer set search_path = public as $$
declare hid uuid; nm text := btrim(coalesce(new_name, '')); jt text := nullif(btrim(coalesce(new_job_title, '')), '');
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.is_root_operator() then raise exception 'not allowed'; end if;
  select m.user_id into hid from public.team_members m join public.teams t on t.id = m.team_id
   where t.is_public and m.status = 'approved' order by m.display_name limit 1;
  if hid is null then raise exception 'no browse member'; end if;
  if nm = '' then raise exception 'name is empty'; end if;
  if char_length(nm) > 20 then raise exception 'name too long'; end if;
  if char_length(coalesce(jt, '')) > 20 then raise exception 'title too long'; end if;
  if new_avatar_url is not null and (char_length(new_avatar_url) > 500 or position('/avatar-images/' || hid::text || '/' in new_avatar_url) = 0) then
    raise exception 'invalid avatar url';
  end if;
  update public.team_members set display_name = nm, job_title = jt, avatar_url = new_avatar_url
   where user_id = hid and team_id in (select id from public.teams where is_public);
end $$;
revoke execute on function public.update_browse_member(text, text, text) from public, anon;
grant execute on function public.update_browse_member(text, text, text) to authenticated;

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
  select exists (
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
    where user_id = member_user_id and status = 'approved' and role <> 'owner' and public.is_team_owner(team_id);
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
    where user_id = member_user_id and status = 'approved' and role <> 'owner' and public.is_team_owner(team_id);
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
  update public.team_members set role = 'owner' where team_id = tid and user_id = member_user_id;
  update public.team_members set role = 'member' where team_id = tid and user_id = auth.uid();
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
    where id = (select team_id from public.team_members where user_id = auth.uid() and role = 'owner' and status = 'approved');
  if not found then raise exception 'only the owner can rename the team'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 6-2. 프로필 사진 저장 공간 (Supabase Storage)
--    · avatar-images 저장 공간(bucket)에 사진을 올린다. 파일은 내 계정 id 폴더 안에만 올리고 지울 수 있다. (예: <내 id>/avatar.jpg)
--      예외: 최고 운영자는 둘러보기 팀의 가상 팀원(홍길동) 폴더에도 올리고 지울 수 있다(can_edit_browse_avatar).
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
    with check (bucket_id = 'avatar-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_edit_browse_avatar((storage.foldername(name))[1])));
  drop policy if exists avatar_images_update on storage.objects;
  create policy avatar_images_update on storage.objects for update to authenticated
    using (bucket_id = 'avatar-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_edit_browse_avatar((storage.foldername(name))[1])))
    with check (bucket_id = 'avatar-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_edit_browse_avatar((storage.foldername(name))[1])));   -- 같은 이름으로 덮어쓸 때도 내 폴더인지 확인
  drop policy if exists avatar_images_delete on storage.objects;
  create policy avatar_images_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatar-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.can_edit_browse_avatar((storage.foldername(name))[1])));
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
-- 8. API 캐시 새로고침
--    함수를 새로 만들거나 바꾼 뒤 앱이 바로 인식하게 한다.
--    (안 하면 "Could not find the function ... in the schema cache" 오류가 잠시 날 수 있다)
-- ---------------------------------------------------------------------
notify pgrst, 'reload schema';
