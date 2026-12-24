import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarCheck2, Eye, EyeOff } from 'lucide-react'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'
import { supabase } from '../lib/supabase'
import { APP_VERSION, COPYRIGHT } from '../lib/appInfo'
import { OperatorPanel } from './OperatorPanel'

/** Supabase 모드 전용: 이메일·비밀번호 로그인 → (첫 가입자) 팀 만들기 / (그 외) 가입 신청 후 팀장 승인 대기 → teamId 전달 */
export function AuthGate({ children }: { children: (teamId: string, signOut: () => void, guest: boolean) => React.ReactNode }) {
  const [guestTeam, setGuestTeamState] = useState<string | null>(() => {
    try { return sessionStorage.getItem('browse-team') } catch { return null }
  })
  const setGuestTeam = (id: string | null) => {
    setGuestTeamState(id)
    try {
      if (id) sessionStorage.setItem('browse-team', id)
      else sessionStorage.removeItem('browse-team')
    } catch { /* 스토리지를 쓸 수 없어도 둘러보기를 제공한다. */ }
  }
  const [ready, setReady] = useState(false)
  const [uid, setUid] = useState<string | null>(null)
  const [mfaState, setMfaState] = useState<'checking' | 'required' | 'ready' | 'error'>('checking')
  const [mfaVersion, setMfaVersion] = useState(0)
  const [passwordState, setPasswordState] = useState<'checking' | 'required' | 'ready' | 'error'>('checking')
  const [state, setState] = useState<'loading' | 'approved' | 'pending' | 'choose'>('loading')
  const [teamId, setTeamId] = useState<string | null>(null)
  const [error, setError] = useState('')
  /** 운영자(팀을 만드는 전용 계정)인지. null = 확인 중 */
  const [op, setOp] = useState<boolean | null>(null)
  /** 가입 화면에서 받은 가입 코드로 자동 가입을 시도했는데 맞지 않았을 때의 안내 */
  const [joinMsg, setJoinMsg] = useState('')
  const sb = supabase!

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => {
      setUid(data.session?.user.id ?? null)
      setReady(true)
    })
    // 같은 로그인 세션의 복귀 이벤트로 앱 전체를 다시 마운트하지 않는다.
    let identity: string | null | undefined
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      const next = session?.user.id ?? null
      const changed = identity !== next
      identity = next
      setUid(next)
      if (changed || event === 'MFA_CHALLENGE_VERIFIED' || event === 'USER_UPDATED' || event === 'PASSWORD_RECOVERY') {
        setMfaVersion(v => v + 1)
      }
    })
    return () => data.subscription.unsubscribe()
  }, [sb])

  // 다시 확인할 때(내 정보 저장, 인증기 등록)는 화면을 비우지 않는다. 비우면 앱 전체가 새로 그려져 열어 둔 창이 닫힌다
  const mfaUid = useRef<string | null>(null)
  const passwordUid = useRef<string | null>(null)

  useEffect(() => {
    if (!uid) { mfaUid.current = null; passwordUid.current = null; setError(''); setMfaState('checking'); return }
    let alive = true
    if (mfaUid.current !== uid) setMfaState('checking')
    mfaUid.current = uid
    void sb.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data, error }) => {
      if (!alive) return
      if (error || !data) setMfaState('error')
      else setMfaState(data.nextLevel === 'aal2' && data.currentLevel !== 'aal2' ? 'required' : 'ready')
    }).catch(() => { if (alive) setMfaState('error') })
    return () => { alive = false }
  }, [uid, sb, mfaVersion])

  useEffect(() => {
    if (!uid || mfaState !== 'ready') {
      setPasswordState('checking')
      return
    }
    let active = true
    if (passwordUid.current !== uid) setPasswordState('checking')
    passwordUid.current = uid
    void (async () => {
      try {
        const { data, error } = await sb.rpc('password_change_required')
        if (active) setPasswordState(error || typeof data !== 'boolean' ? 'error' : data ? 'required' : 'ready')
      } catch {
        if (active) setPasswordState('error')
      }
    })()
    return () => { active = false }
  }, [uid, sb, mfaState, mfaVersion])

  /** 가입 화면에서 넣은 가입 코드로 자동 가입 신청하는 중인 작업. check 가 동시에 두 번 불려도(개발 모드의 이중 실행 등) 신청은 한 번만 보낸다.
   *  코드는 일회용이라 두 번째 신청은 항상 '맞지 않음'이 되어, 이미 가입됐는데도 코드 입력 화면이 잠깐 나오는 문제가 생기기 때문이다 */
  const autoJoin = useRef<Promise<boolean> | null>(null)

  const readMembership = useCallback(async () => {
    const { data, error: err } = await sb.from('team_members').select('team_id,status').eq('user_id', uid!).in('status', ['approved', 'pending']).limit(1)
    return { row: data?.[0], err }
  }, [uid, sb])

  /** 내 팀 소속 상태를 확인: 승인됨 / 승인 대기 / 어느 팀에도 없음(가입 코드를 넣는다). 떠난 팀(left)은 소속으로 치지 않는다 */
  const check = useCallback(async () => {
    if (!uid || mfaState !== 'ready' || passwordState !== 'ready') return
    let { row, err } = await readMembership()
    if (err) {
      if (err.message.includes('Password change required')) {
        setError('')
        setPasswordState('required')
        return
      }
      return setError(err.message)
    }
    setError('')
    let codeFailed = false
    if (!row) {
      // 가입 화면에서 넣은 가입 코드가 있으면 그 코드로 자동 가입 신청한다 (동시에 여러 번 불려도 한 번만)
      const { data: u } = await sb.auth.getUser()
      const code = u.user?.user_metadata?.join_code as string | undefined
      if (code || autoJoin.current) {
        if (!autoJoin.current) {
          autoJoin.current = (async () => {
            const { data: r, error: e } = await sb.rpc('request_join', { join_code: code })
            await sb.auth.updateUser({ data: { join_code: null } })
            return !e && r === 'ok'
          })().finally(() => setTimeout(() => (autoJoin.current = null), 3000))
        }
        const ok = await autoJoin.current
        // 신청 결과와 상관없이 지금 소속을 다시 읽는다 (다른 호출이 먼저 가입시켰을 수 있다)
        ;({ row, err } = await readMembership())
        if (err) {
          if (err.message.includes('Password change required')) {
            setError('')
            setPasswordState('required')
            return
          }
          return setError(err.message)
        }
        codeFailed = !ok && !row
      }
    }
    if (row?.status === 'approved') {
      setTeamId(row.team_id)
      setState('approved')
      sb.rpc('sync_my_profile')
    } else if (row) {
      setState('pending')
    } else {
      if (codeFailed) setJoinMsg('가입 화면에서 넣은 가입 코드가 맞지 않아요. 팀장에게 코드를 다시 받아 입력해 주세요.')
      setState('choose')
    }
  }, [uid, sb, readMembership, mfaState, passwordState])

  useEffect(() => {
    setOp(null)
    if (!uid || mfaState !== 'ready' || passwordState !== 'ready') return
    sb.rpc('is_app_admin').then(({ data }) => setOp(data === true))
  }, [uid, sb, mfaState, passwordState])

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

  // 승인된 상태로 열어 둔 화면에서도 팀에서 삭제됐는지 알아챈다. 주기적으로 묻지 않고(트래픽), 내 소속 행이 바뀔 때만 오는
  // 실시간 알림(team_members)으로 다시 확인한다. 삭제되면 팀 선택 화면으로 넘어간다. 알림을 놓쳤을 수 있으니 탭으로 돌아올 때 한 번도 확인한다
  useEffect(() => {
    if (state !== 'approved' || !uid) return
    const still = async () => {
      const { data, error: err } = await sb.from('team_members').select('team_id').eq('user_id', uid).eq('status', 'approved').limit(1)
      if (!err && !data?.length) check()
    }
    const ch = sb
      .channel('my-membership-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members', filter: `user_id=eq.${uid}` }, still)
      .subscribe()
    const onVisible = () => document.visibilityState === 'visible' && still()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      sb.removeChannel(ch)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [state, uid, sb, check])

  /** 둘러보기: 공개로 열어 둔 팀이 있으면 그 팀 id 를 받아 읽기 전용으로 들어간다. 없으면 안내 문구를 돌려준다 */
  const browse = async (): Promise<string> => {
    const { data, error } = await sb.rpc('public_team_id')
    if (error) return error.message
    if (!data) return '아직 둘러볼 수 있도록 공개된 팀이 없어요.'
    setGuestTeam(data as string)
    return ''
  }

  if (!ready) return null
  if (!uid && guestTeam) return <>{children(guestTeam, () => setGuestTeam(null), true)}</>
  if (!uid) return <Login onBrowse={browse} />
  if (mfaState === 'checking') return null
  if (mfaState === 'error') return <Notice title="인증 상태를 확인하지 못했어요" body="네트워크 연결을 확인하고 다시 시도해 주세요." action={['다시 시도', () => setMfaVersion((v) => v + 1)]} />
  if (mfaState === 'required') return <MfaChallenge onVerified={() => setMfaVersion((v) => v + 1)} />
  if (passwordState === 'checking') return null
  if (passwordState === 'error') return <Notice title="비밀번호 상태를 확인하지 못했어요" body="연결 상태와 데이터베이스 설정을 확인해 주세요." action={['다시 시도', () => setMfaVersion((v) => v + 1)]} />
  if (passwordState === 'required') return <RequiredPasswordChange onChanged={() => setMfaVersion((v) => v + 1)} />
  if (error) return <Notice title="문제가 생겼어요" body={error} action={['다시 시도', check]} />
  if (op === null) return null
  if (state === 'loading') return null
  if (state === 'choose') return op ? <OperatorHome onJoined={check} /> : <JoinByCode onJoined={check} notice={joinMsg} />
  if (state === 'pending')
    return (
      <Notice
        title="승인을 기다리는 중이에요"
        body="가입 신청이 팀장에게 전달됐어요. 팀장이 승인하면 이 화면이 자동으로 넘어가요."
        action={['새로고침', check]}
      />
    )
  return <>{children(teamId!, () => sb.auth.signOut(), false)}</>
}

