import { isBar, type Schedule } from '../lib/types'
import { useLabels } from '../lib/labels'
import { StatusChip } from './common'
import { useScheduleTip, type TipBind } from './ScheduleTip'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DOW, dayNum, diffDays, hhmm, monthGrid, monthOf } from '../lib/dates'

interface Props {
  cursor: string
  selected: string
  today: string
  items: Schedule[]
  onSelect: (d: string) => void
  onCreate: (d: string) => void
  onOpen: (s: Schedule) => void
}

/**
 * 한 주(행) 높이에 따라 칸 안의 크기를 3단계로 줄여서, 창이 작아져도 스크롤 없이 달력 전체가 창 높이에 맞춰지게 합니다.
 * dateH/laneH/dotH/pad는 일정이 몇 줄 들어가는지 계산하는 데 쓰는 px 치수입니다.
 */
/** 이보다 낮은 창에서는 주 높이를 더 줄이지 않고 달력 영역만 스크롤됩니다 */
const MIN_ROW = 48

function MoreSchedules({ items, date, onOpen, textClass }: { items: Schedule[]; date: string; onOpen: (s: Schedule) => void; textClass: string }) {
  const { labelOf } = useLabels()
  const button = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)
  const [popupHeight, setPopupHeight] = useState(0)
  const cancelClose = () => { if (closeTimer.current) clearTimeout(closeTimer.current) }
  const closeSoon = () => { cancelClose(); closeTimer.current = setTimeout(() => setPosition(null), 180) }
  const show = (point?: { x: number; y: number }) => {
    cancelClose()
    const r = button.current?.getBoundingClientRect()
    if (!r) return
    setPosition(point ?? { x: r.right, y: r.bottom })
  }
  useLayoutEffect(() => { if (position) setPopupHeight(popup.current?.offsetHeight ?? 0) }, [position, items.length])
  useEffect(() => {
    if (!position) return
    const outside = (e: PointerEvent) => {
      if (!button.current?.contains(e.target as Node) && !popup.current?.contains(e.target as Node)) setPosition(null)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPosition(null) }
    const close = (e: Event) => { if (!popup.current?.contains(e.target as Node)) setPosition(null) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [position])
  useEffect(() => () => cancelClose(), [])
  return (
    <>
      <button ref={button} type="button" aria-label={`${date} 숨겨진 일정 ${items.length}개 보기`} aria-expanded={!!position}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') show({ x: e.clientX, y: e.clientY }) }} onPointerLeave={(e) => { if (e.pointerType === 'mouse') closeSoon() }}
        onPointerMove={(e) => { if (e.pointerType === 'mouse') setPosition({ x: e.clientX, y: e.clientY }) }}
        onClick={(e) => { e.stopPropagation(); if (position) setPosition(null); else show() }}
        className={`pointer-events-auto mt-0.5 self-end rounded-full bg-slate-100 px-1.5 ${textClass} font-semibold text-slate-500 hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 dark:bg-neutral-700 dark:text-neutral-300`}>
        +{items.length}
      </button>
      {position && createPortal(
        <div ref={popup} onMouseEnter={cancelClose} onMouseLeave={closeSoon}
          className="fixed z-[100] w-[280px] max-w-[calc(100vw-16px)] rounded-xl bg-slate-800 px-3 py-2.5 text-xs leading-relaxed text-white shadow-xl ring-1 ring-black/10 dark:bg-neutral-700 dark:ring-white/10"
          style={{ left: position.x + 14 + 280 > window.innerWidth ? Math.max(8, position.x - 14 - 280) : position.x + 14, top: Math.max(8, Math.min(position.y + 18, window.innerHeight - popupHeight - 8)) }}>
          <div className="px-2 py-1 text-xs font-semibold text-neutral-300">{date} · 숨겨진 일정 {items.length}개</div>
          <div className="max-h-[min(60vh,320px)] overflow-y-auto">
            {items.map((s) => <button key={s.id} type="button" onClick={() => { setPosition(null); onOpen(s) }}
              className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-neutral-700 focus-visible:bg-neutral-700">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${labelOf(s.category).style.dot}`} />
              <span className="min-w-0 flex-1 break-words">{s.title}</span>
              {s.start_time && <span className="shrink-0 text-xs text-neutral-300">{hhmm(s.start_time)}{s.end_time ? `~${hhmm(s.end_time)}` : ''}</span>}
            </button>)}
          </div>
        </div>, document.body)}
    </>
  )
}

function density(rowH: number) {
  if (rowH === 0 || rowH >= 120)
    return { dateH: 34, laneH: 22, dotH: 24, pad: 6, wrap: 'pb-1 pt-1.5', date: 'h-6 min-w-6 text-[13px]', bar: 'text-[12.5px]', item: 'py-0.5 text-[13px]', sub: 'text-[11px]', dot: 'h-2 w-2' }
  if (rowH >= 80)
    return { dateH: 26, laneH: 18, dotH: 19, pad: 3, wrap: 'pb-0.5 pt-1', date: 'h-5 min-w-5 text-xs', bar: 'text-[11px]', item: 'py-px text-xs', sub: 'text-[10px]', dot: 'h-1.5 w-1.5' }
  return { dateH: 20, laneH: 15, dotH: 15, pad: 2, wrap: 'pb-0 pt-0.5', date: 'h-4 min-w-4 text-[11px] leading-none', bar: 'text-[10px] leading-none', item: 'py-0 text-[11px] leading-[14px]', sub: 'text-[9px]', dot: 'h-1.5 w-1.5' }
}

export function MonthView({ cursor, selected, today, items, onSelect, onCreate, onOpen }: Props) {
  const curMonth = monthOf(cursor)
  // 마지막 주가 전부 다음 달이면 숨겨서 5주/6주로 자동 조절
  const weeks = monthGrid(cursor).filter((w, i) => i < 5 || monthOf(w[0]) === curMonth)
  const { bind, node } = useScheduleTip()

  return (
    <div className="flex h-full min-h-0 flex-col">
      {node}
      <div className="grid grid-cols-7 border-b border-line text-center text-[13px] font-medium dark:border-neutral-700 [@media(max-height:480px)]:text-[11px]">
        {DOW.map((d, i) => (
          <div key={d} className={`py-2.5 [@media(max-height:480px)]:py-1 ${i === 0 ? 'text-rose-400' : i === 6 ? 'text-sky-400' : 'text-slate-400'}`}>
            {d}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 overflow-y-auto" style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(${MIN_ROW}px, 1fr))` }}>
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
            bind={bind}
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
  bind,
}: Omit<Props, 'cursor'> & { week: string[]; curMonth: string; bind: TipBind }) {
  const { labelOf } = useLabels()
  const rowRef = useRef<HTMLDivElement>(null)
  const [rowH, setRowH] = useState(0)
  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setRowH(el.clientHeight))
    ro.observe(el)
    setRowH(el.clientHeight)
    return () => ro.disconnect()
  }, [])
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
  const z = density(rowH)
  // 막대가 넘쳐도 각 날짜의 +N 버튼을 위한 한 줄을 남긴다.
  const laneLimit = rowH ? Math.max(0, Math.floor((rowH - z.dateH - z.dotH - z.pad) / z.laneH)) : laneEnds.length
  const visibleLanes = lanes.filter((bar) => bar.lane < laneLimit)
  const laneCount = Math.min(laneEnds.length, laneLimit)
  // 열마다 실제로 막대가 차지하는 줄 수 (막대가 없는 열은 위쪽부터 점 일정을 채울 수 있음)
  const usedLanes = week.map((_, c) => visibleLanes.reduce((m, b) => (b.col <= c && c <= b.end ? Math.max(m, b.lane + 1) : m), 0))

  return (
    <div
      ref={rowRef}
      className="relative grid min-h-0 grid-cols-7 overflow-hidden border-b border-line dark:border-neutral-700"
      style={{ gridTemplateRows: `auto ${laneCount ? `repeat(${laneCount}, ${z.laneH}px) ` : ''}1fr` }}
    >
      {/* 날짜 칸 배경 */}
      {week.map((d, i) => {
        const inMonth = monthOf(d) === curMonth
        const isSel = d === selected
        const isToday = d === today
        return (
          <div
            key={d}
            onClick={() => onSelect(d)}
            onDoubleClick={() => onCreate(d)}
            className={`group border-r border-line transition dark:border-neutral-700 ${i === 6 ? 'border-r-0' : ''} ${
              isToday
                ? 'bg-brand-500/25 ring-2 ring-inset ring-brand-500 dark:bg-brand-500/35 dark:ring-brand-400'
                : isSel
                  ? 'bg-slate-50 dark:bg-neutral-800/50'
                  : 'hover:bg-slate-50/60 dark:hover:bg-neutral-800/30'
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
            className={`pointer-events-none z-10 flex items-center justify-center ${z.wrap}`}
            style={{ gridColumn: i + 1, gridRow: 1 }}
          >
            <span
              className={`grid ${z.date} place-items-center rounded-full px-1 font-medium ${
                isToday
                  ? 'font-bold text-brand-600 dark:text-white'
                  : !inMonth
                    ? 'text-slate-300 dark:text-neutral-600'
                    : i === 0
                      ? 'text-rose-500'
                      : i === 6
                        ? 'text-sky-500'
                        : 'text-slate-700 dark:text-neutral-200'
              }`}
            >
              {dayNum(d)}
            </span>
          </div>
        )
      })}

      {/* 연속/종일 막대 */}
      {visibleLanes.map(({ s, col, end, cutL, cutR, lane }) => (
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
            {...bind(s)}
            className={`relative flex h-full w-full items-center gap-1 overflow-hidden px-1.5 text-left ${z.bar} font-bold text-white transition hover:brightness-95 ${
              cutL ? 'rounded-l-none' : 'rounded-l-[4px]'
            } ${cutR ? 'rounded-r-none' : 'rounded-r-[4px]'}`}
          >
            {/* 막대 색만 85% 불투명으로 깔아서, 오늘 칸 강조가 비쳐 보이고 글자는 또렷하게 유지 */}
            <span aria-hidden className={`absolute inset-0 opacity-85 ${labelOf(s.category).style.bar}`} />
            <StatusChip s={s} className="relative !bg-white/90 !text-slate-700" />
            <span className="relative truncate">
              {s.start_time && !cutL && <span className="mr-1 opacity-80">{hhmm(s.start_time)}{s.end_time ? `~${hhmm(s.end_time)}` : ''}</span>}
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
        const hiddenBars = lanes.filter((bar) => bar.lane >= laneLimit && bar.col <= i && bar.end >= i).map((bar) => bar.s)
        // 이 열에서 날짜·막대를 뺀 공간에 점 일정이 몇 줄 들어가는지 (넘치면 마지막 한 줄을 +N 알약에 씀)
        const fit = Math.max(0, Math.floor((rowH - z.dateH - usedLanes[i] * z.laneH - z.pad) / z.dotH))
        const shown = dots.length + (hiddenBars.length ? 1 : 0) <= fit ? dots.length : Math.max(0, fit - 1)
        const hidden = [...hiddenBars, ...dots.slice(shown)]
        return (
          <div
            key={d}
            className="pointer-events-none z-10 flex min-h-0 flex-col overflow-hidden px-1.5 pb-1"
            style={{ gridColumn: i + 1, gridRow: `2 / span ${laneCount + 1}`, paddingTop: usedLanes[i] * z.laneH }}
          >
            {dots.slice(0, shown).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpen(s)
                }}
                {...bind(s)}
                className={`pointer-events-auto flex items-center gap-1.5 rounded px-0.5 ${z.item} text-left hover:bg-slate-100 dark:hover:bg-neutral-700/50`}
              >
                <span className={`${z.dot} shrink-0 rounded-full ${labelOf(s.category).style.dot} ${s.is_completed ? 'opacity-45' : ''}`} />
                <StatusChip s={s} />
                <span className={`truncate ${s.is_completed ? 'opacity-45' : ''}`}>
                  {s.title}
                </span>
                {s.start_time && <span className={`ml-auto shrink-0 pl-1 ${z.sub} text-slate-400 [@media(max-width:1023px)]:hidden`}>{hhmm(s.start_time)}{s.end_time ? `~${hhmm(s.end_time)}` : ''}</span>}
              </button>
            ))}
            {hidden.length > 0 && (
              <MoreSchedules items={hidden} date={d} onOpen={onOpen} textClass={z.sub} />
            )}
          </div>
        )
      })}
    </div>
  )
}
