import { useEffect, useRef, useState } from 'react'
import { Bell, CalendarClock, CalendarPlus, CalendarX, ListX, MessageCircle, Trash2, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Member, Schedule } from '../lib/types'
import { ConfirmDialog } from './ConfirmDialog'

type CommentRow = { id: string; read_at: string | null; created_at: string; schedule_comments: { schedule_id: string; author_id: string; body: string; schedules: { title: string } | null } | null }
type AssignmentRow = { id: string; read_at: string | null; created_at: string; schedule_id: string | null; schedule_title: string | null; schedule_summary: string | null; event_type: 'created' | 'updated' | 'deleted'; schedules: { title: string } | null }
type Notification = { id: string; kind: 'comment' | 'assignment'; eventType?: 'created' | 'updated' | 'deleted'; read_at: string | null; created_at: string; scheduleId?: string; title: string; detail: string }

export function CommentNotifications({ meId, teamId, members, items, onOpen, guest = false }: { meId: string | null; teamId: string | null; members: Member[]; items: Schedule[]; onOpen: (s: Schedule, showComments: boolean) => void; guest?: boolean }) {
  const [rows, setRows] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [readCount, setReadCount] = useState(0)
  const [confirmClearRead, setConfirmClearRead] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const readingRef = useRef(new Set<string>())
  useEffect(() => {
    if (guest || !supabase || !meId || !teamId) { setRows([]); return }
    const sb = supabase
    let alive = true
    let loading = false
    let reloadQueued = false
    const load = async () => {
      if (loading) { reloadQueued = true; return }
      loading = true
      try {
      const [comments, assignmentResult] = await Promise.all([
        sb.from('comment_notifications').select('id,read_at,created_at,schedule_comments(schedule_id,author_id,body,schedules(title))').eq('recipient_id', meId).order('created_at', { ascending: false }).limit(100),
        sb.from('schedule_assignment_notifications').select('id,read_at,created_at,schedule_id,schedule_title,schedule_summary,event_type,schedules(title)').eq('recipient_id', meId).order('created_at', { ascending: false }).limit(100),
      ])
      const [commentUnread, assignmentUnread, commentRead, assignmentRead] = await Promise.all([
        sb.from('comment_notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', meId).is('read_at', null),
        sb.from('schedule_assignment_notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', meId).is('read_at', null),
        sb.from('comment_notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', meId).not('read_at', 'is', null),
        sb.from('schedule_assignment_notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', meId).not('read_at', 'is', null),
      ])
      // 이전 DB에는 event_type 컬럼이 없을 수 있으므로 기존 일정 알림 조회로 되돌립니다.
      const assignments = assignmentResult.error
        ? await sb.from('schedule_assignment_notifications').select('id,read_at,created_at,schedule_id,schedules(title)').eq('recipient_id', meId).order('created_at', { ascending: false }).limit(100)
        : assignmentResult
      if (!alive) return
      setError(comments.error && assignments.error ? '알림을 불러오지 못했어요.' : comments.error ? '댓글 알림을 불러오지 못했어요.' : assignments.error ? '일정 알림을 불러오지 못했어요. 데이터베이스 설정을 확인해 주세요.' : '')
      const commentRows = (comments.data as unknown as CommentRow[] | null)?.map((n): Notification => ({ id: n.id, kind: 'comment', read_at: n.read_at, created_at: n.created_at, scheduleId: n.schedule_comments?.schedule_id, title: n.schedule_comments?.schedules?.title ?? '일정', detail: `${members.find((m) => m.id === n.schedule_comments?.author_id)?.name ?? '팀원'}: ${n.schedule_comments?.body ?? ''}` })) ?? []
      const assignmentRows = (assignments.data as unknown as AssignmentRow[] | null)?.map((n): Notification => {
        const scheduleTitle = n.schedule_title ?? n.schedules?.title ?? null
        const action = n.event_type === 'deleted' ? '일정이 삭제됐어요' : n.event_type === 'updated' ? '일정이 수정됐어요' : '새 일정 담당자로 지정됐어요'
        const summary = n.schedule_summary ?? ''
        const summaryDetail = scheduleTitle && summary.startsWith(`${scheduleTitle} · `) ? summary.slice(scheduleTitle.length + 3) : summary
        return {
          id: n.id,
          kind: 'assignment',
          eventType: n.event_type,
          read_at: n.read_at,
          created_at: n.created_at,
          scheduleId: n.schedule_id ?? undefined,
          title: scheduleTitle ?? action,
          detail: summaryDetail,
        }
      }) ?? []
      setRows([...commentRows, ...assignmentRows].sort((a, b) => b.created_at.localeCompare(a.created_at)))
      setUnreadCount(
        Math.max(commentUnread.count ?? 0, commentRows.filter((n) => !n.read_at).length) +
        Math.max(assignmentUnread.count ?? 0, assignmentRows.filter((n) => !n.read_at).length),
      )
      setReadCount(commentRead.error || assignmentRead.error
        ? [...commentRows, ...assignmentRows].filter((n) => !!n.read_at).length
        : (commentRead.count ?? 0) + (assignmentRead.count ?? 0))
      } finally {
        loading = false
        if (alive && reloadQueued) {
          reloadQueued = false
          void load()
        }
      }
    }
    void load()
    const channel = sb.channel(`notifications:${meId}:${teamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comment_notifications', filter: `recipient_id=eq.${meId}` }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'schedule_assignment_notifications', filter: `recipient_id=eq.${meId}` }, () => void load())
      .subscribe((status) => { if (status === 'SUBSCRIBED') void load() })
    const onFocus = () => void load()
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    const onScheduleRefresh = () => void load()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('schedule-notifications-refresh', onScheduleRefresh)
    return () => {
      alive = false
      void sb.removeChannel(channel)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('schedule-notifications-refresh', onScheduleRefresh)
    }
  }, [guest, meId, teamId, members, items])
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      // 알림 패널에서 띄운 확인 창(body 에 붙는다)을 누르는 것은 바깥 클릭이 아니다
      if (event.target instanceof Element && event.target.closest('[role="alertdialog"]')?.parentElement?.parentElement === document.body) return
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  if (!guest && (!supabase || !meId)) return null
  const all: Notification[] = guest ? ['팀 주간회의', '가정방문 상담'].flatMap((title, index) => {
    // 같은 제목이 여러 번이면 오늘에 가장 가까운 일정
    const far = (d: string) => Math.abs(Date.parse(d) - Date.now())
    const schedule = items.filter((item) => item.title === title).sort((a, b) => far(a.start_date) - far(b.start_date))[0]
    return schedule ? [{ id: `example-${index}`, kind: 'assignment' as const, eventType: 'created' as const, read_at: null, created_at: new Date().toISOString(), scheduleId: schedule.id, title: schedule.title, detail: '새 일정 담당자로 지정됐어요.' }] : []
  }) : rows
  const unread = guest ? all.filter((n) => !n.read_at).length : unreadCount
  const dayKey = (value: string | Date) => {
    const date = typeof value === 'string' ? new Date(value) : value
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }
  const today = dayKey(new Date())
  const yesterdayDate = new Date()
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const yesterday = dayKey(yesterdayDate)
  const groups = new Map<string, Notification[]>()
  for (const n of all) {
    const key = dayKey(n.created_at)
    groups.set(key, [...(groups.get(key) ?? []), n])
  }
  const choose = async (n: Notification) => {
    if (guest) {
      const schedule = items.find((item) => item.id === n.scheduleId)
      if (schedule) { setOpen(false); onOpen(schedule, false) }
      return
    }
    if (!n.read_at) {
      const key = `${n.kind}:${n.id}`
      if (readingRef.current.has(key)) return
      readingRef.current.add(key)
      const rpc = n.kind === 'comment' ? 'read_comment_notification' : 'read_schedule_assignment_notification'
      let error
      try { ({ error } = await supabase!.rpc(rpc, { notification_id: n.id })) }
      finally { readingRef.current.delete(key) }
      if (error) { setError('알림을 확인 처리하지 못했어요.'); return }
      setRows((old) => old.map((x) => x.id === n.id && x.kind === n.kind ? { ...x, read_at: new Date().toISOString() } : x))
      setUnreadCount((old) => Math.max(0, old - 1))
      setReadCount((old) => old + 1)
    }
    const schedule = items.find((s) => s.id === n.scheduleId)
    if (schedule) { setOpen(false); onOpen(schedule, n.kind === 'comment') }
  }
  const removeNotification = async (n: Notification) => {
    const busyKey = `del:${n.kind}:${n.id}`
    if (readingRef.current.has(busyKey)) return
    readingRef.current.add(busyKey)
    const rpc = n.kind === 'comment' ? 'delete_comment_notification' : 'delete_schedule_assignment_notification'
    const { error } = await supabase!.rpc(rpc, { notification_id: n.id })
    if (error) { setError('알림을 삭제하지 못했어요.'); return }
    setRows((old) => old.filter((x) => !(x.id === n.id && x.kind === n.kind)))
    if (!n.read_at) setUnreadCount((old) => Math.max(0, old - 1))
    else setReadCount((old) => Math.max(0, old - 1))
  }
  const clearReadNotifications = async () => {
    setConfirmClearRead(false)
    const { error } = await supabase!.rpc('delete_read_notifications')
    if (error) { setError('확인한 알림을 삭제하지 못했어요.'); return }
    setRows((old) => old.filter((n) => !n.read_at))
    setReadCount(0)
  }
  return <div ref={rootRef} className="relative mb-[5px] shrink-0 [@media(max-height:480px)]:mb-0">
    <button type="button" aria-label={`알림${unread ? ` ${unread}개` : ''}`} aria-expanded={open} onClick={() => setOpen(!open)} className={`relative grid h-10 w-10 place-items-center rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 ${open ? 'bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 dark:bg-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-600'}`}>
      <Bell aria-hidden="true" size={20} strokeWidth={1.8} />
      {unread > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white dark:ring-neutral-800">{unread > 999 ? '999+' : unread}</span>}
    </button>
    {open && <div className="absolute bottom-full right-0 z-50 mb-2 flex max-h-[min(70vh,480px)] w-[360px] max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-neutral-600 dark:bg-neutral-800">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-neutral-700">
        <div className="flex items-center gap-2"><p className="text-base font-bold">알림</p>{unread > 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">새 알림 {unread}</span>}</div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="확인한 알림 모두 삭제" title="확인한 알림 모두 삭제" disabled={readCount === 0} onClick={() => setConfirmClearRead(true)} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-rose-500/10"><ListX size={16} /></button>
          <button type="button" aria-label="알림 닫기" onClick={() => setOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-700"><X size={17} /></button>
        </div>
      </div>
      {guest && <p className="px-4 pt-3 text-xs text-slate-400">둘러보기용 예시 알림입니다.</p>}
      {error && <p role="alert" className="mx-3 mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-600 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
      {!all.length && !error && <p className="px-4 py-8 text-center text-sm text-slate-400">{guest ? '로그인하면 알림을 확인할 수 있어요.' : '새 알림이 없어요.'}</p>}
      <div className="min-h-0 space-y-2 overflow-y-auto px-2 pb-2 before:sticky before:top-0 before:z-20 before:block before:h-2 before:bg-white before:content-[''] dark:before:bg-neutral-800">{[...groups.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([day, notifications]) => {
        const dayUnread = notifications.filter((n) => !n.read_at).length
        const orderedNotifications = [...notifications].sort((a, b) => Number(!!a.read_at) - Number(!!b.read_at) || new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        const dayDate = new Date(`${day}T12:00:00`)
        const dayLabel = day === today ? '오늘' : day === yesterday ? '어제' : dayDate.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' })
        return <section key={day} className="relative">
          <div className="sticky top-2 z-10 flex items-center gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2.5 before:absolute before:-inset-px before:-z-10 before:bg-white before:content-[''] dark:border-neutral-700 dark:bg-neutral-800 dark:before:bg-neutral-800">
            <span className="flex-1 text-xs font-bold text-slate-600 dark:text-neutral-200">{dayLabel}</span>
            <span className="text-[11px] text-slate-400">{notifications.length}개</span>
            {dayUnread > 0 && <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">읽지 않음 {dayUnread}</span>}
          </div>
          <div className="space-y-1 p-1">{orderedNotifications.map((n) => {
        const assignment = n.kind === 'assignment'
        const Icon = !assignment ? MessageCircle : n.eventType === 'deleted' ? CalendarX : n.eventType === 'updated' ? CalendarClock : CalendarPlus
        const iconStyle = !assignment
          ? 'bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300'
          : n.eventType === 'deleted'
            ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300'
            : n.eventType === 'updated'
              ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300'
              : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300'
        const date = new Date(n.created_at)
        const when = Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })
        return <div key={`${n.kind}-${n.id}`} onTouchStart={() => {}} className={`group relative flex items-start gap-1 rounded-xl px-2 py-2 transition duration-150 hover:bg-slate-200/70 hover:ring-1 hover:ring-slate-300 active:scale-[0.98] active:bg-slate-300/70 active:duration-0 focus-within:ring-2 focus-within:ring-brand-500 dark:hover:bg-neutral-600/70 dark:hover:ring-neutral-500 dark:active:bg-neutral-500/70 ${!n.read_at ? 'bg-brand-50/70 dark:bg-brand-500/10' : ''}`}>
          <button type="button" onClick={() => void choose(n)} className="flex min-w-0 flex-1 cursor-pointer touch-manipulation items-start gap-3 rounded-lg px-1 py-1 text-left outline-none before:absolute before:inset-0 before:rounded-xl">
            <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconStyle}`}><Icon size={17} /></span>
          <span className="min-w-0 flex-1">{!assignment && <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-neutral-400">댓글</span>}<span className={`${assignment ? '' : 'mt-0.5 '}block break-words text-sm font-semibold leading-snug text-slate-800 dark:text-neutral-100`}>{n.title}</span>{n.detail && <span className="mt-1 block whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-500 dark:text-neutral-300">{n.detail}</span>}<span className="mt-1 block text-[11px] text-slate-400">{when}</span></span>
            {!n.read_at && <span aria-label="읽지 않음" className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
          </button>
          {n.read_at && <button type="button" aria-label="알림 삭제" title="알림 삭제" onClick={() => void removeNotification(n)} className="relative z-10 mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"><Trash2 size={15} /></button>}
        </div>
          })}</div>
        </section>
      })}</div>
    </div>}
    {confirmClearRead && <ConfirmDialog
      title="확인한 알림을 모두 삭제할까요?"
      description="읽은 댓글·일정 알림이 모두 삭제됩니다. 아직 확인하지 않은 알림은 남아요."
      confirmLabel="모두 삭제"
      tone="danger"
      onCancel={() => setConfirmClearRead(false)}
      onConfirm={() => void clearReadNotifications()}
    />}
  </div>
}
