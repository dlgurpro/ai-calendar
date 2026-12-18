import { buildBriefing } from './briefing.ts'
import type { Schedule } from './types.ts'

const TODAY = '2026-12-18'
const kinds: Record<string, 'task' | 'leave' | 'normal'> = { deadline: 'task', work: 'task', leave: 'leave', vacation: 'leave', meeting: 'normal', etc: 'normal' }
const kindOf = (c: string) => kinds[c] ?? 'normal'
let n = 0
const s = (title: string, category: string, start: string, o: Partial<Schedule> = {}): Schedule => ({
  id: `t${++n}`, team_id: 'x', title, category, start_date: start, end_date: o.end_date ?? start, start_time: null, end_time: null,
  is_all_day: false, is_completed: false, status: 'todo', assignee_names: [], assignee_ids: o.assignee_names ?? [], memo: null, ...o,
})

const items: Schedule[] = [
  s('지연 마감', 'deadline', '2026-12-15', { assignee_names: ['이혁'] }),
  s('남의 지연 마감', 'deadline', '2026-12-15', { assignee_names: ['정민'] }),
  s('오늘 마감', 'deadline', TODAY, { assignee_names: ['이혁', '정민'] }),
  s('3일 뒤 마감', 'deadline', '2026-12-21', { assignee_names: ['이혁'] }),
  s('8일 뒤 마감', 'deadline', '2026-12-26', { assignee_names: ['이혁'] }),
  s('끝낸 마감', 'deadline', TODAY, { assignee_names: ['이혁'], is_completed: true, status: 'done' }),
  s('진행 업무', 'work', '2026-12-30', { assignee_names: ['이혁'], status: 'in_progress' }),
  s('오늘 마감 진행중', 'work', TODAY, { assignee_names: ['이혁'], status: 'in_progress' }),
  s('내 회의', 'meeting', TODAY, { assignee_names: ['이혁'], start_time: '14:00' }),
  s('진행 중인 오늘 회의', 'meeting', TODAY, { assignee_names: ['이혁'], start_time: '16:00', status: 'in_progress' }),
  s('남의 회의', 'meeting', TODAY, { assignee_names: ['정민'], start_time: '10:00' }),
  s('담당 없는 행사', 'etc', TODAY, { start_time: '09:00' }),
  s('여러 날 회의', 'meeting', '2026-12-17', { end_date: '2026-12-19', assignee_names: ['이혁'] }),
  s('정은 연차', 'leave', '2026-12-17', { end_date: '2026-12-19', assignee_names: ['정은'] }),
  s('어제 연차', 'leave', '2026-12-17', { assignee_names: ['채연'] }),
  s('담당 없는 마감', 'deadline', '2026-12-20'),
  s('담당 없는 먼 마감', 'deadline', '2027-01-30'),
]

let pass = 0, fail = 0
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  ok ? pass++ : (fail++, console.log(`FAIL ${name}\n  기대: ${JSON.stringify(want)}\n  실제: ${JSON.stringify(got)}`))
}
const t = (l: Schedule[]) => l.map((x) => x.title)

const b = buildBriefing(items, TODAY, kindOf)
eq('지연: 담당자와 상관없이 전체', t(b.overdue), ['지연 마감', '남의 지연 마감'])
eq('7일 안 마감 (8일 뒤·너무 먼 것 제외, 담당 없는 것 포함)', t(b.soon), ['담당 없는 마감', '3일 뒤 마감'])
eq('진행 중 (이미 위에 나온 것 제외)', t(b.inProgress), ['진행 업무'])
eq('오늘 일정: 전체·여러 날·오늘 마감(끝낸 것 제외, 진행 중 포함) 합침', t(b.today).sort(), ['내 회의', '남의 회의', '담당 없는 행사', '여러 날 회의', '오늘 마감', '오늘 마감 진행중', '진행 중인 오늘 회의'].sort())
eq('오늘 일정 시간순 앞쪽', t(b.today).slice(0, 3), ['담당 없는 행사', '남의 회의', '내 회의'])
eq('진행 중: 다른 구역에 이미 나온 것은 제외 (오늘 회의가 두 번 세어지지 않음)', t(b.inProgress), ['진행 업무'])
eq('구역끼리 겹치지 않음 (건수 합 = 서로 다른 일정 수)', (() => { const all = [...b.overdue, ...b.soon, ...b.inProgress, ...b.today, ...b.absent].map((x) => x.id); return all.length === new Set(all).size })(), true)
eq('부재자: 오늘 걸친 연차만', t(b.absent), ['정은 연차'])
eq('담당 없는 7일 내 마감 건수', b.unassigned, 1)

const none = buildBriefing([], TODAY, kindOf)
eq('빈 데이터', [none.overdue.length, none.soon.length, none.inProgress.length, none.today.length, none.absent.length, none.unassigned], [0, 0, 0, 0, 0, 0])

console.log(`${pass}/${pass + fail} 통과`)
if (fail) process.exit(1)
