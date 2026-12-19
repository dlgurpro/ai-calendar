import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, RefreshCw, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { AvatarPicker } from './AvatarEditor'

const KO: Record<string, string> = {
  'only the operator or an owner can create teams': '운영자나 팀장만 팀을 만들 수 있어요.',
  'name is empty': '팀 이름을 적어 주세요.',
  'name too long': '팀 이름이 너무 길어요. (30자까지)',
  'no such user': '가입한 이메일이 아니에요. 상대가 먼저 가입해야 해요.',
  'cannot remove the root operator': '최고 운영자는 해제할 수 없어요.',
  'not allowed': '권한이 없어요.',
  'check email': '이메일 주소를 확인하세요.',
  'title too long': '직급은 20자까지 쓸 수 있어요.',
  'no browse member': '둘러보기 팀의 팀원이 없어요. seed-browse.sql 을 먼저 실행하세요.',
  'cannot dismiss the root operator': '기존 팀장이 최고 운영자라서 퇴사 처리할 수 없어요. ‘일반 팀원으로 유지’를 고르세요.',
}
const err = (m: string) => KO[m] ?? m

interface TeamRow { id: string; name: string; code: string; member_count: number }
interface OpRow { user_id: string; email: string; display_name: string; is_root: boolean }

/** 코드 한 줄: 코드 + 복사 버튼 */
function CodeLine({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <span className="inline-flex items-center gap-1.5">
      <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold tracking-wider dark:bg-neutral-700">{code}</code>
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(code)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}
        aria-label="가입 코드 복사"
        className="grid h-6 w-6 place-items-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-700"
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
    </span>
  )
}

const inputCls = 'min-w-0 flex-1 rounded-xl border border-slate-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-500 dark:border-neutral-600'
const btnCls = 'shrink-0 rounded-xl bg-slate-800 px-4 text-sm font-semibold text-white disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900'

/** 최고 운영자 전용: 둘러보기 팀의 가상 팀원(홍길동)의 이름·직급·사진 수정. 이 팀원은 로그인할 수 없는 계정이라 여기서 대신 고친다. 실제 팀의 사용자 정보는 고칠 수 없다 */
function BrowseMemberEditor() {
  const [row, setRow] = useState<{ user_id: string; display_name: string; job_title: string | null; avatar_url: string | null } | null | undefined>(undefined)
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase!.rpc('browse_member_admin')
    const r = ((data ?? []) as NonNullable<typeof row>[])[0] ?? null
    setRow(r)
    setName(r?.display_name ?? '')
    setTitle(r?.job_title ?? '')
  }, [])
  useEffect(() => {
    load()
  }, [load])

  if (row === undefined) return null
  if (row === null) return null // 둘러보기 팀이 없으면 영역을 보여주지 않는다

  const update = async (n: string, t: string, avatar: string | null) => {
    const { error } = await supabase!.rpc('update_browse_member', { new_name: n, new_job_title: t, new_avatar_url: avatar })
    if (!error) return null
    return error.message === 'name is empty' ? '이름을 적어 주세요.' : error.message === 'name too long' ? '이름은 20자까지 쓸 수 있어요.' : err(error.message)
  }
  const save = async () => {
    setBusy(true)
    setMsg(null)
    const e = await update(name, title, row.avatar_url)
    setBusy(false)
    if (e) return setMsg({ ok: false, text: e })
    setMsg({ ok: true, text: '저장했어요.' })
    load()
  }

  return (
    <>
      <h3 className="mb-1 mt-5 text-sm font-bold">둘러보기 팀 프로필</h3>
      <p className="mb-2 text-xs leading-relaxed text-slate-400">로그인 없이 둘러보기로 보이는 가상 팀원의 이름·직급·사진이에요. 최고 운영자만 고칠 수 있고, 실제 팀의 사용자 정보는 고칠 수 없어요.</p>
      <AvatarPicker
        name={name}
        current={row.avatar_url}
        folderId={row.user_id}
        saveUrl={(url) => update(row.display_name, row.job_title ?? '', url)}
        onChanged={() => load()}
      />
      <div className="flex gap-2">
        <input className={inputCls} maxLength={20} placeholder="이름" value={name} onChange={(e) => (setName(e.target.value), setMsg(null))} />
        <input className={inputCls} maxLength={20} placeholder="직급(선택)" value={title} onChange={(e) => (setTitle(e.target.value), setMsg(null))} />
      </div>
      <button className={`${btnCls} mt-2 w-full py-2`} disabled={busy || !name.trim() || (name.trim() === row.display_name && title.trim() === (row.job_title ?? ''))} onClick={save}>
        이름·직급 저장
      </button>
      {msg && <p className={`mt-2 text-xs ${msg.ok ? 'font-medium text-brand-600' : 'text-rose-500'}`}>{msg.text}</p>}
    </>
  )
}

