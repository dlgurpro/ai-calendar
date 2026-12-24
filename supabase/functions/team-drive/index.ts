import { createClient } from 'npm:@supabase/supabase-js@2'

const env = (name: string) => {
  const value = Deno.env.get(name)
  if (!value) throw new Error('Missing server configuration: ' + name)
  return value
}
const db = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
const redirectUri = () => env('SUPABASE_URL') + '/functions/v1/team-drive'
const origin = () => env('DRIVE_APP_ORIGIN').replace(/\/$/, '')
const encoder = new TextEncoder()
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))), b => b.toString(16).padStart(2, '0')).join('')
// refresh token은 서버에 설정된 32바이트 키로 암호화해 DB에 보관한다.
async function key() {
  const configured = env('DRIVE_TOKEN_KEY').trim()
  let bytes: Uint8Array
  try {
    bytes = Uint8Array.from(atob(configured), c => c.charCodeAt(0))
  } catch {
    throw new Error('drive_key_invalid_base64')
  }
  if (bytes.length !== 32) throw new Error('drive_key_invalid_length')
  return crypto.subtle.importKey('raw', new Uint8Array(bytes).buffer, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
async function seal(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), encoder.encode(value)))
  return btoa(String.fromCharCode(...iv, ...data))
}
async function unseal(value: string) {
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0))
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await key(), bytes.slice(12)))
}
async function googleToken(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ ...params, client_id: env('DRIVE_CLIENT_ID'), client_secret: env('DRIVE_CLIENT_SECRET') })
  })
  if (!res.ok) throw new Error('Google 인증에 실패했습니다. 다시 연결해 주세요.')
  return await res.json()
}
function checked<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw new Error('데이터베이스 작업에 실패했습니다.')
  return result.data
}
async function membership(team: string, user: string, admin = false) {
  const row = checked(await db().from('team_members').select('role').eq('team_id', team).eq('user_id', user).eq('status', 'approved').maybeSingle())
  return !!row && (!admin || ['owner', 'admin'].includes(row.role))
}
// Google 콜백은 일회용 state와 관리자 권한을 검증한 후 연결 정보를 저장한다.
// 진단 로그에는 단계와 고정 오류 코드만 기록하고 인증 정보는 남기지 않는다.
async function callback(url: URL) {
  const go = (status: string) => Response.redirect(origin() + '/?drive=' + status, 303)
  let stage = 'callback'
  const log = (result: string, reason?: string) => console.log(JSON.stringify({ event: 'drive_oauth', stage, result, ...(reason ? { reason } : {}) }))
  try {
    log('received')
    const state = url.searchParams.get('state')
    const code = url.searchParams.get('code')
    if (!state || !code) { log('failed', 'missing_state_or_code'); return go('cancelled') }
    log('success')
    stage = 'state_validation'
    const row = checked(await db().from('team_drive_oauth_states').delete().eq('state_hash', await hash(state)).gt('expires_at', new Date().toISOString()).select().maybeSingle())
    if (!row) { log('failed', 'invalid_or_expired_state'); return go('failed') }
    if (!await membership(row.team_id, row.user_id, true)) { log('failed', 'admin_access_missing'); return go('failed') }
    log('success')
    stage = 'token_exchange'
    const tokens = await googleToken({ code, redirect_uri: redirectUri(), grant_type: 'authorization_code' })
    log('success')
    stage = 'refresh_token'
    if (!tokens.refresh_token) { log('failed', 'refresh_token_missing'); return go('failed') }
    log('success')
    stage = 'google_profile'
    const profile = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + tokens.access_token } })
    if (!profile.ok) { log('failed', 'profile_request_failed'); return go('failed') }
    const { email, sub } = await profile.json()
    if (!email || !sub) { log('failed', 'profile_missing_fields'); return go('failed') }
    log('success')
    stage = 'account_check'
    const old = checked(await db().from('team_drive_connections').select('google_email').eq('team_id', row.team_id).maybeSingle())
    if (old && old.google_email !== email) { log('failed', 'account_mismatch'); return go('account-mismatch') }
    log('success')
    stage = 'token_encryption'
    const encrypted = await seal(tokens.refresh_token)
    log('success')
    stage = 'connection_save'
    checked(await db().from('team_drive_connections').upsert({ team_id: row.team_id, google_email: email, encrypted_refresh_token: encrypted, connected_by: row.user_id, connected_at: new Date().toISOString() }))
    log('success')
    return go('connected')
  } catch (error) {
    const safeReasons = ['drive_key_invalid_base64', 'drive_key_invalid_length']
    const reason = error instanceof Error && safeReasons.includes(error.message) ? error.message : 'operation_failed'
    log('failed', reason)
    return go('failed')
  }
}

