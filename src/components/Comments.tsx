import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import type { Member } from '../lib/types'

type Comment = { id: string; schedule_id: string; author_id: string; body: string; created_at: string; parent_id: string | null }
type Reaction = { comment_id: string; user_id: string; emoji: string }
const emojis = ['👍', '❤️', '😊', '🎉', '🙏']
const mockKey = 'ai-calendar-comments-v1'
const reactionKey = 'ai-calendar-reactions-v1'
function readLocal<T>(key: string): T[] { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] } }

function DeleteCommentDialog({ hasReplies, onCancel, onConfirm }: { hasReplies: boolean; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal(); return () => { if (dialog.current?.open) dialog.current.close() } }, [])
  return createPortal(<dialog ref={dialog} aria-labelledby="delete-comment-title" aria-describedby="delete-comment-description" onCancel={(e) => { e.preventDefault(); onCancel() }}
    onClick={(e) => { if (e.target === e.currentTarget) onCancel() }}
    className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border-0 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-black/50 dark:bg-neutral-800 dark:text-neutral-100">
    <div className="p-5">
      <h2 id="delete-comment-title" className="text-base font-bold">댓글을 삭제할까요?</h2>
      <p id="delete-comment-description" className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-neutral-300">{hasReplies ? '댓글을 삭제하면 달린 답글과 반응도 함께 삭제됩니다.' : '삭제한 댓글은 되돌릴 수 없습니다.'}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" autoFocus onClick={onCancel} className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200 dark:bg-neutral-700 dark:text-neutral-200">취소</button>
        <button type="button" onClick={onConfirm} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">삭제</button>
      </div>
    </div>
  </dialog>, document.body)
}

