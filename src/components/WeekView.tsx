import { DOW, addDays, dayNum, parseDate } from '../lib/dates'
import type { Schedule } from '../lib/types'
import { ScheduleCard } from './common'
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

export function WeekView({ start, today, items, onCreate, onOpen, onToggle }: Props) {
  const { bind, node } = useScheduleTip()
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  return (
    <div className="flex h-full flex-col overflow-y-auto md:grid md:grid-cols-7 md:overflow-hidden">
      {node}
      {days.map((d) => {
        const list = items
          .filter((s) => s.start_date <= d && s.end_date >= d)
          .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? '') || a.category.localeCompare(b.category))
        const dow = parseDate(d).getDay()
        const isToday = d === today
        return (
          <section
            key={d}
            className={`flex shrink-0 flex-col border-b border-line md:min-h-0 md:shrink md:border-b-0 md:border-r dark:border-neutral-700 ${isToday ? 'bg-brand-500/25 ring-2 ring-inset ring-brand-500 dark:bg-brand-500/35 dark:ring-brand-400' : ''}`}
          >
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
            <div className="flex flex-col gap-1.5 px-2 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:pb-24">
              {list.length === 0 && <p className="px-1 py-2 text-xs text-slate-300 dark:text-neutral-600">일정 없음</p>}
              {list.map((s) => (
                <ScheduleCard key={s.id} s={s} today={today} dense tip={bind} onOpen={onOpen} onToggle={onToggle} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
