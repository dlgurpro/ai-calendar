import { useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { CATEGORY_STYLE, STATUS_LABEL, type Category, type NewSchedule, type Schedule, type Status } from '../lib/types'

export type ModalTarget = { mode: 'edit'; schedule: Schedule } | { mode: 'create'; draft: NewSchedule }

interface Props {
  target: ModalTarget
  onClose: () => void
  onCreate: (d: NewSchedule) => void
  onUpdate: (id: string, patch: Partial<Schedule>) => void
  onDelete: (id: string) => void
}

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-sky-400 dark:border-slate-700 dark:bg-slate-800'

export function ScheduleModal({ target, onClose, onCreate, onUpdate, onDelete }: Props) {
  const base: NewSchedule = target.mode === 'edit' ? target.schedule : target.draft
  const [f, setF] = useState<NewSchedule>({ ...base })
  const [assignees, setAssignees] = useState(base.assignee_names.join(', '))
  const set = <K extends keyof NewSchedule>(k: K, v: NewSchedule[K]) => setF((p) => ({ ...p, [k]: v }))

  const save = () => {
    if (!f.title.trim()) return
    const out: NewSchedule = {
      ...f,
      title: f.title.trim(),
      end_date: f.end_date < f.start_date ? f.start_date : f.end_date,
      start_time: f.is_all_day && !f.start_time ? null : f.start_time || null,
      end_time: f.end_time || null,
      assignee_names: assignees.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
      memo: f.memo?.trim() || null,
    }
    if (target.mode === 'edit') onUpdate(target.schedule.id, out)
    else onCreate(out)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:max-w-md sm:rounded-3xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">{target.mode === 'edit' ? '일정 상세' : '새 일정'}</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3">
          <input autoFocus className={`${inputCls} text-base font-semibold`} placeholder="제목" value={f.title} onChange={(e) => set('title', e.target.value)} />

          <div className="flex gap-1.5">
            {(Object.keys(CATEGORY_STYLE) as Category[]).map((c) => (
              <button
                key={c}
                onClick={() => set('category', c)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  f.category === c ? `${CATEGORY_STYLE[c].soft} ${CATEGORY_STYLE[c].text} ring-1 ${CATEGORY_STYLE[c].ring}` : 'bg-slate-50 text-slate-400 dark:bg-slate-800'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${CATEGORY_STYLE[c].dot}`} />
                {CATEGORY_STYLE[c].label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-400">
              시작일
              <input type="date" className={`${inputCls} mt-1`} value={f.start_date} onChange={(e) => set('start_date', e.target.value)} />
            </label>
            <label className="text-xs text-slate-400">
              종료일
              <input type="date" className={`${inputCls} mt-1`} min={f.start_date} value={f.end_date} onChange={(e) => set('end_date', e.target.value)} />
            </label>
            <label className="text-xs text-slate-400">
              시작 시간
              <input type="time" className={`${inputCls} mt-1`} value={f.start_time ?? ''} onChange={(e) => set('start_time', e.target.value || null)} />
            </label>
            <label className="text-xs text-slate-400">
              종료 시간
              <input type="time" className={`${inputCls} mt-1`} value={f.end_time ?? ''} onChange={(e) => set('end_time', e.target.value || null)} />
            </label>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.is_all_day} onChange={(e) => set('is_all_day', e.target.checked)} className="h-4 w-4 accent-sky-500" />
            종일 (달력에 막대로 표시)
          </label>

          <input className={inputCls} placeholder="담당자 (쉼표로 구분: 정민, 신현주)" value={assignees} onChange={(e) => setAssignees(e.target.value)} />
          <textarea className={`${inputCls} min-h-20 resize-none`} placeholder="메모" value={f.memo ?? ''} onChange={(e) => set('memo', e.target.value)} />

          <div>
            <p className="mb-1 text-xs text-slate-400">상태</p>
            <div className="flex gap-1.5">
              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setF((p) => ({ ...p, status: s, is_completed: s === 'done' }))}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold ${f.status === s ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900' : 'bg-slate-50 text-slate-400 dark:bg-slate-800'}`}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 flex gap-2">
          {target.mode === 'edit' && (
            <button
              onClick={() => {
                if (confirm('이 일정을 삭제할까요?')) {
                  onDelete(target.schedule.id)
                  onClose()
                }
              }}
              className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/10"
            >
              <Trash2 size={15} /> 삭제
            </button>
          )}
          <button onClick={save} disabled={!f.title.trim()} className="flex-1 rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-white hover:bg-sky-600 disabled:opacity-40">
            {target.mode === 'edit' ? '저장' : '등록'}
          </button>
        </div>
      </div>
    </div>
  )
}