export function Comments({ scheduleId, meId, members, readOnly, focus }: { scheduleId: string; meId: string | null; members: Member[]; readOnly: boolean; focus?: boolean }) {
  const section = useRef<HTMLElement>(null)
  useEffect(() => { if (focus) section.current?.scrollIntoView({ block: 'start' }) }, [focus])
  const [comments, setComments] = useState<Comment[]>([])
  const [reactions, setReactions] = useState<Reaction[]>([])
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [reactionDetails, setReactionDetails] = useState<string[]>([])
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Comment | null>(null)
  const [editBody, setEditBody] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer) }, [])
  const userId = meId ?? 'demo'
  const withinEditWindow = (c: Comment, clock = Date.now()) => clock - new Date(c.created_at).getTime() < 60 * 60 * 1000
  useEffect(() => {
    if (readOnly && supabase) return
    let alive = true
    const load = async () => {
      if (!supabase) {
        if (alive) { setComments(readLocal<Comment>(mockKey).filter((c) => c.schedule_id === scheduleId)); setReactions(readLocal<Reaction>(reactionKey)) }
        return
      }
      const { data, error } = await supabase.from('schedule_comments').select('id,schedule_id,author_id,body,created_at,parent_id').eq('schedule_id', scheduleId).order('created_at')
      if (!alive) return
      if (error) { setError('댓글을 불러오지 못했어요. 데이터베이스 설정을 확인해 주세요.'); return }
      const list = data as Comment[]
      const result = list.length ? await supabase.from('comment_reactions').select('comment_id,user_id,emoji').in('comment_id', list.map((c) => c.id)) : { data: [], error: null }
      if (!alive) return
      setComments(list)
      if (result.error) setError('반응을 불러오지 못했어요. 데이터베이스 설정을 확인해 주세요.')
      else { setReactions(result.data as Reaction[]); setError('') }
    }
    void load()
    const timer = setInterval(() => void load(), 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [scheduleId, readOnly])
  const submit = async () => {
    const value = body.trim()
    if (!value || busy || (supabase && !meId)) return
    setBusy(true); setError('')
    if (!supabase) {
      const c: Comment = { id: crypto.randomUUID(), schedule_id: scheduleId, author_id: userId, body: value, created_at: new Date().toISOString(), parent_id: replyTo }
      try { localStorage.setItem(mockKey, JSON.stringify([...readLocal<Comment>(mockKey), c])); setComments((old) => [...old, c]); setBody(''); if (replyTo) setCollapsed((old) => old.filter((id) => id !== replyTo)); setReplyTo(null) } catch { setError('댓글을 저장하지 못했어요.') }
    } else {
      const { data, error } = await supabase.from('schedule_comments').insert({ schedule_id: scheduleId, author_id: meId, body: value, parent_id: replyTo }).select('id,schedule_id,author_id,body,created_at,parent_id').single()
      if (error) setError('댓글을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.')
      else { setComments((old) => old.some((c) => c.id === data.id) ? old : [...old, data as Comment]); setBody((now) => now.trim() === value ? '' : now); if (replyTo) setCollapsed((old) => old.filter((id) => id !== replyTo)); setReplyTo(null) }
    }
    setBusy(false)
  }
  const toggleReaction = async (commentId: string, emoji: string) => {
    if (busy || readOnly || (supabase && !meId)) return
    const exists = reactions.some((r) => r.comment_id === commentId && r.user_id === userId && r.emoji === emoji)
    setBusy(true); setError('')
    if (!supabase) {
      const current = readLocal<Reaction>(reactionKey)
      const next = exists ? current.filter((r) => !(r.comment_id === commentId && r.user_id === userId && r.emoji === emoji)) : [...current, { comment_id: commentId, user_id: userId, emoji }]
      try { localStorage.setItem(reactionKey, JSON.stringify(next)); setReactions(next) } catch { setError('반응을 저장하지 못했어요.') }
    } else {
      const result = exists ? await supabase.from('comment_reactions').delete().eq('comment_id', commentId).eq('user_id', userId).eq('emoji', emoji) : await supabase.from('comment_reactions').insert({ comment_id: commentId, user_id: userId, emoji })
      if (result.error) setError('반응을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.')
      else setReactions((old) => exists ? old.filter((r) => !(r.comment_id === commentId && r.user_id === userId && r.emoji === emoji)) : [...old, { comment_id: commentId, user_id: userId, emoji }])
    }
    setBusy(false)
  }
  const saveEdit = async (comment: Comment) => {
    const value = editBody.trim()
    if (!value || busy || comment.author_id !== userId) return
    if (!withinEditWindow(comment)) { setError('댓글은 등록 후 한 시간 이내에만 수정할 수 있어요.'); setEditingId(null); return }
    setBusy(true); setError('')
    if (!supabase) {
      try { localStorage.setItem(mockKey, JSON.stringify(readLocal<Comment>(mockKey).map((c) => c.id === comment.id ? { ...c, body: value } : c))); setComments((old) => old.map((c) => c.id === comment.id ? { ...c, body: value } : c)); setEditingId(null) } catch { setError('댓글을 수정하지 못했어요.') }
    } else {
      const { data, error } = await supabase.from('schedule_comments').update({ body: value }).eq('id', comment.id).eq('author_id', userId).select('id').maybeSingle()
      if (error || !data) setError('댓글을 수정하지 못했어요. 권한과 데이터베이스 설정을 확인해 주세요.')
      else { setComments((old) => old.map((c) => c.id === comment.id ? { ...c, body: value } : c)); setEditingId(null) }
    }
    setBusy(false)
  }
  const removeComment = async (comment: Comment) => {
    if (busy || comment.author_id !== userId) return
    if (!withinEditWindow(comment)) { setError('댓글은 등록 후 한 시간 이내에만 삭제할 수 있어요.'); return }
    setBusy(true); setError('')
    const removed = new Set([comment.id, ...comments.filter((c) => c.parent_id === comment.id).map((c) => c.id)])
    if (!supabase) {
      try {
        localStorage.setItem(mockKey, JSON.stringify(readLocal<Comment>(mockKey).filter((c) => !removed.has(c.id))))
        localStorage.setItem(reactionKey, JSON.stringify(readLocal<Reaction>(reactionKey).filter((r) => !removed.has(r.comment_id))))
        setComments((old) => old.filter((c) => !removed.has(c.id))); setReactions((old) => old.filter((r) => !removed.has(r.comment_id)))
      } catch { setError('댓글을 삭제하지 못했어요.') }
    } else {
      const { data, error } = await supabase.from('schedule_comments').delete().eq('id', comment.id).eq('author_id', userId).select('id').maybeSingle()
      if (error || !data) setError('댓글을 삭제하지 못했어요. 권한과 데이터베이스 설정을 확인해 주세요.')
      else { setComments((old) => old.filter((c) => !removed.has(c.id))); setReactions((old) => old.filter((r) => !removed.has(r.comment_id))) }
    }
    if (replyTo && removed.has(replyTo)) setReplyTo(null)
    setBusy(false)
  }
  const roots = comments.filter((c) => !c.parent_id)
  const renderComment = (c: Comment, reply = false) => {
    const children = comments.filter((x) => x.parent_id === c.id)
    const isExpanded = !collapsed.includes(c.id)
    return <div key={c.id} className={`${reply ? 'ml-3 border-l-2 border-slate-200 pl-3 dark:border-neutral-600' : ''}`}>
      <div className="rounded-xl bg-slate-50 p-3 dark:bg-neutral-700">
        <p className="text-xs text-slate-500 dark:text-neutral-300">{members.find((m) => m.id === c.author_id)?.name ?? (c.author_id === 'demo' ? '나' : '팀원')} · {new Date(c.created_at).toLocaleString('ko-KR')}</p>
        {editingId === c.id ? <div className="mt-2"><textarea aria-label="댓글 수정" maxLength={2000} value={editBody} onChange={(e) => setEditBody(e.target.value)} className="min-h-16 w-full rounded-lg border border-slate-200 bg-white p-2 text-sm dark:border-neutral-600 dark:bg-neutral-800" /><div className="mt-1 flex justify-end gap-2 text-xs"><button type="button" onClick={() => setEditingId(null)}>취소</button><button type="button" disabled={!editBody.trim() || busy} onClick={() => void saveEdit(c)} className="font-semibold text-brand-600 disabled:opacity-40">저장</button></div></div> : <p className="mt-1 whitespace-pre-wrap break-words text-sm">{c.body}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {emojis.map((emoji) => { const count = reactions.filter((r) => r.comment_id === c.id && r.emoji === emoji).length; const mine = reactions.some((r) => r.comment_id === c.id && r.emoji === emoji && r.user_id === userId); return <button key={emoji} type="button" aria-label={`${emoji} 반응${count ? ` ${count}개` : ''}`} aria-pressed={mine} disabled={busy || readOnly} onClick={() => void toggleReaction(c.id, emoji)} className={`rounded-full px-1.5 py-0.5 text-[13px] ${mine ? 'bg-brand-100 ring-1 ring-brand-400 dark:bg-neutral-600' : 'hover:bg-slate-200 dark:hover:bg-neutral-600'}`}>{emoji}{count > 0 && ` ${count}`}</button> })}
          {reactions.some((r) => r.comment_id === c.id) && <button type="button" aria-expanded={reactionDetails.includes(c.id)} onClick={() => setReactionDetails((old) => old.includes(c.id) ? old.filter((id) => id !== c.id) : [...old, c.id])} className="rounded px-1.5 py-0.5 text-xs text-slate-500 hover:bg-slate-200 dark:text-neutral-300 dark:hover:bg-neutral-600">반응 목록</button>}
          {!readOnly && c.author_id === userId && withinEditWindow(c, now) && <><button type="button" onClick={() => { setEditingId(c.id); setEditBody(c.body) }} className="px-1 text-xs text-slate-500 dark:text-neutral-300">수정</button><button type="button" onClick={() => setDeleteTarget(c)} disabled={busy} className="px-1 text-xs text-rose-500">삭제</button></>}
          {!reply && !readOnly && <button type="button" onClick={() => { setReplyTo(c.id); setCollapsed((old) => old.filter((id) => id !== c.id)) }} className="ml-auto text-xs text-brand-600">답글 달기</button>}
        </div>
        {reactionDetails.includes(c.id) && <div className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-xs text-slate-600 dark:border-neutral-600 dark:text-neutral-200">
          {emojis.map((emoji) => { const people = reactions.filter((r) => r.comment_id === c.id && r.emoji === emoji); return people.length ? <div key={emoji} className="flex gap-2"><span>{emoji}</span><span className="break-words">{people.map((r) => members.find((m) => m.id === r.user_id)?.name ?? (r.user_id === 'demo' ? '나' : '알 수 없는 팀원')).join(', ')}</span></div> : null })}
        </div>}
      </div>
      {!reply && children.length > 0 && <button type="button" aria-expanded={isExpanded} onClick={() => setCollapsed((old) => isExpanded ? [...old, c.id] : old.filter((id) => id !== c.id))} className="my-2 text-xs font-semibold text-brand-600">답글 {children.length}개 {isExpanded ? '접기' : '보기'}</button>}
      {!reply && isExpanded && <div className="space-y-2">{children.map((child) => renderComment(child, true))}</div>}
    </div>
  }
  return <section ref={section} className="mt-4 border-t border-line pt-4 dark:border-neutral-700">
    <h3 className="mb-2 text-sm font-semibold">댓글 {comments.length}</h3>
    {!readOnly && <p className="mb-2 text-xs text-slate-400">댓글은 등록하면 바로 저장돼요.</p>}
    {comments.length === 0 && <p className="text-xs text-slate-400">아직 댓글이 없어요.</p>}
    <div className="space-y-3">{roots.map((c) => renderComment(c))}</div>
    {!readOnly && <div className="mt-3">{replyTo && <div className="mb-1 flex items-center justify-between text-xs text-slate-500"><span>답글 작성 중</span><button type="button" onClick={() => setReplyTo(null)}>취소</button></div>}<div className="flex gap-2"><textarea aria-label={replyTo ? '답글 내용' : '댓글 내용'} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={replyTo ? '답글을 입력하세요' : '댓글을 입력하세요'} className="min-h-16 min-w-0 flex-1 resize-y rounded-lg border border-slate-200 bg-white p-2 text-sm dark:border-neutral-600 dark:bg-neutral-700" /><button type="button" onClick={() => void submit()} disabled={!body.trim() || busy || (!!supabase && !meId)} className="self-end rounded-lg bg-brand-500 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">등록</button></div></div>}
    {error && <p role="alert" className="mt-2 text-xs text-rose-500">{error}</p>}
    {deleteTarget && <DeleteCommentDialog hasReplies={comments.some((c) => c.parent_id === deleteTarget.id)} onCancel={() => setDeleteTarget(null)} onConfirm={() => { const comment = deleteTarget; setDeleteTarget(null); void removeComment(comment) }} />}
  </section>
}
