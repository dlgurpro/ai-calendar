/** 라벨 id */
export type Category = string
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
  /** 담당자의 계정 id(team_members.user_id) 목록. 저장되는 값이며 권한 판단에도 이 값을 쓴다 */
  assignee_ids: string[]
  /** 담당자 이름. 화면에 보여주려고 팀원 목록에서 id 로 찾아 채우는 값이라 DB 에는 없고 직접 고치지 않는다 */
  assignee_names: string[]
  memo: string | null
}

export type NewSchedule = Omit<Schedule, 'id' | 'team_id' | 'assignee_names'>

/** 라벨(업무 종류) 색상표. Tailwind가 클래스를 찾을 수 있도록 문자열을 전부 풀어서 적어야 합니다. */
/** 팀원(로그인 계정의 이름·사진). 담당자는 이 목록에서 고른다 */
/** left: 팀을 떠난 팀원. 옛 일정의 담당자 이름을 보여주려고 목록에는 있지만 새로 담당자로 고를 수는 없다 */
export interface Member { id: string; name: string; avatar_url: string | null; left?: boolean }

export interface ColorStyle { name: string; bar: string; dot: string; text: string; soft: string; ring: string; swatch: string; chip: string }
export const COLORS = {
  red: { name: '빨강', bar: 'bg-red-500', dot: 'bg-red-500', text: 'text-red-600 dark:text-red-400', soft: 'bg-red-50 dark:bg-red-500/10', ring: 'ring-red-200 dark:ring-red-500/30', swatch: 'bg-red-500', chip: 'border-red-300 text-red-700 dark:border-red-500/50 dark:text-red-300' },
  orange: { name: '주황', bar: 'bg-orange-500', dot: 'bg-orange-500', text: 'text-orange-600 dark:text-orange-400', soft: 'bg-orange-50 dark:bg-orange-500/10', ring: 'ring-orange-200 dark:ring-orange-500/30', swatch: 'bg-orange-500', chip: 'border-orange-300 text-orange-700 dark:border-orange-500/50 dark:text-orange-300' },
  amber: { name: '노랑', bar: 'bg-amber-500', dot: 'bg-amber-500', text: 'text-amber-600 dark:text-amber-400', soft: 'bg-amber-50 dark:bg-amber-500/10', ring: 'ring-amber-200 dark:ring-amber-500/30', swatch: 'bg-amber-500', chip: 'border-amber-300 text-amber-700 dark:border-amber-500/50 dark:text-amber-300' },
  green: { name: '초록', bar: 'bg-green-500', dot: 'bg-green-500', text: 'text-green-600 dark:text-green-400', soft: 'bg-green-50 dark:bg-green-500/10', ring: 'ring-green-200 dark:ring-green-500/30', swatch: 'bg-green-500', chip: 'border-green-300 text-green-700 dark:border-green-500/50 dark:text-green-300' },
  teal: { name: '청록', bar: 'bg-teal-500', dot: 'bg-teal-500', text: 'text-teal-600 dark:text-teal-400', soft: 'bg-teal-50 dark:bg-teal-500/10', ring: 'ring-teal-200 dark:ring-teal-500/30', swatch: 'bg-teal-500', chip: 'border-teal-300 text-teal-700 dark:border-teal-500/50 dark:text-teal-300' },
  sky: { name: '하늘', bar: 'bg-sky-500', dot: 'bg-sky-500', text: 'text-sky-600 dark:text-sky-400', soft: 'bg-sky-50 dark:bg-sky-500/10', ring: 'ring-sky-200 dark:ring-sky-500/30', swatch: 'bg-sky-500', chip: 'border-sky-300 text-sky-700 dark:border-sky-500/50 dark:text-sky-300' },
  blue: { name: '파랑', bar: 'bg-blue-500', dot: 'bg-blue-500', text: 'text-blue-600 dark:text-blue-400', soft: 'bg-blue-50 dark:bg-blue-500/10', ring: 'ring-blue-200 dark:ring-blue-500/30', swatch: 'bg-blue-500', chip: 'border-blue-300 text-blue-700 dark:border-blue-500/50 dark:text-blue-300' },
  violet: { name: '보라', bar: 'bg-violet-500', dot: 'bg-violet-500', text: 'text-violet-600 dark:text-violet-400', soft: 'bg-violet-50 dark:bg-violet-500/10', ring: 'ring-violet-200 dark:ring-violet-500/30', swatch: 'bg-violet-500', chip: 'border-violet-300 text-violet-700 dark:border-violet-500/50 dark:text-violet-300' },
  pink: { name: '분홍', bar: 'bg-pink-500', dot: 'bg-pink-500', text: 'text-pink-600 dark:text-pink-400', soft: 'bg-pink-50 dark:bg-pink-500/10', ring: 'ring-pink-200 dark:ring-pink-500/30', swatch: 'bg-pink-500', chip: 'border-pink-300 text-pink-700 dark:border-pink-500/50 dark:text-pink-300' },
  slate: { name: '회색', bar: 'bg-slate-500', dot: 'bg-slate-500', text: 'text-slate-600 dark:text-slate-400', soft: 'bg-slate-50 dark:bg-slate-500/10', ring: 'ring-slate-200 dark:ring-slate-500/30', swatch: 'bg-slate-500', chip: 'border-slate-300 text-slate-700 dark:border-slate-500/50 dark:text-slate-300' },
} satisfies Record<string, ColorStyle>
export type ColorKey = keyof typeof COLORS

