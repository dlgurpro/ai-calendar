import { useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { Settings2 } from 'lucide-react'
import { STATUS_LABEL, type Member, type NewSchedule, type Schedule, type Status } from '../lib/types'
import { useLabels } from '../lib/labels'
import { AssigneeSelect } from './AssigneeSelect'

export type ModalTarget = { mode: 'edit'; schedule: Schedule } | { mode: 'create'; draft: NewSchedule }

interface Props {
  target: ModalTarget
  onClose: () => void
  onCreate: (d: NewSchedule) => void
  onUpdate: (id: string, patch: Partial<Schedule>) => void
  onDelete: (id: string) => void
  onManageLabels: () => void
  members: Member[]
}

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-700 dark:bg-neutral-800'

export function ScheduleModal({ target, onClose, onCreate, onUpdate, onDelete, onManageLabels, members }: Props) {
  const { labels } = useLabels()
  const base: NewSchedule = target.mode === 'edit' ? target.schedule : target.draft
  const [f, setF] = useState<NewSchedule>({ ...base })
  const [assignees, setAssignees] = useState<string[]>(base.assignee_names)
  /** '할 일' 밖의 상태(진행 중·완료)는 담당자가 있어야 함. 없으면 담당자 칸을 강조 */
  const [needWho, setNeedWho] = useState(false)
  const [whoSignal, setWhoSignal] = useState(0)
  const hasWho = () => assignees.length > 0
  const askWho = () => {
    setNeedWho(true)
    setWhoSignal((n) => n + 1)
  }
  const set = <K extends keyof NewSchedule>(k: K, v: NewSchedule[K]) => setF((p) => ({ ...p, [k]: v }))

  const save = () => {
    if (!f.title.trim()) return
    if (!hasWho()) return askWho() // 담당자 없이는 저장 불가 (싫으면 취소로 닫기)
    const out: NewSchedule = {
      ...f,
      title: f.title.trim(),
      end_date: f.end_date < f.start_date ? f.start_date : f.end_date,
      start_time: f.is_all_day && !f.start_time ? null : f.start_time || null,
      end_time: f.end_time || null,
      assignee_names: assignees,
      memo: f.memo?.trim() || null,
    }
    if (target.mode === 'edit') onUpdate(target.schedule.id, out)
    else onCreate(out)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-500/40 dark:bg-black/70 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl dark:bg-neutral-900 dark:ring-1 dark:ring-neutral-600 sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h2 className="text-base font-bold">{target.mode === 'edit' ? '일정 상세' : '새 일정'}</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-900">
            <X size={18} />
          </button>
        </div>

        {/* 입력 영역만 스크롤, 제목과 하단 버튼은 고정 */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-2">
          <input autoFocus className={`${inputCls} text-base font-semibold`} placeholder="제목" value={f.title} onChange={(e) => set('title', e.target.value)} />

          <div className="flex flex-wrap gap-1.5">
            {labels.map((l) => (
              <button
                key={l.id}
                onClick={() => {
                  set('category', l.id)
                  if (l.kind === 'leave' && !f.start_time) set('is_all_day', true)
                }}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  f.category === l.id ? `${l.style.soft} ${l.style.text} ring-1 ${l.style.ring}` : 'bg-slate-50 text-slate-400 dark:bg-neutral-800'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${l.style.dot}`} />
                {l.name}
              </button>
            ))}
            <button
              onClick={onManageLabels}
              aria-label="업무 종류 관리"
              title="업무 종류 관리"
              className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-900"
            >
              <Settings2 size={14} />
            </button>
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
            <input type="checkbox" checked={f.is_all_day} onChange={(e) => set('is_all_day', e.target.checked)} className="h-4 w-4 accent-brand-500" />
            종일 (달력에 막대로 표시)
          </label>

          <div>
          <p className="mb-1 text-xs text-slate-400">담당자</p>
          <AssigneeSelect
            members={members}
            value={assignees}
            invalid={needWho}
            openSignal={whoSignal}
            onChange={(v) => {
              setAssignees(v)
              if (v.length > 0) setNeedWho(false)
            }}
          />
          {needWho && <p className="mt-1.5 text-xs font-medium text-rose-500">담당자를 선택하세요. 지정하지 않으려면 취소를 눌러 닫아 주세요.</p>}
          </div>
          <textarea className={`${inputCls} min-h-20 resize-none`} placeholder="메모" value={f.memo ?? ''} onChange={(e) => set('memo', e.target.value)} />

          <div>
            <p className="mb-1 text-xs text-slate-400">상태</p>
            <div className="flex gap-1.5">
              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    if (s !== 'todo' && !hasWho()) return askWho()
                    setF((p) => ({ ...p, status: s, is_completed: s === 'done' }))
                  }}
                  className={`flex-1 rounded-lg py-2 text-xs font-semibold ${f.status === s ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900' : 'bg-slate-50 text-slate-400 dark:bg-neutral-800'}`}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex gap-2 border-t border-line px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 dark:border-neutral-800">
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
          <button onClick={onClose} className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-800 dark:text-neutral-300">
            취소
          </button>
          <button onClick={save} disabled={!f.title.trim()} className="flex-1 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-40">
            {target.mode === 'edit' ? '저장' : '등록'}
          </button>
        </div>
      </div>
    </div>
  )
}
