import { detectInApp, escapeUrl } from './inapp.ts'

let pass = 0
let fail = 0
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  ok ? pass++ : fail++
  if (!ok) console.log(`✗ ${name}\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`)
}

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36'
const URL = 'https://ai-calendar.dlgurpro.workers.dev/?join=abc#x'

eq('일반 크롬은 대상 아님', detectInApp(AND + ' Safari/537.36'), null)
eq('일반 사파리는 대상 아님', detectInApp(IOS + ' Safari/604.1'), null)
eq('카카오톡 안드로이드', detectInApp(AND + ' KAKAOTALK 2510000'), { name: '카카오톡', ios: false, android: true })
eq('카카오톡 iOS', detectInApp(IOS + ' KAKAOTALK 2510000'), { name: '카카오톡', ios: true, android: false })
eq('텔레그램 UA', detectInApp(AND + ' Telegram-Android/10.0'), { name: '텔레그램', ios: false, android: true })
eq('텔레그램 프록시', detectInApp(IOS, true), { name: '텔레그램', ios: true, android: false })
eq('라인', detectInApp(AND + ' Line/13.0.0')?.name, '라인')
eq('인스타그램', detectInApp(IOS + ' Instagram 300.0')?.name, '인스타그램')

const kakao = detectInApp(AND + ' KAKAOTALK 1')!
eq('카카오톡 탈출 주소', escapeUrl(kakao, URL), 'kakaotalk://web/openExternal?url=' + encodeURIComponent(URL))
eq('카카오톡 iOS 도 같은 주소', escapeUrl(detectInApp(IOS + ' KAKAOTALK 1')!, URL), 'kakaotalk://web/openExternal?url=' + encodeURIComponent(URL))
eq('라인은 openExternalBrowser 추가', escapeUrl(detectInApp(AND + ' Line/1')!, URL), 'https://ai-calendar.dlgurpro.workers.dev/?join=abc&openExternalBrowser=1#x')
const tg = escapeUrl(detectInApp(AND + ' Telegram-Android/10')!, URL)!
eq('안드로이드는 크롬 intent', tg.startsWith('intent://ai-calendar.dlgurpro.workers.dev/?join=abc#Intent;scheme=https;package=com.android.chrome;'), true)
eq('intent 에 되돌아올 주소 포함', tg.includes('S.browser_fallback_url=' + encodeURIComponent(URL)), true)
eq('iOS 텔레그램은 자동 탈출 불가', escapeUrl(detectInApp(IOS + ' Telegram')!, URL), null)

console.log(`${pass}/${pass + fail} 통과`)
if (fail) process.exit(1)
