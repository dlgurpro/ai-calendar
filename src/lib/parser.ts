import { DEFAULT_LABELS, FALLBACK_LABEL_ID, type Category, type Label, type NewSchedule } from './types'
import { addDays, fmt, parseDate, todayStr } from './dates'

export interface ParsedInput {
  /** 일정 초안. 담당자(assignee_ids)는 비어 있고, 입력에서 읽은 이름은 아래 assignee_names 로 따로 준다 (이름 → 계정 id 변환은 팀원 목록을 아는 호출한 쪽이 한다) */
  draft: NewSchedule
  /** 입력 문장에서 읽은 담당자 이름 */
  assignee_names: string[]
  /** 날짜를 입력에서 찾았는지 */
  hasDate: boolean
  hasTime: boolean
}

const WEEKDAY: Record<string, number> = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 }
const REL: Record<string, number> = { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 }
const DOW = '[일월화수목금토]'
const WEEK_PREFIX = '다다음\\s*주|다음\\s*주|이번\\s*주|담주|차주'
const TITLES = '팀장|주임|과장|대리|부장|센터장|선생|사원|차장|실장'
const STRONG_DEADLINE = /마감|제출|기한/

/** 기본 라벨 id → 키워드. 팀에 해당 id의 라벨이 있을 때만 적용됩니다. (위에 있는 규칙이 우선) */
const CATEGORY_RULES: [Category, RegExp][] = [
  ['leave', /연차|부재/],
  ['vacation', /휴가|반차|시간차/],
  ['deadline', /마감|제출|기한/],
  ['visit', /방문|상담|면접|출장|외근|현장\s*점검/],
  ['meeting', /회의|미팅|간담|면담|회의록\s*검토/],
  ['edu', /교육|강의|연수|세미나|특강|훈련|수업/],
  ['event', /행사|워크샵|워크숍|종무식|시무식|송년|회식|야유회|체육대회|기념식|개소식|발대식/],
  ['work', /업무|서류\s*작성|자료\s*정리|문서\s*작성|업무\s*처리/],
]

/**
 * 일정 문장에서 라벨을 고릅니다.
 * 1) 마감·제출·기한이 있으면 마감 (부재 라벨이 아닌 한 이름 매칭보다 우선)
 * 2) 팀이 만든 라벨 이름이 문장에 들어 있으면 그 라벨 (긴 이름 우선)
 * 3) 기본 키워드 규칙  4) 기타
 */
function pickCategory(text: string, labels: Label[]): Category {
  const byName = [...labels]
    .filter((l) => l.id !== FALLBACK_LABEL_ID && l.name.trim())
    .sort((a, b) => b.name.length - a.name.length)
    .find((l) => text.includes(l.name.trim()))
  const deadline = labels.find((l) => l.id === 'deadline')
  if (deadline && STRONG_DEADLINE.test(text) && byName?.kind !== 'leave') return deadline.id
  if (byName) return byName.id
  for (const [id, re] of CATEGORY_RULES) {
    if (re.test(text) && labels.some((l) => l.id === id)) return id
  }
  return FALLBACK_LABEL_ID
}

