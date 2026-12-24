import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Member } from '../lib/types'

/** 팀원 이름 → 프로필 사진 주소. 담당자를 보여주는 모든 곳이 이 값으로 사진을 찾는다 (같은 팀 안에서 이름은 겹치지 않는다) */
const AvatarsContext = createContext<Map<string, string>>(new Map())

export function AvatarsProvider({ members, children }: { members: Member[]; children: ReactNode }) {
  const map = useMemo(() => new Map(members.filter((m) => m.avatar_url && !m.left).map((m) => [m.name, m.avatar_url as string])), [members])
  return <AvatarsContext.Provider value={map}>{children}</AvatarsContext.Provider>
}

/** 사진이 없는 사람의 동그라미 글자: 이름 끝 두 글자 (이름이 두 글자 이하면 그대로). 팀을 떠난 사람은 '탈퇴' */
export function initialsOf(name: string) {
  return name === '(탈퇴한 팀원)' ? '탈퇴' : name.slice(-2)
}

/** 사진이 없는 사람을 사진 자리에 동그랗게 보여준다 (마우스를 올리면 전체 이름) */
export function Initials({ name, size = 27 }: { name: string; size?: number }) {
  return (
    <span title={name} style={{ width: size, height: size, fontSize: size * 0.4 }} className="grid shrink-0 place-items-center rounded-full bg-slate-200 font-semibold leading-none text-slate-600 dark:bg-neutral-600 dark:text-neutral-100">
      {initialsOf(name)}
    </span>
  )
}

/** 담당자 한 명: 사진이 있으면 동그란 사진, 없거나 불러오지 못하면 이름 끝 두 글자를 담은 동그라미 (마우스를 올리면 전체 이름) */
function Chip({ name, size }: { name: string; size: number }) {
  const url = useContext(AvatarsContext).get(name)
  const [bad, setBad] = useState(false)
  if (url && !bad) {
    return <img src={url} alt={name} title={name} onError={() => setBad(true)} referrerPolicy="no-referrer" style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover ring-1 ring-white dark:ring-neutral-700" />
  }
  return <Initials name={name} size={size} />
}

/** 주간·칸반·목록·브리핑의 담당자 표시. 감싸는 쪽이 flex(줄바꿈·간격)를 정한다 */
export function AssigneeChips({ names, size = 27 }: { names: string[]; size?: number }) {
  return (
    <>
      {names.map((n, i) => (
        <Chip key={`${n}-${i}`} name={n} size={size} />
      ))}
    </>
  )
}

/** 풍선 도움말용: 사진(작게) + 이름을 쉼표로 이어 보여준다. 사진이 없으면 이름만 */
export function AssigneeInline({ names }: { names: string[] }) {
  const map = useContext(AvatarsContext)
  if (names.length === 0) return <>없음</>
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 align-middle">
      {names.map((n, i) => (
        <span key={`${n}-${i}`} className="inline-flex items-center gap-1">
          {map.get(n) && <img src={map.get(n)} alt="" referrerPolicy="no-referrer" style={{ width: 18, height: 18 }} className="rounded-full object-cover" />}
          {n}
        </span>
      ))}
    </span>
  )
}
