import { useEffect, useState } from 'react'
import { BellRing, X } from 'lucide-react'
import type { Schedule } from '../lib/types'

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
  const [due, setDue] = useState<{ s: Schedule; left: number }[]>([])

  useEffect(() => {
    if (!meId) return
    const check = () => {
      const now = new Date()
      const found: { s: Schedule; left: number }[] = []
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
        found.push({ s, left })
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

  const cur = due[0]
  if (!cur) return null
  const { s, left } = cur
  const close = () => setDue((d) => d.slice(1))
  const mins = Math.max(1, Math.ceil(left))

  return (
    <div role="alertdialog" aria-label="일정 시작 알림" className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={close}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600">
        <div className="flex items-start justify-between gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-600 dark:bg-brand-500/20 dark:text-brand-300">
            <BellRing size={20} />
          </span>
          <button onClick={close} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-700">
            <X size={18} />
          </button>
        </div>
        <h2 className="mt-3 text-base font-bold">{mins}분 뒤에 시작해요</h2>
        <p className="mt-2 break-words text-lg font-semibold leading-snug">{s.title}</p>
        <p className="mt-1 text-sm text-slate-500 dark:text-neutral-400">
          {s.start_time}
          {s.end_time ? ` ~ ${s.end_time}` : ''}
        </p>
        {s.memo && <p className="mt-2 line-clamp-3 whitespace-pre-line text-xs text-slate-400">{s.memo}</p>}
        {due.length > 1 && <p className="mt-3 text-xs text-slate-400">이어서 알려 드릴 일정이 {due.length - 1}건 더 있어요.</p>}
        <div className="mt-5 flex gap-2">
          <button onClick={close} className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-300">
            확인
          </button>
          <button
            onClick={() => {
              close()
              onOpen(s)
            }}
            className="flex-1 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600"
          >
            일정 보기
          </button>
        </div>
      </div>
    </div>
  )
}
