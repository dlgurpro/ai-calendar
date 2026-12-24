import { useEffect, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { createPortal } from 'react-dom'

interface Props {
  title: string
  description: string
  detail?: string
  confirmLabel?: string
  tone?: 'brand' | 'danger'
  icon?: ReactNode
  onConfirm: () => void
  onCancel: () => void
}

/** 앱 전체에서 사용하는 확인·안내 창 */
export function ConfirmDialog({ title, description, detail, confirmLabel = '확인', tone = 'brand', icon, onConfirm, onCancel }: Props) {
  const danger = tone === 'danger'
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  return createPortal((
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/65 p-5 backdrop-blur-sm" onMouseDown={onCancel}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-description" onMouseDown={(e) => e.stopPropagation()} className="w-full max-w-[340px] rounded-2xl border border-neutral-700 bg-neutral-800 p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,0.55)]">
        <div className="mb-4 flex items-center gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${danger ? 'bg-rose-500/10 text-rose-300' : 'bg-brand-500/10 text-brand-300'}`}>
            {icon ?? <AlertTriangle size={19} />}
          </span>
          <h2 id="confirm-dialog-title" className="text-base font-bold">{title}</h2>
        </div>
        <p id="confirm-dialog-description" className="whitespace-pre-line text-sm leading-6 text-neutral-200">{description}</p>
        {detail && <div className="mt-3 whitespace-pre-line rounded-xl border border-neutral-700/80 bg-neutral-900/50 px-3.5 py-3 text-sm leading-6 text-neutral-300">{detail}</div>}
        <div className="mt-5 flex gap-2">
          <button autoFocus onClick={onCancel} className="flex-1 rounded-xl bg-neutral-700 py-2.5 text-sm font-semibold text-neutral-200 transition hover:bg-neutral-600">취소</button>
          <button onClick={onConfirm} className={`flex-1 rounded-xl py-2.5 text-sm font-semibold text-white transition ${danger ? 'bg-rose-500 hover:bg-rose-600' : 'bg-brand-500 hover:bg-brand-600'}`}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  ), document.body)
}