/** 날짜·시간을 걷어낸 뒤 남은 조사/요청 표현을 정리해 제목을 깔끔하게 만듭니다 */
function tidyTitle(t: string) {
  return t
    // 요청 말투: "처리해줘", "등록해 주세요", "추가해줘", "잡아줘" …
    .replace(/(?:처리|등록|추가|입력|생성|저장|기록|표시|잡아|넣어|올려|적어)\s*(?:해|하여|해서)?\s*(?:줘|주세요|줄래|주라|라)\s*[.!?]*/g, ' ')
    .replace(/(?:해|좀)\s*(?:줘|주세요)\s*[.!?]*\s*$/, ' ')
    // 시간대 말만 남은 경우("내일 오후 회의")
    .replace(/(?<![가-힣])(?:오전|오후|아침|저녁|새벽)(?![가-힣])/g, ' ')
    // 남은 연결어/조사 토큰
    .replace(/(^|\s)(?:부터|까지|에서|동안|에는|에|은|는|~|∼|–)(?=\s|$)/g, ' ')
    // 조사: "팀장님은" → "팀장님", "휴가로" → "휴가"
    .replace(/(님|씨)(?:은|는|이|가)(?=\s|$)/g, '$1')
    .replace(/(연차|휴가|반차|시간차)(?:으로|로)(?=\s|$)/g, '$1')
    .replace(/(?:잡을|잡아야\s*할)\s*것/g, ' ')
    .replace(/(^|\s)나\s+(?=휴가|연차|반차)/g, '$1')
    .replace(/(휴가|연차|반차)(?:야|예요|입니다)(?=\s|$)/g, '$1')
    .replace(/(마감)(?:이야|이에요|입니다)[.!]?/g, '$1 ')
    .replace(/(?:이|가)\s*있(?:어|어요|습니다)[.!]?/g, ' ')
    .replace(/(^|\s)일정(?=\s|$)/g, ' ')
    .replace(/(?:^|\s)[,.]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

/** 자연어 한 줄 → 일정 초안 (1차 정규식 파싱). 이후 Edge Function(AI)로 대체/보강 가능하도록 순수 함수로 유지 */
/** members: 팀원 이름 목록(선택). 문장에 팀원 이름이 나오면 담당자로 읽는다. 값만 받으므로 순수 함수를 유지 */
export function parseInput(raw: string, today = todayStr(), labels: Label[] = DEFAULT_LABELS, members: string[] = []): ParsedInput {
  let text = ` ${raw.trim()} `
  text = text.replace(/부터(?=(?:열두|열한|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열)\s*시)/g, '부터 ')
  // 음성 인식 결과가 한글 숫자로 적힌 경우에도 시각과 기간을 읽는다.
  const spokenHours: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, '열한': 11, '열두': 12 }
  text = text.replace(/(?<![가-힣])(열두|열한|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열)\s*시(?!간)/g, (_, n: string) => `${spokenHours[n]}시`)
  text = text.replace(/(하루|이틀|사흘|나흘)\s*(?=동안|간)/g, (_, n: string) => `${({ 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4 } as Record<string, number>)[n]}일 `)
  text = text.replace(/내일\s*모레/g, '모레')
  // "2~4시", "오후 2-4시" → "2시~4시"
  text = text.replace(/(?<![\d:/.월])(\d{1,2})\s*([~∼–-])\s*(\d{1,2})\s*시(?!간)/g, '$1시$2$3시')
  // 담당자를 정정하면 마지막으로 말한 이름만 사용한다.
  text = text.replace(/담당(?:자)?\s*(?:은|는|이|가)?\s*[가-힣A-Za-z0-9]+(?:으로|로)?[\s\S]*?아니다\s*담당(?:자)?\s*(?:은|는|이|가)?\s*([가-힣A-Za-z0-9]+?)(?:으로|로)?\s*(?:해\s*(?:줘|주세요))(?=\s|[.!?]|$)/, '담당자는 $1 ')
  // 시작·종료 역할이 명시된 시각은 말한 순서와 관계없이 짝짓는다.
  const timeValue = '(?:(?:오전|오후|아침|저녁|밤|새벽|낮)\\s*)?(?:\\d{1,2}\\s*시(?:\\s*(?:\\d{1,2}\\s*분|반))?|\\d{1,2}:\\d{2}|정오)'
  const roleTime = new RegExp(`(시작|종료|마감|끝나는|끝날)\\s*(?:시간|시각)?\\s*(?:은|는|이|가|을|:)?\\s*(${timeValue})\\s*(?:부터|까지|으로|로|에)?`, 'g')
  const roles = [...text.matchAll(roleTime)]
  const startRole = roles.find((hit) => hit[1] === '시작')
  const endRole = roles.find((hit) => hit[1] !== '시작')
  if (startRole && endRole) {
    for (const hit of [startRole, endRole].sort((a, b) => b.index! - a.index!)) {
      text = text.slice(0, hit.index) + ' ' + text.slice(hit.index! + hit[0].length)
    }
    const asKoreanTime = (value: string) => value.replace(/정오/g, '12시').replace(/(\d{1,2}):(\d{2})/, '$1시 $2분')
    text += ` ${asKoreanTime(startRole[2])}부터 ${asKoreanTime(endRole[2])}까지 `
    text = text.replace(/(?:마감해야\s*(?:되고|하고)|하면\s*될\s*것\s*같아)[.,]?/g, ' ')
  }
  const cut = (re: RegExp) => {
    text = text.replace(re, ' ')
  }
  const year = Number(today.slice(0, 4))
  const todayDate = parseDate(today)

  let start: string | null = null
  let end: string | null = null
  let m: RegExpMatchArray | null

  // ---- 날짜 ----
  /** 실제로 있는 날짜만 돌려준다 (2월 30일, 13월 1일 → null) */
  const valid = (y: number, mo: number, d: number) => {
    const c = new Date(y, mo - 1, d)
    return c.getFullYear() === y && c.getMonth() === mo - 1 && c.getDate() === d ? fmt(c) : null
  }
  const monthDay = (mo: number, d: number) => {
    // 이미 한참 지난 날짜(2개월 이상 전)면 내년으로 간주
    const past = new Date(year, mo - 1, d).getTime() < todayDate.getTime() - 60 * 86400000
    return valid(past ? year + 1 : year, mo, d)
  }
  /** 종료일의 월/일로 날짜 만들기. 시작일보다 앞서면 다음 해로 넘김 (예: 12/28~1/3) */
  const endFrom = (s: string | null, mo: number, d: number) => {
    if (!s) return null
    const y = Number(s.slice(0, 4))
    const e = valid(y, mo, d)
    return e && e < s ? valid(y + 1, mo, d) : e
  }
  /** 요일 → 날짜. 접두("다음 주")가 있으면 그 주의 요일, 없으면 오늘을 포함해 가장 가까운 그 요일 */
  const weekdayDate = (prefix: string | undefined, dow: string) => {
    const target = WEEKDAY[dow]
    if (!prefix) return addDays(today, (target - todayDate.getDay() + 7) % 7)
    const weekShift = /이번/.test(prefix) ? 0 : /다다음/.test(prefix) ? 14 : 7
    const mondayOffset = -((todayDate.getDay() + 6) % 7) // 이번 주 월요일
    return addDays(today, mondayOffset + weekShift + ((target + 6) % 7))
  }

  const RANGE_KO = /(\d{1,2})\s*월\s*(\d{1,2})\s*일?\s*(?:부터|~|∼|–|-|에서)\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*일?\s*(?:까지)?/
  const RANGE_SLASH = /(?<![\d:])(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:부터|~|∼|–|-)\s*(?:(\d{1,2})\s*\/\s*)?(\d{1,2})(?![\d:])\s*(?:까지)?/
  const REL_RANGE = /(오늘|내일|모레|글피)\s*부터\s*(오늘|내일|모레|글피)\s*까지/
  const WD_RANGE = new RegExp(`(${WEEK_PREFIX})?\\s*(${DOW})요일\\s*(?:부터|~|∼|–|-)\\s*(?:(${WEEK_PREFIX})\\s*)?(${DOW})요일\\s*(?:까지)?`)
  const AFTER = /(?:(\d{1,2})\s*(일|주)|(일주일))\s*(?:후|뒤)/ // "3일 후", "2주 뒤", "일주일 후"

  // 기간("3일간", "2박 3일")은 날짜보다 먼저 떼어 낸다. "3일"을 날짜로 읽지 않게.
  let days = 0
  const DURATION = /(?<![\d월])\s*(?:\d{1,2}\s*박\s*(\d{1,2})\s*일(?:\s*(?:간|동안))?|(?<!\d)(\d{1,2})\s*일\s*(?:간(?!담)|동안|연속))/
  if ((m = text.match(DURATION))) {
    days = +(m[1] ?? m[2])
    text = text.replace(m[0], ' ')
  }

  if ((m = text.match(REL_RANGE))) {
    start = addDays(today, REL[m[1]])
    end = addDays(today, REL[m[2]])
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(WD_RANGE))) {
    start = weekdayDate(m[1], m[2])
    end = m[3] ? weekdayDate(m[3], m[4]) : addDays(start, (WEEKDAY[m[4]] - WEEKDAY[m[2]] + 7) % 7)
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(RANGE_KO))) {
    start = monthDay(+m[1], +m[2])
    end = endFrom(start, m[3] ? +m[3] : +m[1], +m[4])
    if (start) text = text.replace(m[0], ' ')
  } else if ((m = text.match(RANGE_SLASH))) {
    start = monthDay(+m[1], +m[2])
    end = endFrom(start, m[3] ? +m[3] : +m[1], +m[4])
    if (start) text = text.replace(m[0], ' ')
  } else if ((m = text.match(/(\d{4})\s*(?:년\s*|[-./])(\d{1,2})\s*(?:월\s*|[-./])(\d{1,2})(?:\s*일)?/))) {
    start = valid(+m[1], +m[2], +m[3])
    if (start) text = text.replace(m[0], ' ')
  } else if ((m = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) {
    start = monthDay(+m[1], +m[2])
    if (start) text = text.replace(m[0], ' ')
  } else if ((m = text.match(/(?<![\d:])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d:]|\s*분기)/))) {
    start = monthDay(+m[1], +m[2])
    if (start) text = text.replace(m[0], ' ')
  } else if ((m = text.match(/(다음\s*달|담달|이번\s*달)\s*(\d{1,2})\s*일/))) {
    const base = new Date(year, todayDate.getMonth() + (/이번/.test(m[1]) ? 0 : 1), 1)
    start = valid(base.getFullYear(), base.getMonth() + 1, +m[2])
    if (start) text = text.replace(m[0], ' ')
  } else if ((m = text.match(/(?:(\d{1,2})\s*월|(다음\s*달|담달)|이번\s*달)\s*말(?=\s|까지|에|[.,]|$)|(?<![\d가-힣])월말/))) {
    let mo = todayDate.getMonth() + (m[2] ? 1 : 0)
    let y = year
    if (m[1]) {
      mo = +m[1] - 1
      if (mo < todayDate.getMonth() - 1) y += 1
    }
    if (mo >= 0 && mo <= 12) {
      start = fmt(new Date(y, mo + 1, 0))
      text = text.replace(m[0], ' ')
    }
  } else if ((m = text.match(AFTER))) {
    start = addDays(today, m[3] ? 7 : +m[1] * (m[2] === '주' ? 7 : 1))
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(new RegExp(`(${WEEK_PREFIX})\\s*(${DOW})요일?`)))) {
    start = weekdayDate(m[1], m[2])
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(new RegExp(`(?<![가-힣])(${DOW})요일`)))) {
    start = weekdayDate(undefined, m[1]) // 요일만 말하면 오늘을 포함해 가장 가까운 그 요일
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(/(오늘|내일|모레|글피)/))) {
    start = addDays(today, REL[m[1]])
    cut(/(오늘|내일|모레|글피)/)
  } else if ((m = text.match(/(?<![\d:])(\d{1,2})\s*일(?=\s|에|은|는|부터|까지|$)/))) {
    // "24일 ..." (이번 달, 지났으면 다음 달)
    // 그 날짜가 없는 달은 건너뛴다 (2월에 "31일" → 3월 31일)
    for (let i = 0; i < 4 && !start; i++) {
      const base = new Date(year, todayDate.getMonth() + i, 1)
      const c = valid(base.getFullYear(), base.getMonth() + 1, +m[1])
      if (c && c >= today) start = c
    }
    if (start) text = text.replace(m[0], ' ')
  }
  const hasDate = start !== null
  if (days > 0) end = addDays(start ?? today, days - 1)
  // 날짜를 이미 읽었다면 "1월 2일 토요일"처럼 덧붙은 요일은 제목에서 뺀다
  if (hasDate) cut(new RegExp(`(?<![가-힣])${DOW}요일`, 'g'))

  // ---- 시간 ----
  // "2시부터 (3시까지)" 처럼 괄호로 감싼 시각은 괄호를 걷어 낸다. (제목의 "(정은)" 같은 괄호는 그대로 둠)
  text = text.replace(/\(\s*((?:오전|오후|아침|저녁|밤|새벽|낮)?\s*\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?(?:\s*까지)?)\s*\)/g, ' $1 ')
  let time: string | null = null
  let endTime: string | null = null
  const AP = '오전|오후|아침|저녁|밤|새벽|낮'
  const apOf = (w?: string) => (!w ? undefined : /오전|아침|새벽/.test(w) ? '오전' : w === '밤' ? '밤' : '오후')
  const hm = (h: number, min: number, ampm?: string) => {
    if (ampm === '밤') h = h === 12 ? 0 : h >= 5 && h < 12 ? h + 12 : h
    if (ampm === '오후' && h < 12) h += 12
    if (ampm === '오전' && h === 12) h = 0
    if (!ampm && h >= 1 && h <= 6) h += 12 // "2시" → 오후로 추정
    return `${pad(h)}:${pad(min)}`
  }
  const SEP = '(?:~|∼|–|-|부터)'
  const KO_T = `(?<![\\d])(?:(${AP})\\s*)?([01]?\\d|2[0-3])\\s*시(?!간)\\s*(?:([0-5]?\\d)\\s*분|(반))?`
  const T_RANGE_KO = new RegExp(`${KO_T}\\s*${SEP}\\s*(?:(${AP})\\s*)?(\\d{1,2})\\s*시(?!간)\\s*(?:(\\d{1,2})\\s*분|(반))?\\s*(?:까지)?`)
  const T_RANGE_COLON = new RegExp(`(?:(${AP})\\s*)?(?<![\\d:])([01]?\\d|2[0-3]):([0-5]\\d)\\s*${SEP}\\s*(?:(${AP})\\s*)?([01]?\\d|2[0-3]):([0-5]\\d)(?![\\d:])\\s*(?:까지)?`)
  /** 콜론 시각: 오전/오후를 말했으면 따르고, 없으면 24시간제 그대로 */
  const colon = (h: string, min: string, ap?: string) => (ap ? hm(+h, +min, ap) : `${pad(+h)}:${min}`)
  const T_ONE_KO = new RegExp(KO_T)
  // 시작과 종료 시각을 별도 문장으로 말한 경우만 종료 시각을 따로 읽는다.
  text = text.replace(/((?:종료|끝나는|끝날)\s*(?:시간)?\s*(?:은|는|이|가|:)?\s*)정오/g, '$112시')
  const endCandidate = text.match(new RegExp(`(?:[가-힣]+\\s+)?(?:종료|끝나는|끝날)\\s*(?:시간)?\\s*(?:은|는|이|가|:)?\\s*${KO_T}\\s*(?:로|으로|에)?\\s*(?:알고\\s*있는데|알고\\s*있어|입니다|이에요|예요|이야|야)?[.,]?`))
  const remainder = endCandidate ? text.replace(endCandidate[0], ' ') : text
  const explicitEnd = endCandidate && (T_ONE_KO.test(remainder) || /(?<![\d:])\d{1,2}:\d{2}(?![\d:])/.test(remainder)) ? endCandidate : null
  if (explicitEnd) text = remainder
  if ((m = text.match(T_RANGE_KO))) {
    const ap1 = apOf(m[1])
    time = hm(+m[2], m[4] ? 30 : m[3] ? +m[3] : 0, ap1)
    const eh = +m[6]
    const emin = m[8] ? 30 : m[7] ? +m[7] : 0
    endTime = hm(eh, emin, apOf(m[5]) ?? ap1)
    if (!m[5] && endTime <= time) endTime = hm(eh, emin, '오후')
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(T_RANGE_COLON))) {
    time = colon(m[2], m[3], apOf(m[1]))
    endTime = colon(m[5], m[6], apOf(m[4]) ?? apOf(m[1]))
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(T_ONE_KO))) {
    const value = hm(+m[2], m[4] ? 30 : m[3] ? +m[3] : 0, apOf(m[1]))
    const after = text.slice(m.index! + m[0].length)
    if (/^\s*까지/.test(after) && STRONG_DEADLINE.test(raw)) {
      endTime = value
      text = text.slice(0, m.index) + ' ' + after.replace(/^\s*까지/, ' ')
    } else {
      time = value
      text = text.replace(m[0], ' ')
    }
  } else if ((m = text.match(new RegExp(`(?:(${AP})\\s*)?(?<![\\d:])([01]?\\d|2[0-3]):([0-5]\\d)(?![\\d:])`)))) {
    time = colon(m[2], m[3], apOf(m[1]))
    text = text.replace(m[0], ' ')
  } else if ((m = text.match(/정오/))) {
    time = '12:00'
    cut(/정오/)
  }
  if (time && !endTime && explicitEnd) {
    const endAp = apOf(explicitEnd[1])
    endTime = hm(+explicitEnd[2], explicitEnd[4] ? 30 : explicitEnd[3] ? +explicitEnd[3] : 0, endAp)
  }
  // 시각이 없어도 끼니 말에서 보통 시각을 추정: 점심 12시, 저녁 식사·약속 18시, 아침 식사 8시
  if (!time) {
    if (/점심/.test(text)) time = '12:00'
    else if (/저녁\s*(?:식사|약속|미팅|회식)/.test(text)) time = '18:00'
    else if (/아침\s*(?:식사|약속|미팅)/.test(text)) time = '08:00'
  }
  // 걸리는 시간: "한 시간 정도", "2시간", "30분", "1시간 반" → 종료 시각 (시작 시각이 있을 때만)
  if (time && !endTime && (m = text.match(/(?<![가-힣\d])(한|두|세|네|다섯|\d{1,2})\s*시간(?!차)\s*(반)?\s*(?:정도|가량|쯤)?|(?<![가-힣\d:])(\d{1,3})\s*분\s*(?:정도|가량|쯤)?(?![가-힣])/))) {
    const KO_N: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5 }
    const mins = m[3] ? +m[3] : (KO_N[m[1]] ?? +m[1]) * 60 + (m[2] ? 30 : 0)
    const [th, tm] = time.split(':').map(Number)
    const total = th * 60 + tm + mins
    if (mins > 0 && total < 24 * 60) {
      endTime = `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
      text = text.replace(m[0], ' ')
    }
  }
  if (time && endTime && endTime <= time) endTime = null // 끝이 시작보다 빠르면 잘못 읽은 것
  const hasTime = time !== null || endTime !== null

  // ---- 카테고리 ----
  const full = raw
  const category = pickCategory(full, labels)

  // ---- 담당자: "이혁 팀장님", "정은님", "정민 연차", "채연/한재원 연차" ----
  const assignee_names: string[] = []
  const NOT_NAME = /(까지|부터|에서|으로|동안|내일|오늘|모레|다음|이번|오전|오후|처리|요일|일정|고객|전체)/
  const ONLY_TITLE = new RegExp(`^(?:${TITLES})$`)
  const stripTitle = (n: string) => {
    const t = n.replace(new RegExp(`(?:${TITLES})$`), '')
    return t.length >= 2 ? t : n
  }
  // "정민씨", "정민이" → 팀원 이름 "정민"
  for (const m of members) {
    if (m.length >= 2) text = text.replace(new RegExp(`(?<![가-힣])${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:씨|이)(?![가-힣])`, 'g'), m)
  }
  // "담당자는 홍길동", "담당 홍길동", "홍길동 담당" 처럼 담당자를 직접 말한 경우를 가장 먼저 읽는다
  const NAMES = `((?:[가-힣A-Za-z0-9]{2,20}\\s*[,/·&、]\\s*)*[가-힣A-Za-z0-9]{2,20})`
  const explicit =
    text.match(new RegExp(`담당(?:자)?\\s*(?:은|는|이|가|:|：)?\\s*${NAMES}\\s*(?:${TITLES})?님?`)) ??
    text.match(new RegExp(`${NAMES}\\s*(?:${TITLES})?님?\\s*담당(?:자)?(?![가-힣])`))
  const a = text.match(new RegExp(`([가-힣]{2,4})\\s*(?:${TITLES})?님`))
  // 이름 없이 "담당자는"만 쓴 경우 "자는" 같은 조사 조각을 이름으로 읽지 않도록 거른다
  if (explicit && !NOT_NAME.test(explicit[1]) && !/^자/.test(explicit[1]) && !/^(?:미정|미지정|없음|추후|모름)$/.test(explicit[1])) {
    for (const n of explicit[1].split(/\s*[,/·&、]\s*/)) {
      if (!n) continue
      const withoutEnding = n.replace(/(?:이야|야|이에요|예요)$/, '')
      assignee_names.push(stripTitle(members.includes(n) || !members.includes(withoutEnding) ? n : withoutEnding))
    }
    text = text.replace(explicit[0], ' ')
  } else if (a && !NOT_NAME.test(a[1]) && !ONLY_TITLE.test(a[1])) {
    assignee_names.push(stripTitle(a[1]))
  } else {
    const b = text.match(new RegExp(`((?:[가-힣]{2,4}\\s*[,/·&、]\\s*)*[가-힣]{2,4})\\s*(?:${TITLES})?님?\\s*(?:은|는|이|가)?\\s*(?:연차|휴가|반차|시간차)`))
    if (b) {
      for (const n of b[1].split(/\s*[,/·&、]\s*/)) {
        if (n && !NOT_NAME.test(n) && !ONLY_TITLE.test(n)) assignee_names.push(stripTitle(n).replace(/씨$/, ''))
      }
    }
  }

  // 문장에 팀원 이름이 그대로 나오면 담당자로 ("이혁 임정민 두 사람" 처럼 구분자 없이 여럿 말해도 인식)
  for (const m of members) {
    if (m.length < 2 || assignee_names.includes(m)) continue
    const re = new RegExp(`(?<![가-힣])${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:${TITLES})?(?:님|씨)?(?:이)?(?:은|는|이|가|과|와|도|를|을|의|랑)?(?![가-힣])`)
    const hit = text.match(re)
    if (hit) {
      assignee_names.push(m)
      text = text.replace(hit[0], ' ')
    }
  }

  // ---- 제목 ----
  const title = tidyTitle(text) || raw.trim()

  const startDate = start ?? today
  const endDate = end && end >= startDate ? end : startDate
  const isLeave = labels.find((l) => l.id === category)?.kind === 'leave'

  return {
    hasDate,
    hasTime,
    assignee_names,
    draft: {
      title,
      category,
      start_date: startDate,
      end_date: endDate,
      start_time: time,
      end_time: endTime,
      is_all_day: isLeave && !time,
      is_completed: false,
      status: 'todo',
      assignee_ids: [],
      memo: null,
    },
  }
}
