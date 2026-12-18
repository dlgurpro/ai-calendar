import { useCallback, useEffect, useState } from 'react'
import { CalendarCheck2 } from 'lucide-react'
import { supabase } from '../lib/supabase'

/** Supabase 모드 전용: 이메일·비밀번호 로그인 → (첫 가입자) 팀 만들기 / (그 외) 가입 신청 후 팀장 승인 대기 → teamId 전달 */
export function AuthGate({ children }: { children: (teamId: string, signOut: () => void, guest: boolean) => React.ReactNode }) {
  /** '둘러보기'로 들어온 비로그인 방문자의 팀 id. 값이 있으면 읽기 전용으로 팀 화면을 보여준다 */
  const [guestTeam, setGuestTeam] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [uid, setUid] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'approved' | 'pending' | 'create'>('loading')
  const [teamId, setTeamId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const sb = supabase!

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => {
      setUid(data.session?.user.id ?? null)
      setReady(true)
    })
    const { data } = sb.auth.onAuthStateChange((_e, s) => setUid(s?.user.id ?? null))
    return () => data.subscription.unsubscribe()
  }, [sb])

  /** 내 팀 소속 상태를 확인: 승인됨 / 승인 대기 / 아직 없음(첫 가입자면 팀 만들기, 아니면 가입 신청) */
  const check = useCallback(async () => {
    if (!uid) return
    const { data, error: err } = await sb.from('team_members').select('team_id,status').eq('user_id', uid).limit(1)
    if (err) return setError(err.message)
    const row = data?.[0]
    if (row?.status === 'approved') {
      setTeamId(row.team_id)
      setState('approved')
      sb.rpc('sync_my_profile')
    } else if (row) {
      setState('pending')
    } else {
      const { data: exists } = await sb.rpc('team_exists')
      if (exists === false) return setState('create')
      const { error: reqErr } = await sb.rpc('request_join')
      if (reqErr) return setError(reqErr.message)
      setState('pending')
    }
  }, [uid, sb])

  useEffect(() => {
    if (!uid) {
      setState('loading')
      setTeamId(null)
      return
    }
    check()
  }, [uid, check])

  // 승인 대기 중에는 몇 초마다 승인되었는지 확인
  useEffect(() => {
    if (state !== 'pending') return
    const t = setInterval(check, 5000)
    return () => clearInterval(t)
  }, [state, check])

  /** 둘러보기: 공개로 열어 둔 팀이 있으면 그 팀 id 를 받아 읽기 전용으로 들어간다. 없으면 안내 문구를 돌려준다 */
  const browse = async (): Promise<string> => {
    const { data, error: err } = await sb.rpc('public_team_id')
    if (err) return err.message
    if (!data) return '아직 둘러볼 수 있도록 공개된 팀이 없어요.'
    setGuestTeam(data as string)
    return ''
  }

  if (!ready) return null
  if (!uid && guestTeam) return <>{children(guestTeam, () => setGuestTeam(null), true)}</>
  if (!uid) return <Login onBrowse={browse} />
  if (error) return <Notice title="문제가 생겼어요" body={error} />
  if (state === 'loading') return null
  if (state === 'create') return <TeamSetup onDone={(id) => (setTeamId(id), setState('approved'))} />
  if (state === 'pending')
    return <Notice title="승인을 기다리는 중이에요" body="가입 신청이 팀장에게 전달됐어요. 팀장이 승인하면 이 화면이 자동으로 넘어가요." action={['새로고침', check]} />
  return <>{children(teamId!, () => sb.auth.signOut(), false)}</>
}

/** 구글·카카오 로그인 버튼 표시 여부 (아직 준비 중이라 숨김) */
const SHOW_SOCIAL = false

const card = 'mx-auto mt-24 w-[92%] max-w-sm rounded-3xl border border-line p-6 shadow-sm dark:border-neutral-700'
const input = 'w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-brand-400 dark:border-neutral-600'
const btn = 'w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50'

const KO_ERROR: Record<string, string> = {
  'Invalid login credentials': '이메일 또는 비밀번호가 맞지 않아요.',
  'Password should be at least 6 characters.': '비밀번호는 6자 이상이어야 해요.',
}

