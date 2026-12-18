import { useMemo, useState } from 'react'
import { CalendarCheck2, ChevronDown, User, UserPlus, Users, X } from 'lucide-react'
import { DOW, parseDate } from '../lib/dates'
import { useLabels } from '../lib/labels'
import { buildBriefing, type Briefing } from '../lib/briefing'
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

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

/**
 * 오늘의 브리핑: 앱을 하루 처음 열면 뜨는 카드. 팀 전체의 할 일(지연·오늘·이번 주), 오늘 일정, 부재자를 한눈에 보여준다.
 * 담당자와 상관없이 팀 전체 기준이고, 일정마다 종류·날짜·담당자 이름을 보여준다. (담당자 사진은 추후)
 *  · 닫기: 오늘은 다시 안 뜸 (내일 처음 열면 또 뜸)
 *  · 다시 보지 않기: 자동으로 뜨는 것을 끔. 상단 바의 브리핑 버튼으로는 언제든 열 수 있음
 */
export function BriefingModal({ items, today, me, waiting, auto, onAuto, onOpenSchedule, onOpenInvite, onClose }: Props) {
  const { labelOf, kindOf } = useLabels()
  /** 팀: 담당자 구분 없이 전체 (내 것도 포함) */
  const b = useMemo(() => buildBriefing(items, today, kindOf), [items, today, kindOf])
  /** 내 담당: 담당자에 내 이름이 있는 일정만 (위쪽에 먼저 보여줌) */
  const mine = useMemo(() => buildBriefing(items.filter((s) => !!me && s.assignee_names.includes(me)), today, kindOf), [items, today, kindOf, me])
  const total = (x: Briefing) => x.overdue.length + x.soon.length + x.inProgress.length + x.today.length + x.absent.length
  const d = parseDate(today)
  const dateText = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`

  const empty = total(b) === 0

  /** 위쪽 숫자 요약 타일 */
  const Tile = ({ n, label, cls }: { n: number; label: string; cls: string }) => (
    <div className={`flex flex-col items-center rounded-2xl py-2.5 ${n > 0 ? cls : 'bg-slate-50 text-slate-300 dark:bg-neutral-700/40 dark:text-neutral-500'}`}>
      <span className="text-xl font-bold leading-none tabular-nums">{n}</span>
      <span className="mt-1 text-[11px] font-medium">{label}</span>
    </div>
  )

  /** 일정 한 줄: 종류 색 막대 / 제목 + (종류·날짜) / 담당자 이름 / 오른쪽 배지 */
  const row = (s: Schedule, meta: string, right?: React.ReactNode) => {
    const label = labelOf(s.category)
    return (
      <li key={s.id}>
        <button onClick={() => onOpenSchedule(s)} className="flex w-full items-stretch gap-3 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-neutral-700/50">
          <span className={`w-1 shrink-0 rounded-full ${label.style.bar}`} />
          <span className="min-w-0 flex-1">
            <span className="flex items-start gap-2">
              <span className="min-w-0 flex-1 break-words text-sm font-semibold leading-snug">{s.title}</span>
              {right && <span className="mt-0.5 shrink-0">{right}</span>}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className={`font-semibold ${label.style.text}`}>{label.name}</span>
              {meta && <span className="text-slate-400 dark:text-neutral-400">{meta}</span>}
              <span className="ml-auto flex flex-wrap justify-end gap-1">
                {s.assignee_names.length > 0 ? (
                  s.assignee_names.map((n) => (
                    <span key={n} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-neutral-700 dark:text-neutral-200">
                      {n}
                    </span>
                  ))
                ) : (
                  <span className="rounded-full border border-dashed border-amber-300 px-2 py-0.5 text-[11px] text-amber-600 dark:border-amber-500/50 dark:text-amber-400">담당자 없음</span>
                )}
              </span>
            </span>
          </span>
        </button>
      </li>
    )
  }

  const section = (title: string, list: Schedule[], renderRow: (s: Schedule) => React.ReactNode, accent: string) =>
    list.length > 0 && (
      <section className="mt-3 overflow-hidden rounded-2xl border border-line dark:border-neutral-600">
        <h3 className="flex items-center gap-2 border-b border-line bg-slate-50 px-3 py-2 text-xs font-bold dark:border-neutral-600 dark:bg-neutral-700/40">
          <span className={`h-2 w-2 rounded-full ${accent}`} />
          {title}
          <span className="ml-auto font-semibold tabular-nums text-slate-400">{list.length}</span>
        </h3>
        <ul className="divide-y divide-slate-100 dark:divide-neutral-700">{list.map(renderRow)}</ul>
      </section>
    )

  const when = (s: Schedule) => (s.end_date > s.start_date ? `${md(s.start_date)} ~ ${md(s.end_date)}` : md(s.start_date))
  const timeBadge = (s: Schedule) => <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-500 dark:bg-neutral-700 dark:text-neutral-300">{s.start_time ? timeLabel(s) : '종일'}</span>

  const sections = (x: Briefing) => (
    <>
<div className="mt-3 grid grid-cols-4 gap-2">
          <Tile n={x.overdue.length} label="지연" cls="bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300" />
          <Tile n={x.today.length} label="오늘 일정" cls="bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300" />
          <Tile n={x.absent.length} label="부재" cls="bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300" />
<Tile n={x.soon.length} label="이번 주 마감" cls="bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300" />
</div>

          {section('지연', x.overdue, (s) => row(s, `${md(s.end_date)}까지`, <DdayBadge s={s} today={today} always />), 'bg-rose-500')}
          {section(
            '오늘 일정',
            x.today,
            // 마감(할 일)은 D-Day 배지로 표시하고 시간은 작은 글씨로만, 그 외 일정은 시간 배지
            (s) =>
              kindOf(s.category) === 'task'
                ? row(s, s.start_time ? timeLabel(s) : '', <DdayBadge s={s} today={today} always />)
                : row(s, s.end_date > s.start_date ? when(s) : '', timeBadge(s)),
            'bg-brand-500',
          )}
          {section('진행 중인 업무', x.inProgress, (s) => row(s, `${md(s.end_date)}까지`), 'bg-blue-500')}
          {section('부재', x.absent, (s) => row(s, when(s)), 'bg-sky-400')}
          {section('이번 주 마감', x.soon, (s) => row(s, `${md(s.end_date)}까지`, <DdayBadge s={s} today={today} always />), 'bg-amber-400')}
    </>
  )

  /** 아코디언: 한 번에 하나만 펼친다 (하나를 펼치면 다른 하나는 닫힘, 펼친 걸 다시 누르면 둘 다 접힘).
   *  처음에는 내 담당을 펼치고, 내 담당이 없으면 팀 전체를 펼친다. 접어도 제목 줄에 건수 요약을 보여준다 */
  const [opened, setOpened] = useState<'mine' | 'team' | null>(() => (me && total(mine) > 0 ? 'mine' : 'team'))
  const openMine = opened === 'mine'
  const openTeam = opened === 'team'

  const group = (title: string, icon: React.ReactNode, x: Briefing, open: boolean, toggle: () => void, body: React.ReactNode) => {
    const chip = (n: number, label: string, cls: string) => n > 0 && <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${cls}`}>{label} {n}</span>
    return (
      <div className={`mt-3 overflow-hidden rounded-2xl border-2 transition-colors ${open ? 'border-brand-300 dark:border-brand-500/50' : 'border-slate-200 dark:border-neutral-600'}`}>
        <button
          onClick={toggle}
          aria-expanded={open}
          className={`block w-full px-3.5 py-3 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400 ${
            open ? 'bg-brand-50 hover:bg-[#E0F5EA] dark:bg-brand-500/10 dark:hover:bg-brand-500/15' : 'bg-white hover:bg-slate-50 dark:bg-neutral-800 dark:hover:bg-neutral-700/50'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${open ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-500 dark:bg-neutral-700 dark:text-neutral-300'}`}>{icon}</span>
            <span className="whitespace-nowrap text-base font-bold tracking-tight">{title}</span>
            <span data-tip="지연·오늘 일정·부재·이번 주 마감·진행 중을 모두 합한 일정 수 (겹치지 않게 셈)" className="whitespace-nowrap rounded-full bg-slate-200/70 px-2 py-0.5 text-xs font-bold tabular-nums text-slate-600 dark:bg-neutral-600 dark:text-neutral-100">{total(x)}건</span>
            <span className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-slate-500 dark:text-neutral-300">
              {open ? '접기' : '펼치기'}
              <ChevronDown size={18} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </span>
          </span>
          {/* 접었을 때만, 제목 아래 한 줄로 항목별 건수 요약 */}
          {!open && total(x) > 0 && (
            <span className="mt-2 flex flex-wrap items-center gap-1.5 pl-[38px]">
              {chip(x.overdue.length, '지연', 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300')}
              {chip(x.today.length, '오늘', 'bg-brand-50 text-brand-600 dark:bg-brand-500/20 dark:text-brand-300')}
              {chip(x.absent.length, '부재', 'bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-300')}
              {chip(x.soon.length, '이번 주', 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300')}
            </span>
          )}
        </button>
        {open && <div className="px-3 pb-3">{body}</div>}
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="오늘의 브리핑"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex h-[min(88dvh,680px)] w-full max-w-md flex-col rounded-3xl bg-white shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600"
      >
        <div className="px-5 pb-1 pt-5">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-500 text-white">
              <CalendarCheck2 size={22} />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-bold tracking-tight">{me ? `${me}님, 오늘의 브리핑` : '오늘의 브리핑'}</h2>
              <p className="text-xs text-slate-400">{dateText}</p>
            </div>
            <button onClick={onClose} aria-label="닫기" className="self-start rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-700">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-1">
          {waiting > 0 && (
            <button
              onClick={onOpenInvite}
              className="mt-3 flex w-full items-center gap-2 rounded-2xl border border-dashed border-brand-300 px-3 py-2.5 text-left text-sm font-medium text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10"
            >
              <UserPlus size={16} />
              승인을 기다리는 가입 신청 {waiting}건
            </button>
          )}
          {me &&
            group(
              '내 담당',
              <User size={15} />,
              mine,
              openMine,
              () => setOpened(openMine ? null : 'mine'),
              total(mine) === 0 ? <p className="mt-2 rounded-xl bg-slate-50 px-3 py-3 text-center text-xs text-slate-400 dark:bg-neutral-700/40">내 담당으로 챙길 일은 없어요.</p> : sections(mine),
            )}
          {group(
            '팀 전체',
            <Users size={15} />,
            b,
            openTeam,
            () => setOpened(openTeam ? null : 'team'),
            <>
              {sections(b)}
              {b.unassigned > 0 && (
                <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                  담당자가 없는 마감이 {b.unassigned}건 있어요. 일정을 눌러 담당자를 정해 주세요.
                </p>
              )}
            </>,
          )}
          {empty && waiting === 0 && <p className="py-12 text-center text-sm text-slate-400">오늘은 챙길 일이 없어요. 좋은 하루 보내세요.</p>}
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
          <button onClick={onClose} className="ml-auto rounded-xl bg-brand-500 px-6 py-2 text-sm font-semibold text-white hover:bg-brand-600">
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}
