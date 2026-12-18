/** 카카오톡·텔레그램 같은 메신저 앱 안의 내부 브라우저(인앱 브라우저)를 감지하고, 기본 브라우저로 빠져나가는 주소를 만든다.
 *  순수 함수라 브라우저 정보(userAgent)만 넘기면 시험할 수 있다. */

export interface InApp {
  name: string
  ios: boolean
  android: boolean
}

const RULES: [RegExp, string][] = [
  [/KAKAOTALK/i, '카카오톡'],
  [/Telegram/i, '텔레그램'],
  [/\bLine\//i, '라인'],
  [/NAVER\(inapp/i, '네이버'],
  [/DaumApps/i, '다음'],
  [/Instagram/i, '인스타그램'],
  [/FBAN|FBAV|FB_IAB/i, '페이스북'],
]

export function detectInApp(ua: string, hasTelegramProxy = false): InApp | null {
  const hit = RULES.find(([re]) => re.test(ua))
  const name = hit?.[1] ?? (hasTelegramProxy ? '텔레그램' : null)
  if (!name) return null
  return { name, ios: /iPhone|iPad|iPod/i.test(ua), android: /Android/i.test(ua) }
}

/** 현재 주소를 기본 브라우저로 여는 주소. 자동으로 빠져나갈 방법이 없으면 null (iOS 의 카카오톡 외 앱) */
export function escapeUrl(app: InApp, href: string): string | null {
  const url = new URL(href)
  if (app.name === '카카오톡') return `kakaotalk://web/openExternal?url=${encodeURIComponent(href)}`
  if (app.name === '라인') {
    url.searchParams.set('openExternalBrowser', '1')
    return url.toString()
  }
  // 안드로이드: 크롬으로 여는 intent 주소. 크롬이 없으면 원래 주소로 되돌아온다
  if (app.android) {
    return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.replace(':', '')};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`
  }
  return null
}
