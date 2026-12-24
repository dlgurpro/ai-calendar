import { useEffect, useRef, useState } from 'react'
import { UserPlus, X } from 'lucide-react'
import type { Pending } from '../lib/store'

interface Props {
  /** 가입 승인 권한(팀장·팀장직무대행)이 있을 때만 알림을 띄움 */
  enabled: boolean
  /** 신청 목록을 한 번 불러온 뒤에만 true */
  loaded: boolean
  list: Pending[]
  onOpen: () => void
}

/**
 * 가입 신청 알림. 앱이 열려 있는 동안 새 신청이 들어오면 화면 위에 잠깐 띄운다.
 *  · 처음 열었을 때 이미 대기 중인 신청이 있으면 "승인을 기다리는 신청 N건"으로 한 번 알림
 *  · 그 뒤 새로 들어온 신청은 "새 가입 신청: 이름"
 * 앱을 닫고 있을 때는 알림이 가지 않는다. (다시 열면 상단 바의 빨간 숫자 배지로 확인)
 */
export function JoinToast({ enabled, loaded, list, onOpen }: Props) {
  const seen = useRef<Set<string> | null>(null)
  const [text, setText] = useState('')

  useEffect(() => {
    if (!enabled || !loaded) return
    if (seen.current === null) {
      seen.current = new Set(list.map((p) => p.user_id))
      if (list.length > 0) setText(`승인을 기다리는 가입 신청이 ${list.length}건 있어요`)
      return
    }
    const fresh = list.filter((p) => !seen.current!.has(p.user_id))
    // 거절·취소 뒤 다시 신청하면 또 알리도록 지금 목록만 기억한다
    seen.current = new Set(list.map((p) => p.user_id))
    if (fresh.length > 0) setText(fresh.length === 1 ? `새 가입 신청: ${fresh[0].name}` : `새 가입 신청 ${fresh.length}건`)
  }, [enabled, loaded, list])

  // 8초 뒤 저절로 사라짐
  useEffect(() => {
    if (!text) return
    const t = setTimeout(() => setText(''), 8000)
    return () => clearTimeout(t)
  }, [text])

  if (!text) return null
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-2xl bg-slate-800 py-2.5 pl-3.5 pr-2 text-sm text-white shadow-2xl ring-1 ring-black/10 dark:bg-neutral-700 dark:ring-white/10">
        <UserPlus size={16} className="shrink-0 text-brand-300" />
        <span className="min-w-0 truncate font-medium">{text}</span>
        <button
          onClick={() => {
            setText('')
            onOpen()
          }}
          className="shrink-0 rounded-lg bg-brand-500 px-2.5 py-1 text-xs font-semibold hover:bg-brand-600"
        >
          확인하기
        </button>
        <button onClick={() => setText('')} aria-label="닫기" className="shrink-0 rounded-full p-1 text-slate-300 hover:bg-white/10">
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
