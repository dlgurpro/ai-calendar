import { useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react'
import { STATUS_LABEL, type Schedule, type Status } from '../lib/types'
import { useLabels } from '../lib/labels'
import { diffDays } from '../lib/dates'
import { CheckBox, DdayBadge, timeLabel, showsStatusChip, useHasCheck } from './common'

const COLUMNS: Status[] = ['todo', 'in_progress', 'done']

interface Props {
  items: Schedule[]
  today: string
  /** 휴가·기타까지 모두 보기 */
  showAll: boolean
  onShowAll: (v: boolean) => void
  onOpen: (s: Schedule) => void
  onMove: (s: Schedule, status: Status) => void
}

/** Jira 보드 스타일: 연한 회색 컬럼 + 흰 카드(제목, 라벨 칩, 하단에 체크·날짜·우선순위·담당자 이름). 담당자 아바타(사진)는 추후 */
export function BoardView({ items, today, showAll, onShowAll, onOpen, onMove }: Props) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [over, setOver] = useState<Status | null>(null)

  // '할 일만 보기': 마감·업무·회의·방문(= 상태 칩이 붙는 종류)만. 교육·행사·연차·휴가·기타는 제외
  const visible = showAll ? items : items.filter(showsStatusChip)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5">
        <p className="hidden text-xs text-slate-400 md:block">카드를 끌어서 놓으면 상태가 바뀌고, 완료로 옮기면 달력에서도 완료 처리됩니다.</p>
        <label className="ml-auto flex cursor-pointer select-none items-center gap-2 whitespace-nowrap text-xs font-medium text-slate-500">
          <span>할 일만 보기</span>
          <button
            type="button"
            role="switch"
            aria-checked={!showAll}
            onClick={() => onShowAll(!showAll)}
            className={`relative h-5 w-9 rounded-full transition ${!showAll ? 'bg-brand-500' : 'bg-slate-300 dark:bg-neutral-600'}`}
          >
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${!showAll ? 'left-[18px]' : 'left-0.5'}`} />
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
              className={`flex min-h-0 w-[82%] shrink-0 snap-center flex-col rounded-lg p-2 transition md:w-auto ${
                isOver ? 'bg-brand-50 ring-2 ring-brand-300 dark:bg-brand-500/10 dark:ring-brand-500/50' : 'bg-slate-100/80 dark:bg-neutral-800/40'
              }`}
            >
              <header className="flex items-center gap-1.5 px-2 pb-2.5 pt-1.5 text-[13px] text-slate-500 dark:text-neutral-400">
                {status === 'done' && <CheckCircle2 size={14} className="text-brand-500" />}
                <h3 className="font-medium">{STATUS_LABEL[status]}</h3>
                <span className="text-slate-400 dark:text-slate-500">{list.length}</span>
              </header>
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-0.5 pb-1">
                {list.length === 0 && dragId !== null && <p className="px-2 py-6 text-center text-xs text-slate-400">여기로 끌어다 놓으세요</p>}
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
  const idx = COLUMNS.indexOf(s.status)
  const done = s.status === 'done'
  // 마감이 3일 이내이거나 지난 미완료 할 일은 D-day 배지로 표시
  const urgent = !s.is_completed && hasCheck(s) && diffDays(s.end_date, today) <= 3
  const date = `${s.start_date.slice(5).replace('-', '/')}${s.end_date > s.start_date ? `~${s.end_date.slice(5).replace('-', '/')}` : ''}${s.start_time ? ` ${timeLabel(s)}` : ''}`

  return (
    <article
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(s)}
      className={`cursor-grab rounded-lg border-l-4 bg-white px-3 pb-2.5 pt-3 shadow-[0_1px_1px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)] transition hover:bg-slate-50 active:cursor-grabbing dark:bg-neutral-800 dark:shadow-[0_0_0_1px_rgba(255,255,255,0.07)] dark:hover:bg-neutral-700/60 ${
        done ? 'border-brand-500' : 'border-transparent'
      } ${dragging ? 'opacity-40' : ''}`}
    >
      <p className={`text-[15px] leading-snug ${done ? 'text-slate-400 dark:text-neutral-500' : 'text-slate-800 dark:text-neutral-100'}`}>{s.title}</p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {/* 상태 칩: 할 일(회색)·진행 중(파랑)·완료(초록)을 종류 칩 앞에 항상 표시 */}
        {showsStatusChip(s) && <span
          className={`inline-flex items-center gap-0.5 rounded-[4px] px-1.5 py-px text-xs font-semibold ${
            done ? 'bg-brand-500 text-white' : s.status === 'in_progress' ? 'bg-blue-500 text-white' : 'bg-slate-200 text-slate-600 dark:bg-neutral-600 dark:text-neutral-100'
          }`}
        >
          {STATUS_LABEL[s.status]}
        </span>}
        <span className={`rounded-[4px] border bg-white px-1.5 py-px text-xs dark:bg-transparent ${label.style.chip}`}>{label.name}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-slate-500 dark:text-neutral-400">
        {hasCheck(s) ? (
          <CheckBox
            checked={s.is_completed}
            onChange={(v) => onMove(s, v ? 'done' : 'todo')}
            className={`!h-3.5 !w-3.5 ${s.is_completed ? '!border-brand-500 !bg-brand-500 !text-white' : '!border-brand-500'}`}
          />
        ) : (
          <span className={`h-3.5 w-3.5 shrink-0 rounded-[4px] ${label.style.dot}`} />
        )}
        <span className="shrink-0 font-mono text-[12.5px] tracking-tight">{date}</span>

        <span className="ml-auto flex shrink-0 items-center gap-2">
          {urgent && (
            <DdayBadge s={s} today={today} />
          )}
          {/* 터치 기기용 이동 버튼 (HTML5 드래그가 안 되는 환경 대비) */}
          <span className="flex md:hidden">
            <button
              disabled={idx === 0}
              onClick={(e) => {
                e.stopPropagation()
                onMove(s, COLUMNS[idx - 1])
              }}
              className="rounded-md p-1 text-slate-400 enabled:hover:bg-slate-100 disabled:opacity-25 dark:enabled:hover:bg-neutral-700"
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
              className="rounded-md p-1 text-slate-400 enabled:hover:bg-slate-100 disabled:opacity-25 dark:enabled:hover:bg-neutral-700"
              aria-label="다음 단계로"
            >
              <ChevronRight size={16} />
            </button>
          </span>
        </span>
      </div>

      {/* 담당자는 여러 명일 수 있어 줄바꿈해서 모두 보여줌 */}
      <div className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5 text-xs dark:border-neutral-600">
        {s.assignee_names.length > 0 ? (
          s.assignee_names.map((n) => (
            <span key={n} className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-neutral-700 dark:text-neutral-200">
              {n}
            </span>
          ))
        ) : (
          <span className="whitespace-nowrap rounded-full border border-dashed border-amber-300 px-2 py-0.5 text-[11px] text-amber-600 dark:border-amber-500/50 dark:text-amber-400">담당자 없음</span>
        )}
      </div>
    </article>
  )
}
