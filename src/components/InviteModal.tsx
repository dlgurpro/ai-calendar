import { useState } from 'react'
import { Check, Copy, X } from 'lucide-react'
import type { Pending } from '../lib/store'

interface Props {
  pending: Pending[]
  owner: boolean
  onApprove: (id: string) => void
  onReject: (id: string) => void
  onClose: () => void
}

/** 팀원 초대(홈페이지 주소 복사)와 가입 신청 승인·거절. 승인은 팀장만 볼 수 있음. Supabase 모드 전용 */
export function InviteModal({ pending, owner, onApprove, onReject, onClose }: Props) {
  const [copied, setCopied] = useState(false)
  const link = window.location.origin
  const copy = async () => {
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 dark:bg-black/70 p-4 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-600">
        <div className="mb-1 flex items-start justify-between">
          <h2 className="text-base font-bold">팀원 초대·승인</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">아래 주소를 팀원에게 보내세요. 팀원이 이메일·비밀번호로 가입하면 아래 신청 목록에 나타나고, 팀장이 승인해야 사용할 수 있어요.</p>
        <div className="mt-3 flex gap-2">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          <button onClick={copy} className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white hover:bg-brand-600">
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? '복사됨' : '복사'}
          </button>
        </div>

        <h3 className="mb-2 mt-5 flex items-center gap-1.5 text-sm font-bold">
          가입 신청 <span className="rounded-full bg-slate-100 px-1.5 text-xs font-medium text-slate-500 dark:bg-slate-800">{pending.length}</span>
        </h3>
        {!owner ? (
          <p className="text-xs text-slate-400">가입 신청은 팀장만 승인할 수 있어요.</p>
        ) : pending.length === 0 ? (
          <p className="text-xs text-slate-400">대기 중인 신청이 없어요.</p>
        ) : (
          <ul className="space-y-2">
            {pending.map((p) => (
              <li key={p.user_id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 dark:border-slate-700">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                <button onClick={() => onReject(p.user_id)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300">
                  거절
                </button>
                <button onClick={() => onApprove(p.user_id)} className="rounded-lg bg-brand-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-600">
                  승인
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
