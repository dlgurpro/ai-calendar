import { diffDays } from './dates'
import type { LabelKind, Schedule } from './types'

export interface Briefing {
  /** 마감이 지났는데 끝나지 않은 할 일 (오래된 순) */
  overdue: Schedule[]
  /** 내일~7일 안에 마감인 할 일 */
  soon: Schedule[]
  /** 진행 중인 업무 (다른 구역에 이미 나온 것은 뺌: 구역끼리 겹치지 않으므로 건수를 더하면 일정 수가 됨) */
  inProgress: Schedule[]
  /** 오늘 일정: 오늘 걸친 일반 일정 + 오늘이 마감인 끝나지 않은 할 일 (부재 제외, 시간 순) */
  today: Schedule[]
  /** 오늘 부재 중인 팀원의 연차·휴가 일정 */
  absent: Schedule[]
  /** 담당자가 없는 끝나지 않은 할 일 중 7일 안에 마감(지연 포함)인 건수 */
  unassigned: number
}

/**
 * 오늘의 브리핑 내용을 계산한다. (순수 함수)
 *  · 담당자와 상관없이 팀 전체 일정을 대상으로 한다. (누가 맡았는지는 화면에서 줄마다 따로 보여준다)
 *  · kindOf: 업무 종류(라벨) → task(할 일)·leave(부재)·normal
 */
export function buildBriefing(items: Schedule[], today: string, kindOf: (category: string) => LabelKind): Briefing {
  const covers = (s: Schedule) => s.start_date <= today && s.end_date >= today
  const byEnd = (a: Schedule, b: Schedule) => a.end_date.localeCompare(b.end_date) || (a.start_time ?? '99').localeCompare(b.start_time ?? '99')

  const open = items.filter((s) => kindOf(s.category) === 'task' && !s.is_completed)
  const overdue = open.filter((s) => diffDays(s.end_date, today) < 0).sort(byEnd)
  const dueToday = open.filter((s) => diffDays(s.end_date, today) === 0).sort(byEnd)
  const soon = open.filter((s) => diffDays(s.end_date, today) > 0 && diffDays(s.end_date, today) <= 7).sort(byEnd)
  const todayList = [...items.filter((s) => covers(s) && kindOf(s.category) === 'normal'), ...dueToday]
    .sort((a, b) => (a.start_time ?? '99').localeCompare(b.start_time ?? '99'))
  const absent = items.filter((s) => covers(s) && kindOf(s.category) === 'leave')
  // 진행 중: 위 구역(지연·오늘 일정·이번 주 마감·부재)에 이미 나온 일정은 빼서 한 일정이 두 번 세어지지 않게 한다
  const listed = new Set([...overdue, ...todayList, ...soon, ...absent].map((s) => s.id))
  const inProgress = items.filter((s) => s.status === 'in_progress' && !listed.has(s.id)).sort(byEnd)
  const unassigned = open.filter((s) => s.assignee_names.length === 0 && diffDays(s.end_date, today) <= 7).length

  return { overdue, soon, inProgress, today: todayList, absent, unassigned }
}
