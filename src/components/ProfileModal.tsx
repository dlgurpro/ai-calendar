import { useEffect, useState, useRef } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { TotpSettings } from './TotpSettings'
import { AvatarPicker } from './AvatarEditor'
import { ConfirmDialog } from './ConfirmDialog'

const KO: Record<string, string> = {
  'name already used': '같은 이름의 팀원이 이미 있어요. 다른 이름을 써 주세요.',
  'name is empty': '이름을 입력하세요.',
  'the owner must transfer ownership first': '팀장은 먼저 다른 팀원에게 팀장을 넘겨야 팀을 옮길 수 있어요. (초대·가입 관리 창에서 팀장 넘기기)',
  'already in this team': '지금 속한 팀이에요. 다른 팀의 코드를 넣어 주세요.',
  'title too long': '직급은 20자까지 쓸 수 있어요.',
  'too many attempts': '코드를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요.',
}

/** 내 정보 수정: 팀 이름 확인 + 이름 바꾸기 + 비밀번호 바꾸기 (Supabase 모드 전용) */
export function ProfileModal({ teamId, teamName, onSaved, onClose }: { teamId?: string | null; teamName?: string | null; onSaved?: () => void; onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [orig, setOrig] = useState('')
  const [name, setName] = useState('')
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  /** 직급(선택, 자유 입력) */
  const [title, setTitle] = useState('')
  const [origTitle, setOrigTitle] = useState('')
  const [titleMsg, setTitleMsg] = useState('')
  const [titleOk, setTitleOk] = useState(false)
  const [avatar, setAvatar] = useState<string | null>(null)

  useEffect(() => {
    const sb = supabase!
    sb.auth.getUser().then(async ({ data }) => {
      const u = data.user
      if (!u) return
      setEmail(u.email ?? '')
      const { data: row } = await sb.from('team_members').select('display_name,job_title,avatar_url').eq('user_id', u.id).neq('status', 'left').limit(1).single()
      const n = row?.display_name ?? ''
      setOrig(n)
      setName(n)
      setTitle(row?.job_title ?? '')
      setAvatar((row?.avatar_url as string | null | undefined) ?? null)
      setOrigTitle(row?.job_title ?? '')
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
    onSaved?.()
  }

  const saveTitle = async () => {
    const t = title.trim()
    if (t === origTitle) return
    setBusy(true)
    setTitleMsg('')
    setTitleOk(false)
    const { error } = await supabase!.rpc('set_my_job_title', { new_title: t })
    setBusy(false)
    if (error) return setTitleMsg(KO[error.message] ?? '직급을 저장하지 못했어요: ' + error.message)
    setTitle(t)
    setOrigTitle(t)
    setTitleOk(true)
    onSaved?.()
  }

  const field = 'w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600'
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 dark:bg-black/70" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-sm no-scrollbar overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-neutral-900 dark:ring-1 dark:ring-neutral-600"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold">내 정보</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>

        <AvatarPicker
          name={name || orig}
          current={avatar}
          onChanged={(u) => {
            setAvatar(u)
            onSaved?.()
          }}
        />

        <label className="mb-1 block text-xs font-semibold text-slate-500">이메일</label>
        <p className="mb-3 truncate rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500 dark:bg-neutral-800">{email || '…'}</p>

        <label className="mb-1 block text-xs font-semibold text-slate-500">팀</label>
        <p className="mb-3 truncate rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500 dark:bg-neutral-800">{teamName || '…'}</p>

        <label className="mb-1 block text-xs font-semibold text-slate-500">이름 (팀원에게 보이는 이름)</label>
        <input value={name} onChange={(e) => (setName(e.target.value), setOk(false))} onKeyDown={(e) => e.key === 'Enter' && !e.repeat && !busy && save()} maxLength={20} className={field} />
        {msg && <p className="mt-1.5 text-xs text-rose-500">{msg}</p>}
        {ok && <p className="mt-1.5 text-xs font-medium text-brand-600">이름을 바꿨어요. 지정된 일정의 담당자 이름도 함께 바뀌었어요.</p>}
        <button onClick={save} disabled={busy || !name.trim() || name.trim() === orig} className="mt-2 w-full rounded-lg bg-brand-500 py-2 text-sm font-semibold text-white disabled:opacity-50">
          이름 저장
        </button>

        <label className="mb-1 mt-4 block text-xs font-semibold text-slate-500">직급 (선택, 팀원에게 보여요)</label>
        <input value={title} onChange={(e) => (setTitle(e.target.value), setTitleOk(false))} onKeyDown={(e) => e.key === 'Enter' && !e.repeat && !busy && saveTitle()} maxLength={20} placeholder="예) 과장, 사회복지사" className={field} />
        {titleMsg && <p className="mt-1.5 text-xs text-rose-500">{titleMsg}</p>}
        {titleOk && <p className="mt-1.5 text-xs font-medium text-brand-600">{origTitle ? '직급을 저장했어요.' : '직급을 지웠어요.'}</p>}
        <button onClick={saveTitle} disabled={busy || title.trim() === origTitle} className="mt-2 w-full rounded-lg bg-brand-500 py-2 text-sm font-semibold text-white disabled:opacity-50">
          직급 저장
        </button>

        <TotpSettings />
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
  const [pwConfirm, setPwConfirm] = useState('')
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)

  const running = useRef(false)
  const run = async () => {
    if (running.current) return
    setMsg('')
    if (pw !== pwConfirm) return setMsg('새 비밀번호가 서로 일치하지 않아요.')
    running.current = true
    const { error } = await supabase!.auth.updateUser({ password: pw })
    running.current = false
    if (error) setMsg(error.message.includes('at least') ? '비밀번호는 6자 이상이어야 해요.' : error.message)
    else {
      setOk(true)
      setPw('')
      setPwConfirm('')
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
            placeholder="새 비밀번호 (6자 이상)"
            className="w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600"
          />
          <input
            type="password"
            autoComplete="new-password"
            value={pwConfirm}
            onChange={(e) => setPwConfirm(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && pw.length >= 6 && pwConfirm && run()}
            placeholder="새 비밀번호 확인"
            className="w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600"
          />
          {msg && <p className="text-xs text-rose-500">{msg}</p>}
          <div className="flex gap-2">
            <button onClick={() => (setOpen(false), setPw(''), setPwConfirm(''), setMsg(''))} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">
              취소
            </button>
            <button onClick={run} disabled={pw.length < 6 || !pwConfirm} className="flex-1 rounded-lg bg-brand-500 py-2 text-xs font-semibold text-white disabled:opacity-50">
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

/** 다른 팀으로 옮기기: 옮길 팀의 가입 코드를 넣으면 지금 팀을 떠나는 것과 그 팀에 가입 신청하는 것이 한 번에 처리된다(실패하면 원래 팀에 그대로 남음).
 *  떠나도 이 팀 일정에 지정된 내 담당은 그대로 남는다(그 팀 팀장이 바꿀 수 있음). 옮긴 팀에서는 팀장이 승인해야 쓸 수 있다 */
function SwitchTeam({ currentTeamId: _currentTeamId }: { currentTeamId: string | null }) {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  /** 이 팀에서 내가 맡은 완료되지 않은 일정 수와, 넘겨받을 수 있는 다른 팀원 */
  const [open2, setOpen2] = useState(0)
  const [others, setOthers] = useState<{ user_id: string; display_name: string }[]>([])
  const [to, setTo] = useState('')
  const [confirmMove, setConfirmMove] = useState(false)
  const [countFailed, setCountFailed] = useState(false)

  useEffect(() => {
    if (!open) return
    const sb = supabase!
    sb.auth.getUser().then(async ({ data }) => {
      const me = data.user?.id
      if (!me) return
      const { count, error } = await sb.from('schedules').select('id', { count: 'exact', head: true }).contains('assignee_ids', [me]).neq('status', 'done')
      setCountFailed(!!error)
      if (error) setMsg('맡은 일정을 확인하지 못했어요. 닫았다가 다시 열어 주세요.')
      setOpen2(count ?? 0)
      const { data: m } = await sb.from('team_members').select('user_id,display_name').eq('status', 'approved').neq('user_id', me).order('display_name')
      setOthers((m ?? []) as { user_id: string; display_name: string }[])
    })
  }, [open])

  const move = async () => {
    setConfirmMove(false)
    setBusy(true)
    setMsg('')
    const { data, error } = await supabase!.rpc('switch_team', to ? { join_code: code, handover_to: to } : { join_code: code })
    if (error) {
      setBusy(false)
      return setMsg(KO[error.message] ?? error.message)
    }
    if (data === 'invalid') {
      setBusy(false)
      return setMsg('가입 코드가 맞지 않아요.')
    }
    location.reload() // 새 팀의 승인 대기(또는 빈 팀이면 바로 팀장) 화면으로 넘어간다
  }

  return (
    <div className="mt-4 border-t border-line pt-4 dark:border-neutral-600">
      {!open ? (
        <button onClick={() => setOpen(true)} className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline">
          다른 팀으로 옮기기
        </button>
      ) : (
        <div>
          <p className="mb-2 text-xs font-semibold text-slate-500">옮길 팀의 가입 코드</p>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && code.trim() && !busy && !countFailed && setConfirmMove(true)}
              placeholder="예) 3F2A-9C41D7"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm uppercase outline-none focus:border-brand-500 dark:border-neutral-600"
            />
            <button onClick={() => setConfirmMove(true)} disabled={!code.trim() || busy || countFailed} className="shrink-0 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white disabled:opacity-50">
              옮기기
            </button>
          </div>
          {open2 > 0 && others.length > 0 && (
            <label className="mt-2 block text-xs text-slate-600 dark:text-neutral-300">
              완료되지 않은 내 담당 일정 <b>{open2}건</b>을 넘길 사람
              <select value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-neutral-600 dark:bg-neutral-800">
                <option value="">넘기지 않음 (담당자 그대로)</option>
                {others.map((x) => (
                  <option key={x.user_id} value={x.user_id}>
                    {x.display_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
          <button onClick={() => (setOpen(false), setMsg(''))} className="mt-2 text-xs text-slate-400 underline-offset-2 hover:underline">
            닫기
          </button>
        </div>
      )}
      {confirmMove && <ConfirmDialog
        title="다른 팀으로 옮길까요?"
        description="지금 팀을 떠나 새 팀에 가입 신청합니다. 현재 팀의 일정은 더 이상 볼 수 없고, 새 팀에서는 팀장 승인이 필요해요."
        detail={`완료되지 않은 내 담당 일정 ${open2}건${to ? '은 선택한 팀원에게 넘어갑니다.' : '은 담당자가 그대로 유지됩니다.'}`}
        confirmLabel="팀 옮기기"
        onCancel={() => setConfirmMove(false)}
        onConfirm={() => void move()}
      />}
    </div>
  )
}
