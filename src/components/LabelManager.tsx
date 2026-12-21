import { useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { COLORS, FALLBACK_LABEL_ID, KIND_LABEL, type ColorKey, type Label, type LabelKind } from '../lib/types'
import { useLabels } from '../lib/labels'
import { ConfirmDialog } from './ConfirmDialog'

interface Props {
  onClose: () => void
  onAdd: (l: Omit<Label, 'id'>) => void
  onUpdate: (id: string, patch: Partial<Omit<Label, 'id'>>) => void
  onDelete: (id: string) => void
  /** 라벨별 일정 개수 (삭제 확인용) */
  counts: Record<string, number>
}

const COLOR_KEYS = Object.keys(COLORS) as ColorKey[]
const KINDS = Object.keys(KIND_LABEL) as LabelKind[]
const KIND_HINT: Record<LabelKind, string> = {
  normal: '달력에 점으로만 표시',
  task: '체크박스·D-day·칸반 보드에 표시',
  leave: '사이드 패널의 부재자 목록에 표시',
}

/** 팀의 업무 종류(라벨) 추가·수정·삭제 */
export function LabelManager({ onClose, onAdd, onUpdate, onDelete, counts }: Props) {
  const { labels } = useLabels()
  const [name, setName] = useState('')
  const [color, setColor] = useState<ColorKey>('blue')
  const [kind, setKind] = useState<LabelKind>('normal')
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string; count: number } | null>(null)

  const add = () => {
    if (!name.trim()) return
    onAdd({ name: name.trim(), color, kind })
    setName('')
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-500/40 dark:bg-black/70 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-2xl dark:bg-neutral-800 sm:max-w-sm sm:rounded-3xl"
      >
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <div>
            <h2 className="text-base font-bold">업무 종류 관리</h2>
            <p className="mt-0.5 text-xs text-slate-400">종류마다 색을 정하면 달력에서 한눈에 구분됩니다. 팀원 모두에게 적용돼요.</p>
          </div>
          <button onClick={onClose} aria-label="닫기" className="self-start rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>

        <ul className="min-h-0 flex-1 space-y-2 no-scrollbar overflow-y-auto px-5 py-3">
          {labels.map((l) => (
            <li key={l.id} className="rounded-xl border border-line p-2.5 dark:border-neutral-700">
              <div className="flex items-center gap-2">
                <span className={`h-3 w-3 shrink-0 rounded-full ${l.style.dot}`} />
                <input
                  defaultValue={l.name}
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    if (v && v !== l.name) onUpdate(l.id, { name: v })
                    else e.target.value = l.name
                  }}
                  className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
                  aria-label="종류 이름"
                />
                <select
                  value={l.kind}
                  onChange={(e) => onUpdate(l.id, { kind: e.target.value as LabelKind })}
                  title={KIND_HINT[l.kind]}
                  className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 outline-none dark:bg-neutral-700 dark:text-neutral-300"
                >
                  {KINDS.map((k) => (
                    <option key={k} value={k}>
                      {KIND_LABEL[k]}
                    </option>
                  ))}
                </select>
                {l.id !== FALLBACK_LABEL_ID && (
                  <button
                    onClick={() => setDeleteTarget({ id: l.id, name: l.name, count: counts[l.id] ?? 0 })}
                    aria-label={`${l.name} 삭제`}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <ColorPicker value={l.color} onChange={(c) => onUpdate(l.id, { color: c })} />
            </li>
          ))}
        </ul>

        <div className="space-y-2 border-t border-line px-5 py-4 dark:border-neutral-700">
          <p className="text-xs font-semibold text-slate-400">새 종류 추가</p>
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && add()}
              placeholder="예: 가정방문, 보수교육"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600 dark:bg-neutral-700"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as LabelKind)}
              className="rounded-lg bg-slate-100 px-2 text-xs font-medium text-slate-600 outline-none dark:bg-neutral-700 dark:text-neutral-300"
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <button
              onClick={add}
              disabled={!name.trim()}
              className="flex items-center gap-1 rounded-lg bg-brand-500 px-3 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-40"
            >
              <Plus size={14} /> 추가
            </button>
          </div>
          <ColorPicker value={color} onChange={setColor} />
          <p className="text-[11px] text-slate-400">유형: {KIND_HINT[kind]}</p>
        </div>
      </div>
      {deleteTarget && <ConfirmDialog
        title="업무 종류를 삭제할까요?"
        description={deleteTarget.count > 0 ? `'${deleteTarget.name}' 종류를 삭제합니다. 연결된 일정 ${deleteTarget.count}개는 '기타'로 옮겨집니다.` : `'${deleteTarget.name}' 종류를 삭제할까요?`}
        confirmLabel="종류 삭제"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => { onDelete(deleteTarget.id); setDeleteTarget(null) }}
      />}
    </div>
  )
}

function ColorPicker({ value, onChange }: { value: ColorKey; onChange: (c: ColorKey) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {COLOR_KEYS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          title={COLORS[c].name}
          aria-label={COLORS[c].name}
          aria-pressed={value === c}
          className={`h-6 w-6 rounded-full ${COLORS[c].swatch} transition ${value === c ? 'ring-2 ring-slate-800 ring-offset-2 dark:ring-white dark:ring-offset-neutral-800' : 'opacity-70 hover:opacity-100'}`}
        />
      ))}
    </div>
  )
}