/** 구글·카카오 로그인 버튼 표시 여부 (아직 준비 중이라 숨김) */
const SHOW_SOCIAL = false

const card = 'mx-auto mt-24 w-[92%] max-w-sm rounded-3xl border border-line p-6 shadow-sm dark:border-neutral-700'
const input = 'w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm outline-none focus:border-brand-400 dark:border-neutral-600'
const btn = 'w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50'
const outlineBtn = 'w-full rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-neutral-600 dark:text-neutral-300 dark:hover:bg-neutral-800'

function RequiredPasswordChange({ onChanged }: { onChanged: () => void }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  async function save() {
    if (busy) return
    if (password.length < 6) return setMessage('비밀번호는 6자 이상이어야 해요.')
    if (password !== confirm) return setMessage('비밀번호가 서로 달라요.')
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase!.rpc('change_required_password', { new_password: password })
      if (error) {
        setMessage(error.message.includes('different') ? '임시 비밀번호와 다른 비밀번호를 입력해 주세요.' : '비밀번호를 변경하지 못했어요. 다시 시도해 주세요.')
        return
      }
      onChanged()
    } catch {
      setMessage('연결 상태를 확인하고 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  return <div className={card}>
    <h1 className="mb-2 text-lg font-bold">새 비밀번호 설정</h1>
    <p className="mb-4 text-sm text-slate-500">임시 비밀번호로 로그인했어요. 계속하려면 새 비밀번호를 설정해 주세요.</p>
    <div className="space-y-2">
      <PasswordInput value={password} onChange={setPassword} placeholder="새 비밀번호 (6자 이상)" autoComplete="new-password" onEnter={() => void save()} />
      <PasswordInput value={confirm} onChange={setConfirm} placeholder="새 비밀번호 확인" autoComplete="new-password" onEnter={() => void save()} />
      {message && <p role="alert" className="text-xs text-rose-500">{message}</p>}
      <button type="button" className={btn} disabled={busy || !password || !confirm} onClick={() => void save()}>비밀번호 변경</button>
      <button type="button" className="w-full py-2 text-xs text-slate-400" onClick={() => void supabase!.auth.signOut()}>로그아웃</button>
    </div>
  </div>
}

function MfaChallenge({ onVerified }: { onVerified: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const verify = async () => {
    if (!/^\d{6}$/.test(code) || busy) return
    setBusy(true); setError('')
    try {
      const factors = await supabase!.auth.mfa.listFactors()
      const factor = factors.data?.totp.find((f) => f.status === 'verified')
      if (factors.error || !factor) { setError('등록된 인증기를 확인하지 못했어요.'); return }
      const result = await supabase!.auth.mfa.challengeAndVerify({ factorId: factor.id, code })
      if (result.error) setError('인증 코드를 확인해 주세요.')
      else onVerified()
    } catch { setError('인증을 완료하지 못했어요. 다시 시도해 주세요.') }
    finally { setBusy(false) }
  }
  return <div className={card}>
    <h1 className="mb-2 text-lg font-bold">2단계 인증</h1>
    <p className="mb-4 text-sm text-slate-500 dark:text-neutral-300">인증기 앱에 표시된 6자리 코드를 입력해 주세요.</p>
    <input className={input} aria-label="인증 코드" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter') void verify() }} />
    {error && <p role="alert" className="mt-2 text-xs text-rose-500">{error}</p>}
    <button type="button" className={`${btn} mt-3`} disabled={busy || code.length !== 6} onClick={() => void verify()}>확인</button>
    <p className="mt-3 text-xs text-slate-500">인증기를 분실했다면 서비스 운영자에게 본인 확인 후 인증기 초기화를 요청해 주세요.</p>
    <button type="button" className="mt-3 w-full py-2 text-xs text-slate-400" onClick={() => void supabase!.auth.signOut()}>로그아웃</button>
  </div>
}

const KO_ERROR: Record<string, string> = {
  'Invalid login credentials': '이메일 또는 비밀번호가 맞지 않아요.',
  'Password should be at least 6 characters.': '비밀번호는 6자 이상이어야 해요.',
}

/** 비밀번호 입력칸: 오른쪽 눈 아이콘으로 입력한 글자를 보거나 숨긴다 */
function PasswordInput({ value, onChange, placeholder, autoComplete, onEnter }: { value: string; onChange: (v: string) => void; placeholder: string; autoComplete: string; onEnter: () => void }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        className={`${input} pr-10`}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && onEnter()}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
        title={show ? '비밀번호 숨기기' : '비밀번호 보기'}
        onClick={() => setShow(!show)}
        className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-neutral-200"
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  )
}

function Login({ onBrowse }: { onBrowse: () => Promise<string> }) {
  const [signup, setSignup] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaError, setCaptchaError] = useState('')
  const captcha = useRef<TurnstileInstance>(undefined)
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined

  const go = async () => {
    const sb = supabase!
    if (!siteKey || !captchaToken || busy) return
    setMsg('')
    setBusy(true)
    try {
    if (signup) {
      if (pw !== pw2) {
        setMsg('비밀번호가 서로 달라요. 같은 비밀번호를 두 번 입력해 주세요.')
        setBusy(false)
        return
      }
      // 가입 코드를 먼저 확인한다. 틀리면 계정을 만들지 않고 다시 입력하게 한다
      const { data: ok, error: codeErr } = await sb.rpc('check_join_code', { code_in: code })
      if (codeErr) {
        setMsg(codeErr.message)
        setBusy(false)
        return
      }
      if (ok !== true) {
        setMsg('가입 코드가 맞지 않아요. 코드를 확인한 뒤 다시 입력해 주세요.')
        setBusy(false)
        return
      }
      const { error, data } = await sb.auth.signUp({ email: email.trim(), password: pw, options: { data: { full_name: name.trim(), join_code: code.trim().toUpperCase() }, captchaToken } })
      if (error) setMsg(KO_ERROR[error.message] ?? error.message)
      else if (data.user && data.user.identities?.length === 0) setMsg('이미 가입된 이메일이에요. 로그인해 주세요.')
      else if (!data.session) setMsg('가입은 됐지만 이메일 확인이 필요한 설정이에요. 팀장에게 문의해 주세요.')
    } else {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw, options: { captchaToken } })
      if (error) setMsg(KO_ERROR[error.message] ?? error.message)
    }
    } catch {
      setMsg('로그인 요청을 완료하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.')
    } finally {
      setCaptchaToken('')
      captcha.current?.reset()
      setBusy(false)
    }
  }

  const header = (
    <div className="mb-5 flex items-center gap-2">
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500 text-white">
        <CalendarCheck2 size={19} />
      </div>
      <h1 className="text-lg font-bold">팀 달력</h1>
    </div>
  )

  const ready = email.trim() && pw && (!signup || (name.trim() && pw2 && code.trim())) && !!siteKey && !!captchaToken
  return (
    <div className={card}>
      {header}
      <div className="space-y-2.5">
        {signup && <input className={input} placeholder="이름 (팀원에게 보이는 이름)" value={name} onChange={(e) => setName(e.target.value)} />}
        <input className={input} type="email" autoComplete="email" placeholder="이메일" value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput
          autoComplete={signup ? 'new-password' : 'current-password'}
          placeholder={signup ? '비밀번호 (6자 이상)' : '비밀번호'}
          value={pw}
          onChange={setPw}
          onEnter={() => !signup && ready && go()}
        />
        {signup && <PasswordInput autoComplete="new-password" placeholder="비밀번호 확인" value={pw2} onChange={setPw2} onEnter={() => ready && go()} />}
        {signup && <input className={`${input} uppercase`} placeholder="가입 코드 (팀장에게 받은 코드)" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ready && go()} />}
        <div className="min-w-0 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-neutral-400">로봇이 아닌지 확인해 주세요</p>
          {siteKey ? <Turnstile
            ref={captcha}
            siteKey={siteKey}
            style={{ width: '100%', maxWidth: '100%' }}
            options={{ theme: 'auto', size: 'flexible' }}
            onSuccess={(token) => { setCaptchaToken(token); setCaptchaError('') }}
            onExpire={() => { setCaptchaToken(''); setCaptchaError('인증 시간이 만료됐어요. 다시 인증해 주세요.'); captcha.current?.reset() }}
            onError={() => { setCaptchaToken(''); setCaptchaError('보안 인증을 불러오지 못했어요. 다시 시도해 주세요.') }}
          /> : <p role="alert" className="text-xs text-rose-500">보안 인증 설정이 필요해요. 운영자에게 문의해 주세요.</p>}
        </div>
        {captchaError && <div role="alert" className="text-xs text-rose-500">{captchaError} <button type="button" className="underline" onClick={() => { setCaptchaError(''); captcha.current?.reset() }}>다시 시도</button></div>}
        <button className={btn} disabled={!ready || busy} onClick={go}>
          {signup ? '가입하기' : '로그인'}
        </button>
        {msg && <p className="text-xs text-rose-500">{msg}</p>}
        <button className="w-full py-1 text-sm font-medium text-slate-500 hover:text-slate-700 dark:text-neutral-400 dark:hover:text-neutral-200" onClick={() => {
          // 로그인 ↔ 회원가입을 바꿀 때 입력해 둔 값을 모두 지운다 (이메일·비밀번호가 다른 화면에 남지 않게)
          setSignup(!signup)
          setCaptchaToken('')
          setCaptchaError('')
          captcha.current?.reset()
          setName('')
          setEmail('')
          setPw('')
          setPw2('')
          setCode('')
          setMsg('')
        }}>
          {signup ? '이미 계정이 있어요' : '처음이에요 (회원가입)'}
        </button>
        <button
          className={signup ? outlineBtn : 'flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 py-3.5 text-base font-bold text-white shadow-md shadow-indigo-500/30 hover:bg-indigo-600 disabled:opacity-50'}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              setMsg(await onBrowse())
            } catch {
              setMsg('둘러보기를 시작하지 못했어요. 다시 시도해 주세요.')
            } finally {
              setBusy(false)
            }
          }}
        >
          {!signup && <Eye size={18} />}
          로그인 없이 둘러보기 (보기만 가능)
        </button>
        <p className="pt-1 text-center text-[11px] text-slate-300 dark:text-neutral-600">{COPYRIGHT} · v{APP_VERSION}</p>
        {signup && <p className="text-center text-xs text-slate-400">팀장에게 받은 가입 코드를 넣으면 그 팀에 가입 신청돼요. 팀장이 승인하면 사용할 수 있어요.</p>}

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

