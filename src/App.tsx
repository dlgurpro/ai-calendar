import { useCallback, useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from './lib/supabase'
import { useLabelStore, useMembers, usePending, useSchedules, useTeamName, useMyName } from './lib/store'
import { LabelsProvider } from './lib/labels'
import { AvatarsProvider } from './components/Assignees'
import { AboutModal, CopyrightLine } from './components/AboutModal'
import { addDays, addMonths, monthOf, monthGrid, parseDate, todayStr, weekOf } from './lib/dates'
import type { NewSchedule, Schedule, Status } from './lib/types'
import { TopBar, type CatFilter, type View } from './components/TopBar'
import { MonthView } from './components/MonthView'
import { WeekView } from './components/WeekView'
import { BoardView } from './components/BoardView'
import { MobileCalendar } from './components/MobileCalendar'
import { MonthList } from './components/MonthList'
import { DayList } from './components/DayList'
import { InputBar } from './components/InputBar'
import { ScheduleModal, type ModalTarget } from './components/ScheduleModal'
import { CommentNotifications } from './components/CommentNotifications'
import { LabelManager } from './components/LabelManager'
import { AssigneePrompt } from './components/AssigneePrompt'
import { AuthGate } from './components/AuthGate'
import { GuestManagement } from './components/GuestManagement'
import { InviteModal } from './components/InviteModal'
import { ProfileModal } from './components/ProfileModal'
import { OperatorModal } from './components/OperatorPanel'
import { JoinToast } from './components/JoinToast'
import { BriefingModal } from './components/BriefingModal'
import { StartReminder } from './components/StartReminder'
import { AutoStatusNote } from './components/AutoStatusNote'
import { useMedia } from './components/common'
import { useSwipe } from './lib/useSwipe'

export default function App() {
  if (!supabase) return <Main teamId={null} />
  return <AuthGate>{(teamId, signOut, guest) => <Main teamId={teamId} onSignOut={signOut} guest={guest} />}</AuthGate>
}

const blank = (date: string): NewSchedule => ({
  title: '',
  category: 'work',
  start_date: date,
  end_date: date,
  start_time: null,
  end_time: null,
  is_all_day: false,
  is_completed: false,
  status: 'todo',
  assignee_ids: [],
  memo: null,
})

/** guest: 로그인 없이 '둘러보기'로 들어온 상태. 보기만 되고 추가·수정·삭제·상태 변경은 모두 막힌다 */
function Main({ teamId, onSignOut, guest = false }: { teamId: string | null; onSignOut?: () => void; guest?: boolean }) {
  const today = todayStr()
  const [cursor, setCursor] = useState(today)
  const [selected, setSelected] = useState(today)
  // 새로고침해도 보던 화면(월간·주간·칸반)이 유지되도록 이 탭에만 기억한다. 앱을 새로 열면 월간
  const [view, setViewRaw] = useState<View>(() => {
    const saved = sessionStorage.getItem('view')
    return saved === 'week' || saved === 'board' ? saved : 'month'
  })
  /** 주간에서 끌어서 옮긴 시작일. null 이면 일요일 시작의 기본 주 */
  const [freeStart, setFreeStart] = useState<string | null>(null)
  const weekStart = freeStart ?? weekOf(cursor)[0]
  const days = view === 'week' ? [weekStart, addDays(weekStart, 6)] : monthGrid(cursor).flat()
  const { items: rawItems, loaded, add, update, remove } = useSchedules(teamId, days[0], days[days.length - 1], today, view === 'board', guest)

  const members = useMembers(teamId, rawItems, guest)
  /** 담당자는 계정 id 로 저장하므로, 화면에 보일 이름은 팀원 목록에서 id 로 찾아 채운다 (이름을 바꿔도 따라 바뀐다) */
  const items = useMemo(() => {
    const byId = new Map(members.map((m) => [m.id, m.name]))
    // 팀원 목록을 아직 못 불러왔을 때는 '…', 팀을 떠난 사람은 '(탈퇴한 팀원)'. 데모 모드는 이름이 곧 id
    const nameOf = (id: string) => byId.get(id) ?? (supabase ? (members.length ? '(탈퇴한 팀원)' : '…') : id)
    return rawItems.map((s) => ({ ...s, assignee_names: s.assignee_ids.map(nameOf) }))
  }, [rawItems, members])
  /** 새로 담당자로 고를 수 있는 팀원 (떠난 팀원은 이름 표시에만 쓰고 제외) */
  const activeMembers = useMemo(() => members.filter((m) => !m.left), [members])
  /** 담당자 필터에서 고를 수 있는 사람: 팀원 전부 + 일정에 담당으로 남아 있는 떠난 팀원 */
  const whoOptions = useMemo(() => {
    const used = new Set(rawItems.flatMap((s) => s.assignee_ids))
    return members.filter((m) => !m.left || used.has(m.id)).map((m) => ({ id: m.id, name: m.left ? `${m.name} (탈퇴)` : m.name }))
  }, [members, rawItems])
  const { labels, addLabel, updateLabel, removeLabel } = useLabelStore(teamId, guest)
  const [labelMgr, setLabelMgr] = useState(false)
  const [guestManagement, setGuestManagement] = useState<'operator' | 'members' | 'profile' | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [totpEnabled, setTotpEnabled] = useState<boolean | null>(null)
  const [aboutOpen, setAboutOpen] = useState(false)
  const pending = usePending(teamId)
  /** 운영자 권한 여부(팀과 별개). 운영자 또는 팀장에게 운영자 도구 버튼을 보여준다 */
  const [isOp, setIsOp] = useState(false)
  const [operatorOpen, setOperatorOpen] = useState(false)
  useEffect(() => {
    if (!supabase || guest) return
    supabase.rpc('is_app_admin').then(({ data }) => setIsOp(data === true))
  }, [guest])
  // 둘러보기(비로그인)에는 실제 팀 이름 대신 '둘러보기팀'을 보여준다 (DB 도 비로그인에게 팀 이름을 열어 주지 않음)
  const { name: realTeamName, setName: setTeamName } = useTeamName(guest ? null : teamId)
  const teamName = guest ? '둘러보기팀' : realTeamName
  // 브라우저 탭 제목에 팀 이름을 붙이고, 승인할 가입 신청이 있으면 앞에 (건수)를 붙임
  const waiting = pending.canApprove ? pending.list.length : 0
  useEffect(() => {
    document.title = `${waiting ? `(${waiting}) ` : ''}${teamName ? `${teamName} · 팀 달력` : '팀 달력'}`
  }, [teamName, waiting])
  // 오늘의 브리핑: 앱을 하루 처음 열면 자동으로 뜸. 닫으면 오늘은 다시 안 뜨고, '다시 보지 않기'로 자동 표시를 끌 수 있음
  const me = useMyName(teamId)
  const refreshTotp = useCallback(async () => {
    if (!supabase || guest) {
      setTotpEnabled(null)
      return
    }
    try {
      const { data, error } = await supabase.auth.mfa.listFactors()
      setTotpEnabled(error || !data ? null : data.totp.some((factor) => factor.status === 'verified'))
    } catch {
      setTotpEnabled(null)
    }
  }, [guest])
  useEffect(() => { void refreshTotp() }, [refreshTotp])
  /** 내가 최고 운영자인지 (운영자 목록에서 내 줄의 is_root). 운영자일 때만 확인한다 */
  const [isRoot, setIsRoot] = useState(false)
  useEffect(() => {
    if (!supabase || guest || !isOp || !me.id) return
    supabase.rpc('list_operators').then(({ data }) => setIsRoot(((data ?? []) as { user_id: string; is_root: boolean }[]).some((o) => o.user_id === me.id && o.is_root)))
  }, [guest, isOp, me.id])
  const [briefOpen, setBriefOpen] = useState(false)
  const [briefAuto, setBriefAutoRaw] = useState(() => localStorage.getItem('briefing-off') !== '1')
  const setBriefAuto = (on: boolean) => {
    setBriefAutoRaw(on)
    if (on) localStorage.removeItem('briefing-off')
    else localStorage.setItem('briefing-off', '1')
  }
  useEffect(() => {
    if (!loaded || !me.ready || !briefAuto) return
    if (localStorage.getItem('briefing-seen') === today) return
    localStorage.setItem('briefing-seen', today)
    setBriefOpen(true)
  }, [loaded, me.ready, briefAuto, today])
  const setView = (v: View) => {
    setFreeStart(null)
    setViewRaw(v)
    sessionStorage.setItem('view', v)
  }
  const [filter, setFilter] = useState<CatFilter>('all')
  /** 담당자 필터: 'all' · 'none'(담당자 없음) · 팀원 id */
  const [who, setWho] = useState('all')
  const [hideDone, setHideDone] = useState(false)
  const [query, setQuery] = useState('')
  const [boardAll, setBoardAll] = useState(true)
  const [drawer, setDrawer] = useState(false)
  const [calFold, setCalFold] = useState(false) // 폰 월간: 목록을 내리면 달력을 한 주로 접음
  const [modal, setModal] = useState<ModalTarget | null>(null)
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')

  const isXl = useMedia('(min-width: 1280px)')
  const isMd = useMedia('(min-width: 768px)')
  const isShort = useMedia('(max-height: 480px)')

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

  // 카테고리 필터 + 검색 (보드 뷰는 완료 컬럼이 있으므로 '완료 숨기기'를 적용하지 않음)
  const base = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items.filter(
      (s) =>
        (filter === 'all' || s.category === filter) &&
        (who === 'all' || (who === 'none' ? s.assignee_ids.length === 0 : s.assignee_ids.includes(who))) &&
        (!q || [s.title, s.memo ?? '', ...s.assignee_names].some((t) => t.toLowerCase().includes(q))),
    )
  }, [items, filter, who, query])
  const visible = useMemo(() => (hideDone ? base.filter((s) => !s.is_completed) : base), [base, hideDone])

  /** 라벨을 지우면 그 라벨의 일정은 '기타'로 옮깁니다 */
  const deleteLabel = (id: string) => {
    items.filter((s) => s.category === id).forEach((s) => update(s.id, { category: 'etc' }))
    if (filter === id) setFilter('all')
    removeLabel(id)
  }
  const labelCounts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const s of items) m[s.category] = (m[s.category] ?? 0) + 1
    return m
  }, [items])

  /** 짧게 뜨는 안내 (권한이 없어서 막았을 때) */
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 3000)
    return () => clearTimeout(t)
  }, [notice])
  // Google Drive 연결을 마치고 돌아오면 주소에 ?drive=결과 가 붙는다. 알려 주고 주소에서 지운다
  useEffect(() => {
    const url = new URL(window.location.href)
    const result = url.searchParams.get('drive')
    if (!result) return
    setNotice(
      result === 'connected' ? 'Google Drive를 연결했어요.'
        : result === 'account-mismatch' ? '이전에 연결한 것과 다른 Google 계정이에요. 같은 계정으로 연결하거나 먼저 연결을 해제해 주세요.'
          : result === 'cancelled' ? 'Google Drive 연결을 취소했어요.'
            : 'Google Drive를 연결하지 못했어요. 다시 시도해 주세요.',
    )
    url.searchParams.delete('drive')
    window.history.replaceState(null, '', url)
  }, [])
  const GUEST_MSG = '둘러보기에서는 보기만 할 수 있어요. 로그인하면 수정할 수 있어요.'

  /** 상태·담당자를 바꿀 수 있는가: 그 일정의 담당자이거나 팀장·팀장직무대행. 담당자가 아직 없는 일정은 누구나(담당자를 정하게 하는 흐름이 필요해서). 데모 모드는 계정이 없어 모두 가능 */
  const canManage = (s: Schedule) => {
    if (guest) return false
    if (!supabase) return true
    if (pending.owner || s.assignee_ids.length === 0) return true
    return !!me.id && s.assignee_ids.includes(me.id)
  }
  const deny = (s: Schedule) =>
    setNotice(guest ? GUEST_MSG : `‘${s.title}’의 상태는 담당자(${s.assignee_names.join(', ')})와 팀장·팀장직무대행만 바꿀 수 있어요.`)

  /** 보드 이동: 담당자가 없으면 '할 일'에서 다른 단계로 나갈 수 없고, 먼저 담당자를 정하게 함 */
  const [assignPrompt, setAssignPrompt] = useState<{ s: Schedule; status: Status } | null>(null)
  const move = (s: Schedule, status: Status) => {
    if (!canManage(s)) return deny(s)
    if (status !== 'todo' && s.assignee_ids.length === 0) return setAssignPrompt({ s, status })
    update(s.id, { status })
  }
  /** 완료 체크: 담당자가 없으면 완료할 수 없고 담당자부터 정하게 함 (체크 해제는 자유) */
  const toggle = (s: Schedule, done: boolean) => {
    if (!canManage(s)) return deny(s)
    if (done && s.assignee_ids.length === 0) return setAssignPrompt({ s, status: 'done' })
    update(s.id, { is_completed: done })
  }
  const open = (s: Schedule) => setModal({ mode: 'edit', schedule: s })
  const create = (d: string) => (guest ? setNotice(GUEST_MSG) : setModal({ mode: 'create', draft: blank(d) }))

  /** 주간 화면의 시작일: 끌어서 옮겼으면 그 날짜, 아니면 cursor 가 속한 주의 일요일 */
  const shift = (dir: 1 | -1) => {
    if (view === 'week') {
      const next = addDays(weekStart, 7 * dir)
      setFreeStart(freeStart ? next : null) // 끌어서 옮긴 상태면 그 요일 기준을 유지
      setCursor(next)
    } else setCursor((c) => addMonths(c, dir))
  }
  /** 주간: 끈 만큼(일 단위) 이동 */
  const panDays = (days: number) => {
    const next = addDays(weekStart, days)
    setFreeStart(next)
    setCursor(next)
  }
  // 월간은 좌우 스와이프로 한 달씩, 주간은 끈 만큼 이동 (터치·트랙패드)
  const swipe = useSwipe(view === 'month' ? { onMonth: shift } : view === 'week' ? { onDays: panDays } : {})
  const goToday = () => {
    setFreeStart(null)
    setCursor(today)
    setSelected(today)
  }
  const select = (d: string) => {
    setSelected(d)
    if (monthOf(d) !== monthOf(cursor) && view === 'month') setCursor(d)
  }

  const title = useMemo(() => {
    const d = parseDate(cursor)
    if (view === 'week') {
      const a = parseDate(weekStart)
      const b = parseDate(addDays(weekStart, 6))
      return `${a.getMonth() + 1}.${a.getDate()} – ${b.getMonth() + 1}.${b.getDate()}`
    }
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월`
  }, [cursor, view, weekStart])

  const dayList = (sections: boolean) => (
    <DayList date={selected} today={today} items={visible} onOpen={open} onToggle={toggle} onCreate={create} sections={sections} />
  )
  const input = (cls = '') =>
    <InputBar today={today} members={activeMembers} className={cls} disableSend={guest} onEdit={(d) => setModal({ mode: 'create', draft: d })} />

  return (
    <LabelsProvider labels={labels}>
    <AvatarsProvider members={members}>
    <div className="flex h-full flex-col bg-white dark:bg-[#1C1C1E]">
      <TopBar
        teamName={teamName}
        onBriefing={() => setBriefOpen(true)}
        title={title}
        view={view}
        onView={setView}
        onToday={goToday}
        onPrev={() => shift(-1)}
        onNext={() => shift(1)}
        filter={filter}
        onFilter={setFilter}
        who={who}
        onWho={setWho}
        whoOptions={whoOptions}
        meId={me.id}
        me={supabase && !guest && me.name && pending.loaded ? { name: me.name, jobTitle: me.jobTitle, avatarUrl: me.avatarUrl, role: pending.role ?? 'member', operator: isOp, root: isRoot } : null}
        hideDone={hideDone}
        onHideDone={setHideDone}
        query={query}
        onQuery={setQuery}
        dark={dark}
        onDark={() => setDark(!dark)}
        onDrawer={() => setDrawer(!drawer)}
        onManageLabels={() => (guest ? setNotice(GUEST_MSG) : setLabelMgr(true))}
        onInvite={guest ? () => setGuestManagement('members') : teamId ? () => setInviteOpen(true) : undefined}
        onOperator={guest ? () => setGuestManagement('operator') : supabase && (isOp || pending.owner) ? () => setOperatorOpen(true) : undefined}
        pendingCount={pending.canApprove ? pending.list.length : 0}
        onSignOut={onSignOut}
        onProfile={guest ? () => setGuestManagement('profile') : teamId ? () => setProfileOpen(true) : undefined}
        onAbout={() => setAboutOpen(true)}
        guest={guest}
      />

      <div className="flex min-h-0 flex-1">
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden" {...swipe}>
          <AutoStatusNote showTwoFactorPrompt={guest || (!!supabase && totpEnabled === false)} onSetupTwoFactor={() => guest ? setGuestManagement('profile') : setProfileOpen(true)} />
          <div className="min-h-0 flex-1">
          {view === 'board' ? (
            <BoardView
              items={base.filter(s => s.status !== 'done' || s.end_date >= addDays(today, -30))}
              today={today}
              showAll={boardAll || filter !== 'all'}
              onShowAll={setBoardAll}
              onOpen={open}
              onMove={move}
            />
          ) : view === 'month' ? (
            isMd && !isShort ? (
              // xl 미만에서는 입력 바가 하단에 고정되므로 그만큼 비워서 마지막 주가 가려지지 않게 함
              <div className="h-full pb-[6.5rem] xl:pb-0 [@media(max-height:480px)]:pb-0">
                <MonthView cursor={cursor} selected={selected} today={today} items={visible} onSelect={select} onCreate={create} onOpen={open} />
              </div>
            ) : (
              <div className="flex h-full flex-col">
                <MobileCalendar cursor={cursor} selected={selected} today={today} items={visible} onSelect={select} collapsed={isShort || calFold} />
                <div className="flex min-h-0 flex-1 flex-col border-t border-line dark:border-neutral-700">
                  <MonthList cursor={cursor} selected={selected} today={today} items={visible} onSelect={select} onOpen={open} onToggle={toggle} onCreate={create} onScrolled={setCalFold} />
                </div>
              </div>
            )
          ) : (
            <div className="h-full pb-[9.5rem] xl:pb-0 [@media(max-height:480px)]:pb-0">
              <WeekView start={weekStart} today={today} items={visible} onCreate={create} onOpen={open} onToggle={toggle} />
            </div>
          )}
          </div>
        </main>

        {/* PC 우측 슬림 패널 */}
        {isXl && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-line dark:border-neutral-700">
            <div className="min-h-0 flex-1 overflow-y-auto">{dayList(true)}</div>
            <div className="flex items-end gap-2 border-t border-line p-3 dark:border-neutral-700">
              {input('min-w-0 flex-1')}
              <CommentNotifications guest={guest} meId={me.id} teamId={teamId} members={members} items={items} onOpen={(schedule, showComments) => setModal({ mode: 'edit', schedule, showComments })} />
            </div>
            <CopyrightLine className="border-t border-line dark:border-neutral-700" />
          </aside>
        )}
      </div>

      {/* 태블릿 드로어 */}
      {!isXl && isMd && drawer && (
        <div className="fixed inset-0 z-40 bg-slate-900/30" onClick={() => setDrawer(false)}>
          <aside onClick={(e) => e.stopPropagation()} className="absolute inset-y-0 right-0 w-80 overflow-y-auto bg-white shadow-2xl dark:bg-[#1C1C1E]">
            <div className="flex justify-end px-3 pt-3">
              <button onClick={() => setDrawer(false)} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
                <X size={16} />
              </button>
            </div>
            {dayList(true)}
            <CopyrightLine />
          </aside>
        </div>
      )}

      {/* xl 미만: 하단 고정 입력 바 */}
      {!isXl && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur dark:border-neutral-700 dark:bg-[#1C1C1E]/95 [@media(max-height:480px)]:inset-x-auto [@media(max-height:480px)]:right-2 [@media(max-height:480px)]:rounded-xl [@media(max-height:480px)]:border [@media(max-height:480px)]:p-1">
          <div className="mx-auto flex w-full max-w-3xl items-end gap-2">
            {input('min-w-0 flex-1 [@media(max-height:480px)]:hidden')}
            <CommentNotifications guest={guest} meId={me.id} teamId={teamId} members={members} items={items} onOpen={(schedule, showComments) => setModal({ mode: 'edit', schedule, showComments })} />
          </div>
          {/* 패널이 닫혀 있을 때 입력(마이크) 바 아래에 저작권·문의 이메일을 작게 보여준다 */}
          <CopyrightLine className="!px-0 !pb-0 !pt-1.5 [@media(max-height:480px)]:hidden" />
        </div>
      )}

      {modal && (
        <ScheduleModal
          teamId={teamId}
          key={modal.mode === 'edit' ? modal.schedule.id : 'new'}
          target={modal}
          onClose={() => setModal(null)}
          onCreate={add}
          onUpdate={update}
          onDelete={remove}
          onManageLabels={() => setLabelMgr(true)}
          members={members}
          meId={me.id}
          readOnly={guest}
          locked={modal.mode === 'edit' && !canManage(modal.schedule)}
        />
      )}

      {assignPrompt && (
        <AssigneePrompt
          schedule={assignPrompt.s}
          status={assignPrompt.status}
          members={activeMembers}
          onClose={() => setAssignPrompt(null)}
          onConfirm={(names) => {
            update(assignPrompt.s.id, { assignee_ids: names, status: assignPrompt.status })
            setAssignPrompt(null)
          }}
        />
      )}

      {notice && (
        <div role="status" className="pointer-events-none fixed inset-x-0 top-3 z-[80] flex justify-center px-3">
          <p className="max-w-md rounded-2xl bg-slate-800 px-4 py-2.5 text-center text-sm font-medium leading-snug text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">{notice}</p>
        </div>
      )}
      {teamId && !guest && <JoinToast enabled={pending.canApprove} loaded={pending.loaded} list={pending.list} onOpen={() => setInviteOpen(true)} />}
      {briefOpen && (
        <BriefingModal
          items={items}
          today={today}
          me={me.name}
          meId={me.id}
          waiting={waiting}
          auto={briefAuto}
          onAuto={setBriefAuto}
          // 브리핑은 그대로 두고 일정 상세를 그 위에 띄운다 (저장·닫기 후 브리핑으로 돌아와 이어서 볼 수 있게)
          onOpenSchedule={open}
          onOpenInvite={() => {
            setBriefOpen(false)
            setInviteOpen(true)
          }}
          onClose={() => setBriefOpen(false)}
        />
      )}
      {teamId && !guest && <StartReminder items={items} meId={me.id} onOpen={open} />}
      {guestManagement && <GuestManagement kind={guestManagement} onClose={() => setGuestManagement(null)} />}
      {operatorOpen && <OperatorModal isOp={isOp} onClose={() => setOperatorOpen(false)} />}
      {aboutOpen && <AboutModal onClose={() => setAboutOpen(false)} />}
      {profileOpen && teamId && <ProfileModal teamId={teamId} teamName={teamName} onSaved={me.reload} onClose={() => { setProfileOpen(false); void refreshTotp() }} />}
      {inviteOpen && teamId && <InviteModal teamId={teamId} pending={pending.list} owner={pending.owner} chief={pending.role === 'owner'} canApprove={pending.canApprove} teamName={teamName} onTeamRenamed={setTeamName} onChanged={pending.reload} onApprove={pending.approve} onReject={pending.reject} onClose={() => setInviteOpen(false)} />}

      {labelMgr && <LabelManager onClose={() => setLabelMgr(false)} onAdd={addLabel} onUpdate={updateLabel} onDelete={deleteLabel} counts={labelCounts} />}
    </div>
    </AvatarsProvider>
    </LabelsProvider>
  )
}
