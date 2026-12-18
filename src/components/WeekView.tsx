import { DOW, addDays, dayNum, diffDays, parseDate } from '../lib/dates'
import type { Schedule } from '../lib/types'
import { useLabels } from '../lib/labels'
import { ScheduleCard, StatusChip, useShowStatus } from './common'
import { useScheduleTip } from './ScheduleTip'
import { Plus } from 'lucide-react'

interface Props {
  /** 보여줄 7일의 첫날 */
  start: string
  today: string
  items: Schedule[]
  onCreate: (d: string) => void
  onOpen: (s: Schedule) => void
  onToggle: (s: Schedule, done: boolean) => void
}

/** 여러 날에 걸친 일정: 날짜 칸마다 반복하지 않고 카드 한 장을 여러 칸에 걸쳐 이어서 보여준다 */
const isMulti = (s: Schedule) => s.end_date > s.start_date
/** 이어진 카드 한 줄(레인) 높이 */
const CARD_H = 50
const LANE_H = CARD_H + 6
const byTime = (a: Schedule, b: Schedule) => (a.start_time ?? '').localeCompare(b.start_time ?? '') || a.category.localeCompare(b.category)
const todayCls = 'bg-brand-500/25 ring-2 ring-inset ring-brand-500 dark:bg-brand-500/35 dark:ring-brand-400'
/** 넓은 화면의 오늘 칸: 머리줄·막대줄·목록이 세로로 이어져 하나의 테두리로 보이게, 위치별로 테두리를 나눠 그림 */
const todayTop = 'bg-brand-500/25 shadow-[inset_2px_0_0_#22C070,inset_-2px_0_0_#22C070,inset_0_2px_0_#22C070] dark:bg-brand-500/35'
const todayMid = 'bg-brand-500/25 shadow-[inset_2px_0_0_#22C070,inset_-2px_0_0_#22C070] dark:bg-brand-500/35'
const todayBottom = 'bg-brand-500/25 shadow-[inset_2px_0_0_#22C070,inset_-2px_0_0_#22C070,inset_0_-2px_0_#22C070] dark:bg-brand-500/35'

/**
 * 주간 보기. 넓은 화면(md 이상)은 월간처럼 여러 날·종일 일정을 위쪽에 이어지는 막대 한 줄로 보여주고,
 * 그 아래 날짜 칸에는 시간이 있는 하루짜리 일정만 카드로 둔다. 좁은 화면(폰)은 날짜별로 카드를 세로로 쌓는다.
 */
