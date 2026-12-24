import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import type { Member } from '../lib/types'
import { Initials } from './Assignees'

/** 팀원 사진(없으면 이름 끝 두 글자 동그라미) */
export function MemberFace({ m, size = 27 }: { m: Member; size?: number }) {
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
  /** 목록을 겹쳐 띄우지 않고 아래에 펼친다 (폰의 아래 시트에서는 겹쳐 띄우면 화면 밖으로 나간다) */
  inline?: boolean
}

/** 팀원 목록에서 여러 명을 고르는 셀렉트 박스 */
export function AssigneeSelect({ members, value, onChange, invalid, openSignal, disabled, inline }: Props) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)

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
  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  // 팀을 떠난 사람처럼 목록에 없는 기존 담당자도 선택된 채로 보이게 함
  const all: Member[] = [...members, ...value.filter((id) => !members.some((m) => m.id === id)).map((id) => ({ id, name: '(탈퇴한 팀원)', avatar_url: null }))]
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase()
    return all.filter((m) => (!m.left || value.includes(m.id)) && (!q || m.name.toLocaleLowerCase().includes(q)))
  }, [all, query, value])
  const selectVisible = () => onChange([...new Set([...value, ...filtered.filter((m) => !m.left).map((m) => m.id)])])
  const moveOptionFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || filtered.length === 0) return
    const target = event.target as HTMLElement
    const current = target.closest<HTMLButtonElement>('button[data-assignee-index]')
    const currentIndex = current ? Number(current.dataset.assigneeIndex) : -1
    let next: number
    if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = filtered.length - 1
    else if (event.key === 'ArrowDown') next = currentIndex < 0 ? 0 : Math.min(filtered.length - 1, currentIndex + 1)
    else next = currentIndex < 0 ? 0 : Math.max(0, currentIndex - 1)
    event.preventDefault()
    list.current?.querySelector<HTMLButtonElement>(`button[data-assignee-index="${next}"]`)?.focus()
  }

  return (
    <div ref={box} className="relative">
      <div
        onClick={() => { if (!disabled) setOpen(!open) }}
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
                  <MemberFace m={m} size={20} />
                  {m.name}
                  {!disabled && <button type="button" aria-label={`${m.name} 담당자 제외`} onClick={(event) => { event.stopPropagation(); toggle(id) }} className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 dark:hover:bg-neutral-600 dark:hover:text-white"><X size={13} /></button>}
                </span>
              )
            })}
          </span>
        )}
        <button type="button" aria-label="담당자 선택" aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={(event) => { event.stopPropagation(); setOpen(!open) }} className="shrink-0 rounded p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500">
          <ChevronDown size={16} className={`text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open && !disabled && (
        <div onKeyDown={moveOptionFocus} className={`${inline ? '' : 'absolute z-20'} mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-neutral-600 dark:bg-neutral-800`}>
        <div className="border-b border-slate-200 p-2 dark:border-neutral-600">
          <label className="flex items-center gap-2 rounded-md border border-slate-200 px-2.5 dark:border-neutral-600">
            <Search size={15} className="shrink-0 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="팀원 이름 검색"
              aria-label="팀원 이름 검색"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-slate-400"
            />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="검색어 지우기" className="text-slate-400"><X size={14} /></button>}
          </label>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-400">선택 {value.length}명 · {filtered.length}명 표시</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={selectVisible} className="rounded px-2 py-1 font-semibold text-brand-600 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10">
                {query.trim() ? '검색 결과 선택' : '전체 선택'}
              </button>
              <button type="button" onClick={() => onChange([])} disabled={value.length === 0} className="rounded px-2 py-1 font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-neutral-300 dark:hover:bg-neutral-700">
                선택 해제
              </button>
            </div>
          </div>
        </div>
        <ul ref={list} role="listbox" aria-multiselectable className="max-h-48 overflow-y-auto p-1">
          {filtered.length === 0 && <li className="px-3 py-2 text-xs text-slate-400">검색 결과가 없어요</li>}
          {/* 팀을 떠난 팀원은 이미 담당자로 지정돼 있을 때만 보여준다 (새로 고를 수는 없고 빼기만 가능) */}
          {filtered.map((m, index) => {
            const on = value.includes(m.id)
            return (
              <li key={m.id} role="option" aria-selected={on}>
                <button type="button" data-assignee-index={index} onClick={() => toggle(m.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 dark:hover:bg-neutral-700">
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
