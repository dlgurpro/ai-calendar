export const DOW = ['일', '월', '화', '수', '목', '금', '토']

const pad = (n: number) => String(n).padStart(2, '0')
export const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const todayStr = () => fmt(new Date())
export const addDays = (s: string, n: number) => {
  const d = parseDate(s)
  d.setDate(d.getDate() + n)
  return fmt(d)
}
export const addMonths = (s: string, n: number) => {
  const d = parseDate(s)
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  return fmt(d)
}
export const diffDays = (a: string, b: string) =>
  Math.round((parseDate(a).getTime() - parseDate(b).getTime()) / 86400000)

/** 일요일 시작 6주 격자 */
export function monthGrid(cursor: string): string[][] {
  const d = parseDate(cursor)
  const first = new Date(d.getFullYear(), d.getMonth(), 1)
  const start = addDays(fmt(first), -first.getDay())
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, i) => addDays(start, w * 7 + i)))
}

export function weekOf(cursor: string): string[] {
  const start = addDays(cursor, -parseDate(cursor).getDay())
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export const monthOf = (s: string) => s.slice(0, 7)
export const dayNum = (s: string) => Number(s.slice(8, 10))

export function koDate(s: string) {
  const d = parseDate(s)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`
}

export const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')

/** 오전/오후 12시간제 (예: 14:00 → 오후 2:00) */
export function ampm(t: string | null) {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${h < 12 ? '오전' : '오후'} ${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')}`
}

/** 마감 D-day 계산: 양수=남음, 0=오늘, 음수=지연 */
export function ddayInfo(end: string, today = todayStr()) {
  const diff = diffDays(end, today)
  const label = diff === 0 ? 'D-Day' : diff > 0 ? `D-${diff}` : `D+${-diff}`
  return { diff, label }
}
