import { CATEGORY_STYLE, isBar, type Schedule } from '../lib/types'
import { DOW, dayNum, diffDays, hhmm, monthGrid, monthOf } from '../lib/dates'
import { CheckBox, hasCheck } from './common'

interface Props {
  cursor: string
  selected: string
  today: string
  items: Schedule[]
  onSelect: (d: string) => void
  onCreate: (d: string) => void
  onOpen: (s: Schedule) => void
  onToggle: (s: Schedule, done: boolean) => void
}

const MAX_DOTS = 3

export function MonthView({ cursor, selected, today, items, onSelect, onCreate, onOpen, onToggle }: Props) {
  const weeks = monthGrid(cursor)
  const curMonth = monthOf(cursor)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid grid-cols-7 border-b border-line text-center text-xs font-medium dark:border-slate-800">
        {DOW.map((d, i) => (
          <div key={d} className={`py-2 ${i === 0 ? 'text-rose-500' : i === 6 ? 'text-sky-500' : 'text-slate-400'}`}>
            {d}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-rows-6">
        {weeks.map((week) => (
          <WeekRow
            key={week[0]}
            week={week}
            curMonth={curMonth}
            selected={selected}
            today={today}
            items={items}
            onSelect={onSelect}
            onCreate={onCreate}
            onOpen={onOpen}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  )
}

function WeekRow({
  week,
  curMonth,
  selected,
  today,
  items,
  onSelect,
  onCreate,
  onOpen,
  onToggle,
}: Omit<Props, 'cursor'> & { week: string[]; curMonth: string }) {
  const first = week[0]
  const last = week[6]

  // 막대 일정 레인 배치
  const bars = items
    .filter((s) => isBar(s) && s.start_date <= last && s.end_date >= first)
    .sort((a, b) => (a.start_date === b.start_date ? diffDays(b.end_date, b.start_date) - diffDays(a.end_date, a.start_date) : a.start_date < b.start_date ? -1 : 1))
    .map((s) => ({
      s,
      col: Math.max(0, diffDays(s.start_date, first)),
      end: Math.min(6, diffDays(s.end_date, first)),
      cutL: s.start_date < first,
      cutR: s.end_date > last,
    }))
  const lanes: { s: Schedule; col: number; end: number; cutL: boolean; cutR: boolean; lane: number }[] = []
  const laneEnds: number[][] = [] // lane별 사용중인 열
  for (const b of bars) {
    let lane = laneEnds.findIndex((used) => !used.some((c) => c >= b.col && c <= b.end))
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push([])
    }
    for (let c = b.col; c <= b.end; c++) laneEnds[lane].push(c)
    lanes.push({ ...b, lane })
  }
  const laneCount = laneEnds.length

  return (
    <div
      className="relative grid min-h-0 grid-cols-7 overflow-hidden border-b border-line dark:border-slate-800"
      style={{ gridTemplateRows: `auto repeat(${laneCount}, 22px) 1fr` }}
    >
      {/* 날짜 칸 배경 */}
      {week.map((d, i) => {
        const inMonth = monthOf(d) === curMonth
        const isSel = d === selected
        return (
          <div
            key={d}
            onClick={() => onSelect(d)}
            onDoubleClick={() => onCreate(d)}
            className={`group border-r border-line transition dark:border-slate-800 ${i === 6 ? 'border-r-0' : ''} ${
              isSel ? 'bg-sky-50/60 dark:bg-sky-500/5' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
            }`}
            style={{ gridColumn: i + 1, gridRow: `1 / span ${laneCount + 2}` }}
          />
        )
      })}

      {/* 날짜 숫자 */}
      {week.map((d, i) => {
        const inMonth = monthOf(d) === curMonth
        const isToday = d === today
        return (
          <div
            key={d}
            className="pointer-events-none z-10 flex items-center justify-between px-1.5 pb-0.5 pt-1.5"
            style={{ gridColumn: i + 1, gridRow: 1 }}
          >
            <span
              className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-semibold ${
                isToday
                  ? 'bg-sky-500 text-white'
                  : !inMonth
                    ? 'text-slate-300 dark:text-slate-600'
                    : i === 0
                      ? 'text-rose-500'
                      : i === 6
                        ? 'text-sky-500'
                        : 'text-slate-700 dark:text-slate-200'
              }`}
            >
              {dayNum(d)}
            </span>
          </div>
        )
      })}

      {/* 연속/종일 막대 */}
      {lanes.map(({ s, col, end, cutL, cutR, lane }) => (
        <div
          key={s.id + first}
          className="z-10 flex items-center py-px"
          style={{ gridColumn: `${col + 1} / ${end + 2}`, gridRow: lane + 2, paddingLeft: cutL ? 0 : 4, paddingRight: cutR ? 0 : 4 }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpen(s)
            }}
            title={s.title}
            className={`flex h-full w-full items-center gap-1 overflow-hidden px-1.5 text-left text-xs font-medium text-white transition hover:brightness-95 ${
              CATEGORY_STYLE[s.category].bar
            } ${cutL ? 'rounded-l-none' : 'rounded-l-md'} ${cutR ? 'rounded-r-none' : 'rounded-r-md'} ${s.is_completed ? 'opacity-45' : ''}`}
          >
            {hasCheck(s) && !cutL && <CheckBox onBar checked={s.is_completed} onChange={(v) => onToggle(s, v)} />}
            <span className={`truncate ${s.is_completed ? 'line-through' : ''}`}>
              {s.start_time && !cutL && <span className="mr-1 opacity-80">{hhmm(s.start_time)}</span>}
              {s.title}
            </span>
          </button>
        </div>
      ))}

      {/* 시간/단발성 일정: 점 + 제목 */}
      {week.map((d, i) => {
        const dots = items
          .filter((s) => !isBar(s) && s.start_date === d)
          .sort((a, b) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99'))
        return (
          <div
            key={d}
            className="z-10 flex min-h-0 flex-col gap-px overflow-hidden px-1 pb-1"
            style={{ gridColumn: i + 1, gridRow: laneCount + 2 }}
          >
            {dots.slice(0, MAX_DOTS).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpen(s)
                }}
                title={s.title}
                className={`flex items-center gap-1 rounded px-1 py-0.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-700/50 ${
                  s.is_completed ? 'line-through opacity-45' : ''
                }`}
              >
                {hasCheck(s) ? (
                  <CheckBox checked={s.is_completed} onChange={(v) => onToggle(s, v)} />
                ) : (
                  <span className={`h-2 w-2 shrink-0 rounded-full ${CATEGORY_STYLE[s.category].dot}`} />
                )}
                <span className="truncate font-medium">{s.title}</span>
                {s.start_time && <span className="ml-auto shrink-0 text-[10px] text-slate-400">{hhmm(s.start_time)}</span>}
              </button>
            ))}
            {dots.length > MAX_DOTS && <span className="px-1 text-[10px] text-slate-400">+{dots.length - MAX_DOTS}개 더</span>}
          </div>
        )
      })}
    </div>
  )
}
