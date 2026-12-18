import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { MOCK_SCHEDULES } from './mock'
import { syncStatus, type NewSchedule, type Schedule } from './types'

const KEY = 'ai-calendar-mock-v2'

function loadMock(): Schedule[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as Schedule[]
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
  assignee_names: r.assignee_names ?? [],
})

/** Mock 모드: localStorage 영속 / Supabase 모드: DB + Realtime */
export function useSchedules(teamId: string | null) {
  const [items, setItems] = useState<Schedule[]>(() => (supabase ? [] : loadMock()))
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => {
    if (!supabase) localStorage.setItem(KEY, JSON.stringify(items))
  }, [items])

  useEffect(() => {
    if (!supabase || !teamId) return
    const sb = supabase
    let alive = true
    sb.from('schedules')
      .select('*')
      .eq('team_id', teamId)
      .then(({ data }) => alive && data && setItems(data.map(fromRow)))

    const ch = sb
      .channel(`schedules:${teamId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'schedules', filter: `team_id=eq.${teamId}` }, (p) => {
        if (p.eventType === 'DELETE') {
          const id = (p.old as { id: string }).id
          setItems((cur) => cur.filter((s) => s.id !== id))
        } else {
          const row = fromRow(p.new)
          setItems((cur) => (cur.some((s) => s.id === row.id) ? cur.map((s) => (s.id === row.id ? row : s)) : [...cur, row]))
        }
      })
      .subscribe()
    return () => {
      alive = false
      sb.removeChannel(ch)
    }
  }, [teamId])

  const add = useCallback(
    async (d: NewSchedule) => {
      if (!supabase) {
        setItems((cur) => [...cur, { ...d, id: crypto.randomUUID(), team_id: 'mock-team' }])
        return
      }
      if (!teamId) return
      const { data } = await supabase.from('schedules').insert({ ...d, team_id: teamId }).select().single()
      if (data) {
        const row = fromRow(data)
        setItems((cur) => (cur.some((s) => s.id === row.id) ? cur : [...cur, row]))
      }
    },
    [teamId],
  )

  /** 낙관적 업데이트. status/is_completed는 항상 동기화 */
  const update = useCallback(async (id: string, patch: Partial<Schedule>) => {
    const prev = itemsRef.current.find((s) => s.id === id)
    if (!prev) return
    const synced = syncStatus(prev, patch)
    setItems((cur) => cur.map((s) => (s.id === id ? { ...s, ...synced } : s)))
    if (supabase) {
      const { error } = await supabase.from('schedules').update(synced).eq('id', id)
      if (error) setItems((cur) => cur.map((s) => (s.id === id ? prev : s)))
    }
  }, [])

  const remove = useCallback(async (id: string) => {
    const prev = itemsRef.current
    setItems((cur) => cur.filter((s) => s.id !== id))
    if (supabase) {
      const { error } = await supabase.from('schedules').delete().eq('id', id)
      if (error) setItems(prev)
    }
  }, [])

  const resetMock = useCallback(() => setItems(MOCK_SCHEDULES), [])

  return { items, add, update, remove, resetMock }
}
