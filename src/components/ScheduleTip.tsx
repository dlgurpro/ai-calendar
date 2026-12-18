import { useState } from 'react'
import { STATUS_LABEL, type Schedule } from '../lib/types'
import { useLabels } from '../lib/labels'
import { timeLabel } from './common'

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

const W = 260

function Bubble({ s, x, y }: Pos) {
  const { labelOf } = useLabels()
  const label = labelOf(s.category)
  // 화면 오른쪽·아래로 넘치면 커서 반대쪽에 띄운다
  const left = x + 14 + W > window.innerWidth ? Math.max(8, x - 14 - W) : x + 14
  const flipUp = y + 190 > window.innerHeight
  const date = `${s.start_date.slice(5).replace('-', '/')}${s.end_date > s.start_date ? ` ~ ${s.end_date.slice(5).replace('-', '/')}` : ''}`
  const time = s.start_time ? timeLabel(s) : '종일'
  return (
    <div
      role="tooltip"
      style={{ left, top: flipUp ? undefined : y + 18, bottom: flipUp ? window.innerHeight - y + 12 : undefined, width: W }}
      className="pointer-events-none fixed z-[60] rounded-xl bg-slate-800 px-3 py-2.5 text-xs leading-relaxed text-white shadow-xl ring-1 ring-black/10 dark:bg-neutral-700 dark:ring-white/10"
    >
      <p className="break-words text-[13px] font-semibold leading-snug">{s.title}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-slate-300 dark:text-neutral-300">
        <span className={`${label.style.dot} inline-block h-2 w-2 rounded-full`} />
        {label.name}
        <span>· {STATUS_LABEL[s.status]}</span>
      </p>
      <p className="text-slate-300 dark:text-neutral-300">
        {date} · {time}
      </p>
      <p className="text-slate-300 dark:text-neutral-300">담당: {s.assignee_names.length ? s.assignee_names.join(', ') : '없음'}</p>
      {s.memo && <p className="mt-1 line-clamp-3 whitespace-pre-line break-words border-t border-white/15 pt-1 text-slate-200 dark:text-neutral-200">{s.memo}</p>}
    </div>
  )
}
