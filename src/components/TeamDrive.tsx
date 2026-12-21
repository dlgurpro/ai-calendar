import { useEffect, useState } from 'react'
import { Cloud, Download, FileText, LoaderCircle, Paperclip, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { ConfirmDialog } from './ConfirmDialog'

type DriveFile = { id: string; name: string }
const MAX_FILE_SIZE = 3 * 1024 * 1024
const MAX_IMAGE_SIZE = 1024 * 1024
const RESIZABLE_IMAGES = ['image/jpeg', 'image/png', 'image/webp']

async function prepareAttachment(file: File): Promise<File> {
  if (!RESIZABLE_IMAGES.includes(file.type)) {
    if (file.size <= MAX_FILE_SIZE) return file
    throw new Error(`${file.name}: 파일당 최대 3MB까지 올릴 수 있어요.`)
  }
  if (file.size <= MAX_IMAGE_SIZE) return file
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('이미지를 처리할 수 없어요.')
    const mime = file.type
    let scale = Math.min(1, 2560 / Math.max(image.width, image.height))
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, 0.85))
      if (blob && blob.type === mime && blob.size <= MAX_IMAGE_SIZE) {
        return new File([blob], file.name, { type: blob.type })
      }
      scale *= 0.75
    }
    throw new Error(`${file.name}: 이미지 용량을 줄이지 못했어요.`)
  } finally {
    image.close()
  }
}

