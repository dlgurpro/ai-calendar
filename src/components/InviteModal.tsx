import { useEffect, useState } from 'react'
import { Check, Copy, KeyRound, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Pending } from '../lib/store'

interface Props {
  pending: Pending[]
  owner: boolean
  onApprove: (id: string) => void
  onReject: (id: string) => void
  onClose: () => void
}

interface Member { user_id: string; display_name: string }

/** 헷갈리는 글자(0/O, 1/l/I)를 뺀 임시 비밀번호 8자리 */
const tempPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const buf = crypto.getRandomValues(new Uint32Array(8))
  return [...buf].map((n) => chars[n % chars.length]).join('')
}

const copyText = async (t: string) => navigator.clipboard.writeText(t)

/** 팀원 관리: 홈페이지 주소 복사, 가입 신청 승인·거절, 팀원 비밀번호 초기화(팀장만), 내 비밀번호 변경. Supabase 모드 전용 */
export function InviteModal({ pending, owner, onApprove, onReject, onClose }: Props) {
  const [copied, setCopied] = useState(false)
  const link = window.location.origin

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600">
        <div className="mb-1 flex items-start justify-between">
          <h2 className="text-base font-bold">팀원 관리</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">아래 주소를 팀원에게 보내세요. 팀원이 이메일·비밀번호로 가입하면 아래 신청 목록에 나타나고, 팀장이 승인해야 사용할 수 있어요.</p>
        <div className="mt-3 flex gap-2">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-neutral-600 dark:bg-neutral-700" />
          <button
            onClick={async () => {
              await copyText(link)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white hover:bg-brand-600"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? '복사됨' : '복사'}
          </button>
        </div>

        <h3 className="mb-2 mt-5 flex items-center gap-1.5 text-sm font-bold">
          가입 신청 <span className="rounded-full bg-slate-100 px-1.5 text-xs font-medium text-slate-500 dark:bg-neutral-700">{pending.length}</span>
        </h3>
        {!owner ? (
          <p className="text-xs text-slate-400">가입 신청은 팀장만 승인할 수 있어요.</p>
        ) : pending.length === 0 ? (
          <p className="text-xs text-slate-400">대기 중인 신청이 없어요.</p>
        ) : (
          <ul className="space-y-2">
            {pending.map((p) => (
              <li key={p.user_id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 dark:border-neutral-600">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                <button onClick={() => onReject(p.user_id)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-300">
                  거절
                </button>
                <button onClick={() => onApprove(p.user_id)} className="rounded-lg bg-brand-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-600">
                  승인
                </button>
              </li>
            ))}
          </ul>
        )}

        {owner && <ResetPasswords />}
        <ChangeMyPassword />
      </div>
    </div>
  )
}

/** 팀장 전용: 팀원을 골라 임시 비밀번호를 정해 줌 (메일을 쓰지 않는 비밀번호 분실 대응) */
function ResetPasswords() {
  const [members, setMembers] = useState<Member[]>([])
  const [target, setTarget] = useState<Member | null>(null)
  const [pw, setPw] = useState('')
  const [done, setDone] = useState<{ name: string; pw: string } | null>(null)
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const sb = supabase!
    sb.from('team_members')
      .select('user_id,display_name')
      .eq('status', 'approved')
      .eq('role', 'member')
      .order('display_name')
      .then(({ data }) => setMembers((data ?? []) as Member[]))
  }, [])

  const run = async () => {
    if (!target) return
    setMsg('')
    const { error } = await supabase!.rpc('reset_member_password', { member_user_id: target.user_id, new_password: pw })
    if (error) return setMsg(error.message.includes('too short') ? '비밀번호는 6자 이상이어야 해요.' : '비밀번호를 바꾸지 못했어요: ' + error.message)
    setDone({ name: target.display_name, pw })
    setTarget(null)
  }

  return (
    <>
      <h3 className="mb-2 mt-5 text-sm font-bold">팀원 비밀번호 초기화</h3>
      {done ? (
        <div className="rounded-xl bg-brand-50 p-3 text-xs dark:bg-brand-500/10">
          <p className="font-semibold text-brand-600">{done.name}님의 임시 비밀번호</p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="rounded-md bg-white px-2 py-1 text-sm font-bold tracking-wider dark:bg-neutral-700">{done.pw}</code>
            <button
              onClick={async () => {
                await copyText(done.pw)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
              className="flex items-center gap-1 rounded-md bg-brand-500 px-2 py-1 font-semibold text-white"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? '복사됨' : '복사'}
            </button>
          </div>
          <p className="mt-2 text-slate-500">이 창을 닫으면 다시 볼 수 없어요. 팀원에게 전달하고, 로그인한 뒤 “내 비밀번호 변경”에서 바꾸도록 안내하세요. 기존에 로그인된 기기는 모두 로그아웃돼요.</p>
          <button onClick={() => setDone(null)} className="mt-2 text-slate-400 underline">다른 팀원 초기화</button>
        </div>
      ) : target ? (
        <div className="space-y-2 rounded-xl border border-line p-3 dark:border-neutral-600">
          <p className="text-xs text-slate-500">
            <b>{target.display_name}</b>님의 비밀번호를 아래 임시 비밀번호로 바꿔요.
          </p>
          <div className="flex gap-2">
            <input value={pw} onChange={(e) => setPw(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm font-mono outline-none focus:border-brand-400 dark:border-neutral-600" />
            <button onClick={() => setPw(tempPassword())} className="shrink-0 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">
              다시 생성
            </button>
          </div>
          {msg && <p className="text-xs text-rose-500">{msg}</p>}
          <div className="flex gap-2">
            <button onClick={() => (setTarget(null), setMsg(''))} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">
              취소
            </button>
            <button onClick={run} disabled={pw.length < 6} className="flex-1 rounded-lg bg-brand-500 py-2 text-xs font-semibold text-white disabled:opacity-50">
              비밀번호 바꾸기
            </button>
          </div>
        </div>
      ) : members.length === 0 ? (
        <p className="text-xs text-slate-400">승인된 팀원이 아직 없어요.</p>
      ) : (
        <ul className="space-y-1.5">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-1.5 dark:border-neutral-600">
              <span className="min-w-0 flex-1 truncate text-sm">{m.display_name}</span>
              <button
                onClick={() => {
                  setTarget(m)
                  setPw(tempPassword())
                }}
                className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-300"
              >
                <KeyRound size={12} /> 초기화
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** 모든 팀원: 내 비밀번호 바꾸기 (로그인된 상태에서) */
function ChangeMyPassword() {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)

  const run = async () => {
    setMsg('')
    const { error } = await supabase!.auth.updateUser({ password: pw })
    if (error) setMsg(error.message.includes('at least') ? '비밀번호는 6자 이상이어야 해요.' : error.message)
    else {
      setOk(true)
      setPw('')
      setOpen(false)
    }
  }

  return (
    <div className="mt-5 border-t border-line pt-4 dark:border-neutral-600">
      {ok && <p className="mb-2 text-xs font-medium text-brand-600">비밀번호를 바꿨어요.</p>}
      {open ? (
        <div className="space-y-2">
          <input
            type="password"
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && pw.length >= 6 && run()}
            placeholder="새 비밀번호 (6자 이상)"
            className="w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600"
          />
          {msg && <p className="text-xs text-rose-500">{msg}</p>}
          <div className="flex gap-2">
            <button onClick={() => (setOpen(false), setPw(''), setMsg(''))} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">
              취소
            </button>
            <button onClick={run} disabled={pw.length < 6} className="flex-1 rounded-lg bg-brand-500 py-2 text-xs font-semibold text-white disabled:opacity-50">
              바꾸기
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => (setOpen(true), setOk(false))} className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline">
          내 비밀번호 변경
        </button>
      )}
    </div>
  )
}
