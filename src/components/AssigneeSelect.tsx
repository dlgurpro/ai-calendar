import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { Member } from '../lib/types'
import { Initials } from './Assignees'

/** 팀원 사진(없으면 이름 끝 두 글자 동그라미) */
export function MemberFace({ m, size = 30 }: { m: Member; size?: number }) {
  const style = { width: size, height: size }
  if (m.avatar_url) return <img src={m.avatar_url} alt="" referrerPolicy="no-referrer" style={style} className="shrink-0 rounded-full object-cover" />
  return <Initials name={m.name} size={size} />
}

interface Props {
  members: Member[]
  /** 선택된 팀원의 id 목록 */
  value: string[]
  onChange: (ids: string[]) => void
  /** 읽기 전용(권한 없음·둘러보기): 열리지 않고 선택도 바꿀 수 없다 */
  disabled?: boolean
  /** 값이 바뀔 때마다 목록을 열어 강조(담당자 필수 안내용) */
  invalid?: boolean
  openSignal?: number
}

/** 팀원 목록에서 여러 명을 고르는 셀렉트 박스 */
export function AssigneeSelect({ members, value, onChange, invalid, openSignal, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (openSignal) {
      setOpen(true)
      box.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [openSignal])
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  // 팀을 떠난 사람처럼 목록에 없는 기존 담당자도 선택된 채로 보이게 함
  const all: Member[] = [...members, ...value.filter((id) => !members.some((m) => m.id === id)).map((id) => ({ id, name: '(탈퇴한 팀원)', avatar_url: null }))]
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 py-1.5 text-left text-sm outline-none dark:bg-neutral-800 ${disabled ? 'cursor-not-allowed opacity-60 ' : ''}${
          invalid ? 'border-rose-400 ring-2 ring-rose-100 dark:ring-rose-500/20' : open ? 'border-brand-400' : 'border-slate-200 dark:border-neutral-600'
        }`}
      >
        {value.length === 0 ? (
          <span className="text-slate-400">담당자 선택 (여러 명 가능)</span>
        ) : (
          <span className="flex flex-wrap gap-1">
            {value.map((id) => {
              const m = all.find((x) => x.id === id)!
              return (
                <span key={id} className="flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2 text-xs font-medium dark:bg-neutral-700">
                  <MemberFace m={m} size={22} />
                  {m.name}
                </span>
              )
            })}
          </span>
        )}
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && !disabled && (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-neutral-600 dark:bg-neutral-800">
        <ul role="listbox" aria-multiselectable className="max-h-48 overflow-y-auto p-1">
          {all.length === 0 && <li className="px-3 py-2 text-xs text-slate-400">팀원이 없어요</li>}
          {/* 팀을 떠난 팀원은 이미 담당자로 지정돼 있을 때만 보여준다 (새로 고를 수는 없고 빼기만 가능) */}
          {all.filter((m) => !m.left || value.includes(m.id)).map((m) => {
            const on = value.includes(m.id)
            return (
              <li key={m.id} role="option" aria-selected={on}>
                <button type="button" onClick={() => toggle(m.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-neutral-700">
                  <MemberFace m={m} />
                  <span className="flex-1 text-left">{m.name}</span>
                  {on && <Check size={16} className="text-brand-500" />}
                </button>
              </li>
            )
          })}
        </ul>
        {/* 여러 명을 고를 수 있어 저절로 접히지 않으므로 닫는 버튼을 둔다 */}
        <button type="button" onClick={() => setOpen(false)} className="w-full border-t border-slate-200 bg-slate-50 py-2 text-sm font-semibold text-brand-600 hover:bg-slate-100 dark:border-neutral-600 dark:bg-neutral-700/50 dark:text-brand-300">
          {value.length > 0 ? `선택 완료 (${value.length}명)` : '닫기'}
        </button>
        </div>
      )}
    </div>
  )
}
