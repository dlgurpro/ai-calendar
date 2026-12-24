import { useEffect, useRef, useState } from 'react'
import { Check, Copy, KeyRound, RefreshCw, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import type { Pending } from '../lib/store'
import { TeamDrive } from './TeamDrive'
import { ConfirmDialog } from './ConfirmDialog'

interface Props {
  teamId: string
  pending: Pending[]
  /** 팀장 권한(팀장·팀장직무대행): 역할 변경·퇴사 처리·비밀번호 초기화 가능 */
  owner: boolean
  /** 팀장 본인: 팀장 넘기기 가능 */
  chief: boolean
  /** 팀장 또는 팀장직무대행: 가입 신청 승인·거절 가능 */
  canApprove: boolean
  /** 지금 팀 이름과, 팀장이 바꿨을 때 화면에 반영하는 함수 */
  teamName: string | null
  onTeamRenamed: (name: string) => void
  /** 역할이 바뀐 뒤 목록을 다시 불러오라고 알림 */
  onChanged: () => void
  onApprove: (id: string) => void
  onReject: (id: string) => void
  onClose: () => void
}

interface Member { user_id: string; display_name: string }

/** 헷갈리는 글자(0/O, 1/l/I)를 뺀 임시 비밀번호 8자리 */
const tempPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const buf = crypto.getRandomValues(new Uint32Array(8))
  return [...buf].map((n) => chars[n % chars.length]).join('')
}

/** 복사에 성공했는지 돌려준다. 막혀 있으면 직접 복사하라고 알린다 */
const copyText = async (t: string) => {
  try {
    await navigator.clipboard.writeText(t)
    return true
  } catch {
    window.alert('복사하지 못했어요. 글자를 길게 눌러 직접 복사해 주세요.')
    return false
  }
}

