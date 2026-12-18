import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { COLORS, DEFAULT_LABELS, FALLBACK_LABEL_ID, type ColorStyle, type Label, type LabelKind } from './types'

export type ResolvedLabel = Label & { style: ColorStyle }

interface Ctx {
  labels: ResolvedLabel[]
  /** 삭제됐거나 알 수 없는 id는 '기타'로 표시 */
  labelOf: (id: string) => ResolvedLabel
  kindOf: (id: string) => LabelKind
}

const resolve = (l: Label): ResolvedLabel => ({ ...l, style: COLORS[l.color] ?? COLORS.slate })

function build(list: Label[]): Ctx {
  const labels = list.map(resolve)
  const map = new Map(labels.map((l) => [l.id, l]))
  const fallback = map.get(FALLBACK_LABEL_ID) ?? resolve({ id: FALLBACK_LABEL_ID, name: '기타', color: 'slate', kind: 'normal' })
  const labelOf = (id: string) => map.get(id) ?? fallback
  return { labels, labelOf, kindOf: (id) => labelOf(id).kind }
}

const LabelsContext = createContext<Ctx>(build(DEFAULT_LABELS))

export function LabelsProvider({ labels, children }: { labels: Label[]; children: ReactNode }) {
  const value = useMemo(() => build(labels), [labels])
  return <LabelsContext.Provider value={value}>{children}</LabelsContext.Provider>
}

export const useLabels = () => useContext(LabelsContext)