// 서버 인스턴스에만 보관하는 짧은 액세스 토큰 캐시. 재연결 시 암호문이 바뀌면 캐시도 무효화된다.
const accessCache = new Map<string, { encrypted: string; token: string; expires: number }>()

Deno.serve(async req => {
  if (req.method === 'GET') return callback(new URL(req.url))
  // 운영 앱과 로컬 개발 앱의 요청만 허용한다. OAuth 완료 후 이동 주소는 운영 설정을 따른다.
  const requestOrigin = req.headers.get('Origin')
  // 설정이 빠져도 여기서 죽지 않게 한다. Drive 를 쓰지 않는 팀의 일정 삭제까지 막히면 안 된다.
  const appOrigin = Deno.env.get('DRIVE_APP_ORIGIN')?.replace(/\/$/, '')
  const allowedOrigins = [appOrigin, 'http://localhost:5173']
  const cors = { ...(requestOrigin && allowedOrigins.includes(requestOrigin) ? { 'Access-Control-Allow-Origin': requestOrigin } : {}), 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
  const json = (data: unknown, status = 200) => Response.json(data, { status, headers: cors })
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  try {
    // 서비스 역할로 DB에 접근하기 전에 요청자의 로그인과 팀 소속을 직접 확인한다.
    const jwt = req.headers.get('Authorization')?.replace(/^Bearer /i, '')
    if (!jwt) return json({ error: '로그인이 필요합니다.' }, 401)
    const { data: { user }, error } = await db().auth.getUser(jwt)
    if (error || !user) return json({ error: '로그인이 필요합니다.' }, 401)
    const form = req.headers.get('content-type')?.startsWith('multipart/form-data') ? await req.formData() : null
    const { action, teamId, scheduleId, fileId, name, content, uploads, fileIds } = form
      ? { action: form.get('action'), teamId: form.get('teamId'), scheduleId: form.get('scheduleId'), uploads: form.getAll('files') }
      : await req.json().catch(() => null) ?? {}
    if (typeof teamId !== 'string' || typeof action !== 'string') return json({ error: '요청 형식이 올바르지 않습니다.' }, 400)
    if (!await membership(teamId, user.id, ['connect', 'disconnect'].includes(action))) return json({ error: '권한이 없습니다.' }, 403)
    const connection = checked(await db().from('team_drive_connections').select('*').eq('team_id', teamId).maybeSingle())
    if (action === 'status') return json({ email: connection?.google_email ?? null })
    if (action === 'connect') {
      const state = crypto.randomUUID() + crypto.randomUUID()
      checked(await db().from('team_drive_oauth_states').insert({ state_hash: await hash(state), team_id: teamId, user_id: user.id, expires_at: new Date(Date.now() + 600000).toISOString() }))
      const params = new URLSearchParams({ client_id: env('DRIVE_CLIENT_ID'), redirect_uri: redirectUri(), response_type: 'code', scope: 'openid email https://www.googleapis.com/auth/drive.file', access_type: 'offline', prompt: 'consent select_account', state })
      return json({ url: 'https://accounts.google.com/o/oauth2/v2/auth?' + params })
    }
    if (action === 'disconnect') {
      // 일정이 없어진 파일 행은 화면에서 정리할 수 없으므로 해제를 막지 않는다.
      const files = checked(await db().from('team_drive_files').select('file_id').eq('team_id', teamId).not('schedule_id', 'is', null).limit(1))
      if (files?.length) return json({ error: '저장된 파일을 먼저 정리해 주세요.' }, 409)
      // 다른 계정으로 다시 연결하면 예전 폴더 ID 는 쓸 수 없으므로 함께 지운다.
      checked(await db().from('team_drive_files').delete().eq('team_id', teamId))
      checked(await db().from('team_drive_schedule_folders').delete().eq('team_id', teamId))
      checked(await db().from('team_drive_connections').delete().eq('team_id', teamId))
      return json({ ok: true })
    }
    if (['sync-folder', 'delete-schedule-files'].includes(action)) {
      if (!connection) return json({ ok: true })
      // 첨부도 폴더도 없는 일정은 Google 에 접속하지 않는다 (토큰이 만료돼도 삭제·수정이 막히지 않게).
      const file = checked(await db().from('team_drive_files').select('file_id').eq('team_id', teamId).eq('schedule_id', scheduleId).limit(1))
      const dir = checked(await db().from('team_drive_schedule_folders').select('folder_id').eq('team_id', teamId).eq('schedule_id', scheduleId).limit(1))
      if (!file?.length && !dir?.length) return json({ ok: true })
    }
    if (!connection) return json({ error: 'Google Drive를 먼저 연결해 주세요.' }, 409)
    let cached = accessCache.get(teamId)
    if (!cached || cached.encrypted !== connection.encrypted_refresh_token || cached.expires <= Date.now()) {
      const tokens = await googleToken({ grant_type: 'refresh_token', refresh_token: await unseal(connection.encrypted_refresh_token) })
      cached = { encrypted: connection.encrypted_refresh_token, token: tokens.access_token, expires: Date.now() + Math.max(0, Math.min(3300, Number(tokens.expires_in) - 60)) * 1000 }
      if (accessCache.size >= 100) accessCache.clear()
      accessCache.set(teamId, cached)
    }
    const accessToken = cached.token
    const drive = async (path: string, options: RequestInit = {}) => {
      const response = await fetch('https://www.googleapis.com/' + path, { ...options, headers: { Authorization: 'Bearer ' + accessToken, ...options.headers } })
      if (response.status === 401) accessCache.delete(teamId)
      if (!response.ok) {
        console.warn(JSON.stringify({ event: 'drive_request_failed', action, status: response.status }))
        throw Object.assign(new Error('Google Drive 파일 작업에 실패했습니다. (' + response.status + ')'), { status: response.status })
      }
      return response
    }
    const fields = 'id,name,mimeType,size,modifiedTime'
    if (!scheduleId) return json({ error: '일정을 선택해 주세요.' }, 400)
    const schedule = checked(await db().from('schedules').select('id,title,start_date,assignee_ids').eq('team_id', teamId).eq('id', scheduleId).maybeSingle())
    if (!schedule) return json({ error: '일정을 찾을 수 없습니다.' }, 404)
    const files = checked(await db().from('team_drive_files').select('file_id').eq('team_id', teamId).eq('schedule_id', scheduleId))
    const folderType = 'application/vnd.google-apps.folder'
    const escapeQuery = (value: string) => value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")
    const metadata = async (id: string) => (await drive('drive/v3/files/' + encodeURIComponent(id) + '?fields=id,name,parents,trashed')).json()
    const patchFile = async (id: string, body: object, query = '') => {
      await drive('drive/v3/files/' + encodeURIComponent(id) + '?fields=id' + query, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      })
    }
    // Drive 에서 이미 영구삭제한 파일·폴더(404)는 처리된 것으로 본다.
    const gone = (err: unknown) => (err as { status?: number })?.status === 404
    const ignoreGone = async <T>(work: Promise<T>) => {
      try { return await work } catch (err) { if (!gone(err)) throw err; return null }
    }
    const trash = (id: string) => ignoreGone(patchFile(id, { trashed: true }))
    // 일정 폴더는 Drive ID로 연결하고 날짜별 상위 폴더를 찾거나 생성한다.
    const findFolder = async (parent: string, property: string, value: string, folderName: string) => {
      const q = "trashed = false and mimeType = '" + folderType + "' and '" + escapeQuery(parent) + "' in parents and appProperties has { key='" + property + "' and value='" + escapeQuery(value) + "' }"
      const result = await (await drive('drive/v3/files?' + new URLSearchParams({ q, fields: 'files(id),nextPageToken', pageSize: '1000' }))).json()
      if (result.files.length) return result.files[0].id as string
      // 날짜 폴더는 앱이 만든 폴더뿐 아니라 같은 이름의 기존 폴더도 재사용한다.
      if (property === 'date') {
        const byName = "trashed = false and mimeType = '" + folderType + "' and '" + escapeQuery(parent) + "' in parents and name = '" + escapeQuery(folderName) + "'"
        const matches = await (await drive('drive/v3/files?' + new URLSearchParams({ q: byName, fields: 'files(id)', pageSize: '100' }))).json()
        if (matches.files.length) return matches.files[0].id as string
      }
      const created = await (await drive('drive/v3/files?fields=id', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: folderName, mimeType: folderType, parents: [parent], appProperties: { [property]: value } })
      })).json()
      return created.id as string
    }
    const emptyDate = async (id: string) => {
      const folder = await ignoreGone(metadata(id))
      if (!folder) return
      if (!/^\d{8}$/.test(folder.name)) return
      const q = "'" + escapeQuery(id) + "' in parents and trashed = false"
      const children = await (await drive('drive/v3/files?' + new URLSearchParams({ q, fields: 'files(id),nextPageToken', pageSize: '1' }))).json()
      if (!children.files.length && !children.nextPageToken) await patchFile(id, { trashed: true })
    }
    const folderRow = checked(await db().from('team_drive_schedule_folders').select('folder_id').eq('team_id', teamId).eq('schedule_id', scheduleId).maybeSingle())
    const move = async (id: string, parent: string, newName?: string) => {
      const current = await metadata(id)
      const parents: string[] = current.parents ?? []
      const remove = parents.filter(p => p !== parent)
      const params = new URLSearchParams()
      if (!parents.includes(parent)) params.set('addParents', parent)
      if (remove.length) params.set('removeParents', remove.join(','))
      if (params.size || (newName && current.name !== newName)) await patchFile(id, newName ? { name: newName } : {}, params.size ? '&' + params : '')
      return remove
    }
    const ensureFolder = async () => {
      const root = await findFolder('root', 'team_id', teamId, 'teamdal')
      const date = schedule.start_date.replaceAll('-', '')
      const parent = await findFolder(root, 'date', date, date)
      const saved = folderRow && await ignoreGone(metadata(folderRow.folder_id)) ? folderRow.folder_id : undefined
      const folder = saved ?? await findFolder(parent, 'schedule_id', scheduleId, schedule.title)
      const previous = await move(folder, parent, schedule.title)
      checked(await db().from('team_drive_schedule_folders').upsert({ team_id: teamId, schedule_id: scheduleId, folder_id: folder }))
      if (!saved) await Promise.all((files ?? []).map(row => ignoreGone(move(row.file_id, folder))))
      for (const old of previous) await emptyDate(old)
      return folder
    }
    if (action === 'sync-folder') {
      if (folderRow || files?.length) await ensureFolder()
      return json({ ok: true })
    }
    if (action === 'delete-schedule-files') {
      if (!await membership(teamId, user.id, true) && schedule.assignee_ids?.length && !schedule.assignee_ids.includes(user.id)) return json({ error: '삭제 권한이 없습니다.' }, 403)
      for (const row of files ?? []) {
        await trash(row.file_id)
        checked(await db().from('team_drive_files').delete().eq('team_id', teamId).eq('file_id', row.file_id))
      }
      if (folderRow) {
        const folder = await ignoreGone(metadata(folderRow.folder_id))
        if (folder) {
          const q = "'" + escapeQuery(folderRow.folder_id) + "' in parents and trashed = false"
          const children = await (await drive('drive/v3/files?' + new URLSearchParams({ q, fields: 'files(id),nextPageToken', pageSize: '1' }))).json()
          if (!children.files.length && !children.nextPageToken) {
            await trash(folderRow.folder_id)
            for (const parent of folder.parents ?? []) await emptyDate(parent)
          }
        }
        checked(await db().from('team_drive_schedule_folders').delete().eq('team_id', teamId).eq('schedule_id', scheduleId))
      }
      return json({ ok: true })
    }
    // Drive에서 휴지통으로 옮기거나 삭제한 파일은 목록에서 제외한다.
    if (action === 'list') {
      const results = await Promise.all((files ?? []).map(async row => {
        const response = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(row.file_id) + '?fields=' + fields + ',trashed', {
          headers: { Authorization: 'Bearer ' + accessToken },
        })
        if (response.status === 404) return null
        if (response.status === 401) accessCache.delete(teamId)
        if (!response.ok) throw new Error('Google Drive 파일 목록을 불러오지 못했습니다.')
        const file = await response.json()
        return file.trashed ? null : file
      }))
      return json({ files: results.filter(file => file !== null) })
    }
    // 파일 바이트를 multipart 요청으로 Drive에 전달하고 일정과 파일 ID를 연결한다.
    const createFile = async (name: string, content: Blob, folder: string) => {
      const boundary = crypto.randomUUID()
      const body = new Blob([
        '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name, parents: [folder] }),
        '\r\n--' + boundary + '\r\nContent-Type: application/octet-stream\r\n\r\n',
        content,
        '\r\n--' + boundary + '--\r\n',
      ])
      const file = await (await drive('upload/drive/v3/files?uploadType=multipart&fields=' + fields, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body })).json()
      try { checked(await db().from('team_drive_files').insert({ team_id: teamId, schedule_id: scheduleId, file_id: file.id, created_by: user.id })) }
      catch (err) { await drive('drive/v3/files/' + file.id, { method: 'DELETE' }); throw err }
      return file
    }
    if (action === 'create' || action === 'create-batch') {
      const batch = action === 'create' ? [{ name, content }] : uploads
      if (!Array.isArray(batch) || !batch.length || batch.length > 3) return json({ error: '파일을 선택해 주세요.' }, 400)
      const prepared = batch.map(file => {
        if (file instanceof File) return { name: file.name, data: file }
        if (typeof file?.name !== 'string' || typeof file.content !== 'string' || file.content.length > 4194304) throw new Error('파일 형식이 올바르지 않습니다.')
        return { name: file.name, data: new Blob([Uint8Array.from(atob(file.content), c => c.charCodeAt(0))]) }
      })
      if (prepared.some(file => !file.name.trim() || file.data.size > 3 * 1024 * 1024)) return json({ error: '파일당 최대 3MB까지 올릴 수 있어요.' }, 400)
      let folder = folderRow?.folder_id
      if (folder) {
        const response = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(folder) + '?fields=id,trashed', { headers: { Authorization: 'Bearer ' + accessToken } })
        if (response.status === 404 || (response.ok && (await response.json()).trashed)) {
          checked(await db().from('team_drive_schedule_folders').delete().eq('team_id', teamId).eq('schedule_id', scheduleId).eq('folder_id', folder))
          folder = undefined
        } else if (!response.ok) throw new Error('저장 폴더 확인에 실패했습니다.')
      }
      if (!folder) {
        const root = await findFolder('root', 'team_id', teamId, 'teamdal')
        const date = schedule.start_date.replaceAll('-', '')
        const parent = await findFolder(root, 'date', date, date)
        folder = await findFolder(parent, 'schedule_id', scheduleId, schedule.title)
        checked(await db().from('team_drive_schedule_folders').upsert({ team_id: teamId, schedule_id: scheduleId, folder_id: folder }))
      }
      const destination = folder
      if (action === 'create') return json(await createFile(prepared[0].name, prepared[0].data, destination))
      const results = await Promise.allSettled(prepared.map(file => createFile(file.name, file.data, destination)))
      for (const result of results) if (result.status === 'rejected') console.warn(JSON.stringify({ event: 'drive_upload_failed', reason: result.reason instanceof Error ? result.reason.message : 'unknown' }))
      return json({ files: results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []), failed: results.filter(result => result.status === 'rejected').length })
    }
    if (action === 'delete-batch') {
      if (!Array.isArray(fileIds) || !fileIds.length || fileIds.some(id => !(files ?? []).some(row => row.file_id === id))) return json({ error: '파일을 찾을 수 없습니다.' }, 404)
      const deleted: string[] = []
      const unique = [...new Set<string>(fileIds)]
      for (let i = 0; i < unique.length; i += 5) {
        await Promise.allSettled(unique.slice(i, i + 5).map(async id => {
          await trash(id)
          checked(await db().from('team_drive_files').delete().eq('team_id', teamId).eq('file_id', id))
          deleted.push(id)
        }))
      }
      return json({ deleted, failed: unique.length - deleted.length })
    }
    if (!(files ?? []).some(row => row.file_id === fileId)) return json({ error: '파일을 찾을 수 없습니다.' }, 404)
    const path = 'drive/v3/files/' + encodeURIComponent(fileId)
    if (action === 'read-binary') {
      const response = await drive(path + '?alt=media')
      return new Response(response.body, { headers: { ...cors, 'Content-Type': 'application/octet-stream' } })
    }
    if (action === 'read') {
      const data = new Uint8Array(await (await drive(path + '?alt=media')).arrayBuffer())
      let binary = ''
      for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192))
      return json({ content: btoa(binary) })
    }
    if (action === 'update') {
      if (typeof name !== 'string' || !name.trim()) return json({ error: '파일 이름을 입력하세요.' }, 400)
      return json(await (await drive(path + '?fields=' + fields, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })).json())
    }
    if (action === 'delete') {
      await ignoreGone(drive(path, { method: 'DELETE' }))
      checked(await db().from('team_drive_files').delete().eq('team_id', teamId).eq('file_id', fileId))
      return json({ ok: true })
    }
    return json({ error: '지원하지 않는 작업입니다.' }, 400)
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : '처리 실패' }, 500)
  }
})
