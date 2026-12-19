import { useEffect, useRef, useState } from 'react'
import { CalendarCheck2, ChevronLeft, ChevronRight, EyeOff, Info, Moon, LogOut, PanelRight, Search, Settings2, Sun, ClipboardList, ShieldCheck, UserCircle2, UserPlus, Users, X } from 'lucide-react'
import { useLabels } from '../lib/labels'

export type View = 'month' | 'week' | 'board'
/** 'all' 또는 라벨 id */
export type CatFilter = string

interface Props {
  title: string
  view: View
  onView: (v: View) => void
  onToday: () => void
  onPrev: () => void
  onNext: () => void
  filter: CatFilter
  onFilter: (f: CatFilter) => void
  /** 담당자 필터: 'all'(전체) · 'none'(담당자 없음) · 팀원 id */
  who: string
  onWho: (v: string) => void
  /** 고를 수 있는 담당자 목록 (맨 앞의 전체·내 담당·담당자 없음은 TopBar 가 붙인다) */
  whoOptions: { id: string; name: string }[]
  /** 내 계정 id (있으면 '내 담당' 항목을 붙임) */
  meId?: string | null
  hideDone: boolean
  onHideDone: (v: boolean) => void
  query: string
  onQuery: (q: string) => void
  dark: boolean
  onDark: () => void
  onDrawer: () => void
  onManageLabels: () => void
  /** Supabase 모드에서만 전달됨 */
  onInvite?: () => void
  /** 운영자 또는 팀장에게만 전달됨: 팀 만들기·운영자 지정 창 */
  onOperator?: () => void
  /** 팀장에게만: 승인 대기 중인 가입 신청 수 */
  pendingCount?: number
  onSignOut?: () => void
  /** 둘러보기(비로그인) 중: 로그아웃 대신 '로그인 화면으로' 버튼으로 보여줌 */
  guest?: boolean
  /** 팀 이름 (Supabase 모드). 큰 화면에서 로고 옆에 보여줌 */
  teamName?: string | null
  /** 오늘의 브리핑 열기 */
  onBriefing?: () => void
  /** 내 정보(이름·비밀번호) 수정 */
  onProfile?: () => void
  /** 앱 정보(버전·저작권) 열기 */
  onAbout?: () => void
  /** 지금 로그인한 사람: 이름과 역할(팀장·관리자·팀원), 운영자 여부. 월간·주간·칸반 모든 화면 위쪽에 보여준다 */
  me?: { name: string; jobTitle?: string | null; role: 'owner' | 'admin' | 'member'; operator: boolean; root: boolean } | null
}

const ROLE_LABEL = { owner: '팀장', admin: '관리자', member: '팀원' } as const
const ROLE_STYLE = {
  owner: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  admin: 'bg-brand-50 text-brand-600 dark:bg-brand-500/15',
  member: 'bg-slate-100 text-slate-500 dark:bg-neutral-700 dark:text-neutral-300',
} as const

/** 내 이름 + 직급 + 역할 배지 (예: 이혁2 과장 [팀원], 이혁운영자 [팀장] [운영자]) */
function MeBadge({ me, className = '' }: { me: NonNullable<Props['me']>; className?: string }) {
  const chip = 'shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none'
  return (
    <span className={`items-center gap-1 ${className}`} title={`${me.name}${me.jobTitle ? ' ' + me.jobTitle : ''} · ${ROLE_LABEL[me.role]}${me.operator ? (me.root ? ' · 최고 운영자' : ' · 운영자') : ''}`}>
      <span className="max-w-[6rem] truncate text-xs font-semibold text-slate-700 dark:text-neutral-200">{me.name}</span>
      {me.jobTitle && <span className="max-w-[5rem] truncate text-xs text-slate-500 dark:text-neutral-400">{me.jobTitle}</span>}
      <span className={`${chip} ${ROLE_STYLE[me.role]}`}>{ROLE_LABEL[me.role]}</span>
      {me.operator && <span className={`${chip} bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300`}>{me.root ? '최고 운영자' : '운영자'}</span>}
    </span>
  )
}

const VIEWS: [View, string][] = [
  ['month', '월간'],
  ['week', '주간'],
  ['board', '칸반 보드'],
]

