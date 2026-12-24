import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react'
import { Settings2 } from 'lucide-react'
import { STATUS_LABEL, type Member, type NewSchedule, type Schedule, type Status } from '../lib/types'
import { useLabels } from '../lib/labels'
import { AssigneeSelect } from './AssigneeSelect'
import { Comments } from './Comments'
import { TeamDrive } from './TeamDrive'
import { ConfirmDialog } from './ConfirmDialog'
import { STATUS_CHIP } from './common'

export type ModalTarget = { mode: 'edit'; schedule: Schedule; showComments?: boolean } | { mode: 'create'; draft: NewSchedule }

interface Props {
  teamId: string | null
  target: ModalTarget
  onClose: () => void
  onCreate: (d: NewSchedule) => void
  onUpdate: (id: string, patch: Partial<Schedule>) => void
  onDelete: (id: string) => void
  onManageLabels: () => void
  members: Member[]
  /** 읽기 전용(둘러보기): 모든 칸을 잠그고 저장·삭제 버튼을 없앤다 */
  readOnly?: boolean
  /** 상태·담당자 잠금: 이 일정의 담당자도 팀장도 아니라서 상태와 담당자는 바꿀 수 없다 (나머지 칸은 수정 가능) */
  locked?: boolean
  meId?: string | null
}

/** 입력이 빠졌을 때 칸 테두리 */
const bd = '!border-rose-400 ring-2 ring-rose-200 dark:ring-rose-500/30'

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600 dark:bg-neutral-700'

function DateField({ label, value, min, onChange, invalid, disabled }: { label: string; value: string; min?: string; onChange: (value: string) => void; invalid: boolean; disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(() => value ? new Date(`${value}T12:00:00`) : new Date())
  const dialog = useRef<HTMLDialogElement>(null)
  const touchX = useRef<number | null>(null)
  const touchY = useRef<number | null>(null)
  const lastWheel = useRef(0)
  useEffect(() => { if (open) dialog.current?.showModal() }, [open])
  const shift = (amount: number) => setMonth((d) => new Date(d.getFullYear(), d.getMonth() + amount, 1, 12))
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12)
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const format = (day: number) => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return <>
    <button type="button" disabled={disabled} onClick={() => { setMonth(value ? new Date(`${value}T12:00:00`) : new Date()); setOpen(true) }} className={`${inputCls} mt-1 flex items-center justify-between text-left text-slate-700 disabled:text-slate-400 dark:text-neutral-100 dark:disabled:text-neutral-400 ${invalid ? bd : ''}`}>
      <span>{value ? value.replaceAll('-', '. ') + '.' : '날짜 선택'}</span><CalendarDays size={18} />
    </button>
    {open && createPortal(<dialog ref={dialog} aria-label={`${label} 선택`} onCancel={(e) => { e.preventDefault(); setOpen(false) }} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }} className="m-auto w-[min(320px,calc(100%-32px))] rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 shadow-xl backdrop:bg-black/50 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-100">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="이전 달" onClick={() => shift(-1)} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-neutral-700"><ChevronLeft size={20} /></button>
        <div className="flex items-center gap-1 font-bold">
          <select aria-label="연도 선택" value={month.getFullYear()} onChange={(e) => setMonth(new Date(Number(e.target.value), month.getMonth(), 1, 12))} className="rounded-lg bg-transparent px-1 py-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:bg-neutral-800">{Array.from({ length: 201 }, (_, i) => month.getFullYear() - 100 + i).map((year) => <option key={year} value={year}>{year}년</option>)}</select>
          <select aria-label="월 선택" value={month.getMonth()} onChange={(e) => setMonth(new Date(month.getFullYear(), Number(e.target.value), 1, 12))} className="rounded-lg bg-transparent px-1 py-2 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:bg-neutral-800">{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{i + 1}월</option>)}</select>
        </div>
        <button type="button" aria-label="다음 달" onClick={() => shift(1)} className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-neutral-700"><ChevronRight size={20} /></button>
      </div>
      <div className="touch-pan-x" onWheel={(e) => { if (Math.abs(e.deltaY) < 5 || Date.now() - lastWheel.current < 350) return; lastWheel.current = Date.now(); shift(e.deltaY > 0 ? 1 : -1) }} onTouchStart={(e) => { touchX.current = e.touches[0].clientX; touchY.current = e.touches[0].clientY }} onTouchEnd={(e) => { if (touchX.current !== null && touchY.current !== null) { const dx = e.changedTouches[0].clientX - touchX.current; const dy = e.changedTouches[0].clientY - touchY.current; const delta = Math.abs(dy) > Math.abs(dx) ? dy : dx; if (Math.abs(delta) > 50) shift(delta < 0 ? 1 : -1) } touchX.current = null; touchY.current = null }}>
        <div className="grid grid-cols-7 text-center text-xs text-slate-400">{'일월화수목금토'.split('').map((d) => <span key={d} className="py-2">{d}</span>)}</div>
        <div className="grid grid-cols-7">{Array.from({ length: 42 }, (_, i) => { const day = i - first.getDay() + 1; if (day < 1 || day > days) return <span key={`empty-${i}`} className="aspect-square" />; const date = format(day); return <button key={date} type="button" disabled={!!min && date < min} aria-label={`${date} 선택`} aria-pressed={date === value} onClick={() => { onChange(date); setOpen(false) }} className={`aspect-square rounded-full text-sm disabled:opacity-30 ${date === value ? 'bg-brand-500 font-bold text-white' : 'hover:bg-slate-100 dark:hover:bg-neutral-700'}`}>{day}</button> })}</div>
      </div>
      <div className="mt-3 flex justify-end border-t border-slate-100 pt-3 dark:border-neutral-700"><button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500 hover:bg-slate-100 dark:text-neutral-300 dark:hover:bg-neutral-700">닫기</button></div>
    </dialog>, document.body)}
  </>
}