/** 팀원 관리: 홈페이지 주소 복사, 가입 신청 승인·거절·팀장직무대행 지정·팀원 비밀번호 초기화(팀장·팀장직무대행), 팀장 넘기기(팀장만). Supabase 모드 전용 */
export function InviteModal({ teamId, pending, owner, chief, canApprove, teamName, onTeamRenamed, onChanged, onApprove, onReject, onClose }: Props) {
  const [copied, setCopied] = useState(false)
  const [membersVersion, setMembersVersion] = useState(0)
  const membersChanged = () => {
    setMembersVersion((version) => version + 1)
    onChanged()
  }
  const link = window.location.origin

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-500/40 p-4 backdrop-blur-[2px] dark:bg-black/70" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} className="max-h-[90dvh] w-full max-w-sm no-scrollbar overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl dark:bg-neutral-800 dark:ring-1 dark:ring-neutral-600">
        <div className="mb-1 flex items-start justify-between">
          <h2 className="text-base font-bold">팀원 관리</h2>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={18} />
          </button>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">아래 주소와 가입 코드를 새 팀원에게 알려 주세요. 가입 화면에 이메일·비밀번호와 가입 코드를 넣으면 아래 신청 목록에 나타나고, 팀장이나 팀장직무대행이 승인해야 사용할 수 있어요. 가입 코드는 한 번 쓰이면 바로 새 코드로 바뀌어요.</p>
        <div className="mt-3 flex gap-2">
          <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-neutral-600 dark:bg-neutral-700" />
          <button
            onClick={async () => {
              if (!(await copyText(link))) return
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white hover:bg-brand-600"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? '복사됨' : '복사'}
          </button>
        </div>

        {owner && <TeamCode refresh={pending.length} />}

        <h3 className="mb-2 mt-5 flex items-center gap-1.5 text-sm font-bold">
          가입 신청 <span className="rounded-full bg-slate-100 px-1.5 text-xs font-medium text-slate-500 dark:bg-neutral-700">{pending.length}</span>
        </h3>
        {!canApprove ? (
          <p className="text-xs text-slate-400">가입 신청은 팀장·팀장직무대행만 승인할 수 있어요.</p>
        ) : pending.length === 0 ? (
          <p className="text-xs text-slate-400">대기 중인 신청이 없어요.</p>
        ) : (
          <ul className="space-y-2">
            {pending.map((p) => (
              <li key={p.user_id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 dark:border-neutral-600">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                <button onClick={() => onReject(p.user_id)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-300">
                  거절
                </button>
                <button onClick={() => onApprove(p.user_id)} className="rounded-lg bg-brand-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-600">
                  승인
                </button>
              </li>
            ))}
          </ul>
        )}

        {owner && <TeamNameEdit current={teamName ?? ''} onRenamed={onTeamRenamed} />}
        <TeamDrive teamId={teamId} admin={canApprove} />
        {/* 신청 목록이 바뀌면(승인·거절·새 신청) 팀원 목록도 다시 불러온다 */}
        {owner && <ManageRoles chief={chief} onChanged={membersChanged} refresh={pending.length} />}
        {owner && <LeftMembers onChanged={membersChanged} refresh={pending.length + membersVersion} />}
        {owner && <ResetPasswords refresh={pending.length + membersVersion} />}
      </div>
    </div>
  )
}

/** 팀장 전용: 팀 이름 바꾸기 */
function TeamNameEdit({ current, onRenamed }: { current: string; onRenamed: (name: string) => void }) {
  const [v, setV] = useState(current)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)
  useEffect(() => setV(current), [current])

  const save = async () => {
    const nm = v.trim()
    if (!nm || nm === current) return
    setMsg('')
    setOk(false)
    const { error } = await supabase!.rpc('rename_team', { new_name: nm })
    if (error) return setMsg(error.message.includes('too long') ? '팀 이름은 30자까지 쓸 수 있어요.' : '팀 이름을 바꾸지 못했어요: ' + error.message)
    onRenamed(nm)
    setOk(true)
  }

  return (
    <>
      <h3 className="mb-2 mt-5 text-sm font-bold">팀 이름</h3>
      <div className="flex gap-2">
        <input
          value={v}
          maxLength={30}
          onChange={(e) => (setV(e.target.value), setOk(false))}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-neutral-600"
        />
        <button onClick={save} disabled={!v.trim() || v.trim() === current} className="shrink-0 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white disabled:opacity-50">
          저장
        </button>
      </div>
      {msg && <p className="mt-1.5 text-xs text-rose-500">{msg}</p>}
      {ok && <p className="mt-1.5 text-xs font-medium text-brand-600">팀 이름을 바꿨어요.</p>}
    </>
  )
}

interface RoleRow { user_id: string; display_name: string; role: 'owner' | 'admin' | 'member' }

/** 팀장·팀장직무대행: 승인된 팀원을 팀장직무대행으로 지정·해제. 팀장 자리 넘기기는 팀장만 */
function ManageRoles({ chief, onChanged, refresh }: { chief: boolean; onChanged: () => void; refresh: number }) {
  const [rows, setRows] = useState<RoleRow[]>([])
  const [me, setMe] = useState('')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  /** 퇴사 처리 확인 창: 그 사람이 맡은 미완료 일정 수(null = 세는 중)와 넘겨받을 사람 */
  const [open, setOpen] = useState<number | null>(null)
  const [to, setTo] = useState('')
  /** 최고 운영자 계정 id (퇴사 처리 불가). 운영자 목록을 볼 수 있는 팀장만 알 수 있다 */
  const [rootIds, setRootIds] = useState<string[]>([])
  const counting = useRef('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const sb = supabase!
    const { data: u } = await sb.auth.getUser()
    setMe(u.user?.id ?? '')
    const { data } = await sb.from('team_members').select('user_id,display_name,role').eq('status', 'approved').order('display_name')
    setRows((data ?? []) as RoleRow[])
    const { data: ops } = await sb.rpc('list_operators')
    setRootIds(((ops ?? []) as { user_id: string; is_root: boolean }[]).filter((o) => o.is_root).map((o) => o.user_id))
  }
  useEffect(() => {
    load()
  }, [refresh])

  /** 퇴사 처리 확인 창을 열 때 그 사람의 미완료(할 일·진행 중) 일정 수를 센다 */
  const openRemove = async (uid: string, kind: 'rm' | 'mv') => {
    counting.current = kind + ':' + uid
    setMsg('')
    if (confirm === kind + ':' + uid) return setConfirm(null)
    setConfirm(kind + ':' + uid)
    setTo('')
    setOpen(null)
    const { count, error } = await supabase!.from('schedules').select('id', { count: 'exact', head: true }).contains('assignee_ids', [uid]).neq('status', 'done')
    if (counting.current !== kind + ':' + uid) return
    if (error) {
      setConfirm(null)
      return setMsg('맡은 일정을 확인하지 못했어요. 다시 눌러 주세요.')
    }
    setOpen(count ?? 0)
  }

  const run = async (fn: 'set_member_role' | 'transfer_owner' | 'dismiss_member' | 'move_member_out', args: Record<string, string>) => {
    if (busy) return
    setBusy(true)
    setMsg('')
    const { error } = await supabase!.rpc(fn, args)
    setBusy(false)
    setConfirm(null)
    if (error) return setMsg(error.message.includes('root operator') ? '최고 운영자는 퇴사 처리할 수 없어요.' : '바꾸지 못했어요: ' + error.message)
    await load()
    onChanged()
  }

  const others = rows.filter((r) => r.user_id !== me)
  const act = 'whitespace-nowrap rounded-lg bg-slate-100 py-2 text-xs font-semibold hover:bg-slate-200 dark:bg-neutral-700 dark:hover:bg-neutral-600'
  return (
    <>
      <h3 className="mb-1 mt-5 text-sm font-bold">팀원 역할</h3>
      <ul className="mb-2 list-disc space-y-0.5 pl-4 text-xs leading-relaxed text-slate-400">
        <li>팀장직무대행은 팀장과 같은 권한이에요. 팀장 넘기기와 팀장에 대한 처리만 할 수 없어요.</li>
        <li>팀장 넘기기를 하면 내가 일반 팀원이 돼요. 팀장 본인은 먼저 팀장 넘기기를 해야 해요.</li>
        <li>팀 변경은 운영자 권한 등을 그대로 두고 팀에서만 빼요.</li>
        <li>퇴사 처리는 운영자 권한도 함께 해제해요.</li>
      </ul>
      {others.length === 0 ? (
        <p className="text-xs text-slate-400">승인된 다른 팀원이 아직 없어요.</p>
      ) : (
        <ul className="space-y-2">
          {others.map((r) => (
            <li key={r.user_id} className="rounded-xl border border-line px-3 py-2 dark:border-neutral-600">
              <div className="flex items-center gap-1.5">
                <span className="min-w-0 truncate text-sm font-semibold">{r.display_name}</span>
                {r.role === 'admin' && <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-600 dark:bg-brand-500/15">팀장직무대행</span>}
                {r.role === 'owner' && <span className="shrink-0 whitespace-nowrap rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-600 dark:bg-brand-500/15">팀장</span>}
                {rootIds.includes(r.user_id) && <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">최고 운영자</span>}
              </div>
              {/* 버튼은 이름 아래에 2×2 로 둔다: 폰에서도 글자가 줄바꿈되지 않고 누르기 쉽게 */}
              <div className={`mt-2 grid-cols-2 gap-1.5 ${r.role === 'owner' ? 'hidden' : 'grid'}`}>
                <button
                  onClick={() => run('set_member_role', { member_user_id: r.user_id, new_role: r.role === 'admin' ? 'member' : 'admin' })}
                  className={`${act} text-slate-600 dark:text-neutral-300`}
                >
                  {r.role === 'admin' ? '직무대행 해제' : '직무대행 지정'}
                </button>
                {chief && (
                  <button onClick={() => setConfirm(confirm === r.user_id ? null : r.user_id)} className={`${act} text-slate-600 dark:text-neutral-300`}>
                    팀장 넘기기
                  </button>
                )}
                <button onClick={() => openRemove(r.user_id, 'mv')} className={`${act} text-slate-600 dark:text-neutral-300`}>
                  팀 변경
                </button>
                {rootIds.includes(r.user_id) ? (
                  <span className="grid cursor-not-allowed place-items-center whitespace-nowrap rounded-lg border border-dashed border-slate-200 py-2 text-xs text-slate-300 dark:border-neutral-600 dark:text-neutral-500">퇴사 처리 불가</span>
                ) : (
                  <button onClick={() => openRemove(r.user_id, 'rm')} className={`${act} text-rose-500 hover:!bg-rose-50 dark:hover:!bg-rose-500/10`}>
                    퇴사 처리
                  </button>
                )}
              </div>
              {(confirm === 'rm:' + r.user_id || confirm === 'mv:' + r.user_id) && (
                <div className="mt-2 rounded-lg bg-rose-50 p-2.5 text-xs dark:bg-rose-500/10">
                  <p className="leading-relaxed text-rose-600 dark:text-rose-300">{confirm === 'mv:' + r.user_id
                      ? `${r.display_name}님을 이 팀에서 뺄까요? 이 팀의 일정을 더 이상 볼 수 없어요. 운영자 권한 등 다른 권한은 그대로예요. 새 팀의 가입 코드를 팀장이나 운영자에게 받아 직접 입력해야 하고, 새 팀에서는 승인을 기다려요.`
                      : `${r.display_name}님을 퇴사 처리할까요? 이 팀의 일정을 더 이상 볼 수 없고, 운영자 권한이 있으면 함께 해제돼요. 완료된 지난 일정에는 이름이 그대로 남아요.`}
                  </p>
                  {open === null ? (
                    <p className="mt-2 text-slate-500">맡은 일정을 세는 중…</p>
                  ) : open > 0 ? (
                    <label className="mt-2 block text-slate-600 dark:text-neutral-300">
                      완료되지 않은 담당 일정 <b>{open}건</b>을 넘길 사람
                      <select value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-neutral-600 dark:bg-neutral-800">
                        <option value="">넘기지 않음 (나간 팀원 목록에서 나중에 넘기기)</option>
                        {rows.filter((x) => x.user_id !== r.user_id).map((x) => (
                          <option key={x.user_id} value={x.user_id}>
                            {x.display_name}
                            {x.user_id === me ? ' (나)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p className="mt-2 text-slate-500">완료되지 않은 담당 일정은 없어요.</p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <button autoFocus onClick={() => setConfirm(null)} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-200">
                      취소
                    </button>
                    <button onClick={() => run(confirm === 'mv:' + r.user_id ? 'move_member_out' : 'dismiss_member', to ? { member_user_id: r.user_id, handover_to: to } : { member_user_id: r.user_id })} disabled={busy || open === null} className="flex-1 rounded-lg bg-rose-500 py-1.5 font-semibold text-white disabled:opacity-50">
                      {confirm === 'mv:' + r.user_id ? '팀에서 빼기' : '퇴사 처리'}
                    </button>
                  </div>
                </div>
              )}
              {confirm === r.user_id && (
                <div className="mt-2 rounded-lg bg-rose-50 p-2.5 text-xs dark:bg-rose-500/10">
                  <p className="leading-relaxed text-rose-600 dark:text-rose-300">{r.display_name}님을 팀장으로 정하면 나는 일반 팀원이 되고, 되돌리려면 새 팀장이 다시 넘겨줘야 해요.</p>
                  <div className="mt-2 flex gap-2">
                    <button onClick={() => setConfirm(null)} className="rounded-lg bg-white px-3 py-1.5 font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-200">
                      취소
                    </button>
                    <button onClick={() => run('transfer_owner', { member_user_id: r.user_id })} className="flex-1 rounded-lg bg-rose-500 py-1.5 font-semibold text-white">
                      팀장 넘기기
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
    </>
  )
}

/** 팀장 전용: 팀을 나간 사람(퇴사 처리·팀 변경) 중 완료되지 않은 담당 일정이 남은 사람을 보여 주고, 다른 팀원에게 한 번에 넘긴다.
 *  일정을 모두 넘기면 목록에서 사라진다 */
function LeftMembers({ onChanged, refresh }: { onChanged: () => void; refresh: number }) {
  interface Gone { user_id: string; display_name: string; open: number }
  const [gone, setGone] = useState<Gone[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [to, setTo] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')

  const load = async () => {
    const sb = supabase!
    const { data: left } = await sb.from('team_members').select('user_id,display_name').eq('status', 'left')
    const { data: appr } = await sb.from('team_members').select('user_id,display_name').eq('status', 'approved').order('display_name')
    setMembers((appr ?? []) as Member[])
    const ids = ((left ?? []) as Member[]).map((l) => l.user_id)
    if (ids.length === 0) return setGone([])
    const { data: sch } = await sb.from('schedules').select('assignee_ids').neq('status', 'done').overlaps('assignee_ids', ids)
    const count: Record<string, number> = {}
    for (const r of (sch ?? []) as { assignee_ids: string[] }[]) for (const a of r.assignee_ids) if (ids.includes(a)) count[a] = (count[a] ?? 0) + 1
    setGone(((left ?? []) as Member[]).filter((l) => count[l.user_id]).map((l) => ({ ...l, open: count[l.user_id] })))
  }
  useEffect(() => {
    load()
  }, [refresh])

  const hand = async (g: Gone) => {
    const target = to[g.user_id]
    if (!target) return
    setMsg('')
    const { error } = await supabase!.rpc('hand_over_schedules', { from_user: g.user_id, to_user: target })
    if (error) return setMsg('넘기지 못했어요: ' + error.message)
    await load()
    onChanged()
  }

  if (gone.length === 0) return null
  return (
    <>
      <h3 className="mb-1 mt-5 text-sm font-bold">나간 팀원 <span className="rounded-full bg-slate-100 px-1.5 text-xs font-medium text-slate-500 dark:bg-neutral-700">{gone.length}</span></h3>
      <p className="mb-2 text-xs leading-relaxed text-slate-400">팀을 나갔는데 완료되지 않은 담당 일정이 남아 있는 사람이에요. 다른 팀원에게 넘기면 목록에서 사라져요.</p>
      <ul className="space-y-2">
        {gone.map((g) => (
          <li key={g.user_id} className="rounded-xl border border-line px-3 py-2 dark:border-neutral-600">
            <p className="text-sm font-medium">
              {g.display_name} <span className="text-xs font-normal text-slate-400">미완료 일정 {g.open}건</span>
            </p>
            <div className="mt-1.5 flex gap-2">
              <select value={to[g.user_id] ?? ''} onChange={(e) => setTo({ ...to, [g.user_id]: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-neutral-600 dark:bg-neutral-800">
                <option value="">넘길 사람 선택</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
              <button onClick={() => hand(g)} disabled={!to[g.user_id]} className="shrink-0 rounded-lg bg-brand-500 px-3 text-xs font-semibold text-white disabled:opacity-50">
                넘기기
              </button>
            </div>
          </li>
        ))}
      </ul>
      {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
    </>
  )
}

/** 팀장 전용: 우리 팀의 가입 코드를 보고 복사하고, 새로 만든다(새어 나갔을 때). 코드는 한 번 쓰이면 저절로 새 코드로 바뀐다. 새로 만들면 예전 코드는 바로 못 쓰고 이미 가입한 팀원에게는 영향이 없다 */
function TeamCode({ refresh }: { refresh: number }) {
  const [code, setCode] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [msg, setMsg] = useState('')
  const [confirmRegen, setConfirmRegen] = useState(false)
  useEffect(() => {
    supabase!.rpc('my_team_code').then(({ data }) => setCode((data as string | null) ?? null))
  }, [refresh]) // 누군가 가입 신청하면 코드가 바뀌므로 신청 목록이 달라질 때 다시 불러온다
  const regen = async () => {
    setMsg('')
    const { data, error } = await supabase!.rpc('regenerate_team_code')
    if (error) return setMsg(error.message)
    setCode(data as string)
  }
  return (
    <div className="mt-4">
      <h3 className="mb-1 text-sm font-bold">가입 코드</h3>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold tracking-wider dark:border-neutral-600 dark:bg-neutral-700">{code ?? '…'}</code>
        <button
          disabled={!code}
          onClick={async () => {
            if (!(await copyText(code!))) return
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
          className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? '복사됨' : '복사'}
        </button>
        <button onClick={() => setConfirmRegen(true)} aria-label="가입 코드 새로 만들기" title="가입 코드 새로 만들기" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-neutral-700">
          <RefreshCw size={14} />
        </button>
      </div>
      {msg && <p className="mt-1 text-xs text-rose-500">{msg}</p>}
      {confirmRegen && <ConfirmDialog
        title="가입 코드를 새로 만들까요?"
        description="기존 코드는 바로 사용할 수 없게 됩니다."
        detail="이미 가입한 팀원에게는 영향이 없어요."
        confirmLabel="새 코드 만들기"
        icon={<RefreshCw size={19} />}
        onCancel={() => setConfirmRegen(false)}
        onConfirm={() => { setConfirmRegen(false); void regen() }}
      />}
    </div>
  )
}

/** 팀장·팀장직무대행: 팀원을 골라 임시 비밀번호를 정해 줌 (메일을 쓰지 않는 비밀번호 분실 대응) */
function ResetPasswords({ refresh }: { refresh: number }) {
  const [members, setMembers] = useState<Member[]>([])
  const [target, setTarget] = useState<Member | null>(null)
  const [pw, setPw] = useState('')
  const [done, setDone] = useState<{ name: string; pw: string } | null>(null)
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const sb = supabase!
    void (async () => {
      const { data: u } = await sb.auth.getUser()
      const { data } = await sb.from('team_members').select('user_id,display_name,role').eq('status', 'approved').order('display_name')
      const { data: ops } = await sb.rpc('list_operators')
      const operators = new Set(((ops ?? []) as { user_id: string }[]).map((o) => o.user_id))
      setMembers(((data ?? []) as RoleRow[]).filter((m) => m.user_id !== u.user?.id && m.role !== 'owner' && !operators.has(m.user_id)))
    })()
  }, [refresh])

  const run = async () => {
    if (!target) return
    setMsg('')
    const { error } = await supabase!.rpc('reset_member_password', { member_user_id: target.user_id, new_password: pw })
    if (error) return setMsg(error.message.includes('too short') ? '비밀번호는 6자 이상이어야 해요.' : '비밀번호를 바꾸지 못했어요: ' + error.message)
    setDone({ name: target.display_name, pw })
    setTarget(null)
  }

  return (
    <>
      <h3 className="mb-2 mt-5 text-sm font-bold">팀원 비밀번호 초기화</h3>
      {done ? (
        <div className="rounded-xl bg-brand-50 p-3 text-xs dark:bg-brand-500/10">
          <p className="font-semibold text-brand-600">{done.name}님의 임시 비밀번호</p>
          <div className="mt-1.5 flex items-center gap-2">
            <code className="rounded-md bg-white px-2 py-1 text-sm font-bold tracking-wider dark:bg-neutral-700">{done.pw}</code>
            <button
              onClick={async () => {
                if (!(await copyText(done.pw))) return
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
              className="flex items-center gap-1 rounded-md bg-brand-500 px-2 py-1 font-semibold text-white"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? '복사됨' : '복사'}
            </button>
          </div>
          <p className="mt-2 text-slate-500">이 창을 닫으면 다시 볼 수 없어요. 팀원에게 전달하고, 로그인한 뒤 내 정보 창의 “내 비밀번호 변경”에서 바꾸도록 안내하세요. 기존에 로그인된 기기는 모두 로그아웃돼요.</p>
          <button onClick={() => setDone(null)} className="mt-2 text-slate-400 underline">다른 팀원 초기화</button>
        </div>
      ) : target ? (
        <div className="space-y-2 rounded-xl border border-line p-3 dark:border-neutral-600">
          <p className="text-xs text-slate-500">
            <b>{target.display_name}</b>님의 비밀번호를 임시 비밀번호로 바꾸고 인증기와 로그인 세션을 초기화해요. 본인 확인 후 진행해 주세요.
          </p>
          <div className="flex gap-2">
            <input value={pw} onChange={(e) => setPw(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-3 py-2 text-sm font-mono outline-none focus:border-brand-400 dark:border-neutral-600" />
            <button onClick={() => setPw(tempPassword())} className="shrink-0 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">
              다시 생성
            </button>
          </div>
          {msg && <p className="text-xs text-rose-500">{msg}</p>}
          <div className="flex gap-2">
            <button onClick={() => (setTarget(null), setMsg(''))} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">
              취소
            </button>
            <button onClick={run} disabled={pw.length < 6} className="flex-1 rounded-lg bg-brand-500 py-2 text-xs font-semibold text-white disabled:opacity-50">
              비밀번호 바꾸기
            </button>
          </div>
        </div>
      ) : members.length === 0 ? (
        <p className="text-xs text-slate-400">초기화할 수 있는 팀원이 없어요.</p>
      ) : (
        <ul className="space-y-1.5">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-1.5 dark:border-neutral-600">
              <span className="min-w-0 flex-1 truncate text-sm">{m.display_name}</span>
              <button
                onClick={() => {
                  setTarget(m)
                  setPw(tempPassword())
                }}
                className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-300"
              >
                <KeyRound size={12} /> 초기화
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
