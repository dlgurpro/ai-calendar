import { Copy, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { DriveConnectionPanel } from './TeamDrive'

type Kind = 'operator' | 'members' | 'profile'
export function GuestManagement({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const title = { operator: '운영자 도구', members: '팀원 관리', profile: '내 정보' }[kind]
  const field = 'w-full rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-neutral-600'
  const button = 'rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50'
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
    <div role="dialog" aria-label={title} className="max-h-[90dvh] w-full max-w-sm no-scrollbar overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl dark:bg-neutral-800">
      <div className="mb-3 flex items-start justify-between"><h2 className="text-base font-bold">{title}</h2><button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800"><X size={18} /></button></div>
      <p className="mb-3 text-xs text-slate-400">둘러보기 · 예시 정보</p>
      <fieldset className="space-y-4">
        {kind === 'operator' && <>
          <div><h3 className="mb-1 text-sm font-bold">새 팀 만들기</h3><p className="mb-2 text-xs leading-relaxed text-slate-400">팀을 만들면 가입 코드가 생겨요. 팀장이 될 사람에게 코드를 알려 주세요. 그 코드로 처음 가입한 사람이 팀장이 돼요. 코드는 한 번 쓰이면 바로 새 코드로 바뀌어요.</p><div className="flex gap-2"><input className={field} placeholder="새 팀 이름" /><button disabled className={button + ' shrink-0'}>만들기</button></div></div>
          <h3 className="text-sm font-bold">내가 만든 팀 · 첫 팀장 대기 중</h3><p className="text-xs text-slate-400">대기 중인 팀이 없어요.</p>
          <h3 className="text-sm font-bold">모든 팀의 가입 코드</h3><p className="text-sm">둘러보기팀 · DEMO</p>
          <h3 className="text-sm font-bold">팀장 지정</h3><select className={field}><option>둘러보기팀</option></select><input className={field} placeholder="새 팀장의 이메일" /><button disabled className={button}>팀장 지정</button>
          <h3 className="text-sm font-bold">계정 초기화</h3><input className={field} placeholder="대상 이메일" /><input className={field} placeholder="임시 비밀번호 (6자 이상)" /><button disabled className={button}>초기화</button>
          <h3 className="text-sm font-bold">운영자 지정</h3><input className={field} placeholder="이메일" /><button disabled className={button}>지정</button>
        </>}
        {kind === 'members' && <>
          <div><p className="text-xs leading-relaxed text-slate-400">아래 주소와 가입 코드를 새 팀원에게 알려 주세요. 가입 화면에 이메일·비밀번호와 가입 코드를 넣으면 아래 신청 목록에 나타나고, 팀장이 승인해야 사용할 수 있어요. 가입 코드는 한 번 쓰이면 바로 새 코드로 바뀌어요.</p><div className="mt-3 flex gap-2"><input className={field + ' min-w-0'} value={window.location.origin} readOnly /><button disabled className={button + ' flex shrink-0 items-center gap-1'}><Copy size={14} />복사</button></div></div>
          <div><h3 className="mb-1 text-sm font-bold">가입 코드</h3><div className="flex gap-2"><input className={field} value="DEMO" readOnly /><button disabled className={button + ' shrink-0'}>복사</button><button disabled className="rounded-lg bg-slate-100 px-3 text-slate-400 dark:bg-neutral-700"><RefreshCw size={14} /></button></div></div>
          <h3 className="text-sm font-bold">가입 신청 0</h3><p className="text-xs text-slate-400">대기 중인 신청이 없어요.</p>
          <div><h3 className="mb-2 text-sm font-bold">팀 이름</h3><div className="flex gap-2"><input className={field} defaultValue="둘러보기팀" /><button disabled className={button + " shrink-0"}>저장</button></div></div>
          <DriveConnectionPanel email="demo@example.com" disabled />
          <h3 className="text-sm font-bold">팀원 역할</h3><p className="text-sm">홍길동 · 팀장</p>
          <h3 className="text-sm font-bold">팀원 비밀번호 초기화</h3><select className={field}><option>팀원 선택</option><option>홍길동</option></select><button disabled className={button}>초기화</button>
        </>}
        {kind === 'profile' && <>
          <label className="block space-y-1 text-sm font-semibold">팀 이름<input className={field} value="둘러보기팀" readOnly /></label>
          <div><label className="mb-1 block text-xs font-semibold text-slate-500">이름 (팀원에게 보이는 이름)</label><input className={field} defaultValue="홍길동" /><button disabled className={button + " mt-2 w-full text-sm"}>이름 저장</button></div>
          <div><label className="mb-1 block text-xs font-semibold text-slate-500">직급 (선택, 팀원에게 보여요)</label><input className={field} placeholder="예) 과장, 사회복지사" /><button disabled className={button + " mt-2 w-full text-sm"}>직급 저장</button></div>
          <h3 className="text-sm font-bold">비밀번호 변경</h3><input className={field} type="password" placeholder="새 비밀번호" /><button disabled className={button}>변경</button>
          <section className="mt-4 space-y-2 rounded-xl border border-orange-200 bg-orange-50/70 p-4 text-sm dark:border-orange-400/40 dark:bg-orange-500/10">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-800 dark:text-neutral-100"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300"><ShieldCheck size={20} aria-hidden /></span>2단계 인증 <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">설정 권장</span></h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-neutral-300">안전한 로그인을 위해 인증기 앱을 등록해 주세요.</p>
            <button type="button" disabled className="rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white disabled:opacity-50">인증기 등록</button>
          </section>
          <h3 className="text-sm font-bold">다른 팀으로 옮기기</h3><input className={field} placeholder="가입 코드" /><button disabled className={button}>팀 변경</button>
        </>}
      </fieldset>
      <button className="w-full rounded-xl bg-slate-100 py-2 text-sm font-semibold dark:bg-neutral-700" onClick={onClose}>닫기</button>
    </div>
  </div>
}
