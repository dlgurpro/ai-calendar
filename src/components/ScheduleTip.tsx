import { useLayoutEffect, useRef, useState } from 'react'
import { STATUS_LABEL, type Schedule } from '../lib/types'
import { useLabels } from '../lib/labels'
import { AssigneeInline } from './Assignees'
import { hhmm } from '../lib/dates'

interface Pos {
  s: Schedule
  x: number
  y: number
}

/** 마우스 이벤트를 붙일 props 묶음 (월간 막대·점, 주간 카드 공용) */
export type TipBind = (s: Schedule) => {
  onMouseEnter: (e: React.MouseEvent) => void
  onMouseMove: (e: React.MouseEvent) => void
  onMouseLeave: () => void
  onMouseDown: () => void
}

/**
 * 일정에 마우스를 올리면 말풍선으로 제목·종류·상태·날짜·담당자·메모를 보여준다.
 * 쓰는 법: const { bind, node } = useScheduleTip() → 요소에 {...bind(s)}, 화면 어딘가에 {node}
 * 마우스가 있는 기기에서만 나타난다.
 */
export function useScheduleTip() {
  const [pos, setPos] = useState<Pos | null>(null)
  // 터치 기기(hover 없음)는 누르면 상세 창이 열리므로 말풍선을 쓰지 않는다
  const canHover = () => window.matchMedia('(hover: hover)').matches
  const bind: TipBind = (s) => ({
    onMouseEnter: (e) => canHover() && setPos({ s, x: e.clientX, y: e.clientY }),
    onMouseMove: (e) => canHover() && setPos({ s, x: e.clientX, y: e.clientY }),
    onMouseLeave: () => setPos(null),
    onMouseDown: () => setPos(null), // 끌어서 넘길 때는 숨김
  })
  return { bind, node: pos ? <Bubble {...pos} /> : null }
}

const W = 280

const md = (d: string) => `${d.slice(0, 4)}.${d.slice(5, 7)}.${d.slice(8, 10)}`

/** 일정 상세 창에 나오는 항목(제목·종류·시작/종료일·시작/종료 시간·종일·담당자·상태·메모)을 모두 보여준다 */
function Bubble({ s, x, y }: Pos) {
  const { labelOf } = useLabels()
  const label = labelOf(s.category)
  const ref = useRef<HTMLDivElement>(null)
  const [h, setH] = useState(0)
  // 말풍선 높이를 재서 화면 아래로 잘리지 않게 위치를 맞춘다 (메모가 길면 높아짐)
  useLayoutEffect(() => setH(ref.current?.offsetHeight ?? 0), [s, x, y])
  // 화면 오른쪽으로 넘치면 커서 반대쪽에 띄운다
  const left = x + 14 + W > window.innerWidth ? Math.max(8, x - 14 - W) : x + 14
  const top = Math.max(8, Math.min(y + 18, window.innerHeight - h - 8))
  const when = s.start_date === s.end_date ? md(s.start_date) : `${md(s.start_date)} ~ ${md(s.end_date)}`
  const time = s.is_all_day || !s.start_time ? '종일' : s.end_time ? `${hhmm(s.start_time)} ~ ${hhmm(s.end_time)}` : hhmm(s.start_time)
  const Row = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div className="flex gap-2">
      <dt className="w-10 shrink-0 text-slate-400 dark:text-neutral-400">{k}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  )
  return (
    <div
      ref={ref}
      role="tooltip"
      style={{ left, top, width: W, maxHeight: window.innerHeight - 16 }}
      className="pointer-events-none fixed z-[60] overflow-hidden rounded-xl bg-slate-800 px-3 py-2.5 text-xs leading-relaxed text-white shadow-xl ring-1 ring-black/10 dark:bg-neutral-700 dark:ring-white/10"
    >
      <p className="mb-1.5 break-words text-[13px] font-semibold leading-snug">{s.title}</p>
      <dl className="space-y-0.5">
        <Row k="종류">
          <span className={`${label.style.dot} mr-1 inline-block h-2 w-2 rounded-full`} />
          {label.name}
        </Row>
        <Row k="날짜">{when}</Row>
        <Row k="시간">{time}</Row>
        <Row k="담당자"><AssigneeInline names={s.assignee_names} /></Row>
        <Row k="상태">{STATUS_LABEL[s.status]}</Row>
        {s.memo && <Row k="메모"><span className="whitespace-pre-line">{s.memo}</span></Row>}
      </dl>
    </div>
  )
}
