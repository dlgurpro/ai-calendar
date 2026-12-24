import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { MOCK_SCHEDULES } from './mock'
import { DEFAULT_LABELS, FALLBACK_LABEL_ID, syncStatus, autoStatus, type Label, type Member, type NewSchedule, type Schedule } from './types'

const emitScheduleNotificationRefresh = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('schedule-notifications-refresh'))
}

const KEY = 'ai-calendar-mock-v3'
const LABEL_KEY = 'ai-calendar-labels-v1'

function loadMock(): Schedule[] {
  try {
    const raw = localStorage.getItem(KEY)
    // 예전 데모 데이터에는 assignee_ids 가 없으므로 이름(데모에서는 이름이 곧 id)으로 채운다
    if (raw) return (JSON.parse(raw) as Schedule[]).map((s) => ({ ...s, assignee_ids: s.assignee_ids ?? s.assignee_names ?? [] }))
  } catch {
    /* ignore */
  }
  return MOCK_SCHEDULES
}

// DB row (time = HH:MM:SS) → 클라이언트 모델
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fromRow = (r: any): Schedule => ({
  ...r,
  start_time: r.start_time ? String(r.start_time).slice(0, 5) : null,
  end_time: r.end_time ? String(r.end_time).slice(0, 5) : null,
  assignee_ids: r.assignee_ids ?? [],
  assignee_names: [], // 화면용 이름은 팀원 목록으로 나중에 채운다 (App)
})

/** DB 에 보내기 전에 화면용 값(assignee_names)을 뺀다 */
function toRow<T extends object>(o: T): Omit<T, 'assignee_names'> {
  const { assignee_names: _omit, ...rest } = o as T & { assignee_names?: string[] }
  void _omit
  return rest
}