function Login({ onBrowse }: { onBrowse: () => Promise<string> }) {
  const [signup, setSignup] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const go = async () => {
    const sb = supabase!
    setMsg('')
    setBusy(true)
    if (signup) {
      const { error, data } = await sb.auth.signUp({ email: email.trim(), password: pw, options: { data: { full_name: name.trim() } } })
      if (error) setMsg(KO_ERROR[error.message] ?? error.message)
      else if (data.user && data.user.identities?.length === 0) setMsg('이미 가입된 이메일이에요. 로그인해 주세요.')
      else if (!data.session) setMsg('가입은 됐지만 이메일 확인이 필요한 설정이에요. 팀장에게 문의해 주세요.')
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
      <h1 className="text-lg font-bold">팀 달력</h1>
    </div>
  )

  const ready = email.trim() && pw && (!signup || name.trim())
  return (
    <div className={card}>
      {header}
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
        <button
          className="w-full rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setMsg(await onBrowse())
            setBusy(false)
          }}
        >
          로그인 없이 둘러보기 (보기만 가능)
        </button>
        <button className="w-full text-xs text-slate-400" onClick={() => (setSignup(!signup), setMsg(''))}>
          {signup ? '이미 계정이 있어요' : '처음이에요 (회원가입)'}
        </button>
        {signup && <p className="text-center text-xs text-slate-400">가입 후 팀장이 승인하면 사용할 수 있어요. (맨 처음 가입한 사람은 팀장이 돼요)</p>}

        {/* 소셜 로그인은 추후 제공: SHOW_SOCIAL 을 true 로 바꾸면 다시 보임 (지금은 숨김) */}
        {SHOW_SOCIAL && <>
        <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-300 dark:text-neutral-600">
          <span className="h-px flex-1 bg-slate-200 dark:bg-neutral-700" />
          또는
          <span className="h-px flex-1 bg-slate-200 dark:bg-neutral-700" />
        </div>
        <button disabled title="준비 중이에요" className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-400 opacity-60 dark:border-neutral-600">
          Google로 계속하기 <span className="text-[11px] font-normal">준비 중</span>
        </button>
        <button disabled title="준비 중이에요" className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-[#FEE500] py-2.5 text-sm font-semibold text-[#191919] opacity-40">
          카카오로 계속하기 <span className="text-[11px] font-normal">준비 중</span>
        </button>
        </>}
      </div>
    </div>
  )
}

/** 맨 처음 가입한 사람: 팀을 만들고 팀장이 됨 */
function TeamSetup({ onDone }: { onDone: (id: string) => void }) {
  const [team, setTeam] = useState('')
  const [msg, setMsg] = useState('')
  const run = async () => {
    const { data, error } = await supabase!.rpc('create_team', { team_name: team })
    if (error) setMsg(error.message)
    else onDone(data as string)
  }
  return (
    <div className={card}>
      <h1 className="mb-1 text-lg font-bold">팀 만들기</h1>
      <p className="mb-4 text-xs text-slate-400">처음 가입한 분이 팀장이 되어 팀을 만듭니다. 이후 가입하는 팀원은 팀장이 승인해야 사용할 수 있어요.</p>
      <div className="flex gap-2">
        <input className={input} placeholder="팀 이름" value={team} onChange={(e) => setTeam(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && team.trim() && run()} />
        <button className="shrink-0 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={!team.trim()} onClick={run}>생성</button>
      </div>
      {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
    </div>
  )
}

function Notice({ title, body, action }: { title: string; body: string; action?: [string, () => void] }) {
  return (
    <div className={card}>
      <h1 className="mb-2 text-lg font-bold">{title}</h1>
      <p className="text-sm leading-relaxed text-slate-500">{body}</p>
      <div className="mt-4 flex gap-2">
        {action && (
          <button className="flex-1 rounded-xl bg-slate-100 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-800 dark:text-neutral-300" onClick={action[1]}>
            {action[0]}
          </button>
        )}
        <button className="flex-1 rounded-xl py-2.5 text-sm text-slate-400 hover:bg-slate-50 dark:hover:bg-neutral-800" onClick={() => supabase!.auth.signOut()}>
          로그아웃
        </button>
      </div>
    </div>
  )
}
