import type { Category, NewSchedule } from './types'
import { addDays, fmt, parseDate, todayStr } from './dates'

export interface ParsedInput {
  draft: NewSchedule
  /** 날짜를 입력에서 찾았는지 */
  hasDate: boolean
  hasTime: boolean
}

const WEEKDAY: Record<string, number> = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 }

const CATEGORY_RULES: [Category, RegExp][] = [
  ['leave', /연차|휴가|반차|시간차|부재/],
  ['deadline', /마감|제출|보고|기한/],
  ['work', /방문|상담|회의|면접|워크샵|워크숍|행사|교육|미팅/],
]

function pad(n: number) {
  return String(n).padStart(2, '0')
}

/** 자연어 한 줄 → 일정 초안 (1차 정규식 파싱). 이후 Edge Function(AI)로 대체/보강 가능하도록 순수 함수로 유지 */
export function parseInput(raw: string, today = todayStr()): ParsedInput {
  let text = ` ${raw.trim()} `
  const cut = (re: RegExp) => {
    text = text.replace(re, ' ')
  }
  const year = Number(today.slice(0, 4))
  const todayDate = parseDate(today)

  let start: string | null = null
  let end: string | null = null
  let m: RegExpMatchArray | null

  // ---- 날짜 ----
  const monthDay = (mo: number, d: number) => {
    let y = year
    // 이미 한참 지난 날짜(2개월 이상 전)면 내년으로 간주
    const cand = new Date(y, mo - 1, d)
    if (cand.getTime() < todayDate.getTime() - 60 * 86400000) y += 1
    return `${y}-${pad(mo)}-${pad(d)}`
  }

  if ((m = text.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/))) {
    start = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
    cut(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/)
  } else if ((m = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) {
    start = monthDay(+m[1], +m[2])
    cut(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/)
    // 범위: "12월 24일부터 27일까지" / "12월 24일~27일"
    const r = text.match(/^\s*(?:부터|~|-)\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*일\s*(?:까지)?/)
    if (r) {
      const mo = r[1] ? +r[1] : +start.slice(5, 7)
      end = `${start.slice(0, 4)}-${pad(mo)}-${pad(+r[2])}`
      text = text.replace(r[0], ' ')
    }
  } else if ((m = text.match(/(?<![\d:])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d:])/))) {
    start = monthDay(+m[1], +m[2])
    cut(/(?<![\d:])(\d{1,2})\s*\/\s*(\d{1,2})(?![\d:])/)
  } else if ((m = text.match(/(다음\s*주|이번\s*주|담주|차주)\s*([일월화수목금토])요일?/))) {
    const base = todayDate.getDay()
    const target = WEEKDAY[m[2]]
    const weekShift = /이번/.test(m[1]) ? 0 : 7
    const mondayOffset = -((base + 6) % 7) // 이번 주 월요일
    const targetOffset = (target + 6) % 7
    start = addDays(today, mondayOffset + weekShift + targetOffset)
    cut(/(다음\s*주|이번\s*주|담주|차주)\s*([일월화수목금토])요일?/)
  } else if ((m = text.match(/(오늘|내일|모레|글피)/))) {
    start = addDays(today, { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 }[m[1] as '오늘'])
    cut(/(오늘|내일|모레|글피)/)
  } else if ((m = text.match(/(?<![\d:])(\d{1,2})\s*일(?=\s)/))) {
    // "24일 ..." (이번 달, 지났으면 다음 달)
    const d = new Date(year, todayDate.getMonth(), +m[1])
    if (d.getTime() < todayDate.getTime()) d.setMonth(d.getMonth() + 1)
    start = fmt(d)
    cut(/(?<![\d:])(\d{1,2})\s*일(?=\s)/)
  }
  const hasDate = start !== null

  // ---- 시간 ----
  let time: string | null = null
  const hm = (h: number, min: number, ampm?: string) => {
    if (ampm === '오후' && h < 12) h += 12
    if (ampm === '오전' && h === 12) h = 0
    if (!ampm && h >= 1 && h <= 6) h += 12 // "2시" → 오후로 추정
    return `${pad(h)}:${pad(min)}`
  }
  if ((m = text.match(/(오전|오후|아침|저녁)?\s*(\d{1,2})\s*시\s*(?:(\d{1,2})\s*분|(반))?/))) {
    const ap = m[1] === '아침' ? '오전' : m[1] === '저녁' ? '오후' : m[1]
    time = hm(+m[2], m[4] ? 30 : m[3] ? +m[3] : 0, ap)
    cut(/(오전|오후|아침|저녁)?\s*(\d{1,2})\s*시\s*(?:(\d{1,2})\s*분|(반))?/)
  } else if ((m = text.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/))) {
    time = `${pad(+m[1])}:${m[2]}`
    cut(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/)
  }
  const hasTime = time !== null

  // ---- 카테고리 ----
  const full = raw
  let category: Category = 'etc'
  for (const [c, re] of CATEGORY_RULES) {
    if (re.test(full)) {
      category = c
      break
    }
  }

  // ---- 담당자: "정민 연차", "신현주 반차" ----
  const assignee_names: string[] = []
  const who = full.match(/([가-힣]{2,4})\s*(?:님|주임님|팀장님)?\s*(연차|휴가|반차|시간차)/)
  if (who && !/(내일|오늘|모레|다음|이번|오전|오후)/.test(who[1])) assignee_names.push(who[1])

  // ---- 제목 ----
  const title = text.replace(/\s+/g, ' ').replace(/^(에|은|는|에서)\s/, '').trim() || raw.trim()

  const startDate = start ?? today
  const endDate = end && end >= startDate ? end : startDate
  const isLeave = category === 'leave'

  return {
    hasDate,
    hasTime,
    draft: {
      title,
      category,
      start_date: startDate,
      end_date: endDate,
      start_time: time,
      end_time: null,
      is_all_day: isLeave && !time,
      is_completed: false,
      status: 'todo',
      assignee_names,
      memo: null,
    },
  }
}