/** Mock 모드: localStorage 영속 / Supabase 모드: DB + Realtime */
export function useSchedules(teamId: string | null, start: string, end: string, today: string, board: boolean, guest = false) {
  const [items, setItems] = useState<Schedule[]>(() => (supabase ? [] : loadMock().map((s) => autoStatus(s))))
  const itemsRef = useRef(items)
  itemsRef.current = items
  /** 일정을 한 번이라도 불러왔는가 (데모 모드는 처음부터 true). 브리핑이 빈 목록으로 먼저 뜨지 않게 한다 */
  const [loaded, setLoaded] = useState(!supabase)

  useEffect(() => {
    if (!supabase) localStorage.setItem(KEY, JSON.stringify(items))
  }, [items])

  useEffect(() => {
    if (!supabase || !teamId) return
    const sb = supabase
    let alive = true
    // 교육·행사·연차·휴가의 상태를 시각에 맞춘다(진행 중·완료). 바뀐 행은 실시간 구독으로 들어온다. 둘러보기(anon)는 권한이 없어 아무 일도 안 한다
    const completePast = () => (guest ? Promise.resolve() : sb.rpc('complete_past_schedules'))
    const cutoff = new Date(today + 'T12:00:00')
    cutoff.setDate(cutoff.getDate() - 30)
    const recent = cutoff.toLocaleDateString('en-CA')
    const scope = [
      `and(start_date.lte.${end},end_date.gte.${start})`,
      `and(start_date.lte.${today},end_date.gte.${today})`,
      'status.neq.done',
      ...(board ? [`and(status.eq.done,end_date.gte.${recent})`] : []),
    ].join(',')
    const matches = (row: Schedule) => (row.start_date <= end && row.end_date >= start)
      || (row.start_date <= today && row.end_date >= today)
      || row.status !== 'done' || (board && row.end_date >= recent)
    setLoaded(false)
    let retry: ReturnType<typeof setTimeout> | undefined
    const load = async () => {
      const rows: Schedule[] = []
      for (let offset = 0; alive; offset += 500) {
        const { data, error } = await sb.from('schedules').select('*').eq('team_id', teamId).or(scope).order('id').range(offset, offset + 499)
        if (error || !data) {
          if (alive) retry = setTimeout(() => void load(), 5000)
          return
        }
        rows.push(...data.map(fromRow))
        if (data.length < 500) break
      }
      if (alive) { setItems(rows); setLoaded(true) }
    }
    void load()
    void completePast().then()
    const timer = setInterval(() => void completePast().then(), 5 * 60 * 1000) // then 을 불러야 요청이 나간다

    const ch = sb
      .channel(`schedules:${teamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'schedules', filter: `team_id=eq.${teamId}` }, (p) => {
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id: string }).id
          setItems((cur) => cur.filter((s) => s.id !== id))
        } else {
          const row = fromRow(p.new)
          setItems((cur) => !matches(row) ? cur.filter(s => s.id !== row.id) : (cur.some((s) => s.id === row.id) ? cur.map((s) => (s.id === row.id ? row : s)) : [...cur, row]))
        }
      })
      .subscribe()
    return () => {
      alive = false
      clearInterval(timer)
      clearTimeout(retry)
      sb.removeChannel(ch)
    }
  }, [teamId, start, end, today, board, guest])

  const add = useCallback(
    async (d: NewSchedule) => {
      if (!supabase) {
        setItems((cur) => [...cur, autoStatus({ ...d, assignee_names: [], id: crypto.randomUUID(), team_id: 'mock-team' })])
        return
      }
      if (!teamId) return
      const { data, error } = await supabase.from('schedules').insert({ ...toRow(d), team_id: teamId }).select().single()
      if (error) window.alert(`‘${d.title}’ 일정을 저장하지 못했어요. 날짜와 시간을 확인하고 다시 시도해 주세요.`)
      if (data) {
        const row = fromRow(data)
        setItems((cur) => (cur.some((s) => s.id === row.id) ? cur : [...cur, row]))
        emitScheduleNotificationRefresh()
      }
    },
    [teamId],
  )

  /** 낙관적 업데이트. status/is_completed는 항상 동기화 */
  const update = useCallback(async (id: string, patch: Partial<Schedule>) => {
    const prev = itemsRef.current.find((s) => s.id === id)
    if (!prev) return
    const synced = syncStatus(prev, toRow(patch) as Partial<Schedule>)
    setItems((cur) => cur.map((s) => (s.id === id ? { ...s, ...synced } : s)))
    if (supabase) {
      const { error } = await supabase.from('schedules').update(synced).eq('id', id)
      if (error) {
        setItems((cur) => cur.map((s) => (s.id === id ? prev : s)))
        window.alert(`‘${prev.title}’ 일정의 변경을 저장하지 못했어요. 다시 시도해 주세요.`)
      } else {
        emitScheduleNotificationRefresh()
        if ((synced.title !== undefined && synced.title !== prev.title) || (synced.start_date !== undefined && synced.start_date !== prev.start_date)) {
          const result = await supabase.functions.invoke('team-drive', { body: { action: 'sync-folder', teamId: prev.team_id, scheduleId: id } })
          if (result.error) window.alert('일정은 저장됐지만 Drive 폴더 이동에 실패했어요. 일정 상세를 다시 열어 주세요.')
        }
      }
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    const schedule = itemsRef.current.find((s) => s.id === id)
    setItems((cur) => cur.filter((s) => s.id !== id))
    // 실패하면 지운 일정만 되돌린다 (그 사이 실시간으로 들어온 일정은 그대로)
    const restore = () => setItems((cur) => (!schedule || cur.some((s) => s.id === id) ? cur : [...cur, schedule]))
    if (supabase) {
      if (schedule) {
        const result = await supabase.functions.invoke('team-drive', { body: { action: 'delete-schedule-files', teamId: schedule.team_id, scheduleId: id } })
        if (result.error) {
          restore()
          window.alert('첨부파일 삭제에 실패했어요. 다시 시도해 주세요.')
          return
        }
      }
      const { error } = await supabase.from('schedules').delete().eq('id', id)
      if (error) {
        restore()
        window.alert('일정을 삭제하지 못했어요. 다시 시도해 주세요.')
      } else emitScheduleNotificationRefresh()
    }
  }, [])

  const resetMock = useCallback(() => setItems(MOCK_SCHEDULES), [])

  return { items, loaded, add, update, remove, resetMock }
}

function loadLabels(): Label[] {
  try {
    const raw = localStorage.getItem(LABEL_KEY)
    if (raw) {
      const saved: unknown = JSON.parse(raw)
      if (Array.isArray(saved) && saved.length && saved.every((l) => l && typeof l.id === 'string' && typeof l.name === 'string')) return saved as Label[]
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_LABELS
}

/** 팀별 업무 종류(라벨). Mock 모드: localStorage / Supabase 모드: labels 테이블 + Realtime */
/** 팀 이름 (Supabase 모드). 데모 모드에서는 null */
/** 로그인한 내 계정 id 와 이름(팀원 목록에 보이는 이름). ready 는 확인이 끝났는지. 데모 모드·둘러보기는 없이 바로 ready */
export function useMyName(teamId: string | null) {
  const [id, setId] = useState<string | null>(null)
  const [name, setName] = useState<string | null>(null)
  const [jobTitle, setJobTitle] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [ready, setReady] = useState(!supabase)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!supabase || !teamId) return
    const sb = supabase
    sb.auth.getUser().then(async ({ data }) => {
      if (data.user) {
        setId(data.user.id)
        const { data: row } = await sb.from('team_members').select('display_name,job_title,avatar_url').eq('team_id', teamId).eq('user_id', data.user.id).single()
        setName((row?.display_name as string | undefined) ?? null)
        setJobTitle((row?.job_title as string | null | undefined) ?? null)
        setAvatarUrl((row?.avatar_url as string | null | undefined) ?? null)
      }
      setReady(true)
    })
  }, [teamId, tick])
  /** 내 정보에서 이름·직급을 바꾼 뒤 다시 불러온다 */
  const reload = () => setTick((n) => n + 1)
  return { id, name, jobTitle, avatarUrl, ready, reload }
}

export function useTeamName(teamId: string | null) {
  const [name, setName] = useState<string | null>(null)
  useEffect(() => {
    if (!supabase || !teamId) return
    supabase
      .from('teams')
      .select('name')
      .eq('id', teamId)
      .single()
      .then(({ data }) => setName((data?.name as string | undefined) ?? null))
  }, [teamId])
  return { name, setName }
}

export interface Pending { user_id: string; name: string }

/** 가입 신청자 목록과 승인·거절 (팀장·팀장직무대행만 목록이 보임. Supabase 모드 전용) */
export function usePending(teamId: string | null) {
  const [list, setList] = useState<Pending[]>([])
  /** 목록을 한 번이라도 불러왔는가 (처음 빈 목록과 실제로 0건인 것을 구분) */
  const [loaded, setLoaded] = useState(false)
  /** 내 역할. 팀장직무대행(admin)은 팀장(owner)과 같은 권한이다. 팀장 넘기기와 팀장을 대상으로 한 처리만 못 한다 */
  const [role, setRole] = useState<'owner' | 'admin' | 'member' | null>(null)
  const load = useCallback(async () => {
    if (!supabase || !teamId) return
    const sb = supabase
    const { data: u } = await sb.auth.getUser()
    if (u.user) {
      const { data: me } = await sb.from('team_members').select('role').eq('team_id', teamId).eq('user_id', u.user.id).single()
      setRole((me?.role as 'owner' | 'admin' | 'member') ?? null)
    }
    const { data } = await sb.from('team_members').select('user_id,display_name').eq('team_id', teamId).eq('status', 'pending').order('display_name')
    setList((data ?? []).map((r) => ({ user_id: r.user_id as string, name: r.display_name as string })))
    setLoaded(true)
  }, [teamId])
  useEffect(() => {
    if (!supabase || !teamId) return
    load()
    const sb = supabase
    const ch = sb
      .channel(`pending:${teamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members', filter: `team_id=eq.${teamId}` }, load)
      .subscribe()
    return () => {
      sb.removeChannel(ch)
    }
  }, [teamId, load])
  const approve = async (id: string) => {
    const { error } = await supabase!.rpc('approve_member', { member_user_id: id })
    if (error) window.alert('승인하지 못했어요. 다시 시도해 주세요.')
    load()
  }
  const reject = async (id: string) => {
    const { error } = await supabase!.rpc('reject_member', { member_user_id: id })
    if (error) window.alert('거절하지 못했어요. 다시 시도해 주세요.')
    load()
  }
  const lead = role === 'owner' || role === 'admin'
  return { list, role, owner: lead, canApprove: lead, loaded, approve, reject, reload: load }
}

const MOCK_MEMBERS = [
  '정민', '신현주', '채연', '한재원',
  ...Array.from({ length: 20 }, (_, i) => `테스트팀원${String(i + 1).padStart(2, '0')}`),
]

/** 팀원 목록. Supabase 모드는 team_members(이름·사진, 떠난 팀원 포함 — left 표시), Mock 모드는 데모 이름 + 일정에 쓰인 이름 */
export function useMembers(teamId: string | null, items: Schedule[], guest = false): Member[] {
  const [rows, setRows] = useState<Member[]>([])
  useEffect(() => {
    if (!supabase || !teamId) return
    const sb = supabase
    let alive = true
    const load = async () => {
      // 둘러보기(로그인 없음)는 team_members 를 직접 못 읽으므로 공개 팀 전용 함수로 이름·사진만 받는다
      const { data } = guest
        ? await sb.rpc('public_team_members', { tid: teamId })
        : await sb.from('team_members').select('user_id,display_name,avatar_url,status').eq('team_id', teamId).in('status', ['approved', 'left']).order('display_name')
      type Row = { user_id: string; display_name: string; avatar_url: string | null; status?: string; is_left?: boolean }
      if (alive && data) setRows((data as Row[]).map((r) => ({ id: r.user_id, name: r.display_name, avatar_url: r.avatar_url ?? null, left: r.is_left ?? r.status === 'left' })))
    }
    load()
    const ch = sb
      .channel(`members:${teamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members', filter: `team_id=eq.${teamId}` }, load)
      .subscribe()
    return () => {
      alive = false
      sb.removeChannel(ch)
    }
  }, [teamId, guest])
  if (supabase) return rows
  // 데모 모드: 계정이 없어서 이름이 곧 id
  const names = new Set(MOCK_MEMBERS)
  for (const s of items) for (const n of s.assignee_ids) names.add(n)
  return [...names].map((name) => ({ id: name, name, avatar_url: null }))
}

export function useLabelStore(teamId: string | null, guest = false) {
  const [labels, setLabels] = useState<Label[]>(() => (supabase ? DEFAULT_LABELS : loadLabels()))

  useEffect(() => {
    if (!supabase) localStorage.setItem(LABEL_KEY, JSON.stringify(labels))
  }, [labels])

  useEffect(() => {
    if (!supabase || !teamId) return
    const sb = supabase
    let alive = true
    const load = async () => {
      const { data } = await sb.from('labels').select('id,name,color,kind').eq('team_id', teamId).order('position')
      if (!alive || !data) return
      if (data.length === 0 && !guest) {
        // 라벨이 없는 팀(기존 팀 포함)은 기본 라벨로 시작
        await sb.from('labels').insert(DEFAULT_LABELS.map((l, i) => ({ ...l, team_id: teamId, position: i })))
        if (alive) setLabels(DEFAULT_LABELS)
        return
      }
      setLabels(data as Label[])
    }
    load()
    const ch = sb
      .channel(`labels:${teamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'labels', filter: `team_id=eq.${teamId}` }, load)
      .subscribe()
    return () => {
      alive = false
      sb.removeChannel(ch)
    }
  }, [teamId, guest])

  const addLabel = useCallback(
    async (l: Omit<Label, 'id'>) => {
      const label: Label = { ...l, id: `l-${crypto.randomUUID().slice(0, 8)}` }
      const position = labels.length
      setLabels((cur) => [...cur, label])
      if (supabase && teamId) {
        const { error } = await supabase.from('labels').insert({ ...label, team_id: teamId, position })
        if (error) setLabels((cur) => cur.filter((x) => x.id !== label.id))
      }
    },
    [teamId, labels.length],
  )

  const updateLabel = useCallback(
    async (id: string, patch: Partial<Omit<Label, 'id'>>) => {
      const prev = labels
      setLabels((cur) => cur.map((l) => (l.id === id ? { ...l, ...patch } : l)))
      if (supabase && teamId) {
        const { error } = await supabase.from('labels').update(patch).eq('team_id', teamId).eq('id', id)
        if (error) setLabels(prev)
      }
    },
    [teamId, labels],
  )

  const removeLabel = useCallback(
    async (id: string) => {
      if (id === FALLBACK_LABEL_ID) return
      const prev = labels
      setLabels((cur) => cur.filter((l) => l.id !== id))
      if (supabase && teamId) {
        const { error } = await supabase.from('labels').delete().eq('team_id', teamId).eq('id', id)
        if (error) setLabels(prev)
      }
    },
    [teamId, labels],
  )

  return { labels, addLabel, updateLabel, removeLabel }
}