/** 어느 팀에도 속하지 않은 로그인한 사람: 팀장에게 받은 가입 코드를 넣어 그 팀에 가입 신청한다 */
function JoinByCode({ onJoined, notice, embedded }: { onJoined: () => void; notice?: string; embedded?: boolean }) {
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState(notice ?? '')
  const [busy, setBusy] = useState(false)
  const join = async () => {
    setBusy(true)
    setMsg('')
    const { data, error } = await supabase!.rpc('request_join', { join_code: code })
    setBusy(false)
    if (error) setMsg(error.message === 'too many attempts' ? '코드를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요.' : error.message)
    else if (data === 'invalid') setMsg('가입 코드가 맞지 않아요.')
    else onJoined()
  }
  const body = (
    <>
      <p className="mb-3 text-xs leading-relaxed text-slate-400">팀장에게 받은 가입 코드를 넣으면 그 팀에 가입 신청돼요. 팀장이 승인하면 사용할 수 있어요.</p>
      <input className={`${input} uppercase`} placeholder="예) 3F2A-9C41D7" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code.trim() && !busy && join()} />
      <button className={`${btn} mt-2.5`} disabled={!code.trim() || busy} onClick={join}>
        가입 신청
      </button>
      {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
    </>
  )
  if (embedded) return body
  return (
    <div className={card}>
      <h1 className="mb-1 text-lg font-bold">가입 코드 입력</h1>
      {body}
      <button className="mt-3 w-full rounded-xl py-2 text-xs text-slate-400 hover:bg-slate-50 dark:hover:bg-neutral-800" onClick={() => supabase!.auth.signOut()}>
        로그아웃
      </button>
    </div>
  )
}

