import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'

const KO: Record<string, string> = {
  'name already used': '같은 이름의 팀원이 이미 있어요. 다른 이름을 써 주세요.',
  'name is empty': '이름을 입력하세요.',
  'the owner must transfer ownership first': '팀장은 먼저 다른 팀원에게 팀장을 넘겨야 팀을 옮길 수 있어요. (초대·가입 관리 창에서 팀장 넘기기)',
  'already in this team': '지금 속한 팀이에요. 다른 팀을 골라 주세요.',
}

/** 내 정보 수정: 팀 이름 확인 + 이름 바꾸기 + 비밀번호 바꾸기 (Supabase 모드 전용) */
export function ProfileModal({ teamId, teamName, onClose }: { teamId?: string | null; teamName?: string | null; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [orig, setOrig] = useState('')
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const sb = supabase!
    sb.auth.getUser().then(async ({ data }) => {
      const u = data.user
      if (!u) return
      setEmail(u.email ?? '')
      const { data: row } = await sb.from('team_members').select('display_name').eq('user_id', u.id).neq('status', 'left').limit(1).single()
      const n = row?.display_name ?? ''
      setOrig(n)
      setName(n)
    })
  }, [])

  const save = async () => {
    const nm = name.trim()
    if (!nm || nm === orig) return
    setBusy(true)
    setMsg('')
    setOk(false)
    // 계정 정보를 먼저 바꿔야 로그인 때의 동기화가 예전 이름으로 되돌리지 않는다
    const a = await supabase!.auth.updateUser({ data: { full_name: nm } })
    if (a.error) {
      setBusy(false)
      return setMsg(a.error.message)
    }
    const { error } = await supabase!.rpc('rename_me', { new_name: nm })
    setBusy(false)
    if (error) {
      // 이름 중복 등으로 실패하면 계정 정보도 원래대로 돌려 둔다
      await supabase!.auth.updateUser({ data: { full_name: orig } })
      return setMsg(KO[error.message] ?? '이름을 바꾸지 못했어요: ' + error.message)
    }
    setOrig(nm)
    setOk(true)
  }

  const field = 'w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600'
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 dark:bg-black/70" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-neutral-900 dark:ring-1 dark:ring-neutral-600"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">내 정보</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>

        <label className="mb-1 block text-xs font-semibold text-slate-500">이메일</label>
        <p className="mb-3 truncate rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500 dark:bg-neutral-800">{email || '…'}</p>

        <label className="mb-1 block text-xs font-semibold text-slate-500">팀</label>
        <p className="mb-3 truncate rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500 dark:bg-neutral-800">{teamName || '…'}</p>

        <label className="mb-1 block text-xs font-semibold text-slate-500">이름 (팀원에게 보이는 이름)</label>
        <input value={name} onChange={(e) => (setName(e.target.value), setOk(false))} onKeyDown={(e) => e.key === 'Enter' && save()} maxLength={20} className={field} />
        {msg && <p className="mt-1.5 text-xs text-rose-500">{msg}</p>}
        {ok && <p className="mt-1.5 text-xs font-medium text-brand-600">이름을 바꿨어요. 지정된 일정의 담당자 이름도 함께 바뀌었어요.</p>}
        <button onClick={save} disabled={busy || !name.trim() || name.trim() === orig} className="mt-2 w-full rounded-lg bg-brand-500 py-2 text-sm font-semibold text-white disabled:opacity-50">
          이름 저장
        </button>

        <ChangePassword />
        <SwitchTeam currentTeamId={teamId ?? null} />
      </div>
    </div>
  )
}

/** 모든 팀원: 내 비밀번호 바꾸기 (로그인된 상태에서) */
export function ChangePassword() {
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

interface TeamRow { id: string; code: string; name: string; member_count: number }

/** 다른 팀으로 옮기기: 옮길 팀을 먼저 고르면 지금 팀을 떠나는 것과 가입 신청이 한 번에 처리된다(실패하면 원래 팀에 그대로 남음).
 *  떠나도 이 팀 일정에 지정된 내 담당은 그대로 남는다(그 팀 팀장이 바꿀 수 있음). 옮긴 팀에서는 팀장이 승인해야 쓸 수 있다 */
function SwitchTeam({ currentTeamId }: { currentTeamId: string | null }) {
  const [open, setOpen] = useState(false)
  const [teams, setTeams] = useState<TeamRow[] | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const show = async () => {
    setOpen(true)
    setMsg('')
    const { data, error } = await supabase!.rpc('list_teams')
    if (error) setMsg('팀 목록을 불러오지 못했어요: ' + error.message)
    setTeams(((data ?? []) as TeamRow[]).filter((t) => t.id !== currentTeamId))
  }
  const move = async (t: TeamRow) => {
    if (!confirm(`‘${t.name}’ 팀으로 옮길까요?\n\n지금 팀을 떠나 그 팀에 가입 신청해요. 지금 팀에 지정된 내 담당 일정은 그대로 남고(팀장이 바꿀 수 있어요), 이 팀의 일정은 더 이상 볼 수 없어요. 새 팀에서는 팀장이 승인해야 쓸 수 있어요.`)) return
    setBusy(true)
    setMsg('')
    const { error } = await supabase!.rpc('switch_team', { target_team: t.id })
    if (error) {
      setBusy(false)
      return setMsg(KO[error.message] ?? error.message)
    }
    location.reload() // 새 팀의 승인 대기(또는 빈 팀이면 바로 팀장) 화면으로 넘어간다
  }

  return (
    <div className="mt-4 border-t border-line pt-4 dark:border-neutral-600">
      {!open ? (
        <button onClick={show} className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline">
          다른 팀으로 옮기기
        </button>
      ) : (
        <div>
          <p className="mb-2 text-xs font-semibold text-slate-500">옮길 팀을 고르세요</p>
          <ul className="max-h-44 space-y-1.5 overflow-y-auto">
            {teams === null && <li className="py-2 text-center text-xs text-slate-400">불러오는 중…</li>}
            {teams?.length === 0 && <li className="py-2 text-center text-xs text-slate-400">옮길 수 있는 다른 팀이 아직 없어요.</li>}
            {teams?.map((t) => (
              <li key={t.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-neutral-600">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{t.name}</p>
                  <p className="text-[11px] text-slate-400">코드 {t.code} · 팀원 {t.member_count}명</p>
                </div>
                <button onClick={() => move(t)} disabled={busy} className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                  옮기기
                </button>
              </li>
            ))}
          </ul>
          {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
          <button onClick={() => (setOpen(false), setMsg(''))} className="mt-2 text-xs text-slate-400 underline-offset-2 hover:underline">
            닫기
          </button>
        </div>
      )}
    </div>
  )
}
