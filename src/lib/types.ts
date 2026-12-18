export type Category = 'deadline' | 'work' | 'leave' | 'etc'
export type Status = 'todo' | 'in_progress' | 'done'

export interface Schedule {
  id: string
  team_id: string
  title: string
  category: Category
  start_date: string // YYYY-MM-DD
  end_date: string
  start_time: string | null // HH:MM
  end_time: string | null
  is_all_day: boolean
  is_completed: boolean
  status: Status
  assignee_names: string[]
  memo: string | null
}

export type NewSchedule = Omit<Schedule, 'id' | 'team_id'>

export const CATEGORY_STYLE: Record<
  Category,
  { label: string; bar: string; dot: string; text: string; soft: string; ring: string }
> = {
  deadline: {
    label: '마감',
    bar: 'bg-rose-500',
    dot: 'bg-rose-500',
    text: 'text-rose-600 dark:text-rose-400',
    soft: 'bg-rose-50 dark:bg-rose-500/10',
    ring: 'ring-rose-200 dark:ring-rose-500/30',
  },
  work: {
    label: '업무',
    bar: 'bg-sky-500',
    dot: 'bg-sky-500',
    text: 'text-sky-600 dark:text-sky-400',
    soft: 'bg-sky-50 dark:bg-sky-500/10',
    ring: 'ring-sky-200 dark:ring-sky-500/30',
  },
  leave: {
    label: '연차',
    bar: 'bg-emerald-500',
    dot: 'bg-emerald-500',
    text: 'text-emerald-600 dark:text-emerald-400',
    soft: 'bg-emerald-50 dark:bg-emerald-500/10',
    ring: 'ring-emerald-200 dark:ring-emerald-500/30',
  },
  etc: {
    label: '기타',
    bar: 'bg-slate-400',
    dot: 'bg-slate-400',
    text: 'text-slate-600 dark:text-slate-300',
    soft: 'bg-slate-100 dark:bg-slate-700/40',
    ring: 'ring-slate-200 dark:ring-slate-600',
  },
}

export const STATUS_LABEL: Record<Status, string> = {
  todo: '할 일',
  in_progress: '진행 중',
  done: '완료',
}

/**
 * status ↔ is_completed 양방향 동기화.
 * - status가 바뀌면 is_completed = (status === 'done')
 * - is_completed가 바뀌면 체크 시 'done', 해제 시 (done이었다면) 'todo'
 */
export function syncStatus(prev: Pick<Schedule, 'status' | 'is_completed'>, patch: Partial<Schedule>): Partial<Schedule> {
  const out = { ...patch }
  if (patch.status !== undefined && patch.status !== prev.status) {
    out.is_completed = patch.status === 'done'
  } else if (patch.is_completed !== undefined && patch.is_completed !== prev.is_completed) {
    out.status = patch.is_completed ? 'done' : prev.status === 'done' ? 'todo' : prev.status
  }
  return out
}

/** 달력에서 막대(Bar)로 그리는 일정: 종일 또는 연속(여러 날) */
export const isBar = (s: Schedule) => s.is_all_day || s.end_date > s.start_date
