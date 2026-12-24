import { useEffect, useState } from 'react'
import { Check, Copy, ShieldCheck } from 'lucide-react'
import { ConfirmDialog } from './ConfirmDialog'
import { supabase } from '../lib/supabase'

export function TotpSettings() {
  const [state, setState] = useState<'loading' | 'available' | 'enabled' | 'unavailable'>('loading')
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDisable, setConfirmDisable] = useState(false)
  const [copiedKey, setCopiedKey] = useState(false)
  const sb = supabase!

  async function disable() {
    setConfirmDisable(false)
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const factors = await sb.auth.mfa.listFactors()
      if (factors.error) throw factors.error
      for (const factor of factors.data.totp) {
        const result = await sb.auth.mfa.unenroll({ factorId: factor.id })
        if (result.error && result.error.code !== 'mfa_factor_not_found') throw result.error
      }
      setState('available')
    } catch {
      setError('인증기 해제를 완료하지 못했어요. 다시 로그인한 뒤 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    let active = true
    async function load() {
      const [policy, factors] = await Promise.all([sb.rpc('totp_session_allowed'), sb.auth.mfa.listFactors()])
      if (active) setState(policy.error || policy.data !== true || factors.error ? 'unavailable'
        : factors.data.totp.length ? 'enabled' : 'available')
    }
    void load().catch(() => { if (active) setState('unavailable') })
    return () => { active = false }
  }, [sb])

  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (setup) {
        const result = await sb.auth.mfa.challengeAndVerify({ factorId: setup.id, code })
        if (result.error) { setError('인증기 앱의 현재 6자리 코드를 확인해 주세요.'); return }
        setState('enabled')
        setSetup(null)
        setCode('')
      } else {
        const factors = await sb.auth.mfa.listFactors()
        if (factors.error) throw factors.error
        if (factors.data.totp.length) {
          setState('enabled')
          return
        }
        // 창을 닫으면 QR 키는 폐기되므로 미완료 등록을 새 키로 교체한다.
        for (const factor of factors.data.all) {
          if (factor.factor_type !== 'totp' || factor.status !== 'unverified') continue
          const removal = await sb.auth.mfa.unenroll({ factorId: factor.id })
          if (removal.error && removal.error.code !== 'mfa_factor_not_found') throw removal.error
        }
        const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'TeamDal Calendar' })
        if (error) throw error
        setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
      }
    } catch (cause) {
      const reason = cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : ''
      const messages: Record<string, string> = {
        mfa_totp_enroll_not_enabled: '프로젝트에서 인증기 등록이 꺼져 있어요. 운영자에게 문의해 주세요.',
        over_request_rate_limit: '등록 요청이 너무 많아요. 잠시 후 다시 시도해 주세요.',
        insufficient_aal: '인증기 설정을 변경하려면 다시 로그인해 주세요.',
        too_many_enrolled_mfa_factors: '등록 가능한 인증기 수를 초과했어요. 운영자에게 문의해 주세요.',
      }
      setError(messages[reason] ?? (reason ? `인증기 등록 요청이 실패했어요 (${reason}).` : '인증 서버에 연결하지 못했어요. 연결 상태를 확인하고 다시 시도해 주세요.'))
    }
    finally { setBusy(false) }
  }

  async function copySetupKey() {
    if (!setup) return
    try {
      await navigator.clipboard.writeText(setup.secret)
      setCopiedKey(true)
      window.setTimeout(() => setCopiedKey(false), 1800)
    } catch {
      setError('복사하지 못했어요. 설정 키를 직접 선택해 복사해 주세요.')
    }
  }

  const greenTheme = state === 'enabled'
  return <section className={`mt-4 space-y-2 rounded-xl border text-sm ${greenTheme ? 'border-green-200 bg-green-50/70 dark:border-green-400/40 dark:bg-green-500/10' : 'border-orange-200 bg-orange-50/70 dark:border-orange-400/40 dark:bg-orange-500/10'} ${setup ? 'p-2' : 'p-4'}`}>
    <h3 className="flex items-center gap-2 text-base font-bold text-slate-800 dark:text-neutral-100"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${greenTheme ? 'bg-green-100 text-green-700 dark:bg-green-500/20 dark:text-green-300' : 'bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300'}`}><ShieldCheck size={20} aria-hidden /></span>2단계 인증 {state === 'enabled' && <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-700 dark:bg-green-500/20 dark:text-green-300">사용 중</span>}{state === 'available' && !setup && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">설정 권장</span>}</h3>
    {state === 'loading' && <p>설정을 확인하고 있어요.</p>}
    {state === 'enabled' && <>
      <p className="text-xs leading-relaxed text-slate-600 dark:text-neutral-300">로그인할 때 인증 앱의 코드를 입력해 주세요.</p>
      <button type="button" disabled={busy} onClick={() => setConfirmDisable(true)}
        className="text-xs font-medium text-slate-500 underline underline-offset-2 hover:text-rose-600 disabled:opacity-50 dark:text-neutral-400 dark:hover:text-rose-400">
        {busy ? '해제 중…' : '인증기 사용 해제'}
      </button>
    </>}
    {confirmDisable && <ConfirmDialog title="인증기 사용을 해제할까요?"
      description="이 계정에 등록한 인증기 앱을 모두 해제합니다. 다음 로그인부터 인증기 코드를 요청하지 않아요."
      confirmLabel="사용 해제" tone="danger" onCancel={() => setConfirmDisable(false)} onConfirm={() => void disable()} />}
    {state === 'unavailable' && <p>인증기 설정을 불러올 수 없어요. 운영자에게 문의해 주세요.</p>}
    {state === 'available' && <>
      {!setup && <p className="text-xs leading-relaxed text-slate-600 dark:text-neutral-300">안전한 로그인을 위해 인증기 앱을 등록해 주세요.</p>}
      {setup && <>
        <div className="rounded-xl border border-orange-200 bg-orange-100/50 px-3 py-3 text-slate-700 dark:border-orange-400/30 dark:bg-orange-500/10 dark:text-neutral-100">
          <div>
              <p className="font-bold">QR 코드는 Google OTP 앱에서 스캔해 주세요</p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-neutral-300">Google OTP가 없다면 먼저 설치해 주세요.<br />설치 후 <strong className="font-bold text-slate-800 dark:text-white">인증 앱</strong>에서 아래 QR 코드를 스캔해 주세요. 같은 휴대폰에서 설정한다면 설정 키를 직접 입력하면 됩니다.</p>
          </div>
        </div>
        <img className="mx-auto h-40 w-40 rounded-lg bg-white p-2" src={setup.qr} alt="인증기 등록 QR 코드" />
        <details className="rounded-xl bg-orange-100/50 px-3 py-2.5 text-xs dark:bg-orange-500/10">
          <summary className="cursor-pointer font-semibold text-slate-700 dark:text-neutral-200">같은 휴대폰에서 설정하기</summary>
          <p className="mt-2 leading-relaxed text-slate-500 dark:text-neutral-400">인증 앱에서 ‘설정 키 입력’을 선택한 뒤 아래 키를 입력해 주세요.</p>
          <div className="mt-2">
            <span className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-neutral-400">설정 키</span>
            <div className="flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 p-2 dark:border-orange-400/30 dark:bg-neutral-900">
              <code className="min-w-0 flex-1 break-all px-1 font-mono text-[11px] leading-relaxed">{setup.secret}</code>
              <button type="button" onClick={() => void copySetupKey()} title={copiedKey ? '복사됨' : '복사'} className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-line px-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-neutral-600 dark:text-neutral-200 dark:hover:bg-neutral-800" aria-label={copiedKey ? '설정 키 복사됨' : '설정 키 복사'}>
                {copiedKey ? <Check size={14} /> : <Copy size={14} />}
                {copiedKey ? '복사됨' : '복사'}
              </button>
            </div>
          </div>
        </details>
        <input aria-label="등록 확인 코드" placeholder="6자리 인증 코드" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          className="w-full rounded-lg border bg-transparent px-3 py-2" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
      </>}
      <button disabled={busy || (!!setup && code.length !== 6)} onClick={submit}
        className="rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white hover:bg-orange-600 disabled:opacity-50">{setup ? '등록 확인' : '인증기 등록'}</button>
    </>}
    {error && <p role="alert" className="text-rose-500">{error}</p>}
  </section>
}
