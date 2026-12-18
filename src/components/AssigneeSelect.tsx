import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { Member } from '../lib/types'

/** 팀원 사진(없으면 이름 끝 두 글자 동그라미) */
export function MemberFace({ m, size = 24 }: { m: Member; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.4 }
  if (m.avatar_url) return <img src={m.avatar_url} alt="" referrerPolicy="no-referrer" style={style} className="shrink-0 rounded-full object-cover" />
  return (
    <span style={style} className="grid shrink-0 place-items-center rounded-full bg-slate-200 font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-100">
      {m.name.length >= 3 ? m.name.slice(-2) : m.name}
    </span>
  )
}

interface Props {
  members: Member[]
  value: string[]
  onChange: (names: string[]) => void
  /** 값이 바뀔 때마다 목록을 열어 강조(담당자 필수 안내용) */
  invalid?: boolean
  openSignal?: number
}

/** 팀원 목록에서 여러 명을 고르는 셀렉트 박스 */
export function AssigneeSelect({ members, value, onChange, invalid, openSignal }: Props) {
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

  // 목록에 없는 기존 담당자 이름도 선택된 채로 보이게 함
  const all: Member[] = [...members, ...value.filter((n) => !members.some((m) => m.name === n)).map((name) => ({ name, avatar_url: null }))]
  const toggle = (n: string) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n])

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 py-1.5 text-left text-sm outline-none dark:bg-neutral-900 ${
          invalid ? 'border-rose-400 ring-2 ring-rose-100 dark:ring-rose-500/20' : open ? 'border-brand-400' : 'border-slate-200 dark:border-neutral-700'
        }`}
      >
        {value.length === 0 ? (
          <span className="text-slate-400">담당자 선택 (여러 명 가능)</span>
        ) : (
          <span className="flex flex-wrap gap-1">
            {value.map((n) => (
              <span key={n} className="flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2 text-xs font-medium dark:bg-neutral-800">
                <MemberFace m={all.find((m) => m.name === n)!} size={18} />
                {n}
              </span>
            ))}
          </span>
        )}
        <ChevronDown size={16} className={`shrink-0 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul role="listbox" aria-multiselectable className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          {all.length === 0 && <li className="px-3 py-2 text-xs text-slate-400">팀원이 없어요</li>}
          {all.map((m) => {
            const on = value.includes(m.name)
            return (
              <li key={m.name} role="option" aria-selected={on}>
                <button type="button" onClick={() => toggle(m.name)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-neutral-800">
                  <MemberFace m={m} />
                  <span className="flex-1 text-left">{m.name}</span>
                  {on && <Check size={16} className="text-brand-500" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
