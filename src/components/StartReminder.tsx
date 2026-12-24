import { useEffect, useState } from 'react'
import { BellRing, Clock, X } from 'lucide-react'
import { useLabels } from '../lib/labels'
import type { Schedule } from '../lib/types'
import { AssigneeChips } from './Assignees'

/** 시작 몇 분 전에 알려 줄지 */
const LEAD_MIN = 10
const CHECK_MS = 20 * 1000

const pad = (n: number) => String(n).padStart(2, '0')
const key = (s: Schedule) => `reminded:${s.id}:${s.start_date}:${s.start_time}`

/** 지금(기기 시각) 기준으로 시작까지 남은 분. 오늘 일정이 아니거나 시간이 없으면 null */
function minutesLeft(s: Schedule, now: Date): number | null {
  if (s.is_all_day || !s.start_time) return null
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  if (s.start_date !== today) return null
  const [h, m] = s.start_time.split(':').map(Number)
  return (h * 60 + m) - (now.getHours() * 60 + now.getMinutes()) - now.getSeconds() / 60
}

/** 내가 담당자인 일정이 시작 10분 전이 되면 띄우는 알림 창. 담당자가 아닌 사람에게는 뜨지 않는다.
 *  앱(탭)이 열려 있는 동안만 동작하고, 같은 일정은 한 번만 알려 준다(localStorage `reminded:…`) */
export function StartReminder({ items, meId, onOpen }: { items: Schedule[]; meId: string | null | undefined; onOpen: (s: Schedule) => void }) {
  const [due, setDue] = useState<Schedule[]>([])
  /** 창이 떠 있는 동안 남은 시간을 다시 그리기 위한 값 */
  const [, setTick] = useState(0)
  const { labelOf } = useLabels()

  useEffect(() => {
    if (!meId) return
    const check = () => {
      const now = new Date()
      setTick((n) => n + 1)
      const found: Schedule[] = []
      for (const s of items) {
        if (!s.assignee_ids.includes(meId) || s.is_completed || s.status === 'done') continue
        const left = minutesLeft(s, now)
        if (left === null || left <= 0 || left > LEAD_MIN) continue
        try {
          if (localStorage.getItem(key(s))) continue
          localStorage.setItem(key(s), '1')
        } catch {
          /* 저장 못 하면 같은 알림이 반복될 수 있지만 알림 자체는 보여 준다 */
        }
        found.push(s)
      }
      if (found.length) setDue((d) => [...d, ...found])
    }
    check()
    const t = setInterval(check, CHECK_MS)
    document.addEventListener('visibilitychange', check) // 폰에서 앱으로 돌아오면 바로 확인
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', check)
    }
  }, [items, meId])

  // 떠 있는 동안 삭제·완료되었거나 담당에서 빠진 일정은 빼고, 내용은 최신 값을 쓴다
  const s = due.flatMap((d) => items.find((i) => i.id === d.id && i.status !== 'done' && !!meId && i.assignee_ids.includes(meId)) ?? [])[0]
  if (!s) return null
  const close = () => setDue((d) => d.filter((x) => x.id !== s.id))
  const left = minutesLeft(s, new Date()) ?? 0
  const mins = Math.max(0, Math.ceil(left))
  const label = labelOf(s.category)
  const st = label.style

  return (
    <div role="alertdialog" aria-label="일정 시작 알림" className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-5 backdrop-blur-sm dark:bg-black/70" onMouseDown={close}>
      <div onMouseDown={(e) => e.stopPropagation()} className="relative flex max-h-[92dvh] w-full max-w-[340px] flex-col overflow-hidden rounded-[28px] bg-white shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600">
        <button onClick={close} aria-label="닫기" className="absolute right-3 top-3 z-10 rounded-full p-1.5 text-slate-400 hover:bg-black/5 dark:hover:bg-white/10">
          <X size={18} />
        </button>

        <div className="min-h-0 overflow-y-auto">
          {/* 위: 업무 종류 색을 옅게 깐 바탕에 남은 시간 원 (바깥 고리는 10분 중 남은 만큼) */}
          <div className={`flex flex-col items-center px-6 pb-5 pt-7 ${st.soft}`}>
            <div className="relative h-28 w-28">
              <svg viewBox="0 0 100 100" aria-hidden className={`h-full w-full -rotate-90 ${st.text}`}>
                <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="6" opacity="0.15" />
                <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" pathLength="100" strokeDasharray={`${Math.min(100, Math.max(0, (left / LEAD_MIN) * 100))} 100`} />
              </svg>
              <div className="absolute inset-2.5 flex flex-col items-center justify-center rounded-full bg-white shadow-sm dark:bg-neutral-800">
                {mins > 0 ? (
                  <>
                    <span className="text-4xl font-bold leading-none tabular-nums">{mins}</span>
                    <span className="mt-1 text-[11px] font-semibold text-slate-400">분 남음</span>
                  </>
                ) : (
                  <BellRing size={30} className={st.text} />
                )}
              </div>
            </div>
            <h2 className={`mt-3 flex items-center gap-1.5 text-sm font-bold ${st.text}`}>
              <BellRing size={15} />
              {mins > 0 ? '곧 시작해요' : '지금 시작할 시간이에요'}
            </h2>
          </div>

          {/* 아래: 일정 내용 */}
          <div className="px-6 pt-5 text-center">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-neutral-400">
              <span className={`h-2 w-2 rounded-full ${st.dot}`} />
              {label.name}
            </span>
            <p className="mt-1.5 break-words text-xl font-bold leading-snug">{s.title}</p>
            <p className="mt-2 flex items-center justify-center gap-1.5 text-sm font-medium tabular-nums text-slate-500 dark:text-neutral-400">
              <Clock size={14} />
              {s.start_time}
              {s.end_time ? ` – ${s.end_time}` : ''}
            </p>
            {s.assignee_names.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1">
                <AssigneeChips names={s.assignee_names} />
              </div>
            )}
            {s.memo && <p className="mt-4 line-clamp-3 whitespace-pre-line break-words rounded-2xl bg-slate-50 px-3.5 py-2.5 text-left text-xs leading-relaxed text-slate-500 dark:bg-neutral-700/50 dark:text-neutral-300">{s.memo}</p>}
          </div>
        </div>

        <div className="shrink-0 px-5 pb-5 pt-5">
          {due.length > 1 && <p className="mb-2.5 text-center text-xs text-slate-400">이어서 알려 드릴 일정이 {due.length - 1}건 더 있어요</p>}
          <div className="flex gap-2">
            <button onClick={close} className="flex-1 rounded-2xl bg-slate-100 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-600">
              확인
            </button>
            <button
              onClick={() => {
                close()
                onOpen(s)
              }}
              className="flex-[1.6] rounded-2xl bg-brand-500 py-3 text-sm font-semibold text-white hover:bg-brand-600"
            >
              일정 보기
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