/** 운영자 도구: 새 팀 만들기(+가입 코드), 모든 팀의 코드(운영자만), 운영자 지정·해제(운영자·팀장). 운영자는 팀 일정을 보지 못한다 */
export function OperatorPanel({ isOp, isRoot = false }: { isOp: boolean; isRoot?: boolean }) {
  const [teams, setTeams] = useState<TeamRow[] | null>(null)
  /** 내가 만든 팀 중 첫 팀장이 아직 안 들어온 팀 (코드를 다시 볼 수 있게) */
  const [mine, setMine] = useState<{ id: string; name: string; code: string }[]>([])
  const [ops, setOps] = useState<OpRow[] | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [made, setMade] = useState<{ name: string; code: string } | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  /** 팀장 지정: 팀·새 팀장 이메일·기존 팀장 처리(기본값 없음)·확인 창 */
  const [ownTeam, setOwnTeam] = useState('')
  const [ownEmail, setOwnEmail] = useState('')
  const [oldWay, setOldWay] = useState<'' | 'keep' | 'dismiss'>('')
  const [ownConfirm, setOwnConfirm] = useState(false)
  const [ownMsg, setOwnMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    const sb = supabase!
    if (isOp) {
      const { data } = await sb.rpc('list_teams_admin')
      setTeams((data ?? []) as TeamRow[])
    }
    const { data: m } = await sb.rpc('list_created_teams')
    setMine((m ?? []) as { id: string; name: string; code: string }[])
    const { data: o } = await sb.rpc('list_operators')
    setOps((o ?? []) as OpRow[])
  }, [isOp])
  useEffect(() => {
    load()
  }, [load])

  const create = async () => {
    setBusy(true)
    setMsg('')
    const { data, error } = await supabase!.rpc('create_team', { team_name: name })
    setBusy(false)
    if (error) return setMsg(err(error.message))
    const row = (data as { new_code: string }[])[0]
    setMade({ name: name.trim(), code: row.new_code })
    setName('')
    load()
  }
  const regen = async (t: { id: string; name: string }) => {
    if (!confirm(`‘${t.name}’ 팀의 가입 코드를 새로 만들까요?\n\n예전 코드는 바로 쓸 수 없게 돼요. 이미 가입한 팀원에게는 영향이 없어요.`)) return
    const { error } = await supabase!.rpc('regenerate_team_code', { target_team: t.id })
    if (error) setMsg(err(error.message))
    load()
  }
  const addOp = async () => {
    setBusy(true)
    setMsg('')
    const { error } = await supabase!.rpc('add_operator', { target_email: email })
    setBusy(false)
    if (error) return setMsg(err(error.message))
    setEmail('')
    load()
  }
  const designate = async () => {
    setBusy(true)
    setOwnMsg(null)
    const { data, error } = await supabase!.rpc('designate_owner', { target_team: ownTeam, new_owner_email: ownEmail, dismiss_old: oldWay === 'dismiss' })
    setBusy(false)
    setOwnConfirm(false)
    if (error) return setOwnMsg({ ok: false, text: err(error.message) })
    setOwnMsg({ ok: true, text: data === 'already' ? '이미 그 팀의 팀장이에요. 바꾼 것이 없어요.' : '팀장을 바꿨어요.' })
    if (data !== 'already') setOwnEmail('')
    load()
  }
  const askDesignate = () => (oldWay === 'dismiss' ? setOwnConfirm(true) : designate())
  const removeOp = async (o: OpRow) => {
    if (!confirm(`${o.display_name}님의 운영자 권한을 해제할까요?\n\n팀원·팀장 신분은 그대로예요.`)) return
    const { error } = await supabase!.rpc('remove_operator', { target_user: o.user_id })
    if (error) setMsg(err(error.message))
    load()
  }

  return (
    <div>
      <h3 className="mb-1 text-sm font-bold">새 팀 만들기</h3>
      <p className="mb-2 text-xs leading-relaxed text-slate-400">팀을 만들면 가입 코드가 생겨요. 팀장이 될 사람에게 코드를 알려 주세요. 그 코드로 처음 가입한 사람이 팀장이 돼요. 코드는 한 번 쓰이면 바로 새 코드로 바뀌어요.</p>
      <div className="flex gap-2">
        <input className={inputCls} placeholder="새 팀 이름" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && !busy && create()} />
        <button className={btnCls} disabled={!name.trim() || busy} onClick={create}>
          만들기
        </button>
      </div>
      {made && (
        <div className="mt-2 rounded-xl bg-emerald-50 p-3 text-xs dark:bg-emerald-500/10">
          <p className="mb-1 font-semibold text-emerald-700 dark:text-emerald-300">‘{made.name}’ 팀을 만들었어요. 가입 코드</p>
          <CodeLine code={made.code} />
        </div>
      )}

      {mine.length > 0 && (
        <>
          <h3 className="mb-1 mt-5 text-sm font-bold">내가 만든 팀 · 첫 팀장 대기 중</h3>
          <p className="mb-2 text-xs text-slate-400">아직 아무도 가입하지 않은 팀의 가입 코드예요. 첫 팀장이 가입하면 이 목록에서 사라져요.</p>
          <ul className="space-y-1.5">
            {mine.map((t) => (
              <li key={t.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 dark:border-neutral-600">
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">{t.name}</p>
                <CodeLine code={t.code} />
                <button onClick={() => regen(t)} aria-label="가입 코드 새로 만들기" title="가입 코드 새로 만들기" className="grid h-7 w-7 place-items-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-neutral-700">
                  <RefreshCw size={13} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {isOp && (
        <>
          <h3 className="mb-1 mt-5 text-sm font-bold">모든 팀의 가입 코드</h3>
          <p className="mb-2 text-xs text-slate-400">운영자는 팀 이름·코드·인원만 볼 수 있고, 팀의 일정이나 팀원 정보는 볼 수 없어요. 코드는 한 번 쓰이면 새 코드로 바뀌므로 목록을 다시 열면 최신 코드가 보여요.</p>
          <ul className="space-y-1.5">
            {teams === null && <li className="py-2 text-center text-xs text-slate-400">불러오는 중…</li>}
            {teams?.length === 0 && <li className="py-2 text-center text-xs text-slate-400">아직 만든 팀이 없어요.</li>}
            {teams?.map((t) => (
              <li key={t.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 dark:border-neutral-600">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{t.name}</p>
                  <p className="text-[11px] text-slate-400">팀원 {t.member_count}명</p>
                </div>
                <CodeLine code={t.code} />
                <button onClick={() => regen(t)} aria-label="가입 코드 새로 만들기" title="가입 코드 새로 만들기" className="grid h-7 w-7 place-items-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-neutral-700">
                  <RefreshCw size={13} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {isOp && (
        <>
          <h3 className="mb-1 mt-5 text-sm font-bold">팀장 지정</h3>
          <p className="mb-2 text-xs leading-relaxed text-slate-400">팀장이 말없이 팀을 나가는 등 팀장 넘기기를 할 사람이 없을 때, 팀을 고르고 새 팀장의 이메일을 적어 팀장을 바꿔요. 새 팀장은 그 팀의 승인된 팀원이어야 해요.</p>
          <select className={`${inputCls} w-full`} value={ownTeam} onChange={(e) => (setOwnTeam(e.target.value), setOwnConfirm(false), setOwnMsg(null))}>
            <option value="">팀 선택</option>
            {teams?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <input className={`${inputCls} mt-2 w-full`} type="email" placeholder="새 팀장의 이메일" value={ownEmail} onChange={(e) => (setOwnEmail(e.target.value), setOwnConfirm(false), setOwnMsg(null))} />
          <fieldset className="mt-2 space-y-1 text-xs text-slate-600 dark:text-neutral-300">
            <legend className="mb-1 font-semibold">기존 팀장은</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="old-owner" checked={oldWay === 'keep'} onChange={() => (setOldWay('keep'), setOwnConfirm(false))} /> 일반 팀원으로 유지 (팀장 역할만 넘김)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="old-owner" checked={oldWay === 'dismiss'} onChange={() => (setOldWay('dismiss'), setOwnConfirm(false))} /> 퇴사 처리도 함께 (팀에서 빠지고 운영자 권한 해제)
            </label>
          </fieldset>
          <button className={`${btnCls} mt-2 w-full py-2`} disabled={!ownTeam || !ownEmail.trim() || !oldWay || busy} onClick={askDesignate}>
            팀장 지정
          </button>
          {ownConfirm && (
            <div className="mt-2 rounded-xl bg-rose-50 p-3 text-xs dark:bg-rose-500/10">
              <p className="leading-relaxed text-rose-600 dark:text-rose-300">
                ‘{teams?.find((t) => t.id === ownTeam)?.name}’ 팀의 팀장을 <b>{ownEmail.trim()}</b> 님으로 바꾸고, 기존 팀장을 <b>퇴사 처리</b>할까요? 기존 팀장은 이 팀의 일정을 더 이상 볼 수 없고 운영자 권한도 해제돼요. 그 사람의 미완료 일정은 새 팀장이 ‘나간 팀원’ 목록에서 다른 팀원에게 넘겨야 해요.
              </p>
              <div className="mt-2 flex gap-2">
                <button autoFocus onClick={() => setOwnConfirm(false)} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-200">
                  취소
                </button>
                <button onClick={designate} disabled={busy} className="flex-1 rounded-lg bg-rose-500 py-1.5 font-semibold text-white disabled:opacity-50">
                  퇴사 처리하고 지정
                </button>
              </div>
            </div>
          )}
          {ownMsg && <p className={`mt-2 text-xs ${ownMsg.ok ? 'font-medium text-brand-600' : 'text-rose-500'}`}>{ownMsg.text}</p>}
        </>
      )}

      {isRoot && <BrowseMemberEditor />}

      <h3 className="mb-1 mt-5 text-sm font-bold">운영자</h3>
      <p className="mb-2 text-xs leading-relaxed text-slate-400">가입한 이메일을 적으면 그 사람이 운영자가 돼요. 팀원·팀장 신분은 그대로예요. 믿을 수 있는 사람에게만 지정하세요.</p>
      <ul className="space-y-1.5">
        {ops === null && <li className="py-2 text-center text-xs text-slate-400">불러오는 중…</li>}
        {ops?.map((o) => (
          <li key={o.user_id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 dark:border-neutral-600">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{o.display_name}</p>
              <p className="truncate text-[11px] text-slate-400">{o.email}</p>
            </div>
            {o.is_root ? (
              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">최고 운영자</span>
            ) : (
              <button onClick={() => removeOp(o)} className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-rose-500 hover:bg-rose-50 dark:bg-neutral-700">
                해제
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <input className={inputCls} type="email" placeholder="운영자로 지정할 사람의 이메일" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && email.trim() && !busy && addOp()} />
        <button className={btnCls} disabled={!email.trim() || busy} onClick={addOp}>
          지정
        </button>
      </div>
      {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
    </div>
  )
}

/** 운영자 창(달력 위에 뜸). 운영자 또는 팀장에게만 버튼이 보인다 */
export function OperatorModal({ isOp, isRoot = false, onClose }: { isOp: boolean; isRoot?: boolean; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="max-h-[90dvh] w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600">
        <div className="mb-3 flex items-start justify-between">
          <h2 className="text-base font-bold">{isOp ? '운영자 도구' : '팀 만들기·운영자 지정'}</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>
        <OperatorPanel isOp={isOp} isRoot={isRoot} />
      </div>
    </div>
  )
}
