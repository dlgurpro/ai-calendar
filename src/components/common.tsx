import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { STATUS_LABEL, type Schedule, type Status } from '../lib/types'
import { useLabels } from '../lib/labels'
import type { TipBind } from './ScheduleTip'
import { ddayInfo, hhmm } from '../lib/dates'

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

export function CheckBox({
  checked,
  onChange,
  onBar = false,
  className = '',
}: {
  checked: boolean
  onChange: (v: boolean) => void
  /** 컬러 막대 위(흰색 테두리) 여부 */
  onBar?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label="완료 체크"
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
      className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded-[4px] border transition ${
        onBar
          ? checked
            ? 'border-white bg-white/90 text-slate-700'
            : 'border-white/80 bg-transparent'
          : checked
            ? 'border-slate-400 bg-slate-400 text-white dark:border-slate-500 dark:bg-slate-500'
            : 'border-slate-300 bg-white hover:border-slate-400 dark:border-neutral-600 dark:bg-neutral-800'
      } ${className}`}
    >
      {checked && <Check size={10} strokeWidth={3.5} />}
    </button>
  )
}

/** 체크박스를 보여줄 일정: 유형이 '할 일'인 라벨 */
const STATUS_CHIP: Record<Status, { t: string; cls: string }> = {
  todo: { t: '할', cls: 'bg-slate-200 text-slate-600 dark:bg-neutral-600 dark:text-neutral-200' },
  in_progress: { t: '진', cls: 'bg-blue-500 text-white' },
  done: { t: '완', cls: 'bg-brand-500 text-white' },
}

/** 상태 글자(할·진·완)를 붙이지 않는 기본 종류: 교육·행사·연차·휴가·기타 (사용자 요청. 기본 라벨 id 기준, 직접 만든 라벨에는 붙음) */
const NO_STATUS_CHIP = new Set(['edu', 'event', 'leave', 'vacation', 'etc'])

/** 이 일정에 상태 칩을 붙일지 (월간·주간·패널·보드 공통) */
export const showsStatusChip = (s: Schedule) => !NO_STATUS_CHIP.has(s.category)

/** 월간·주간용 작은 상태 글자. 막대 위에서도 보이도록 색을 채워서 그린다 */
export function StatusChip({ s, className = '' }: { s: Schedule; className?: string }) {
  if (!showsStatusChip(s)) return null
  const c = STATUS_CHIP[s.status]
  return (
    <span title={STATUS_LABEL[s.status]} aria-label={STATUS_LABEL[s.status]} className={`inline-block shrink-0 rounded-[3px] px-[3px] text-[9.5px] font-bold leading-[14px] ${c.cls} ${className}`}>
      {c.t}
    </span>
  )
}

export function useHasCheck() {
  const { kindOf } = useLabels()
  return (s: Schedule) => kindOf(s.category) === 'task'
}

/** 마감 임박(D-3 이내)/지연 카드용 붉은 D-day 배지. 완료된 일정은 표시하지 않음 */
export function DdayBadge({ s, today, always = false }: { s: Schedule; today: string; always?: boolean }) {
  const hasCheck = useHasCheck()
  if (s.is_completed || !hasCheck(s)) return null
  const { diff, label } = ddayInfo(s.end_date, today)
  if (!always && diff > 3) return null
  return (
    <span
      className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tracking-tight text-white ${
        diff < 0 ? 'bg-rose-600' : diff === 0 ? 'bg-rose-500' : 'bg-rose-400'
      }`}
    >
      {label}
    </span>
  )
}

export function CategoryDot({ s, className = '' }: { s: Schedule; className?: string }) {
  const { labelOf } = useLabels()
  return <span className={`h-2 w-2 shrink-0 rounded-full ${labelOf(s.category).style.dot} ${className}`} />
}

export function timeLabel(s: Schedule) {
  if (!s.start_time) return ''
  return s.end_time ? `${hhmm(s.start_time)}–${hhmm(s.end_time)}` : hhmm(s.start_time)
}

/** 일정 한 줄 카드 (사이드 패널 / 모바일 리스트 / 주간 뷰 공용) */
export function ScheduleCard({
  s,
  today,
  onOpen,
  onToggle,
  dense = false,
  tip,
}: {
  s: Schedule
  today: string
  onOpen: (s: Schedule) => void
  onToggle: (s: Schedule, done: boolean) => void
  dense?: boolean
  /** 마우스를 올리면 말풍선을 띄우는 이벤트 (주간 카드용) */
  tip?: TipBind
}) {
  const { labelOf } = useLabels()
  const hasCheck = useHasCheck()
  const label = labelOf(s.category)
  const st = label.style
  const badge = <DdayBadge s={s} today={today} />
  const check = hasCheck(s) ? <CheckBox checked={s.is_completed} onChange={(v) => onToggle(s, v)} className="mt-0.5 !h-4 !w-4" /> : null
  return (
    <div
      onClick={() => onOpen(s)}
      {...tip?.(s)}
      className={`group flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-white ${
        dense ? 'p-2' : 'p-3'
      } shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:border-slate-300 dark:border-neutral-700 dark:bg-neutral-800/60 dark:hover:border-neutral-600`}
    >
      <span className={`w-1 shrink-0 rounded-full ${st.bar} ${dense ? 'self-stretch' : 'mt-1 h-8'}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          {/* 상태(할·진·완)는 흐리게 하지 않고 선명하게 */}
          {/* 주간·패널 카드는 할·진·완을 항상 표시 */}
          <StatusChip s={s} />
          <span className={`text-[11px] font-semibold ${st.text} ${s.is_completed ? 'opacity-45' : ''}`}>{label.name}</span>
          {!dense && s.start_time && <span className="text-[11px] text-slate-400">{timeLabel(s)}</span>}
          {s.end_date > s.start_date && (
            <span className="text-[11px] text-slate-400">
              {s.start_date.slice(5).replace('-', '/')}~{s.end_date.slice(5).replace('-', '/')}
            </span>
          )}
        </div>
        {/* 좁은 주간 카드는 시간을 줄바꿈해서 따로 보여준다 */}
        {dense && s.start_time && <div className="mt-0.5 text-[11px] tabular-nums text-slate-400">{timeLabel(s)}</div>}
        <div className={`truncate text-sm font-medium ${s.is_completed ? 'opacity-45' : ''}`}>{s.title}</div>
        {/* 좁은 주간 카드는 D-day·체크박스를 맨 아래 한 줄로 따로 둔다 (한 줄에 하나씩) */}
        {dense && check && (
          <div className="mt-1.5 flex items-center justify-between gap-2">
            {badge}
            <span className="ml-auto">{check}</span>
          </div>
        )}
        {/* 담당자는 보드 카드처럼 맨 아래 오른쪽에, 여러 명이면 줄바꿈 */}
        {s.assignee_names.length > 0 && (
          <div className={`mt-2 flex flex-wrap justify-end gap-1 border-t border-slate-100 pt-2 dark:border-neutral-600 ${s.is_completed ? 'opacity-45' : ''}`}>
            {s.assignee_names.map((n) => (
              <span key={n} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-neutral-700 dark:text-neutral-200">
                {n}
              </span>
            ))}
          </div>
        )}
      </div>
      {!dense && (
        <div className="flex items-center gap-2">
          {badge}
          {check}
        </div>
      )}
    </div>
  )
}