export function TeamDrive({ teamId, admin, scheduleId, readOnly = false }: { teamId: string; admin: boolean; scheduleId?: string; readOnly?: boolean }) {
  const [email, setEmail] = useState<string | null>(null)
  const [files, setFiles] = useState<DriveFile[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ names: string[]; label: string } | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [deleteTargets, setDeleteTargets] = useState<DriveFile[]>([])
  const call = async (action: string, args: Record<string, unknown> | FormData = {}) => {
    const { data, error } = await supabase!.functions.invoke('team-drive', { body: args instanceof FormData ? args : { action, teamId, scheduleId, ...args } })
    if (error) {
      const details = await error.context?.json?.().catch(() => null)
      throw new Error(details?.error ?? 'Drive 서버에 연결하지 못했어요.')
    }
    return data
  }
  const load = async () => {
    const status = await call('status')
    setEmail(status.email)
    const next: DriveFile[] = status.email && scheduleId ? (await call('list')).files : []
    setFiles(next)
    setSelectedIds(ids => ids.filter(id => next.some(file => file.id === id)))
  }
  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setMessage('')
    try { await task() } catch (e) { setMessage(e instanceof Error ? e.message : '처리 실패') }
    finally { setBusy(false); setProgress(null) }
  }
  useEffect(() => { if (!readOnly) void run(load) }, [teamId, scheduleId, readOnly])
  if (!scheduleId) return <DriveConnectionPanel
    email={readOnly ? 'demo@example.com' : email}
    disabled={readOnly || busy || !admin}
    onConnect={() => void run(async () => { const result = await call('connect'); window.location.assign(result.url) })}
    onDisconnect={() => void run(async () => { await call('disconnect'); await load() })}
    message={message}
  />
  if (readOnly) return <section className="mt-5">
    <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-neutral-100"><Paperclip size={16} aria-hidden />파일 첨부</h3>
    <div className="mt-2 border-y border-slate-200 py-3 text-xs text-slate-400 dark:border-neutral-700">둘러보기에서는 파일 첨부 기능을 사용할 수 없어요.</div>
  </section>
  const button = 'rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50'
  return <section className="mt-5">
    <div className="flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-neutral-100">{scheduleId && <Paperclip size={16} aria-hidden />} {scheduleId ? '파일 첨부' : 'Google Drive'} {scheduleId && files.length > 0 && <span className="text-xs font-medium text-slate-400">{files.length}</span>}</h3>
    </div>
    {!scheduleId && <p className="mt-1 text-xs text-slate-400">{email ?? '팀 공용 파일 저장소'}</p>}
    {scheduleId && !email && !busy && !message && <p className="mt-2 text-xs text-slate-400">팀원 관리에서 Google Drive를 연결해 주세요.</p>}
    {admin && !scheduleId && <div className="flex gap-2">
      <button disabled={busy} className={button} onClick={() => void run(async () => { const result = await call('connect'); window.location.assign(result.url) })}>{email ? '다시 연결' : 'Google Drive 연결'}</button>
      {email && <button disabled={busy} className={button} onClick={() => void run(async () => { await call('disconnect'); await load() })}>연결 해제</button>}
    </div>}
    {email && scheduleId && <>
      <div className="mt-2 border-y border-slate-200 py-2 dark:border-neutral-700">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-neutral-400">파일당 3MB · 사진은 1MB로 자동 축소</p>
        <label className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50 dark:text-brand-400 dark:hover:bg-neutral-700 ${busy ? 'cursor-wait opacity-50' : 'cursor-pointer'}`}><Plus size={14} aria-hidden />파일 추가<input type="file" multiple disabled={busy} className="sr-only" onChange={e => {
        const selected = Array.from(e.target.files ?? [])
        e.target.value = ''
        if (!selected.length) return
        void run(async () => {
          const prepared = []
          for (const file of selected) {
            setProgress({ names: [file.name], label: RESIZABLE_IMAGES.includes(file.type) && file.size > MAX_IMAGE_SIZE ? '변환 중' : '업로드 준비 중' })
            prepared.push(await prepareAttachment(file))
          }
          try {
            for (let i = 0; i < prepared.length; i += 3) {
              const batch = prepared.slice(i, i + 3)
              setProgress({ names: batch.map(file => file.name), label: `업로드 중 (${i + 1}~${i + batch.length}/${prepared.length})` })
              const form = new FormData()
              form.append('action', 'create-batch')
              form.append('teamId', teamId)
              form.append('scheduleId', scheduleId)
              for (const file of batch) form.append('files', file)
              const result = await call('create-batch', form)
              setFiles(current => [...current, ...result.files])
              if (result.failed) throw new Error('일부 파일을 업로드하지 못했어요.')
            }
          } catch (error) {
            await load().catch(() => undefined)
            throw error
          }
        })
      }} /></label>
      </div>
      {busy && <div role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-white/70 p-2 text-xs text-slate-500 dark:bg-neutral-800 dark:text-neutral-300">
        {!progress?.names.length && <LoaderCircle size={15} className="mt-0.5 shrink-0 animate-spin text-brand-500" aria-hidden />}
        <div className="min-w-0 flex-1">
          {progress?.names.length ? progress.names.map((name, index) => <div key={index} className="flex items-start gap-2 py-0.5">
            <LoaderCircle size={14} className="mt-0.5 shrink-0 animate-spin text-brand-500" aria-hidden />
            <span className="shrink-0 font-semibold text-brand-600 dark:text-brand-400">{progress.label}</span>
            <span className="min-w-0 break-all">{name}</span>
          </div>) : <p className="font-semibold">{progress?.label ?? '첨부파일 확인 중'}</p>}
        </div>
      </div>}
      {!busy && files.length === 0 && <p className="mt-3 text-xs text-slate-400">첨부된 파일이 없어요.</p>}
      {files.length > 0 && <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <label className="flex cursor-pointer items-center gap-2 text-slate-500 dark:text-neutral-300">
          <input type="checkbox" className="accent-brand-500" disabled={busy} checked={selectedIds.length === files.length} onChange={e => setSelectedIds(e.target.checked ? files.map(file => file.id) : [])} />
          전체 선택 {selectedIds.length > 0 && `(${selectedIds.length}개)`}
        </label>
        <button type="button" disabled={busy || !selectedIds.length} className="flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold text-rose-500 hover:bg-rose-50 disabled:opacity-40 dark:hover:bg-rose-500/10" onClick={() => setDeleteTargets(files.filter(file => selectedIds.includes(file.id)))}><Trash2 size={14} aria-hidden /> 선택 삭제</button>
      </div>}
      <ul className="mt-1 divide-y divide-slate-100 dark:divide-neutral-700">{files.map(file => <li key={file.id} className="flex min-w-0 items-center gap-2 py-2.5">
        <p className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-slate-700 dark:text-neutral-200"><input type="checkbox" aria-label={file.name + ' 선택'} checked={selectedIds.includes(file.id)} disabled={busy} className="shrink-0 accent-brand-500" onChange={e => setSelectedIds(ids => e.target.checked ? [...ids, file.id] : ids.filter(id => id !== file.id))} /><FileText size={15} className="shrink-0 text-slate-400" aria-hidden /><span className="min-w-0 truncate" title={file.name}>{file.name}</span></p>
        <div className="flex shrink-0 items-center gap-0.5 text-slate-500 dark:text-neutral-400">
          <button type="button" title="다운로드" aria-label={file.name + " 다운로드"} className="rounded-full p-1.5 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-neutral-700" disabled={busy} onClick={() => void run(async () => {
            setProgress({ names: [file.name], label: '다운로드 중' })
            const blob: Blob = await call('read-binary', { fileId: file.id })
            const url = URL.createObjectURL(blob)
            const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
          })}><Download size={15} /></button>
          <button type="button" title="이름 수정" aria-label={file.name + " 이름 수정"} className="rounded-full p-1.5 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-neutral-700" disabled={busy} onClick={() => { const name = window.prompt('새 파일 이름', file.name); if (name?.trim()) void run(async () => { setProgress({ names: [file.name], label: '이름 변경 중' }); await call('update', { fileId: file.id, name }); await load() }) }}><Pencil size={15} /></button>
          <button type="button" title="삭제" aria-label={file.name + " 삭제"} disabled={busy} className="rounded-full p-1.5 text-rose-500 hover:bg-rose-50 disabled:opacity-40 dark:hover:bg-rose-500/10" onClick={() => setDeleteTargets([file])}><Trash2 size={15} /></button>
        </div>
      </li>)}</ul>
      </div>
    </>}
    {deleteTargets.length > 0 && <ConfirmDialog
      title={`파일 ${deleteTargets.length}개를 삭제할까요?`}
      description={deleteTargets.length === 1 ? deleteTargets[0].name : '선택한 첨부파일을 삭제합니다.'}
      confirmLabel="삭제" tone="danger" icon={<Trash2 size={19} />}
      onCancel={() => setDeleteTargets([])}
      onConfirm={() => {
        const targets = deleteTargets
        setDeleteTargets([])
        void run(async () => {
          setProgress({ names: targets.map(file => file.name), label: '삭제 중' })
          const result = await call('delete-batch', { fileIds: targets.map(file => file.id) })
          setFiles(current => current.filter(file => !result.deleted.includes(file.id)))
          setSelectedIds(current => current.filter(id => !result.deleted.includes(id)))
          if (result.failed) throw new Error(`${result.failed}개 파일을 삭제하지 못했어요. 다시 시도해 주세요.`)
        })
      }}
    />}
    {message && <p role="alert" className="mt-2 text-xs text-rose-500">{message}</p>}
  </section>
}

/** 팀원 관리와 둘러보기에서 동일한 Drive 연결 영역을 사용한다. */
export function DriveConnectionPanel({ email, disabled, onConnect, onDisconnect, message }: {
  email: string | null
  disabled: boolean
  onConnect?: () => void
  onDisconnect?: () => void
  message?: string
}) {
  return <section className="mt-5">
    <h3 className="mb-2 text-sm font-bold">Google Drive</h3>
    <div className="rounded-xl border border-line p-3 dark:border-neutral-600">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400"><Cloud size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-700 dark:text-neutral-200">팀 공용 파일 저장소</p>
          <p className="mt-1 break-all text-xs text-slate-500 dark:text-neutral-400">{email ?? '연결된 계정이 없어요.'}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${email ? 'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400' : 'bg-slate-100 text-slate-500 dark:bg-neutral-700'}`}>{email ? '연결됨' : '미연결'}</span>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={disabled} onClick={onConnect} className="flex-1 rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{email ? '다시 연결' : 'Google Drive 연결'}</button>
        {email && <button type="button" disabled={disabled} onClick={onDisconnect} className="flex-1 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-50 dark:border-neutral-600 dark:text-neutral-300">연결 해제</button>}
      </div>
      {message && <p role="alert" className="mt-2 text-xs text-rose-500">{message}</p>}
    </div>
  </section>
}
