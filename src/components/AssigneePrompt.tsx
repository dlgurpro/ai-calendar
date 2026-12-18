import { useState } from 'react'
import { X } from 'lucide-react'
import { STATUS_LABEL, type Schedule, type Status } from '../lib/types'

interface Props {
  schedule: Schedule
  /** 옮기려던 단계 */
  status: Status
  /** 팀에서 이미 쓴 담당자 이름 (탭해서 바로 추가) */
  suggestions: string[]
  onConfirm: (names: string[]) => void
  onClose: () => void
}

const split = (v: string) =>
  v
    .split(/[,，、/·]/)
    .map((x) => x.trim())
    .filter(Boolean)

/** 담당자가 없는 카드를 '할 일'에서 다른 단계로 옮길 때 담당자를 먼저 정하게 하는 창 */
export function AssigneePrompt({ schedule, status, suggestions, onConfirm, onClose }: Props) {
  const [value, setValue] = useState('')
  const names = split(value)
  const toggle = (n: string) => setValue(names.includes(n) ? names.filter((x) => x !== n).join(', ') : [...names, n].join(', '))
  const submit = () => names.length > 0 && onConfirm([...new Set(names)])

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/40 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-full rounded-t-3xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:max-w-sm sm:rounded-3xl">
        <div className="mb-1 flex items-start justify-between gap-3">
          <h2 className="text-base font-bold">담당자를 정해 주세요</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">
          ‘{schedule.title}’ 카드를 ‘{STATUS_LABEL[status]}’ 단계로 옮기려면 누가 맡는지 먼저 정해야 해요.
        </p>

        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && submit()}
          placeholder="담당자 이름 (여러 명은 쉼표로)"
          className="mt-4 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-800"
        />

        {suggestions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {suggestions.map((n) => (
              <button
                key={n}
                onClick={() => toggle(n)}
                aria-pressed={names.includes(n)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  names.includes(n) ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        )}

        <div className="mt-5 flex gap-2">
          <button onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300">
            취소
          </button>
          <button onClick={submit} disabled={names.length === 0} className="flex-1 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-40">
            지정하고 옮기기
          </button>
        </div>
      </div>
    </div>
  )
}
