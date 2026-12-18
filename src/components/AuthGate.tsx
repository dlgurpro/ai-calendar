import { useEffect, useState } from 'react'
import { CalendarCheck2 } from 'lucide-react'
import { supabase } from '../lib/supabase'

/** Supabase 모드 전용: 로그인 → 팀 생성/참여 → teamId 전달 */
export function AuthGate({ children }: { children: (teamId: string, signOut: () => void) => React.ReactNode }) {
  const [ready, setReady] = useState(false)
  const [uid, setUid] = useState<string | null>(null)
  const [teamId, setTeamId] = useState<string | null>(null)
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
    if (!uid) return setTeamId(null)
    sb.from('team_members')
      .select('team_id')
      .eq('user_id', uid)
      .limit(1)
      .then(({ data }) => setTeamId(data?.[0]?.team_id ?? null))
  }, [uid, sb])

  if (!ready) return null
  if (!uid) return <Login />
  if (!teamId) return <TeamSetup onDone={setTeamId} />
  return <>{children(teamId, () => sb.auth.signOut())}</>
}

const card = 'mx-auto mt-24 w-[92%] max-w-sm rounded-3xl border border-line p-6 shadow-sm dark:border-slate-800'
const input = 'w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-brand-400 dark:border-slate-700'
const btn = 'w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50'

function Login() {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [signup, setSignup] = useState(false)
  const [msg, setMsg] = useState('')
  const go = async () => {
    const sb = supabase!
    const { error, data } = signup ? await sb.auth.signUp({ email, password: pw }) : await sb.auth.signInWithPassword({ email, password: pw })
    if (error) setMsg(error.message)
    else if (signup && !data.session) setMsg('확인 메일을 보냈어요. 인증 후 로그인해 주세요.')
  }
  return (
    <div className={card}>
      <div className="mb-5 flex items-center gap-2">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-white">
          <CalendarCheck2 size={19} />
        </div>
        <h1 className="text-lg font-bold">팀 캘린더</h1>
      </div>
      <div className="space-y-2.5">
        <input className={input} type="email" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={input} type="password" placeholder="비밀번호" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
        <button className={btn} onClick={go}>{signup ? '가입하기' : '로그인'}</button>
        {msg && <p className="text-xs text-rose-500">{msg}</p>}
        <button className="w-full text-xs text-slate-400" onClick={() => setSignup(!signup)}>
          {signup ? '이미 계정이 있어요' : '처음이에요 (회원가입)'}
        </button>
      </div>
    </div>
  )
}

function TeamSetup({ onDone }: { onDone: (id: string) => void }) {
  const [name, setName] = useState('')
  const [team, setTeam] = useState('')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const run = async (fn: 'create_team' | 'join_team') => {
    const args = fn === 'create_team' ? { team_name: team, member_name: name } : { code, member_name: name }
    const { data, error } = await supabase!.rpc(fn, args)
    if (error) setMsg(error.message)
    else onDone(data as string)
  }
  return (
    <div className={card}>
      <h1 className="mb-4 text-lg font-bold">팀 설정</h1>
      <div className="space-y-2.5">
        <input className={input} placeholder="내 표시 이름" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex gap-2">
          <input className={input} placeholder="새 팀 이름" value={team} onChange={(e) => setTeam(e.target.value)} />
          <button className="shrink-0 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={!name || !team} onClick={() => run('create_team')}>생성</button>
        </div>
        <div className="flex gap-2">
          <input className={input} placeholder="초대 코드" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="shrink-0 rounded-xl bg-slate-800 px-4 text-sm font-semibold text-white disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900" disabled={!name || !code} onClick={() => run('join_team')}>참여</button>
        </div>
        {msg && <p className="text-xs text-rose-500">{msg}</p>}
      </div>
    </div>
  )
}
