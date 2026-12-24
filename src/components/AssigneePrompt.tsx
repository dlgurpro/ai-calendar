import { useState } from 'react'
import { X } from 'lucide-react'
import { STATUS_LABEL, type Member, type Schedule, type Status } from '../lib/types'
import { AssigneeSelect } from './AssigneeSelect'

interface Props {
  schedule: Schedule
  /** 옮기려던 단계 */
  status: Status
  members: Member[]
  onConfirm: (ids: string[]) => void
  onClose: () => void
}

/** 담당자가 없는 카드를 '할 일'에서 다른 단계로 옮길 때 담당자를 먼저 정하게 하는 창 */
export function AssigneePrompt({ schedule, status, members, onConfirm, onClose }: Props) {
  const [ids, setIds] = useState<string[]>([])
  const submit = () => ids.length > 0 && onConfirm(ids)

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-500/40 dark:bg-black/70 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="no-scrollbar max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600 sm:max-w-sm sm:rounded-3xl">
        <div className="mb-1 flex items-start justify-between gap-3">
          <h2 className="text-base font-bold">담당자를 정해 주세요</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">
          ‘{schedule.title}’ 카드를 ‘{STATUS_LABEL[status]}’ 단계로 옮기려면 누가 맡는지 먼저 정해야 해요.
        </p>

        <div className="mt-4">
          <AssigneeSelect inline members={members} value={ids} onChange={setIds} />
        </div>

        <div className="mt-5 flex gap-2">
          <button onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-300">
            취소
          </button>
          <button onClick={submit} disabled={ids.length === 0} className="flex-1 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-40">
            지정하고 옮기기
          </button>
        </div>
      </div>
    </div>
  )
}