function TimeFields({ label, value, onChange, invalid }: { label: string; value: string | null; onChange: (value: string | null) => void; invalid: boolean }) {
  const [hour, minute] = value?.slice(0, 5).split(':') ?? ['', '']
  const options = (count: number) => Array.from({ length: count }, (_, i) => String(i).padStart(2, '0'))
  return <div className={`mt-1 flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 dark:border-neutral-600 dark:bg-neutral-700 ${invalid ? bd : ''}`}>
    <select aria-label={`${label} 시`} value={hour} onChange={(e) => onChange(e.target.value ? `${e.target.value}:${minute || '00'}` : null)} className="min-w-0 flex-1 rounded-md bg-transparent py-2 text-sm text-slate-700 outline-none focus-visible:bg-brand-50 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand-400 dark:text-neutral-100 dark:focus-visible:bg-neutral-600">
      <option value="">시</option>{options(24).map((n) => <option key={n} value={n}>{n}시</option>)}
    </select>
    <span className="text-slate-400">:</span>
    <select aria-label={`${label} 분`} value={minute} onChange={(e) => onChange(e.target.value ? `${hour || '00'}:${e.target.value}` : null)} className="min-w-0 flex-1 rounded-md bg-transparent py-2 text-sm text-slate-700 outline-none focus-visible:bg-brand-50 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand-400 dark:text-neutral-100 dark:focus-visible:bg-neutral-600">
      <option value="">분</option>{options(60).map((n) => <option key={n} value={n}>{n}분</option>)}
    </select>
  </div>
}