export function WeekView({ start, today, items, onCreate, onOpen, onToggle }: Props) {
  const { bind, node } = useScheduleTip()
  const { labelOf } = useLabels()
  const showStatus = useShowStatus()
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const last = days[6]

  const dayHeader = (d: string) => {
    const dow = parseDate(d).getDay()
    const isToday = d === today
    return (
      <header className="flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2">
          <span
            className={`grid h-7 min-w-7 place-items-center rounded-full px-1 text-sm font-semibold ${
              isToday ? 'font-bold text-brand-600 dark:text-white' : dow === 0 ? 'text-rose-500' : dow === 6 ? 'text-sky-500' : ''
            }`}
          >
            {dayNum(d)}
          </span>
          <span className="text-xs text-slate-400">{DOW[dow]}</span>
        </div>
        <button onClick={() => onCreate(d)} aria-label="일정 추가" className="rounded-md p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-neutral-800">
          <Plus size={16} />
        </button>
      </header>
    )
  }

  // ── 넓은 화면: 이어지는 막대 ──
  const bars = items
    .filter((s) => isMulti(s) && s.start_date <= last && s.end_date >= start)
    .sort((a, b) => (a.start_date === b.start_date ? diffDays(b.end_date, b.start_date) - diffDays(a.end_date, a.start_date) : a.start_date < b.start_date ? -1 : 1))
    .map((s) => ({ s, col: Math.max(0, diffDays(s.start_date, start)), end: Math.min(6, diffDays(s.end_date, start)) }))
  const laneEnds: number[][] = []
  const lanes = bars.map((b) => {
    let lane = laneEnds.findIndex((used) => !used.some((c) => c >= b.col && c <= b.end))
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push([])
    }
    for (let c = b.col; c <= b.end; c++) laneEnds[lane].push(c)
    return { ...b, lane }
  })

  // 날짜 칸마다, 그 칸에 걸린 이어진 카드가 차지하는 줄 수
  const used = days.map((_, c) => lanes.reduce((m, b) => (b.col <= c && c <= b.end ? Math.max(m, b.lane + 1) : m), 0))

  return (
    <>
      {node}

      {/* 넓은 화면 */}
      <div className="hidden h-full min-h-0 flex-col md:flex">
        {/* 본문 전체가 함께 스크롤. 이어진 카드는 줄(레인) 단위로 위에 얹고, 각 날짜 칸은 자기 칸에 걸린 줄 수만큼만 내려가서 일정 카드를 시작함 (걸린 카드가 없는 칸은 위가 비지 않음) */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* 날짜 머리줄도 같은 스크롤 영역 안에 두어(위에 고정) 스크롤바 폭 때문에 칸이 어긋나지 않게 함 */}
          <div className="sticky top-0 z-20 grid grid-cols-7 bg-white dark:bg-[#1C1C1E]">
            {days.map((d) => (
              <div key={d} className={`border-r border-line dark:border-neutral-700 ${d === today ? todayTop : ''}`}>
                {dayHeader(d)}
              </div>
            ))}
          </div>
          <div className="relative grid min-h-full grid-cols-7">
            {days.map((d, i) => {
              const list = items.filter((s) => !isMulti(s) && s.start_date === d).sort(byTime)
              return (
                <section
                  key={d}
                  className={`flex flex-col gap-1.5 border-r border-line px-2 pb-24 dark:border-neutral-700 ${d === today ? todayBottom : ''}`}
                  style={{ paddingTop: used[i] * LANE_H + 4 }}
                >
                  {list.length === 0 && used[i] === 0 && <p className="px-1 py-2 text-xs text-slate-300 dark:text-neutral-600">일정 없음</p>}
                  {list.map((s) => (
                    <ScheduleCard key={s.id} s={s} today={today} dense tip={bind} onOpen={onOpen} onToggle={onToggle} />
                  ))}
                </section>
              )
            })}
            {lanes.map(({ s, col, end, lane }) => (
              <div
                key={s.id}
                className="absolute px-2"
                style={{ left: `${(col / 7) * 100}%`, width: `${((end - col + 1) / 7) * 100}%`, top: lane * LANE_H + 4, height: CARD_H }}
              >
                {/* 이어진 카드: 날짜 칸 카드와 같은 모양(종류·기간 / 제목, 담당자는 오른쪽) */}
                <div
                  onClick={() => onOpen(s)}
                  {...bind(s)}
                  className="flex h-full cursor-pointer items-center gap-2.5 overflow-hidden rounded-xl border border-line bg-white px-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-slate-300 dark:border-neutral-700 dark:bg-neutral-800 dark:hover:border-neutral-600"
                >
                  <span className={`h-8 w-1 shrink-0 rounded-full ${labelOf(s.category).style.bar}`} />
                  <div className={`min-w-0 flex-1 ${s.is_completed ? 'opacity-45' : ''}`}>
                    <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px]">
                      {showStatus(s) && <StatusChip s={s} />}
                      <span className={`font-semibold ${labelOf(s.category).style.text}`}>{labelOf(s.category).name}</span>
                      <span className="text-slate-400">
                        {s.start_date.slice(5).replace('-', '/')}~{s.end_date.slice(5).replace('-', '/')}
                      </span>
                    </div>
                    <div className="truncate text-sm font-medium">{s.title}</div>
                  </div>
                  {s.assignee_names.length > 0 && (
                    <div className="flex shrink-0 gap-1">
                      {s.assignee_names.map((n) => (
                        <span key={n} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-neutral-700 dark:text-neutral-200">
                          {n}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 폰: 날짜별로 카드를 세로로 쌓음 */}
      <div className="flex h-full flex-col overflow-y-auto md:hidden">
        {days.map((d) => {
          const list = items.filter((s) => s.start_date <= d && s.end_date >= d).sort(byTime)
          return (
            <section key={d} className={`flex shrink-0 flex-col border-b border-line dark:border-neutral-700 ${d === today ? todayCls : ''}`}>
              {dayHeader(d)}
              <div className="flex flex-col gap-1.5 px-2 pb-3">
                {list.length === 0 && <p className="px-1 py-2 text-xs text-slate-300 dark:text-neutral-600">일정 없음</p>}
                {list.map((s) => (
                  <ScheduleCard key={s.id} s={s} today={today} dense tip={bind} onOpen={onOpen} onToggle={onToggle} />
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </>
  )
}
