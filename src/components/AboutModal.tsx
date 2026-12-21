import { CalendarCheck2, X } from 'lucide-react'
import { APP_BUILT, APP_COMMIT, APP_NAME, APP_VERSION, CONTACT_EMAIL, COPYRIGHT, OPEN_SOURCE } from '../lib/appInfo'

/** 달력 화면에 작게 보여주는 저작권·문의 연락처 한 줄 (PC 오른쪽 패널·태블릿 드로어 맨 아래) */
export function CopyrightLine({ className = '' }: { className?: string }) {
  return (
    <p className={`px-4 py-2 text-center text-[11px] leading-relaxed text-slate-400 dark:text-neutral-500 ${className}`}>
      {COPYRIGHT} ·{' '}
      <a href={`mailto:${CONTACT_EMAIL}`} className="underline-offset-2 hover:underline">
        {CONTACT_EMAIL}
      </a>
    </p>
  )
}

/** 앱 정보: 이름·버전·저작권·개인정보 안내·사용한 오픈소스 */
export function AboutModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="max-h-[90dvh] w-full max-w-sm no-scrollbar overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600">
        <div className="mb-3 flex items-start justify-between">
          <h2 className="text-base font-bold">앱 정보</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-500 text-white">
            <CalendarCheck2 size={26} />
          </div>
          <div className="min-w-0">
            <p className="text-lg font-bold leading-tight">{APP_NAME}</p>
            <p className="text-xs text-slate-400">팀 공유 업무·일정 캘린더</p>
          </div>
        </div>

        <dl className="mt-4 divide-y divide-slate-100 rounded-xl border border-line text-sm dark:divide-neutral-700 dark:border-neutral-600">
          <div className="flex justify-between gap-3 px-3 py-2">
            <dt className="text-slate-500">버전</dt>
            <dd className="font-semibold">v{APP_VERSION}</dd>
          </div>
          <div className="flex justify-between gap-3 px-3 py-2">
            <dt className="shrink-0 text-slate-500">문의</dt>
            <dd className="min-w-0 truncate text-right">
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-brand-600 underline-offset-2 hover:underline">
                {CONTACT_EMAIL}
              </a>
            </dd>
          </div>
          {APP_COMMIT && (
            <div className="flex justify-between gap-3 px-3 py-2">
              <dt className="text-slate-500">빌드</dt>
              <dd className="font-mono text-xs leading-5 text-slate-600 dark:text-neutral-300">
                {APP_COMMIT} · {APP_BUILT}
              </dd>
            </div>
          )}
        </dl>

        <h3 className="mb-1 mt-5 text-sm font-bold">개인정보 안내</h3>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-neutral-400">이메일, 이름, 직급, 프로필 사진, 일정을 저장하며 같은 팀 안에서만 보여 줘요. 외부에 제공하지 않아요. 비밀번호는 암호화되어 저장돼요.</p>

        <h3 className="mb-1 mt-5 text-sm font-bold">사용한 오픈소스</h3>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-neutral-400">
          {OPEN_SOURCE.map((o) => (
            <li key={o.name} className="flex justify-between gap-2">
              <span className="truncate">{o.name}</span>
              <span className="shrink-0 text-slate-400">{o.license}</span>
            </li>
          ))}
        </ul>

        <p className="mt-5 text-center text-xs text-slate-400">{COPYRIGHT}. All rights reserved.</p>
      </div>
    </div>
  )
}