/** 팀이 없는 운영자 화면: 팀 만들기·가입 코드·운영자 지정. 운영자는 팀 일정을 보지 못한다. 팀원이 되려면 가입 코드를 넣는다 */
function OperatorHome({ onJoined }: { onJoined: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`${card} !mt-10 !max-w-md`}>
      <h1 className="mb-3 text-lg font-bold">운영자</h1>
      <OperatorPanel isOp />
      <div className="mt-5 border-t border-line pt-3 dark:border-neutral-700">
        {open ? <JoinByCode embedded onJoined={onJoined} /> : (
          <button className="text-xs text-slate-500 underline-offset-2 hover:underline" onClick={() => setOpen(true)}>
            팀원으로도 쓰려면 가입 코드 입력
          </button>
        )}
      </div>
      <button className="mt-3 w-full rounded-xl py-2 text-xs text-slate-400 hover:bg-slate-50 dark:hover:bg-neutral-800" onClick={() => supabase!.auth.signOut()}>
        로그아웃
      </button>
    </div>
  )
}

function Notice({ title, body, action, extra }: { title: string; body: string; action?: [string, () => void]; extra?: [string, () => void] }) {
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
        {extra && (
          <button className="flex-1 rounded-xl py-2.5 text-sm text-slate-500 hover:bg-slate-50 dark:hover:bg-neutral-800" onClick={extra[1]}>
            {extra[0]}
          </button>
        )}
        <button className="flex-1 rounded-xl py-2.5 text-sm text-slate-400 hover:bg-slate-50 dark:hover:bg-neutral-800" onClick={() => supabase!.auth.signOut()}>
          로그아웃
        </button>
      </div>
    </div>
  )
}
