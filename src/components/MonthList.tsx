import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Plus } from 'lucide-react'
import type { Schedule } from '../lib/types'
import { DOW, dayNum, monthGrid, monthOf, parseDate } from '../lib/dates'
import { ScheduleCard } from './common'

interface Props {
  cursor: string
  selected: string
  today: string
  /** 숨김/필터가 적용된 전체 일정 */
  items: Schedule[]
  onSelect: (d: string) => void
  onOpen: (s: Schedule) => void
  onToggle: (s: Schedule, done: boolean) => void
  onCreate: (d: string) => void
  /** 목록을 아래로 내렸는지(위 달력을 접을지) 알림 */
  onScrolled?: (scrolled: boolean) => void
}

/** 스마트폰 월간: 한 달치 일정을 날짜별로 이어서 보여주는 세로 스크롤 목록.
 *  위 달력에서 날짜를 누르면 그 날짜로 스크롤하고, 목록을 스크롤하면 위 달력의 선택 날짜가 따라간다. */
export function MonthList({ cursor, selected, today, items, onSelect, onOpen, onToggle, onCreate, onScrolled }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const quiet = useRef(0) // 코드로 스크롤한 직후에는 스크롤 감지를 잠시 무시
  const days = useMemo(() => monthGrid(cursor).flat().filter((d) => monthOf(d) === monthOf(cursor)), [cursor])

  const byDay = useMemo(() => {
    const m = new Map<string, Schedule[]>()
    for (const d of days) {
      m.set(
        d,
        items
          .filter((s) => s.start_date <= d && s.end_date >= d)
          .sort((a, b) => (a.start_time ?? '').localeCompare(b.start_time ?? '')),
      )
    }
    return m
  }, [days, items])

  const goto = (d: string, smooth: boolean) => {
    const el = box.current?.querySelector<HTMLElement>(`[data-day="${d}"]`)
    if (!el || !box.current) return
    quiet.current = Date.now() + (smooth ? 700 : 150)
    box.current.scrollTo({ top: el.offsetTop, behavior: smooth ? 'smooth' : 'auto' })
  }

  // 달이 바뀌면 선택한 날(없으면 맨 위)로 이동
  useLayoutEffect(() => {
    onScrolled?.(false) // 새로 그릴 때는 달력을 펼친 상태에서 시작 (스크롤하면 다시 접힘)
    goto(monthOf(selected) === monthOf(cursor) ? selected : days[0], false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor.slice(0, 7)])

  // 화면을 떠날 때 달력 접힘 상태를 되돌림
  useEffect(() => () => onScrolled?.(false), []) // eslint-disable-line react-hooks/exhaustive-deps

  // 위 달력에서 날짜를 누르면 그 날짜로
  const last = useRef(selected)
  useEffect(() => {
    if (selected !== last.current && Date.now() > quiet.current) goto(selected, true)
    last.current = selected
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected])

  // 목록을 스크롤하면 맨 위에 보이는 날짜를 선택 날짜로
  const onScroll = () => {
    if (!box.current) return
    // 코드로 옮긴 직후의 스크롤은 무시한다 (열자마자 달력이 접히지 않게)
    if (Date.now() < quiet.current) return
    // 달력 접힘 여부: 조금만 내려도 접고, 맨 위로 올라오면 다시 펼침 (경계에서 깜빡이지 않게 간격을 둠)
    const y = box.current.scrollTop
    if (y > 24) onScrolled?.(true)
    else if (y <= 2) onScrolled?.(false)
    const top = box.current.scrollTop + 4
    let cur = days[0]
    for (const el of box.current.querySelectorAll<HTMLElement>('[data-day]')) {
      if (el.offsetTop <= top) cur = el.dataset.day as string
      else break
    }
    if (cur !== selected) {
      last.current = cur
      onSelect(cur)
    }
  }

  return (
    <div ref={box} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto">
      {days.map((d) => {
        const list = byDay.get(d) ?? []
        const dow = parseDate(d).getDay()
        const isToday = d === today
        return (
          <section key={d} data-day={d} className={d === selected ? 'bg-slate-50/70 dark:bg-neutral-800/30' : ''}>
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-white/95 px-4 py-1.5 backdrop-blur dark:border-neutral-700 dark:bg-[#1C1C1E]/95">
              <span
                className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-[13px] font-bold ${
                  isToday ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : dow === 0 ? 'text-rose-500' : dow === 6 ? 'text-sky-500' : ''
                }`}
              >
                {dayNum(d)}
              </span>
              <span className={`text-xs font-medium ${dow === 0 ? 'text-rose-400' : dow === 6 ? 'text-sky-400' : 'text-slate-400'}`}>{DOW[dow]}</span>
              {isToday && <span className="text-[11px] font-semibold text-brand-600">오늘</span>}
              <button
                onClick={() => onCreate(d)}
                aria-label={`${dayNum(d)}일 일정 추가`}
                className="ml-auto grid h-6 w-6 place-items-center rounded-full text-slate-300 hover:bg-slate-100 hover:text-slate-500 dark:text-neutral-600 dark:hover:bg-neutral-700"
              >
                <Plus size={14} />
              </button>
            </div>
            {list.length === 0 ? (
              <p className="px-4 py-2 text-xs text-slate-300 dark:text-neutral-600">일정 없음</p>
            ) : (
              <div className="space-y-2 px-4 py-2.5">
                {list.map((s) => (
                  <ScheduleCard key={s.id} s={s} today={today} onOpen={onOpen} onToggle={onToggle} />
                ))}
              </div>
            )}
          </section>
        )
      })}
      {/* 마지막 날짜도 맨 위까지 올라올 수 있게 아래를 비워 둠 (입력 바 높이 포함) */}
      <div className="h-[60vh]" />
    </div>
  )
}
