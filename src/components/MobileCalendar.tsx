import type { Schedule } from '../lib/types'
import { useLabels } from '../lib/labels'
import { DOW, dayNum, monthGrid, monthOf } from '../lib/dates'

interface Props {
  cursor: string
  selected: string
  today: string
  items: Schedule[]
  onSelect: (d: string) => void
}

/** 스마트폰용 미니 달력: 날짜 아래 카테고리별 컬러 점 */
export function MobileCalendar({ cursor, selected, today, items, onSelect }: Props) {
  const { labelOf } = useLabels()
  const weeks = monthGrid(cursor).filter((w, i) => i < 5 || monthOf(w[0]) === monthOf(cursor))
  const cur = monthOf(cursor)
  return (
    <div className="px-2 pb-1">
      <div className="grid grid-cols-7 pb-0.5 text-center text-[11px] font-medium text-slate-400">
        {DOW.map((d, i) => (
          <div key={d} className={i === 0 ? 'text-rose-400' : i === 6 ? 'text-sky-400' : ''}>
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {weeks.flat().map((d, i) => {
          const cats = [...new Set(items.filter((s) => s.start_date <= d && s.end_date >= d).map((s) => s.category))]
          const isSel = d === selected
          const isToday = d === today
          const dow = i % 7
          return (
            <button
              key={d}
              onClick={() => onSelect(d)}
              className={`flex h-[29px] flex-col items-center justify-start gap-px rounded-xl pt-px ${isSel ? 'bg-slate-100 dark:bg-neutral-700/50' : ''}`}
            >
              <span
                className={`grid h-5 w-5 place-items-center rounded-full text-[12.5px] leading-none font-semibold ${
                  isToday
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : monthOf(d) !== cur
                      ? 'text-slate-300 dark:text-neutral-600'
                      : dow === 0
                        ? 'text-rose-500'
                        : dow === 6
                          ? 'text-sky-500'
                          : ''
                }`}
              >
                {dayNum(d)}
              </span>
              <span className="flex h-[5px] gap-0.5">
                {cats.slice(0, 3).map((c) => (
                  <span key={c} className={`h-[5px] w-[5px] rounded-full ${labelOf(c).style.dot}`} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
