import { useEffect, useState } from 'react'
import { CalendarCheck2 } from 'lucide-react'
import { supabase } from '../lib/supabase'

const INVITE_KEY = 'ai-calendar-invite'

/** 주소의 ?invite=코드 를 저장해 두고 주소창에서는 지운다 (가입·메일 확인을 거쳐도 코드를 잃지 않게) */
function captureInvite(): string | null {
  const url = new URL(window.location.href)
  const code = url.searchParams.get('invite')
  if (code) {
    localStorage.setItem(INVITE_KEY, code)
    url.searchParams.delete('invite')
    window.history.replaceState(null, '', url.pathname + (url.search || '') + url.hash)
  }
  return localStorage.getItem(INVITE_KEY)
}

/** Supabase 모드 전용: 이메일·비밀번호 로그인(가입 시 메일 확인 필요) → 팀 생성/초대 참여 → teamId 전달 */
export function AuthGate({ children }: { children: (teamId: string, signOut: () => void) => React.ReactNode }) {
  const [ready, setReady] = useState(false)
  const [uid, setUid] = useState<string | null>(null)
  const [teamId, setTeamId] = useState<string | null>(null)
  const [checked, setChecked] = useState(false) // 팀 소속 조회가 끝났는지
  const [invite, setInvite] = useState<string | null>(captureInvite)
  const [joinError, setJoinError] = useState('')
  const sb = supabase!

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => {
      setUid(data.session?.user.id ?? null)
      setReady(true)
    })
    const { data } = sb.auth.onAuthStateChange((_e, s) => setUid(s?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [sb])

  useEffect(() => {
    if (!uid) {
      setTeamId(null)
      setChecked(false)
      return
    }
    let alive = true
    ;(async () => {
      const { data } = await sb.from('team_members').select('team_id').eq('user_id', uid).limit(1)
      if (!alive) return
      if (data?.[0]) {
        setTeamId(data[0].team_id)
        sb.rpc('sync_my_profile')
      } else if (invite) {
        // 초대 링크로 가입한 사람은 이메일 확인 후 로그인되는 즉시 팀에 참여
        const { data: tid, error } = await sb.rpc('join_team', { code: invite })
        if (!alive) return
        if (error) setJoinError('초대 코드가 올바르지 않거나 만료되었어요. 팀장에게 새 초대 링크를 요청하세요.')
        else setTeamId(tid as string)
        localStorage.removeItem(INVITE_KEY)
        setInvite(null)
      }
      setChecked(true)
    })()
    return () => {
      alive = false
    }
  }, [uid, sb, invite])

  if (!ready) return null
  if (!uid) return <Login invited={!!invite} />
  if (!checked) return null
  if (!teamId) return <TeamSetup onDone={setTeamId} error={joinError} />
  return <>{children(teamId, () => sb.auth.signOut())}</>
}

const card = 'mx-auto mt-24 w-[92%] max-w-sm rounded-3xl border border-line p-6 shadow-sm dark:border-slate-800'
const input = 'w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-brand-400 dark:border-slate-700'
const btn = 'w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50'

const KO_ERROR: Record<string, string> = {
  'Invalid login credentials': '이메일 또는 비밀번호가 맞지 않아요.',
  'Email not confirmed': '아직 이메일 확인이 안 됐어요. 가입할 때 받은 확인 메일의 링크를 눌러 주세요.',
  'Password should be at least 6 characters.': '비밀번호는 6자 이상이어야 해요.',
}

