import { Plus } from 'lucide-react'
import type { Schedule } from '../lib/types'
import { koDate } from '../lib/dates'
import { ScheduleCard } from './common'
import { useLabels } from '../lib/labels'

interface Props {
  date: string
  today: string
  /** 숨김/필터가 적용된 전체 일정 */
  items: Schedule[]
  onOpen: (s: Schedule) => void
  onToggle: (s: Schedule, done: boolean) => void
  onCreate: (d: string) => void
  /** 사이드 패널처럼 섹션을 나눠서 보여줄지 */
  sections?: boolean
}

export function DayList({ date, today, items, onOpen, onToggle, onCreate, sections = false }: Props) {
  const { kindOf } = useLabels()
  const day = items
    .filter((s) => s.start_date <= date && s.end_date >= date)
    .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? ''))
  const label = date === today ? `오늘 · ${koDate(date)}` : koDate(date)

  const head = (
    <div className="flex items-center justify-between">
      <h2 className="text-sm font-bold">{label}</h2>
      <button onClick={() => onCreate(date)} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200 dark:bg-neutral-900 dark:text-neutral-300">
        <Plus size={13} /> 추가
      </button>
    </div>
  )

  const card = (s: Schedule) => <ScheduleCard key={s.id} s={s} today={today} onOpen={onOpen} onToggle={onToggle} />

  if (!sections) {
    return (
      <div className="space-y-2 px-4 py-3">
        {head}
        {day.length === 0 && <p className="py-8 text-center text-sm text-slate-300 dark:text-neutral-600">등록된 일정이 없어요</p>}
        {day.map(card)}
      </div>
    )
  }

  const pending = items
    .filter((s) => kindOf(s.category) === 'task' && !s.is_completed && s.end_date <= date)
    .sort((a, b) => a.end_date.localeCompare(b.end_date))
  const away = day.filter((s) => kindOf(s.category) === 'leave')
  const rest = day.filter((s) => kindOf(s.category) !== 'leave')

  const Section = ({ title, count, children }: { title: string; count: number; children: React.ReactNode }) => (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
        {title}
        <span className="rounded-full bg-slate-100 px-1.5 text-[10px] dark:bg-neutral-900">{count}</span>
      </h3>
      {count === 0 ? <p className="text-xs text-slate-300 dark:text-neutral-600">없음</p> : children}
    </section>
  )

  return (
    <div className="space-y-5 p-4">
      {head}
      <Section title="미완료 할 일" count={pending.length}>
        <div className="space-y-2">{pending.map(card)}</div>
      </Section>
      <Section title="일정" count={rest.length}>
        <div className="space-y-2">{rest.map(card)}</div>
      </Section>
      <Section title="부재자" count={away.length}>
        <div className="space-y-2">{away.map(card)}</div>
      </Section>
    </div>
  )
}
