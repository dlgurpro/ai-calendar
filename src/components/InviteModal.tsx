import { useEffect, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

/** 팀원 초대 링크 보기·복사 (팀장은 링크를 새로 만들 수도 있음). Supabase 모드 전용 */
export function InviteModal({ teamId, onClose }: { teamId: string; onClose: () => void }) {
  const [code, setCode] = useState('')
  const [owner, setOwner] = useState(false)
  const [copied, setCopied] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    const sb = supabase!
    sb.from('teams').select('invite_code').eq('id', teamId).single().then(({ data }) => setCode(data?.invite_code ?? ''))
    sb.auth.getUser().then(({ data }) => {
      const uid = data.user?.id
      if (!uid) return
      sb.from('team_members').select('role').eq('team_id', teamId).eq('user_id', uid).single().then(({ data: m }) => setOwner(m?.role === 'owner'))
    })
  }, [teamId])

  const link = code ? `${window.location.origin}/?invite=${code}` : ''
  const copy = async () => {
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const reset = async () => {
    if (!confirm('새 초대 링크를 만들면 이전에 보낸 링크는 쓸 수 없어요. 계속할까요?')) return
    const { data, error } = await supabase!.rpc('reset_invite_code')
    if (error) setMsg(error.message)
    else setCode(data as string)
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900">
        <div className="mb-1 flex items-start justify-between">
          <h2 className="text-base font-bold">팀원 초대</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">이 링크를 팀원에게 보내세요. 팀원이 링크에서 이메일·비밀번호로 가입하고, 받은 확인 메일의 링크를 누르면 바로 팀에 참여해요.</p>
        <div className="mt-4 flex gap-2">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800" />
          <button onClick={copy} disabled={!link} className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50">
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? '복사됨' : '복사'}
          </button>
        </div>
        {owner && (
          <button onClick={reset} className="mt-3 text-xs text-slate-400 underline-offset-2 hover:underline">
            새 초대 링크 만들기 (이전 링크 무효화)
          </button>
        )}
        {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
      </div>
    </div>
  )
}