/** 내 정보 버튼: 누르면 '내 정보 수정'과 '로그아웃'이 있는 작은 메뉴가 열린다. 폰에서 내 정보를 누르려다 로그아웃이 눌리는 일이 없게, 로그아웃은 메뉴 안에 둔다 */
function AccountMenu({ onProfile, onSignOut, onAbout, guest }: { onProfile?: () => void; onSignOut?: () => void; onAbout?: () => void; guest?: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  const item = 'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium hover:bg-slate-100 dark:hover:bg-neutral-700'
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen(!open)} aria-label={guest ? '메뉴' : '내 계정'} aria-expanded={open} data-tip={open ? undefined : guest ? '메뉴' : '내 계정'} className={`grid h-7 w-7 place-items-center rounded-full text-slate-500 ${open ? 'bg-slate-200 dark:bg-neutral-600' : 'bg-slate-100 dark:bg-neutral-800'}`}>
        <UserCircle2 size={14} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1.5 w-40 rounded-xl bg-white p-1 shadow-xl ring-1 ring-black/10 dark:bg-neutral-800 dark:ring-white/10">
          {onProfile && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onProfile()
              }}
              className={item}
            >
              <UserCircle2 size={15} /> 내 정보
            </button>
          )}
          {onAbout && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onAbout()
              }}
              className={item}
            >
              <Info size={15} /> 앱 정보
            </button>
          )}
          {onSignOut && (
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onSignOut()
              }}
              className={`${item} text-rose-500`}
            >
              <LogOut size={15} /> {guest ? '로그인 화면으로' : '로그아웃'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function TopBar(p: Props) {
  const searching = p.query !== ''
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2.5 dark:border-neutral-700 md:px-4 [@media(max-height:480px)]:py-1.5">
      {/* 폰(좁은 화면): 팀 이름을 맨 위 한 줄로 항상 표시. 640px 이상은 아래 로고 옆에 표시 */}
      {p.teamName && (
        <div className="-mb-1 flex w-full items-center justify-between gap-2 sm:hidden">
          <p title={p.teamName} className="min-w-0 truncate text-sm font-bold tracking-tight text-slate-700 dark:text-neutral-200">
            {p.teamName}
          </p>
          {p.me && <MeBadge me={p.me} className="flex shrink-0" />}
        </div>
      )}
      {/* 좌측 */}
      <div className="flex items-center gap-2">
        <div className="hidden h-8 w-8 place-items-center rounded-xl bg-brand-500 text-white sm:grid">
          <CalendarCheck2 size={18} />
        </div>
        {p.teamName && (
          <span title={p.teamName} className="hidden max-w-[5.5rem] truncate text-sm font-bold tracking-tight text-slate-700 dark:text-neutral-200 sm:block lg:max-w-[9rem]">
            {p.teamName}
          </span>
        )}
        <button onClick={p.onToday} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold hover:bg-slate-50 dark:border-neutral-600 dark:hover:bg-neutral-800">
          오늘
        </button>
        {/* 보드에서는 이전/다음 영역을 숨기되 자리는 유지해서, 가운데 월간·주간·칸반 보드 토글이 뷰를 바꿔도 같은 위치에 있게 함 */}
        <div className={`flex items-center ${p.view === 'board' ? 'invisible' : ''}`} aria-hidden={p.view === 'board'}>
            <button onClick={p.onPrev} aria-label="이전" className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-neutral-800">
              <ChevronLeft size={18} />
            </button>
            <h1 className="min-w-[7rem] text-center text-base font-bold tracking-tight sm:min-w-[8.5rem] md:text-lg">{p.title}</h1>
            <button onClick={p.onNext} aria-label="다음" className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-neutral-800">
              <ChevronRight size={18} />
            </button>
        </div>
      </div>

      {/* 중앙: 알약 세그먼트 */}
      <div className="order-last mx-auto flex w-full rounded-full bg-slate-100 p-0.5 dark:bg-neutral-800 sm:order-none sm:w-auto xl:mx-auto">
        {VIEWS.map(([v, label]) => (
          <button
            key={v}
            onClick={() => p.onView(v)}
            className={`flex-1 rounded-full px-4 py-1 text-xs font-semibold transition sm:flex-none ${
              p.view === v ? 'bg-brand-500 text-white shadow-sm' : 'text-slate-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 우측 */}
      <div className="ml-auto flex items-center gap-1.5 sm:ml-0">
        {p.me && <MeBadge me={p.me} className="mr-1 hidden sm:flex" />}
        <button
          onClick={() => p.onHideDone(!p.hideDone)}
          data-tip={p.hideDone ? '완료된 일정 다시 보기' : '완료된 일정 숨기기'}
          className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
            p.hideDone ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900' : 'bg-slate-100 text-slate-500 dark:bg-neutral-800'
          }`}
        >
          <EyeOff size={13} />
          <span className="hidden sm:inline">완료 숨기기</span>
        </button>
        {/* 검색: 버튼 자리는 그대로 두고, 입력창은 그 위에 겹쳐 왼쪽으로 펼침 (다른 아이콘이 밀리거나 줄바꿈되지 않게) */}
        <div className="relative h-7 w-7 shrink-0">
          {searching && (
            <div className="absolute right-0 top-0 z-20 flex h-7 w-44 items-center rounded-full bg-slate-100 pl-3 shadow-md ring-1 ring-brand-300 dark:bg-neutral-700 md:w-60">
              <input
                autoFocus
                value={p.query}
                onChange={(e) => p.onQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && p.onQuery('')}
                className="min-w-0 flex-1 bg-transparent pr-8 text-xs outline-none"
                placeholder="검색"
              />
            </div>
          )}
          <button
            onClick={() => (searching ? p.onQuery('') : p.onQuery(' '))}
            aria-label="검색"
            data-tip={searching ? '검색 닫기' : '검색'}
            className={`absolute right-0 top-0 z-30 grid h-7 w-7 place-items-center rounded-full text-slate-500 ${searching ? '' : 'bg-slate-100 dark:bg-neutral-800'}`}
          >
            {searching ? <X size={14} /> : <Search size={14} />}
          </button>
        </div>
        {p.onBriefing && (
          <button onClick={p.onBriefing} aria-label="오늘 브리핑" data-tip="오늘 브리핑" className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-neutral-800">
            <ClipboardList size={14} />
          </button>
        )}
        {/* 그룹 1: 보기 도구 | 그룹 2: 운영자·사람 관리 | 그룹 3: 화면 테마·내 정보·로그아웃. 그룹 사이에 얇은 구분선 */}
        {(p.onOperator || p.onInvite) && (
          <span className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-neutral-700" aria-hidden />
        )}
        {p.onOperator && (
          <button onClick={p.onOperator} aria-label="운영자 도구" data-tip="운영자 도구" className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-neutral-800">
            <ShieldCheck size={14} />
          </button>
        )}
        {p.onInvite && (
          <button onClick={p.onInvite} aria-label="팀원 초대·승인" data-tip="팀원 초대·승인" className="relative grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-neutral-800">
            <UserPlus size={14} />
            {!!p.pendingCount && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white">{p.pendingCount}</span>}
          </button>
        )}
        <span className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-neutral-700" aria-hidden />
        <button onClick={p.onDark} aria-label="다크모드" data-tip={p.dark ? '라이트 모드' : '다크 모드'} className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-neutral-800">
          {p.dark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        <AccountMenu onProfile={p.onProfile} onSignOut={p.onSignOut} onAbout={p.onAbout} guest={p.guest} />
        <button onClick={p.onDrawer} aria-label="사이드 패널" data-tip="사이드 패널" className="hidden h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-neutral-800 md:grid xl:hidden">
          <PanelRight size={14} />
        </button>
      </div>

      {/* 종류 필터 칩: 화면이 넓어져도 위로 올라가지 않고 항상 아랫줄에 둔다 */}
      <div className="no-scrollbar -mx-1 flex w-full items-center gap-1 overflow-x-auto px-1 [@media(max-height:480px)]:hidden">
        {/* 담당자 필터: 월간·주간·칸반 모두 같은 기준으로 걸러 보여준다 */}
        <label
          className={`flex shrink-0 items-center gap-1 rounded-full py-1 pl-2.5 pr-1.5 text-xs font-semibold ${
            p.who === 'all' ? 'bg-slate-100 text-slate-500 dark:bg-neutral-800' : 'bg-brand-500 text-white'
          }`}
        >
          <Users size={13} />
          <select
            aria-label="담당자 선택"
            value={p.who}
            onChange={(e) => p.onWho(e.target.value)}
            className="max-w-[9rem] cursor-pointer truncate bg-transparent py-0 pr-1 text-xs font-semibold outline-none [&>option]:text-slate-800"
          >
            <option value="all">전체 담당자</option>
            {p.meId && <option value={p.meId}>내 담당</option>}
            {p.whoOptions.filter((m) => m.id !== p.meId).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            {/* 팀원이 늘어도 '담당자 없음'은 항상 맨 마지막에 둔다 */}
            <option value="none">담당자 없음</option>
          </select>
        </label>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-slate-200 dark:bg-neutral-700" />
        <Chips {...p} />
      </div>
    </header>
  )
}

function Chips({ filter, onFilter, onManageLabels }: Pick<Props, 'filter' | 'onFilter' | 'onManageLabels'>) {
  const { labels } = useLabels()
  const opts: [CatFilter, string][] = [['all', '전체'], ...labels.map((l): [CatFilter, string] => [l.id, l.name])]
  return (
    <>
      {opts.map(([k, label]) => (
        <button
          key={k}
          onClick={() => onFilter(k)}
          className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
            filter === k ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-neutral-800'
          }`}
        >
          {k !== 'all' && <span className={`h-1.5 w-1.5 rounded-full ${labels.find((l) => l.id === k)?.style.dot}`} />}
          {label}
        </button>
      ))}
      <button onClick={onManageLabels} aria-label="업무 종류 관리" title="업무 종류 관리" className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
        <Settings2 size={14} />
      </button>
    </>
  )
}