function Login({ invited }: { invited: boolean }) {
  const [signup, setSignup] = useState(invited)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  const go = async () => {
    const sb = supabase!
    setMsg('')
    setBusy(true)
    if (signup) {
      const invite = localStorage.getItem(INVITE_KEY)
      const { error, data } = await sb.auth.signUp({
        email: email.trim(),
        password: pw,
        options: {
          data: { full_name: name.trim() },
          // 확인 메일의 링크를 누르면 이 주소로 돌아옴 (초대 코드도 함께)
          emailRedirectTo: window.location.origin + (invite ? `/?invite=${encodeURIComponent(invite)}` : '/'),
        },
      })
      if (error) setMsg(KO_ERROR[error.message] ?? error.message)
      else if (data.user && data.user.identities?.length === 0) setMsg('이미 가입된 이메일이에요. 로그인해 주세요.')
      else if (!data.session) setSent(true)
    } else {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw })
      if (error) setMsg(KO_ERROR[error.message] ?? error.message)
    }
    setBusy(false)
  }

  const header = (
    <div className="mb-5 flex items-center gap-2">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-white">
        <CalendarCheck2 size={19} />
      </div>
      <h1 className="text-lg font-bold">팀 캘린더</h1>
    </div>
  )

  if (sent)
    return (
      <div className={card}>
        {header}
        <h2 className="text-base font-bold">확인 메일을 보냈어요</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-500">
          <b>{email}</b>로 보낸 메일을 열어 <b>확인 링크</b>를 눌러 주세요. 확인이 끝나야 로그인할 수 있어요. 메일이 안 보이면 스팸함도 확인해 주세요.
        </p>
        <button className="mt-4 w-full text-xs text-slate-400" onClick={() => (setSent(false), setSignup(false))}>
          확인했어요 → 로그인하기
        </button>
      </div>
    )

  const ready = email.trim() && pw && (!signup || name.trim())
  return (
    <div className={card}>
      {header}
      {invited && <p className="mb-3 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-600 dark:bg-brand-500/10">초대를 받으셨네요. 가입하고 이메일을 확인하면 팀에 참여해요.</p>}
      <div className="space-y-2.5">
        {signup && <input className={input} placeholder="이름 (팀원에게 보이는 이름)" value={name} onChange={(e) => setName(e.target.value)} />}
        <input className={input} type="email" autoComplete="email" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input
          className={input}
          type="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          placeholder={signup ? '비밀번호 (6자 이상)' : '비밀번호'}
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ready && go()}
        />
        <button className={btn} disabled={!ready || busy} onClick={go}>
          {signup ? '가입하기' : '로그인'}
        </button>
        {msg && <p className="text-xs text-rose-500">{msg}</p>}
        <button className="w-full text-xs text-slate-400" onClick={() => (setSignup(!signup), setMsg(''))}>
          {signup ? '이미 계정이 있어요' : '처음이에요 (회원가입)'}
        </button>
        {!invited && signup && <p className="text-center text-xs text-slate-400">팀원은 팀장에게 받은 초대 링크로 가입해 주세요.</p>}
      </div>
    </div>
  )
}

/** 팀이 아직 없을 때(첫 가입자)만 팀을 만들고 팀장이 되며, 그 외에는 초대 링크가 있어야 함 */
function TeamSetup({ onDone, error }: { onDone: (id: string) => void; error: string }) {
  const [first, setFirst] = useState<boolean | null>(null)
  const [team, setTeam] = useState('')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState(error)
  useEffect(() => {
    supabase!.rpc('team_exists').then(({ data }) => setFirst(data === false))
  }, [])
  const run = async (fn: 'create_team' | 'join_team') => {
    const args = fn === 'create_team' ? { team_name: team } : { code: code.trim() }
    const { data, error } = await supabase!.rpc(fn, args)
    if (error) setMsg(fn === 'join_team' ? '초대 코드가 올바르지 않아요.' : error.message)
    else onDone(data as string)
  }
  if (first === null) return null
  return (
    <div className={card}>
      <h1 className="mb-1 text-lg font-bold">{first ? '팀 만들기' : '초대가 필요해요'}</h1>
      <p className="mb-4 text-xs text-slate-400">
        {first ? '처음 가입한 분이 팀장이 되어 팀을 만듭니다. 만든 뒤 상단의 초대 버튼으로 팀원을 초대하세요.' : '팀장에게 받은 초대 링크를 열어 주세요. 링크가 없으면 초대 코드를 입력할 수도 있어요.'}
      </p>
      <div className="space-y-2.5">
        {first ? (
          <div className="flex gap-2">
            <input className={input} placeholder="팀 이름" value={team} onChange={(e) => setTeam(e.target.value)} />
            <button className="shrink-0 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={!team.trim()} onClick={() => run('create_team')}>생성</button>
          </div>
        ) : (
          <div className="flex gap-2">
            <input className={input} placeholder="초대 코드" value={code} onChange={(e) => setCode(e.target.value)} />
            <button className="shrink-0 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={!code.trim()} onClick={() => run('join_team')}>참여</button>
          </div>
        )}
        {msg && <p className="text-xs text-rose-500">{msg}</p>}
        <button className="w-full text-xs text-slate-400" onClick={() => supabase!.auth.signOut()}>로그아웃</button>
      </div>
    </div>
  )
}
