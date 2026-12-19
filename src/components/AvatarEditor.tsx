import { useEffect, useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

/** 동그라미 영역 지름(화면 px). 동그라미 안에 보이는 부분만 잘라 정사각형으로 줄여 올린다.
 *  올리는 크기는 최대 MAX_OUT(px)이고, 원본이 더 작으면 키우지 않는다. 화질은 깨지지 않을 만큼만 낮춰서 파일이 100KB 미만이 되게 한다 */
const VIEW = 240
const MAX_OUT = 320 // 화면에는 작은 동그라미(최대 64px 안팎)로만 쓰여서 320px 이면 선명하다
const MAX_BYTES = 100 * 1000 - 1 // 100KB 미만
const BUCKET = 'avatar-images'

/** 내 정보의 프로필 사진: 사진을 고르면 동그라미 안에서 끌어서 위치를, 슬라이더로 크기를 맞추고 저장한다 */
export function AvatarPicker({
  name,
  current,
  onChanged,
  folderId,
  saveUrl,
}: {
  name: string
  current: string | null
  onChanged: (url: string | null) => void
  /** 다른 사람(둘러보기 팀의 가상 팀원)의 사진을 올릴 때 그 계정 id. 없으면 내 계정 */
  folderId?: string
  /** 사진 주소를 저장하는 방법을 바꿀 때(오류 메시지를 돌려줌). 없으면 내 정보에 저장 */
  saveUrl?: (url: string | null) => Promise<string | null>
}) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const input = useRef<HTMLInputElement>(null)

  const remove = async () => {
    if (!confirm('프로필 사진을 지울까요?')) return
    setBusy(true)
    setMsg('')
    const sb = supabase!
    const { data: u } = await sb.auth.getUser()
    const owner = folderId ?? u.user?.id
    if (owner) await sb.storage.from(BUCKET).remove([`${owner}/avatar.jpg`])
    let errMsg: string | null = null
    if (saveUrl) errMsg = await saveUrl(null)
    else {
      await sb.auth.updateUser({ data: { avatar_url: null } })
      const { error } = await sb.rpc('set_my_avatar', { new_url: null })
      errMsg = error?.message ?? null
    }
    setBusy(false)
    if (errMsg) return setMsg('사진을 지우지 못했어요: ' + errMsg)
    onChanged(null)
  }

  return (
    <div className="mb-4 flex items-center gap-3">
      {current ? (
        <img src={current} alt="" referrerPolicy="no-referrer" className="h-16 w-16 shrink-0 rounded-full object-cover ring-1 ring-slate-200 dark:ring-neutral-600" />
      ) : (
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-slate-200 text-lg font-semibold text-slate-600 dark:bg-neutral-600 dark:text-neutral-100">{name.length >= 3 ? name.slice(-2) : name || '?'}</span>
      )}
      <div className="min-w-0">
        <div className="flex gap-2">
          <button onClick={() => input.current?.click()} disabled={busy} className="flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200 disabled:opacity-50 dark:bg-neutral-700 dark:text-neutral-200">
            <Camera size={13} /> {current ? '사진 변경' : '사진 등록'}
          </button>
          {current && (
            <button onClick={remove} disabled={busy} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-50 disabled:opacity-50 dark:hover:bg-rose-500/10">
              삭제
            </button>
          )}
        </div>
        <p className="mt-1 text-[11px] leading-snug text-slate-400">사진이 없으면 담당자가 이름으로 보여요.</p>
        {msg && <p className="mt-1 text-xs text-rose-500">{msg}</p>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) (setMsg(''), setFile(f))
        }}
      />
      {file && (
        <Cropper
          file={file}
          folderId={folderId}
          saveUrl={saveUrl}
          onClose={() => setFile(null)}
          onSaved={(url) => {
            setFile(null)
            onChanged(url)
          }}
        />
      )}
    </div>
  )
}

