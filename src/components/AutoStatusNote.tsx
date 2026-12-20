import { Info } from 'lucide-react'
import { useLabels } from '../lib/labels'
import { AUTO_STATUS } from '../lib/types'

/** 월간·주간·칸반 위에 보이는 안내: 어떤 종류의 상태가 날짜에 따라 저절로 바뀌는지. 이름은 팀이 바꾼 라벨 이름을 따른다 */
export function AutoStatusNote({ showTwoFactorPrompt = false, onSetupTwoFactor }: { showTwoFactorPrompt?: boolean; onSetupTwoFactor?: () => void }) {
  const { labels } = useLabels()
  const names = labels.filter((l) => AUTO_STATUS.has(l.id)).map((l) => l.name)
  if (names.length === 0 && !showTwoFactorPrompt) return null
  return (
    <div className="flex shrink-0 items-start justify-center gap-1.5 border-b border-line bg-slate-50 px-3 py-1.5 text-center text-[11px] leading-snug text-slate-500 dark:border-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-400">
      <Info size={13} className="shrink-0" aria-hidden />
      <span className="break-keep">
        {names.length > 0 && <><b className="font-semibold">{names.join('·')}</b> 일정은 시작하면 ‘진행 중’, 끝나면 ‘완료’로 자동으로 바뀌어요.</>}
        {names.length > 0 && showTwoFactorPrompt && <span aria-hidden> · </span>}
        {showTwoFactorPrompt && <button type="button" onClick={onSetupTwoFactor} className="font-semibold text-brand-600 underline decoration-brand-300 underline-offset-2 hover:text-brand-700 dark:text-brand-400 dark:hover:text-brand-300">안전을 위해 2단계 인증을 설정해 보세요.</button>}
      </span>
    </div>
  )
}