/**
 * 라벨 유형
 * - normal: 일반 일정 (점으로만 표시)
 * - task: 할 일 (체크·D-day·보드 칸반에 표시)
 * - leave: 부재 (연차·휴가, 사이드 패널의 부재자 목록에 표시)
 */
export type LabelKind = 'normal' | 'task' | 'leave'
export const KIND_LABEL: Record<LabelKind, string> = { normal: '일정', task: '할 일', leave: '부재' }

export interface Label {
  id: string
  name: string
  color: ColorKey
  kind: LabelKind
}

/** 'etc'는 삭제된 라벨의 일정이 옮겨가는 기본 라벨이므로 삭제할 수 없습니다. */
export const FALLBACK_LABEL_ID = 'etc'

/** 팀 생성 시 기본 라벨. id는 기존 데이터(category 값)와 호환됩니다. */
export const DEFAULT_LABELS: Label[] = [
  { id: 'deadline', name: '마감', color: 'orange', kind: 'task' },
  { id: 'work', name: '업무', color: 'blue', kind: 'task' },
  { id: 'meeting', name: '회의', color: 'violet', kind: 'normal' },
  { id: 'visit', name: '방문', color: 'red', kind: 'normal' },
  { id: 'edu', name: '교육', color: 'green', kind: 'normal' },
  { id: 'event', name: '행사', color: 'amber', kind: 'normal' },
  { id: 'leave', name: '연차', color: 'teal', kind: 'leave' },
  { id: 'vacation', name: '휴가', color: 'pink', kind: 'leave' },
  { id: 'etc', name: '기타', color: 'slate', kind: 'normal' },
]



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

/** 날짜에 따라 상태가 저절로 바뀌는 기본 종류: 교육·행사·연차·휴가. DB 의 auto_schedule_status 와 같은 규칙 */
export const AUTO_STATUS = new Set(['edu', 'event', 'leave', 'vacation'])

/** 시작했으면 진행 중, 끝났으면 완료로 바꿔 돌려준다. 앞으로만 넘긴다 (데모 모드용. Supabase 모드는 DB 함수가 처리) */
export function autoStatus(s: Schedule, now = new Date()): Schedule {
  if (s.status === 'done' || !AUTO_STATUS.has(s.category)) return s
  const at = (date: string, time: string) => {
    const d = new Date(`${date}T00:00`)
    const [h, m] = time.split(':').map(Number)
    d.setHours(h, m)
    return d
  }
  if (at(s.end_date, (!s.is_all_day && s.end_time) || '24:00') <= now) return { ...s, status: 'done', is_completed: true }
  if (at(s.start_date, (!s.is_all_day && s.start_time) || '00:00') <= now) return { ...s, status: 'in_progress' }
  return s
}

/** 달력에서 막대(Bar)로 그리는 일정: 종일 또는 연속(여러 날) */
export const isBar = (s: Schedule) => s.is_all_day || s.end_date > s.start_date