export function ScheduleModal({ teamId, target, onClose, onCreate, onUpdate, onDelete, onManageLabels, members, readOnly = false, locked = false, meId = null }: Props) {
  const { labels } = useLabels()
  const [categoryOpen, setCategoryOpen] = useState(false)
  const base: NewSchedule = target.mode === 'edit' ? target.schedule : target.draft
  const [f, setF] = useState<NewSchedule>({ ...base })
  const [assignees, setAssignees] = useState<string[]>(base.assignee_ids)
  const hasChanges = JSON.stringify({ ...f, assignee_ids: assignees }) !== JSON.stringify(base)
  /** '할 일' 밖의 상태(진행 중·완료)는 담당자가 있어야 함. 없으면 담당자 칸을 강조 */
  const [needWho, setNeedWho] = useState(false)
  const [whoSignal, setWhoSignal] = useState(0)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const hasWho = () => assignees.length > 0
  const askWho = () => {
    setNeedWho(true)
    setWhoSignal((n) => n + 1)
  }
  /** 날짜·시간 입력 오류: 빠진 칸을 빨갛게 표시하고 안내 문구를 보여줌 */
  const [bad, setBad] = useState<{ fields: string[]; msg: string } | null>(null)
  const isBad = (k: string) => !!bad?.fields.includes(k)
  const set = <K extends keyof NewSchedule>(k: K, v: NewSchedule[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    setBad(null)
  }
  /** 규칙: 시작일·종료일은 항상 필수, 종일이 아니면 시작 시간·종료 시간도 필수 */
  const checkWhen = () => {
    const miss: string[] = []
    if (!f.start_date) miss.push('start_date')
    if (!f.end_date) miss.push('end_date')
    if (miss.length) return { fields: miss, msg: `${miss.length === 2 ? '시작일과 종료일을' : miss[0] === 'start_date' ? '시작일을' : '종료일을'} 입력하세요.` }
    if (!f.is_all_day) {
      if (!f.start_time) miss.push('start_time')
      if (!f.end_time) miss.push('end_time')
      if (miss.length) return { fields: miss, msg: `종일이 아니면 ${miss.length === 2 ? '시작 시간과 종료 시간을' : miss[0] === 'start_time' ? '시작 시간을' : '종료 시간을'} 입력해야 해요. 시간이 없는 일정이면 “종일”을 체크하세요.` }
      // 종료일이 시작일보다 앞서면 저장할 때 시작일로 맞추므로 같은 날로 본다
      if (f.end_date <= f.start_date && f.end_time! <= f.start_time!) return { fields: ['end_time'], msg: '종료 시간은 시작 시간보다 늦어야 해요.' }
    }
    return null
  }

  const save = () => {
    if (!f.title.trim()) return
    const err = checkWhen()
    if (err) return setBad(err)
    if (!hasWho()) return askWho() // 담당자 없이는 저장 불가 (싫으면 취소로 닫기)
    const out: NewSchedule = {
      ...f,
      title: f.title.trim(),
      end_date: f.end_date < f.start_date ? f.start_date : f.end_date,
      start_time: f.start_time || null,
      end_time: f.end_time || null,
      assignee_ids: assignees,
      memo: f.memo?.trim() || null,
    }
    if (target.mode === 'edit') onUpdate(target.schedule.id, out)
    else onCreate(out)
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-slate-500/40 dark:bg-black/70 p-0 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] min-h-0 w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600 sm:max-w-md sm:rounded-3xl"
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h2 className="text-base font-bold">{target.mode === 'edit' ? (readOnly ? '일정 상세 (읽기 전용)' : '일정 상세') : '새 일정'}</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>

        {/* 입력 영역만 스크롤, 제목과 하단 버튼은 고정.
            스크롤은 fieldset 이 아니라 바깥 div 가 맡는다(fieldset 은 브라우저(특히 폰 크롬)에서 높이 제한·스크롤이 안 먹는 경우가 있어
            내용이 아래 버튼 밑으로 삐져나오고 스크롤이 안 됐다) */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
          {locked && !readOnly && target.mode === 'edit' && <p className="mb-3 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">일정 수정과 삭제는 담당자와 팀장·팀장직무대행만 할 수 있어요. 댓글과 반응은 남길 수 있습니다.</p>}
        <fieldset disabled={readOnly || locked} className="m-0 min-w-0 space-y-3 border-0 p-0">
          <input autoFocus className={`${inputCls} text-base font-semibold`} placeholder="제목" value={f.title} onChange={(e) => set('title', e.target.value)} />

          <div className="flex items-center gap-3 py-1">
            <p className="shrink-0 text-xs text-slate-400">상태</p>
            <div className="flex flex-wrap items-center gap-2">
              {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                <button
                  key={s}
                  disabled={locked}
                  onClick={() => {
                    if (s !== 'todo' && !hasWho()) return askWho()
                    setF((p) => ({ ...p, status: s, is_completed: s === 'done' }))
                  }}
                  type="button"
                  aria-pressed={f.status === s}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed ${f.status === s ? 'bg-slate-100 text-slate-800 ring-1 ring-slate-300 dark:bg-neutral-700 dark:text-neutral-100 dark:ring-neutral-500' : 'text-slate-400 hover:bg-slate-50 dark:hover:bg-neutral-700'}`}
                >
                  <span aria-hidden className={`rounded-[3px] px-1 text-[10px] font-bold leading-4 ${STATUS_CHIP[s].cls}`}>{STATUS_CHIP[s].t}</span>
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            {locked && !readOnly && <p className="mt-1.5 text-xs text-slate-400">일정 수정과 삭제는 담당자와 팀장·팀장직무대행만 할 수 있어요.</p>}
          </div>

          <div className="flex items-center gap-3 border-y border-slate-100 py-2 dark:border-neutral-700">
            <label htmlFor="schedule-category" className="shrink-0 text-xs text-slate-400">일정 종류</label>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="relative flex min-w-0 items-center">
                <span className={`pointer-events-none absolute left-2 h-2.5 w-2.5 rounded-full ${labels.find(l => l.id === f.category)?.style.dot ?? 'bg-slate-400'}`} />
                <button type="button" id="schedule-category" aria-expanded={categoryOpen} onClick={() => setCategoryOpen(value => !value)}
                  className="flex items-center gap-2 rounded-full py-2 pl-7 pr-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:text-neutral-100 dark:hover:bg-neutral-700">
                  {labels.find(l => l.id === f.category)?.name ?? '종류 선택'}
                  <ChevronDown size={15} className="text-slate-400" aria-hidden />
                </button>
              </div>
              <button type="button" onClick={onManageLabels} aria-label="업무 종류 관리" title="업무 종류 관리" className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-700">
                <Settings2 size={15} />
              </button>
            </div>
          </div>
          {categoryOpen && !readOnly && !locked && <div className="rounded-2xl border border-slate-200 bg-white p-2 dark:border-neutral-600 dark:bg-neutral-800">
            <div className="grid grid-cols-3 gap-x-2 gap-y-1" role="group" aria-label="일정 종류 선택">
              {labels.map(label => <button key={label.id} type="button" aria-pressed={f.category === label.id} onClick={() => {
                set('category', label.id)
                if (label.kind === 'leave' && !f.start_time) set('is_all_day', true)
                setCategoryOpen(false)
              }} className={`flex min-w-0 items-center gap-2 rounded-lg px-2 py-2.5 text-left text-xs font-semibold transition ${f.category === label.id ? label.style.text + ' ' + label.style.soft : 'text-slate-600 hover:bg-slate-50 dark:text-neutral-300 dark:hover:bg-neutral-700'}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${label.style.dot}`} />
                <span className="min-w-0 flex-1 break-words">{label.name}</span>
                {f.category === label.id && <Check size={12} className="shrink-0" />}
              </button>)}
            </div>
          </div>}

          <div className="grid grid-cols-2 gap-2">
            <div className="text-xs text-slate-400">
              시작일 <b className="text-rose-500">*</b>
              <DateField label="시작일" disabled={readOnly || locked} invalid={isBad('start_date')} value={f.start_date} onChange={(value) => set('start_date', value)} />
            </div>
            <div className="text-xs text-slate-400">
              종료일 <b className="text-rose-500">*</b>
              <DateField label="종료일" disabled={readOnly || locked} invalid={isBad('end_date')} min={f.start_date} value={f.end_date} onChange={(value) => set('end_date', value)} />
            </div>
            <div className="text-xs text-slate-400">
              시작 시간 {!f.is_all_day && <b className="text-rose-500">*</b>}
              <TimeFields label="시작 시간" invalid={isBad('start_time')} value={f.start_time} onChange={(value) => set('start_time', value)} />
            </div>
            <div className="text-xs text-slate-400">
              종료 시간 {!f.is_all_day && <b className="text-rose-500">*</b>}
              <TimeFields label="종료 시간" invalid={isBad('end_time')} value={f.end_time} onChange={(value) => set('end_time', value)} />
            </div>
          </div>

          {bad && <p role="alert" className="text-xs font-medium text-rose-500">{bad.msg}</p>}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.is_all_day} onChange={(e) => set('is_all_day', e.target.checked)} className="h-4 w-4 accent-brand-500" />
            종일 (달력에 막대로 표시)
          </label>

          <div>
          <p className="mb-1 text-xs text-slate-400">담당자</p>
          <AssigneeSelect
            members={members}
            disabled={locked}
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

        </fieldset>
        {target.mode === 'edit' && teamId && <TeamDrive teamId={teamId} admin={false} scheduleId={target.schedule.id} readOnly={readOnly} />}
        {target.mode === 'edit' && <Comments scheduleId={target.schedule.id} meId={meId} members={members} readOnly={readOnly} focus={target.showComments} />}
        {target.mode === 'create' && !readOnly && <p className="mt-4 text-xs text-slate-400">일정을 등록한 후 댓글을 달 수 있어요.</p>}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-line bg-white px-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 dark:border-neutral-700 dark:bg-neutral-800">
          {target.mode === 'edit' && !readOnly && !locked && (
            <button
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/10"
            >
              <Trash2 size={15} /> 삭제
            </button>
          )}
          <button onClick={onClose} className={`rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-300 ${readOnly || locked ? 'flex-1' : ''}`}>
            {readOnly || locked || (target.mode === 'edit' && !hasChanges) ? '닫기' : '취소'}
          </button>
          {!locked && !readOnly && (
            <button onClick={save} disabled={!f.title.trim() || (target.mode === 'edit' && !hasChanges)} className="flex-1 rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white enabled:hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-40">
              {target.mode === 'edit' ? '일정 변경 저장' : '등록'}
            </button>
          )}
        </div>
      </div>
      {confirmDelete && target.mode === 'edit' && <ConfirmDialog
        title="일정을 삭제할까요?"
        description="삭제하면 되돌릴 수 없어요."
        detail={`${target.schedule.title}\n${target.schedule.start_date === target.schedule.end_date ? target.schedule.start_date : `${target.schedule.start_date} – ${target.schedule.end_date}`}${target.schedule.is_all_day ? ' · 종일' : target.schedule.start_time && target.schedule.end_time ? ` · ${target.schedule.start_time}–${target.schedule.end_time}` : ''}`}
        confirmLabel="일정 삭제"
        tone="danger"
        icon={<Trash2 size={19} />}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => { onDelete(target.schedule.id); setConfirmDelete(false); onClose() }}
      />}
    </div>
  )
}
