/**
 * EditSurf 3D — DeepSeek AI Creator & Online World API Client.
 * Base URL: https://editbird-server.nerv.capi.fourfats.com/api/v1
 * Uses the same Bearer device auth convention as EditCraft, and fails cleanly
 * (zero uncaught errors) whenever offline or when the backend returns unavailable.
 */
import { normalizeSurfPack } from './share.js'
import { THEME_IDS } from './constants.js'

export const API_BASE_URL = 'https://editbird-server.nerv.capi.fourfats.com/api/v1'
export const SURF_DEVICE_STORAGE_KEY = 'editsurf_device_v1'
const DEFAULT_TIMEOUT_MS = 6500

// Reuse EditCraft's shared community 16×16 AI texture library & generator endpoints.
export {
  fetchCommunityTextures,
  requestAiTexture,
  likeCommunityTexture,
  unlikeCommunityTexture,
  markCommunityTextureUsed,
} from '../editcraft/api.js'

let cachedDevice = null

function generateDeviceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `es_${crypto.randomUUID()}`
  }
  return `es_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function loadSurfDeviceAuth() {
  if (cachedDevice) return cachedDevice
  if (typeof localStorage === 'undefined') {
    cachedDevice = { deviceId: generateDeviceId(), token: null, playerId: null }
    return cachedDevice
  }
  try {
    const raw = localStorage.getItem(SURF_DEVICE_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.deviceId === 'string' && parsed.deviceId.length >= 6) {
        cachedDevice = {
          deviceId: parsed.deviceId,
          token: typeof parsed.token === 'string' ? parsed.token : null,
          playerId: parsed.playerId || null,
        }
        return cachedDevice
      }
    }
  } catch {
    // Ignore storage errors
  }
  cachedDevice = { deviceId: generateDeviceId(), token: null, playerId: null }
  saveSurfDeviceAuth(cachedDevice)
  return cachedDevice
}

function saveSurfDeviceAuth(data) {
  cachedDevice = data
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(SURF_DEVICE_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Ignore quota errors
  }
}

async function fetchJson(path, { method = 'POST', body = null, token = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (typeof fetch !== 'function') {
    return { ok: false, offline: true, status: 0, error: 'Offline environment' }
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const headers = { Accept: 'application/json' }
    if (body !== null) headers['Content-Type'] = 'application/json'
    if (token) headers.Authorization = `Bearer ${token}`

    const res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: controller ? controller.signal : undefined,
    })

    let data = null
    const text = await res.text()
    if (text) {
      try {
        data = JSON.parse(text)
      } catch {
        data = { raw: text }
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        offline: res.status >= 500 || res.status === 404,
        status: res.status,
        data,
        error: data?.error || data?.message || `Server returned ${res.status}`,
      }
    }
    return { ok: true, offline: false, status: res.status, data }
  } catch (err) {
    return {
      ok: false,
      offline: true,
      status: 0,
      error: err?.name === 'AbortError' ? 'Connection timed out' : 'EditSurf World offline',
    }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function ensureSurfDeviceAuth(displayName = 'Surfer') {
  const dev = loadSurfDeviceAuth()
  if (dev.token) return { ok: true, device: dev }
  const res = await fetchJson('/auth/device', {
    body: {
      device_id: dev.deviceId,
      deviceId: dev.deviceId,
      name: String(displayName || 'Surfer').slice(0, 18),
      game: 'editsurf',
    },
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, device: dev, error: res.error }
  }
  const token = res.data?.token || res.data?.access_token || res.data?.jwt || null
  const playerId = res.data?.player_id || res.data?.playerId || res.data?.user_id || res.data?.id || dev.playerId
  const next = { ...dev, token, playerId }
  saveSurfDeviceAuth(next)
  return { ok: true, device: next }
}

function cleanTheme(theme) {
  if (theme === 'all' || theme === 'auto') return theme
  return THEME_IDS.has(theme) ? theme : 'all'
}

/**
 * POST /api/v1/surf/ai/build
 * Body: { prompt, kind: "pack"|"runner"|"board"|"train"|"course", theme: "city"|"candy"|"dino"|"space"|"auto" }
 * Returns: { ok, available, source, name, kind, theme, pack }
 */
export async function requestAiSurf({ prompt, kind = 'pack', theme = 'auto', displayName = 'Surfer' } = {}) {
  const cleanPrompt = String(prompt || '').trim().slice(0, 160)
  if (!cleanPrompt) {
    return { ok: false, available: false, error: 'Prompt required' }
  }
  const auth = await ensureSurfDeviceAuth(displayName)
  if (!auth.ok && auth.offline) {
    return { ok: false, available: false, offline: true, error: auth.error }
  }
  const res = await fetchJson('/surf/ai/build', {
    token: auth.device?.token || null,
    timeoutMs: 11000,
    body: {
      prompt: cleanPrompt,
      kind: ['pack', 'runner', 'board', 'train', 'course'].includes(kind) ? kind : 'pack',
      theme: theme === 'auto' || THEME_IDS.has(theme) ? theme : 'auto',
    },
  })
  if (!res.ok || !res.data || res.data.available === false) {
    return { ok: false, available: false, offline: res.offline, status: res.status, error: res.error }
  }
  const rawPack = res.data.pack || res.data
  const pack = normalizeSurfPack({
    kind: res.data.kind || kind,
    name: res.data.name || rawPack.name || cleanPrompt,
    theme: res.data.theme || rawPack.theme || theme,
    ...rawPack,
  })
  return {
    ok: true,
    available: true,
    offline: false,
    source: res.data.source || 'deepseek',
    name: pack.name,
    kind: pack.kind,
    theme: pack.theme,
    pack,
  }
}

/**
 * POST /api/v1/surf/world/publish
 * Body: { name, authorName, theme, kind, pack }
 */
export async function publishSurfPack({ name, authorName = 'Surfer', theme = 'city', kind = 'pack', pack }) {
  const auth = await ensureSurfDeviceAuth(authorName)
  if (!auth.ok && auth.offline) {
    return { ok: false, offline: true, error: auth.error }
  }
  const cleanPack = normalizeSurfPack({ ...pack, name, theme, kind, author: authorName })
  const res = await fetchJson('/surf/world/publish', {
    token: auth.device?.token || null,
    body: {
      name: cleanPack.name,
      authorName: String(authorName || 'Surfer').slice(0, 18),
      theme: cleanPack.theme,
      kind: cleanPack.kind,
      pack: cleanPack,
    },
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, error: res.error }
  }
  return { ok: true, offline: false, item: normalizeOnlineSurfItem(res.data?.item || res.data || { name, theme, kind, pack: cleanPack }) }
}

export function normalizeOnlineSurfItem(raw) {
  if (!raw || typeof raw !== 'object') return null
  const inner = raw.pack && typeof raw.pack === 'object' ? raw.pack : raw
  const id = String(raw.id || raw.item_id || raw.pack_id || `surf-${Date.now().toString(36)}`)
  const pack = normalizeSurfPack({
    kind: raw.kind || inner.kind || 'pack',
    name: raw.name || inner.name || 'Online Pack',
    theme: raw.theme || inner.theme || 'city',
    author: raw.authorName || raw.author || inner.author || 'Surfer',
    ...inner,
  })
  return {
    id,
    onlineId: id,
    isOnline: true,
    name: pack.name,
    authorName: String(raw.authorName || raw.author_name || raw.author || inner.author || 'Surfer').slice(0, 18),
    theme: pack.theme,
    kind: pack.kind,
    pack,
    likes: Number(raw.likes ?? raw.likes_count ?? raw.like_count ?? 0) || 0,
    likedByMe: Boolean(raw.liked ?? raw.liked_by_me ?? false),
    isMine: Boolean(raw.is_mine || raw.isMine || (cachedDevice?.playerId && raw.author_id === cachedDevice.playerId)),
    createdAt: raw.created_at ? Date.parse(raw.created_at) || Date.now() : Number(raw.createdAt) || Date.now(),
  }
}

/**
 * POST /api/v1/surf/world/feed
 * Body: { sort, theme, limit, offset }
 */
export async function fetchSurfWorldFeed({ sort = 'newest', theme = 'all', limit = 24, offset = 0, displayName = 'Surfer' } = {}) {
  const auth = await ensureSurfDeviceAuth(displayName)
  if (!auth.ok && auth.offline) {
    return { ok: false, offline: true, items: [], error: auth.error }
  }
  const res = await fetchJson('/surf/world/feed', {
    token: auth.device?.token || null,
    body: {
      sort: ['newest', 'likes', 'popular', 'top'].includes(sort) ? (sort === 'newest' ? 'newest' : 'likes') : 'newest',
      theme: cleanTheme(theme),
      limit: Math.max(1, Math.min(50, Math.round(limit) || 24)),
      offset: Math.max(0, Math.round(offset) || 0),
    },
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, items: [], error: res.error }
  }
  const list = Array.isArray(res.data) ? res.data : res.data?.items || res.data?.packs || res.data?.feed || []
  return {
    ok: true,
    offline: false,
    items: list.map(normalizeOnlineSurfItem).filter(Boolean),
  }
}

export async function likeSurfItem(id, displayName = 'Surfer') {
  if (!id) return { ok: false }
  const auth = await ensureSurfDeviceAuth(displayName)
  return fetchJson('/surf/world/like', { token: auth.device?.token || null, body: { id } })
}

export async function unlikeSurfItem(id, displayName = 'Surfer') {
  if (!id) return { ok: false }
  const auth = await ensureSurfDeviceAuth(displayName)
  return fetchJson('/surf/world/unlike', { token: auth.device?.token || null, body: { id } })
}

export async function deleteSurfItem(id, displayName = 'Surfer') {
  if (!id) return { ok: false }
  const auth = await ensureSurfDeviceAuth(displayName)
  return fetchJson('/surf/world/delete', { token: auth.device?.token || null, body: { id } })
}
