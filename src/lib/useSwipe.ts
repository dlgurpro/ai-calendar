import { useRef } from 'react'

interface Options {
  /** 월간: 스와이프 한 번에 한 달 (dir = +1 다음 / -1 이전) */
  onMonth?: (dir: 1 | -1) => void
  /** 주간: 끈 만큼 이동. days = 하루 폭 기준으로 환산한 이동 일수 (+이면 미래 쪽) */
  onDays?: (days: number) => void
  /** 주간에서 하루로 칠 가로 폭(px). 정하지 않으면 화면 폭 ÷ 7 */
  dayWidth?: number
}

/**
 * 좌우 스와이프(터치) / 가로 스크롤(트랙패드·마우스 휠)로 달력 기간을 넘기는 이벤트 핸들러 묶음.
 *  · 월간: 손가락을 왼쪽으로 밀면 다음 달, 오른쪽으로 밀면 이전 달 (한 번에 한 달)
 *  · 주간: 민 거리만큼 이동. 하루 폭만큼 끌면 하루, 3일 폭만큼 끌면 3일
 * 세로 스크롤과 헷갈리지 않도록 가로 이동이 세로보다 확실히 클 때만 반응한다.
 */
export function useSwipe({ onMonth, onDays, dayWidth }: Options) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const lastWheel = useRef(0)
  const acc = useRef({ x: 0, t: 0 })

  if (!onMonth && !onDays) return {}
  const px = (el: HTMLElement) => dayWidth ?? Math.max(el.clientWidth / 7, 40)

  return {
    onTouchStart: (e: React.TouchEvent) => {
      start.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = start.current
      start.current = null
      if (!s) return
      const dx = e.changedTouches[0].clientX - s.x
      const dy = e.changedTouches[0].clientY - s.y
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return
      if (onDays) {
        // 오른쪽으로 끌면(dx>0) 과거 쪽, 왼쪽으로 끌면 미래 쪽
        const days = Math.round(-dx / px(e.currentTarget as HTMLElement))
        if (days !== 0) onDays(days)
      } else if (Math.abs(dx) >= 60) {
        onMonth?.(dx < 0 ? 1 : -1)
      }
    },
    onWheel: (e: React.WheelEvent) => {
      if (Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5 || e.deltaX === 0) return
      const now = Date.now()
      if (onDays) {
        // 트랙패드는 이벤트가 연달아 오므로 가로 이동량을 모아서 하루 폭이 찰 때마다 하루씩 이동
        if (now - acc.current.t > 250) acc.current.x = 0
        acc.current.t = now
        acc.current.x += e.deltaX
        const w = px(e.currentTarget as HTMLElement)
        const days = Math.trunc(acc.current.x / w)
        if (days !== 0) {
          acc.current.x -= days * w
          onDays(days)
        }
      } else {
        if (Math.abs(e.deltaX) < 30 || now - lastWheel.current < 600) return // 한 번에 한 달씩만
        lastWheel.current = now
        onMonth?.(e.deltaX > 0 ? 1 : -1)
      }
    },
  }
}