/** 동그라미 안에서 사진을 끌어 위치를 맞추고 슬라이더로 크기를 맞춘 뒤, 동그라미 안쪽만 잘라 줄여 올린다 */
function Cropper({ file, folderId, saveUrl, onClose, onSaved }: { file: File; folderId?: string; saveUrl?: (url: string | null) => Promise<string | null>; onClose: () => void; onSaved: (url: string) => void }) {
  const [src, setSrc] = useState('')
  const [dim, setDim] = useState<{ w: number; h: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [off, setOff] = useState({ x: 0, y: 0 }) // 사진 중심이 동그라미 중심에서 벗어난 거리(px)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const img = useRef<HTMLImageElement>(null)
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null)

  useEffect(() => {
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  /** 동그라미를 꽉 채우는 기본 배율(짧은 변이 동그라미 지름과 같아짐)에 zoom 을 곱한 배율 */
  const scale = dim ? (VIEW / Math.min(dim.w, dim.h)) * zoom : 1
  /** 사진이 동그라미 밖으로 밀려 빈 곳이 보이지 않게 위치를 제한한다 */
  const clamp = (x: number, y: number, s = scale) => {
    if (!dim) return { x, y }
    const mx = Math.max(0, (dim.w * s - VIEW) / 2)
    const my = Math.max(0, (dim.h * s - VIEW) / 2)
    return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) }
  }

  const save = async () => {
    if (!dim || !img.current) return
    setBusy(true)
    setMsg('')
    // 동그라미(VIEW×VIEW) 안에 보이는 부분이 사진의 어디인지 계산해 그 부분만 정사각형으로 그린다
    const left = VIEW / 2 + off.x - (dim.w * scale) / 2
    const top = VIEW / 2 + off.y - (dim.h * scale) / 2
    const el = img.current
    // 동그라미 안쪽이 원본에서 차지하는 크기(px). 이보다 크게 키우지 않는다
    let out = Math.max(64, Math.min(MAX_OUT, Math.round(VIEW / scale)))
    let blob: Blob | null = null
    for (let tries = 0; tries < 6; tries++) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = out
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(el, -left / scale, -top / scale, VIEW / scale, VIEW / scale, 0, 0, out, out)
      // 화질은 0.9 에서 시작해 100KB 이상일 때만 조금씩 낮추고, 그래도 크면 크기를 줄인다
      for (const q of [0.9, 0.82, 0.74, 0.66]) {
        blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q))
        if (blob && blob.size <= MAX_BYTES) break
      }
      if (blob && blob.size <= MAX_BYTES) break
      out = Math.round(out * 0.8)
    }
    if (!blob || blob.size > MAX_BYTES) {
      setBusy(false)
      return setMsg('사진을 처리하지 못했어요.')
    }
    const sb = supabase!
    const { data: u } = await sb.auth.getUser()
    if (!u.user) {
      setBusy(false)
      return setMsg('로그인 정보를 확인하지 못했어요.')
    }
    const path = `${folderId ?? u.user.id}/avatar.jpg`
    const up = await sb.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' })
    if (up.error) {
      setBusy(false)
      return setMsg('사진을 올리지 못했어요: ' + up.error.message)
    }
    // 같은 이름으로 덮어쓰므로 주소에 시각을 붙여 예전 사진이 캐시에서 보이지 않게 한다
    const url = `${sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl}?v=${Date.now()}`
    let errMsg: string | null = null
    if (saveUrl) errMsg = await saveUrl(url)
    else {
      await sb.auth.updateUser({ data: { avatar_url: url } }) // 로그인 때의 동기화가 예전 사진으로 되돌리지 않게
      const { error } = await sb.rpc('set_my_avatar', { new_url: url })
      errMsg = error?.message ?? null
    }
    setBusy(false)
    if (errMsg) return setMsg('사진을 저장하지 못했어요: ' + errMsg)
    onSaved(url)
  }

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-500/50 p-4 dark:bg-black/70" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xs rounded-2xl bg-white p-5 shadow-2xl dark:bg-neutral-900 dark:ring-1 dark:ring-neutral-600">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold">프로필 사진 맞추기</h3>
          <button onClick={onClose} aria-label="닫기" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-neutral-800">
            <X size={16} />
          </button>
        </div>
        <p className="mb-2 text-xs text-slate-400">사진을 끌어서 위치를 맞추고, 아래 막대로 크기를 조절하세요. 동그라미 안쪽만 저장돼요.</p>
        {/* 동그라미 바깥은 어둡게 덮어 저장될 부분을 보여준다 */}
        <div
          className="relative mx-auto touch-none select-none overflow-hidden rounded-xl bg-slate-900"
          style={{ width: VIEW, height: VIEW, cursor: 'grab' }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { px: e.clientX, py: e.clientY, ox: off.x, oy: off.y }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (d) setOff(clamp(d.ox + e.clientX - d.px, d.oy + e.clientY - d.py))
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {src && (
            <img
              ref={img}
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) => setDim({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => setMsg('이 사진은 열 수 없어요. 다른 사진(JPG·PNG)을 골라 주세요.')}
              style={dim ? { position: 'absolute', left: VIEW / 2 + off.x - (dim.w * scale) / 2, top: VIEW / 2 + off.y - (dim.h * scale) / 2, width: dim.w * scale, height: dim.h * scale, maxWidth: 'none' } : { opacity: 0 }}
            />
          )}
          <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white" style={{ boxShadow: '0 0 0 400px rgba(0,0,0,0.55)' }} />
        </div>
        <input
          type="range"
          min={1}
          max={3}
          step={0.01}
          value={zoom}
          onChange={(e) => {
            const z = Number(e.target.value)
            setZoom(z)
            if (dim) setOff((o) => clamp(o.x, o.y, (VIEW / Math.min(dim.w, dim.h)) * z))
          }}
          aria-label="사진 크기"
          className="mt-3 w-full accent-brand-500"
        />
        {msg && <p className="mt-2 text-xs text-rose-500">{msg}</p>}
        <div className="mt-3 flex gap-2">
          <button onClick={onClose} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-neutral-700 dark:text-neutral-300">
            취소
          </button>
          <button onClick={save} disabled={!dim || busy} className="flex-1 rounded-lg bg-brand-500 py-2 text-xs font-semibold text-white disabled:opacity-50">
            {busy ? '올리는 중…' : '저장'}
          </button>
        </div>
      </div>
    </div>
  )
}
