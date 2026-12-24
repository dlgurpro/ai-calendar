import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ExternalLink, Copy, Check } from 'lucide-react'
import { detectInApp, escapeUrl } from '../lib/inapp'

const TRIED = 'inapp-escape-tried'

/** 메신저 앱 안의 내부 브라우저에서 열리면 기본 브라우저(크롬·사파리)로 강제로 넘긴다.
 *  주소창이 사라지고 로그인·저장이 불안정한 인앱 브라우저에서 쓰지 않게 하려는 것.
 *  처음 열 때 한 번 자동으로 넘기고, 그래도 안 넘어가면(특히 iOS 의 텔레그램 등) 전체 화면 안내를 띄운다. */
export function InAppGate({ children }: { children: ReactNode }) {
  const app = useMemo(
    () => detectInApp(navigator.userAgent, 'TelegramWebviewProxy' in window),
    [],
  )
  const target = useMemo(() => (app ? escapeUrl(app, window.location.href) : null), [app])
  // 이미 한 번 시도했는데도 여기 있으면 자동 전환이 안 되는 환경
  const [failed, setFailed] = useState(() => {
    if (!app || !target) return !!app
    try {
      if (sessionStorage.getItem(TRIED)) return true
      sessionStorage.setItem(TRIED, '1')
    } catch {
      return true // 저장이 막힌 환경에서는 자동 전환을 반복하지 않도록 바로 안내한다
    }
    window.location.replace(target)
    return false
  })
  const [skipped, setSkipped] = useState(false)
  const [copied, setCopied] = useState(false)
  // 자동 전환이 조용히 실패해도 '여는 중…'에 머물지 않게 안내로 바꾼다
  useEffect(() => {
    if (!app || failed) return
    const t = setTimeout(() => setFailed(true), 2500)
    return () => clearTimeout(t)
  }, [app, failed])

  if (!app || skipped) return <>{children}</>
  // 첫 시도 중에는 앱 화면을 그리지 않고 잠깐 안내만 보여준다
  const trying = !failed

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
    } catch {
      window.prompt('주소를 복사해서 브라우저에 붙여넣으세요', window.location.href)
    }
  }

  const how = app.ios
    ? '화면 오른쪽 아래(또는 위)의 ⋯ 또는 공유 버튼을 눌러 "Safari로 열기"를 선택하세요.'
    : '화면 오른쪽 위의 ⋮ 버튼을 눌러 "다른 브라우저로 열기" 또는 "Chrome에서 열기"를 선택하세요.'

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-white px-8 text-center dark:bg-[#1C1C1E]">
      <div className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-500 text-white">
        <ExternalLink size={26} />
      </div>
      <div className="space-y-2">
        <h1 className="text-lg font-bold">{trying ? '기본 브라우저로 여는 중…' : '기본 브라우저에서 열어 주세요'}</h1>
        <p className="text-sm leading-relaxed text-slate-500 dark:text-neutral-400">
          {app.name} 안의 브라우저에서는 로그인과 저장이 불안정할 수 있어요.
          {!trying && <> {how}</>}
        </p>
      </div>
      {!trying && (
        <div className="flex w-full max-w-xs flex-col gap-2">
          {target && (
            <a href={target} className="rounded-xl bg-brand-500 py-3 text-sm font-semibold text-white">
              기본 브라우저로 열기
            </a>
          )}
          <button onClick={copy} className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-3 text-sm font-medium text-slate-700 dark:bg-neutral-800 dark:text-neutral-200">
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? '주소를 복사했어요' : '주소 복사'}
          </button>
          <button onClick={() => setSkipped(true)} className="py-2 text-xs text-slate-400 underline">
            그래도 이 화면에서 계속
          </button>
        </div>
      )}
    </div>
  )
}
