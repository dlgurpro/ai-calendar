import { useMemo } from 'react'
import { CalendarCheck2, UserPlus, X } from 'lucide-react'
import { DOW, parseDate } from '../lib/dates'
import { useLabels } from '../lib/labels'
import { buildBriefing } from '../lib/briefing'
import type { Schedule } from '../lib/types'
import { DdayBadge, timeLabel } from './common'

interface Props {
  items: Schedule[]
  today: string
  /** 로그인한 사람 이름. 인사말에만 쓴다 (브리핑 내용은 담당자와 상관없이 팀 전체). 모르면 null */
  me: string | null
  /** 승인할 가입 신청 건수 (팀장·관리자만 값이 있음) */
  waiting: number
  /** 하루에 한 번 자동으로 띄우는 기능이 켜져 있는가 */
  auto: boolean
  onAuto: (on: boolean) => void
  onOpenSchedule: (s: Schedule) => void
  onOpenInvite: () => void
  onClose: () => void
}

/**
 * 오늘의 브리핑: 앱을 하루 처음 열면 뜨는 카드. 팀 전체의 할 일(지연·오늘·이번 주), 오늘 일정, 부재자를 한눈에 보여준다. (담당자와 상관없이, 줄마다 담당자 이름 표시)
 *  · 닫기: 오늘은 다시 안 뜸 (내일 처음 열면 또 뜸)
 *  · 다시 보지 않기: 자동으로 뜨는 것을 끔. 상단 바의 브리핑 버튼으로는 언제든 열 수 있음
 */
export function BriefingModal({ items, today, me, waiting, auto, onAuto, onOpenSchedule, onOpenInvite, onClose }: Props) {
  const { labelOf, kindOf } = useLabels()
  const b = useMemo(() => buildBriefing(items, today, kindOf), [items, today, kindOf])
  const d = parseDate(today)
  const dateText = `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`

  const urgent = b.overdue.length + b.dueToday.length
  const total = urgent + b.soon.length + b.inProgress.length + b.today.length
  const summary = [
    b.overdue.length > 0 && `지연 ${b.overdue.length}`,
    b.dueToday.length > 0 && `오늘 마감 ${b.dueToday.length}`,
    b.today.length > 0 && `일정 ${b.today.length}`,
    b.absent.length > 0 && `부재 ${b.absent.length}`,
  ].filter(Boolean)

  const row = (s: Schedule, right?: React.ReactNode) => (
    <li key={s.id}>
      <button
        onClick={() => onOpenSchedule(s)}
        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-neutral-700/60"
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${labelOf(s.category).style.dot}`} />
        <span className="min-w-0 flex-1 truncate text-sm">{s.title}</span>
        {s.assignee_names.length > 0 && kindOf(s.category) !== 'leave' && (
          <span className="max-w-[7rem] shrink-0 truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-neutral-700 dark:text-neutral-300">{s.assignee_names.join(', ')}</span>
        )}
        {right}
      </button>
    </li>
  )
  const section = (title: string, list: Schedule[], right: (s: Schedule) => React.ReactNode, tone = '') =>
    list.length > 0 && (
      <section className="mt-4">
        <h3 className={`mb-1 flex items-center gap-1.5 px-2 text-xs font-bold ${tone || 'text-slate-500 dark:text-neutral-400'}`}>
          {title} <span className="rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-500 dark:bg-neutral-700 dark:text-neutral-300">{list.length}</span>
        </h3>
        <ul>{list.map((s) => row(s, right(s)))}</ul>
      </section>
    )
  const mono = (t: string) => <span className="shrink-0 font-mono text-xs text-slate-400">{t}</span>
  const md = (s: Schedule) => mono(s.end_date.slice(5).replace('-', '/'))

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="오늘의 브리핑"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full max-w-md flex-col rounded-3xl bg-white shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600"
      >
        <div className="px-5 pb-3 pt-5">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-500 text-white">
              <CalendarCheck2 size={22} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-base font-bold">{me ? `${me}님, 오늘의 브리핑` : '오늘의 브리핑'}</h2>
              <p className="text-xs text-slate-400">{dateText}</p>
            </div>
            <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-700">
              <X size={18} />
            </button>
          </div>
          {summary.length > 0 && <p className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">{summary.join(' · ')}</p>}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {waiting > 0 && (
            <button
              onClick={onOpenInvite}
              className="mx-2 mt-1 flex w-[calc(100%-1rem)] items-center gap-2 rounded-xl border border-dashed border-brand-300 px-3 py-2 text-left text-sm font-medium text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
            >
              <UserPlus size={16} />
              승인을 기다리는 가입 신청 {waiting}건
            </button>
          )}
          {section('지연된 마감', b.overdue, (s) => <DdayBadge s={s} today={today} always />, 'text-rose-600 dark:text-rose-400')}
          {section('오늘 마감', b.dueToday, (s) => (s.start_time ? mono(timeLabel(s)) : null), 'text-rose-500 dark:text-rose-400')}
          {section('오늘 일정', b.today, (s) => (s.start_time ? mono(timeLabel(s)) : mono('종일')))}
          {section('이번 주 마감', b.soon, (s) => <DdayBadge s={s} today={today} always />)}
          {section('진행 중인 업무', b.inProgress, md)}
          {section('오늘 부재', b.absent, (s) => (s.end_date > s.start_date ? mono(`~${s.end_date.slice(5).replace('-', '/')}`) : null))}
          {b.unassigned > 0 && <p className="mx-2 mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">담당자가 없는 마감 {b.unassigned}건이 있어요. 담당자를 정해 주세요.</p>}
          {total === 0 && b.absent.length === 0 && waiting === 0 && <p className="py-10 text-center text-sm text-slate-400">오늘은 챙길 일이 없어요. 좋은 하루 보내세요.</p>}
        </div>

        <div className="flex items-center gap-2 border-t border-line px-5 py-3 dark:border-neutral-600">
          <button
            onClick={() => {
              onAuto(!auto)
              if (auto) onClose()
            }}
            className="text-xs font-medium text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline dark:hover:text-neutral-200"
          >
            {auto ? '다시 보지 않기' : '앱을 열 때 자동으로 보기'}
          </button>
          <button onClick={onClose} className="ml-auto rounded-xl bg-brand-500 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-600">
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}
