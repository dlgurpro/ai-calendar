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
      .then(({ data }) => {
        setTeamId(data?.[0]?.team_id ?? null)
        if (data?.[0]) sb.rpc('sync_my_profile') // 구글·카카오에서 바뀐 이름·사진 반영
      })
  }, [uid, sb])

  if (!ready) return null
  if (!uid) return <Login />
  if (!teamId) return <TeamSetup onDone={setTeamId} />
  return <>{children(teamId, () => sb.auth.signOut())}</>
}

const card = 'mx-auto mt-24 w-[92%] max-w-sm rounded-3xl border border-line p-6 shadow-sm dark:border-slate-800'
const input = 'w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-brand-400 dark:border-slate-700'

/** 가입·로그인은 Supabase 소셜 로그인(구글·카카오)만 사용 */
function Login() {
  const [msg, setMsg] = useState('')
  const go = async (provider: 'google' | 'kakao') => {
    const { error } = await supabase!.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin } })
    if (error) setMsg(error.message)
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
        <button className="w-full rounded-xl border border-slate-200 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" onClick={() => go('google')}>
          Google로 계속하기
        </button>
        <button className="w-full rounded-xl bg-[#FEE500] py-2.5 text-sm font-semibold text-[#191919] hover:brightness-95" onClick={() => go('kakao')}>
          카카오로 계속하기
        </button>
        {msg && <p className="text-xs text-rose-500">{msg}</p>}
        <p className="pt-1 text-center text-xs text-slate-400">팀장이 먼저 가입한 뒤, 팀원은 초대 코드로 참여합니다.</p>
      </div>
    </div>
  )
}

/** 첫 가입자(팀이 아직 없을 때)는 팀을 만들고 팀장이 되고, 그 외에는 초대 코드로만 참여 */
function TeamSetup({ onDone }: { onDone: (id: string) => void }) {
  const [first, setFirst] = useState<boolean | null>(null)
  const [team, setTeam] = useState('')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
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
      <h1 className="mb-1 text-lg font-bold">{first ? '팀 만들기' : '초대 코드 입력'}</h1>
      <p className="mb-4 text-xs text-slate-400">{first ? '처음 가입한 분이 팀장이 되어 팀을 만듭니다.' : '팀장에게 받은 초대 코드로 참여하세요.'}</p>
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
      </div>
    </div>
  )
}
