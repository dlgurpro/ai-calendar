import { CalendarCheck2, ChevronLeft, ChevronRight, EyeOff, Moon, PanelRight, Search, Sun, X } from 'lucide-react'
import { CATEGORY_STYLE, type Category } from '../lib/types'

export type View = 'month' | 'week' | 'board'
export type CatFilter = 'all' | Category

interface Props {
  title: string
  view: View
  onView: (v: View) => void
  onToday: () => void
  onPrev: () => void
  onNext: () => void
  filter: CatFilter
  onFilter: (f: CatFilter) => void
  hideDone: boolean
  onHideDone: (v: boolean) => void
  query: string
  onQuery: (q: string) => void
  dark: boolean
  onDark: () => void
  onDrawer: () => void
}

const VIEWS: [View, string][] = [
  ['month', '월간'],
  ['week', '주간'],
  ['board', '보드'],
]

export function TopBar(p: Props) {
  const searching = p.query !== ''
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2.5 dark:border-slate-800 md:px-4 xl:flex-nowrap">
      {/* 좌측 */}
      <div className="flex items-center gap-2">
        <div className="grid h-8 w-8 place-items-center rounded-xl bg-sky-500 text-white">
          <CalendarCheck2 size={18} />
        </div>
        <button onClick={p.onToday} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
          오늘
        </button>
        {p.view !== 'board' && (
          <div className="flex items-center">
            <button onClick={p.onPrev} aria-label="이전" className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-slate-800">
              <ChevronLeft size={18} />
            </button>
            <h1 className="min-w-[8.5rem] text-center text-base font-bold tracking-tight md:text-lg">{p.title}</h1>
            <button onClick={p.onNext} aria-label="다음" className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-slate-800">
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>

      {/* 중앙: 알약 세그먼트 */}
      <div className="order-last mx-auto flex w-full rounded-full bg-slate-100 p-0.5 dark:bg-slate-800 sm:order-none sm:w-auto xl:mx-auto">
        {VIEWS.map(([v, label]) => (
          <button
            key={v}
            onClick={() => p.onView(v)}
            className={`flex-1 rounded-full px-4 py-1 text-xs font-semibold transition sm:flex-none ${
              p.view === v ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-600 dark:text-white' : 'text-slate-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 우측 */}
      <div className="ml-auto flex items-center gap-1.5 sm:ml-0">
        <div className="no-scrollbar hidden max-w-full items-center gap-1 overflow-x-auto xl:flex">
          <Chips {...p} />
        </div>
        <button
          onClick={() => p.onHideDone(!p.hideDone)}
          title="완료 숨기기"
          className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
            p.hideDone ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
          }`}
        >
          <EyeOff size={13} />
          <span className="hidden sm:inline">완료 숨기기</span>
        </button>
        <div className={`flex items-center rounded-full bg-slate-100 dark:bg-slate-800 ${searching ? 'pl-2.5' : ''}`}>
          {searching && (
            <input autoFocus value={p.query} onChange={(e) => p.onQuery(e.target.value)} className="w-28 bg-transparent text-xs outline-none md:w-40" placeholder="검색" />
          )}
          <button
            onClick={() => (searching ? p.onQuery('') : p.onQuery(' '))}
            aria-label="검색"
            className="grid h-7 w-7 place-items-center rounded-full text-slate-500"
          >
            {searching ? <X size={14} /> : <Search size={14} />}
          </button>
        </div>
        <button onClick={p.onDark} aria-label="다크모드" className="grid h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800">
          {p.dark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        <button onClick={p.onDrawer} aria-label="사이드 패널" className="hidden h-7 w-7 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 md:grid xl:hidden">
          <PanelRight size={14} />
        </button>
      </div>

      {/* xl 미만: 필터 칩 한 줄 */}
      <div className="no-scrollbar -mx-1 flex w-full items-center gap-1 overflow-x-auto px-1 xl:hidden">
        <Chips {...p} />
      </div>
    </header>
  )
}

function Chips({ filter, onFilter }: Pick<Props, 'filter' | 'onFilter'>) {
  const opts: [CatFilter, string][] = [['all', '전체'], ...(Object.keys(CATEGORY_STYLE) as Category[]).map((c): [CatFilter, string] => [c, CATEGORY_STYLE[c].label])]
  return (
    <>
      {opts.map(([k, label]) => (
        <button
          key={k}
          onClick={() => onFilter(k)}
          className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
            filter === k ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {k !== 'all' && <span className={`h-1.5 w-1.5 rounded-full ${CATEGORY_STYLE[k].dot}`} />}
          {label}
        </button>
      ))}
    </>
  )
}
