import { useState } from 'react'
import { ChevronLeft, ChevronRight, CalendarDays, GripVertical } from 'lucide-react'
import { STATUS_LABEL, type Schedule, type Status } from '../lib/types'
import { useLabels } from '../lib/labels'
import { diffDays } from '../lib/dates'
import { CheckBox, DdayBadge, timeLabel, useHasCheck } from './common'

const COLUMNS: Status[] = ['todo', 'in_progress', 'done']
const COL_DOT: Record<Status, string> = {
  todo: 'bg-slate-400',
  in_progress: 'bg-sky-500',
  done: 'bg-emerald-500',
}

interface Props {
  items: Schedule[]
  today: string
  /** 휴가·기타까지 모두 보기 */
  showAll: boolean
  onShowAll: (v: boolean) => void
  onOpen: (s: Schedule) => void
  onMove: (s: Schedule, status: Status) => void
}

export function BoardView({ items, today, showAll, onShowAll, onOpen, onMove }: Props) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<Status | null>(null)

  const hasCheck = useHasCheck()
  const visible = showAll ? items : items.filter(hasCheck)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <p className="hidden text-xs text-slate-400 md:block">카드를 끌어서 놓으면 상태가 바뀌고, 완료로 옮기면 달력에서도 완료 처리됩니다.</p>
        <label className="ml-auto flex cursor-pointer select-none items-center gap-2 whitespace-nowrap text-xs font-medium text-slate-500">
          <span>할 일 외 종류도 보기</span>
          <button
            type="button"
            role="switch"
            aria-checked={showAll}
            onClick={() => onShowAll(!showAll)}
            className={`relative h-5 w-9 rounded-full transition ${showAll ? 'bg-brand-500' : 'bg-slate-300 dark:bg-slate-600'}`}
          >
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${showAll ? 'left-[18px]' : 'left-0.5'}`} />
          </button>
        </label>
      </div>

      <div className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-24 md:grid md:grid-cols-3 md:snap-none md:overflow-x-visible xl:pb-4">
        {COLUMNS.map((status) => {
          const list = visible
            .filter((s) => s.status === status)
            .sort((a, b) => (status === 'done' ? b.end_date.localeCompare(a.end_date) : a.end_date.localeCompare(b.end_date)))
          const isOver = over === status && dragId !== null
          return (
            <section
              key={status}
              onDragOver={(e) => {
                e.preventDefault()
                setOver(status)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                const id = e.dataTransfer.getData('text/plain') || dragId
                const s = items.find((x) => x.id === id)
                if (s && s.status !== status) onMove(s, status)
                setDragId(null)
                setOver(null)
              }}
              className={`flex min-h-0 w-[82%] shrink-0 snap-center flex-col rounded-2xl border p-2.5 transition md:w-auto ${
                isOver
                  ? 'border-brand-300 bg-brand-50/70 dark:border-brand-500/50 dark:bg-brand-500/10'
                  : 'border-line bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/30'
              }`}
            >
              <header className="mb-2 flex items-center gap-2 px-1">
                <span className={`h-2 w-2 rounded-full ${COL_DOT[status]}`} />
                <h3 className="text-sm font-bold">{STATUS_LABEL[status]}</h3>
                <span className="rounded-full bg-white px-1.5 text-xs font-semibold text-slate-400 dark:bg-slate-700">{list.length}</span>
              </header>
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-1">
                {list.length === 0 && (
                  <div className="grid flex-1 place-items-center rounded-xl border border-dashed border-slate-200 py-10 text-xs text-slate-300 dark:border-slate-700 dark:text-slate-600">
                    여기로 끌어다 놓기
                  </div>
                )}
                {list.map((s) => (
                  <Card
                    key={s.id}
                    s={s}
                    today={today}
                    dragging={dragId === s.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', s.id)
                      e.dataTransfer.effectAllowed = 'move'
                      setDragId(s.id)
                    }}
                    onDragEnd={() => {
                      setDragId(null)
                      setOver(null)
                    }}
                    onOpen={onOpen}
                    onMove={onMove}
                  />
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function Card({
  s,
  today,
  dragging,
  onDragStart,
  onDragEnd,
  onOpen,
  onMove,
}: {
  s: Schedule
  today: string
  dragging: boolean
  onDragStart: (e: React.DragEvent) => void
  onDragEnd: () => void
  onOpen: (s: Schedule) => void
  onMove: (s: Schedule, status: Status) => void
}) {
  const { labelOf } = useLabels()
  const hasCheck = useHasCheck()
  const label = labelOf(s.category)
  const st = label.style
  const idx = COLUMNS.indexOf(s.status)
  const urgent = !s.is_completed && hasCheck(s) && diffDays(s.end_date, today) <= 3
  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(s)}
      className={`cursor-grab rounded-xl border bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition active:cursor-grabbing dark:bg-slate-800 ${
        urgent ? 'border-rose-200 dark:border-rose-500/40' : 'border-line dark:border-slate-700'
      } ${dragging ? 'opacity-40' : 'hover:shadow-md'}`}
    >
      {urgent && (
        <div className="mb-1.5">
          <DdayBadge s={s} today={today} />
        </div>
      )}
      <div className="flex items-start gap-2">
        <GripVertical size={14} className="mt-0.5 shrink-0 text-slate-300" />
        <div className={`min-w-0 flex-1 ${s.is_completed ? 'opacity-45' : ''}`}>
          <div className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${st.dot}`} />
            <span className={`text-[11px] font-semibold ${st.text}`}>{label.name}</span>
          </div>
          <p className="mt-0.5 text-sm font-medium leading-snug">{s.title}</p>
        </div>
        {hasCheck(s) && <CheckBox checked={s.is_completed} onChange={(v) => onMove(s, v ? 'done' : 'todo')} className="mt-0.5 !h-4 !w-4" />}
      </div>
      <div className="mt-2 flex items-center justify-between pl-5 text-[11px] text-slate-400">
        <span className="flex items-center gap-1">
          <CalendarDays size={12} />
          {s.start_date.slice(5).replace('-', '/')}
          {s.end_date > s.start_date && `~${s.end_date.slice(5).replace('-', '/')}`}
          {s.start_time && ` ${timeLabel(s)}`}
        </span>
        <span className="flex items-center gap-1">
          {s.assignee_names.length > 0 ? (
            <span className="truncate">{s.assignee_names.join(', ')}</span>
          ) : (
            <span className="whitespace-nowrap rounded-full border border-dashed border-amber-300 px-1.5 text-amber-600 dark:border-amber-500/50 dark:text-amber-400">담당자 없음</span>
          )}
          {/* 터치 기기용 이동 버튼 (HTML5 드래그가 안 되는 환경 대비) */}
          <span className="-my-1 flex gap-0.5 md:hidden">
        <button
          disabled={idx === 0}
          onClick={(e) => {
            e.stopPropagation()
            onMove(s, COLUMNS[idx - 1])
          }}
          className="rounded-md p-1 text-slate-400 enabled:hover:bg-slate-100 disabled:opacity-25 dark:enabled:hover:bg-slate-700"
          aria-label="이전 단계로"
        >
          <ChevronLeft size={16} />
        </button>
        <button
          disabled={idx === COLUMNS.length - 1}
          onClick={(e) => {
            e.stopPropagation()
            onMove(s, COLUMNS[idx + 1])
          }}
          className="rounded-md p-1 text-slate-400 enabled:hover:bg-slate-100 disabled:opacity-25 dark:enabled:hover:bg-slate-700"
          aria-label="다음 단계로"
        >
          <ChevronRight size={16} />
        </button>
          </span>
        </span>
      </div>
    </article>
  )
}
