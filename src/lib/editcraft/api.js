/**
 * EditCraft 3D — Online World & DeepSeek AI Builder API Client
 * Uses shared editbird-server base URL and device-auth conventions,
 * failing gracefully with zero uncaught console errors whenever offline or unavailable.
 */
import { normalizeBlocks, suggestRealm } from './shapes.js'

export const API_BASE_URL = 'https://editbird-server.nerv.capi.fourfats.com/api/v1'
export const DEVICE_STORAGE_KEY = 'editcraft_device_v1'
const DEFAULT_TIMEOUT_MS = 6500

let cachedDevice = null

function generateDeviceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ec_${crypto.randomUUID()}`
  }
  return `ec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function loadDeviceAuth() {
  if (cachedDevice) return cachedDevice
  if (typeof localStorage === 'undefined') {
    cachedDevice = { deviceId: generateDeviceId(), token: null, playerId: null }
    return cachedDevice
  }
  try {
    const raw = localStorage.getItem(DEVICE_STORAGE_KEY)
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
    // Ignore storage parse error
  }
  cachedDevice = { deviceId: generateDeviceId(), token: null, playerId: null }
  saveDeviceAuth(cachedDevice)
  return cachedDevice
}

function saveDeviceAuth(data) {
  cachedDevice = data
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Ignore quota errors
  }
}

async function fetchJson(path, { method = 'GET', body = null, token = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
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
      error: err?.name === 'AbortError' ? 'Connection timed out' : 'EditCraft World offline',
    }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function ensureDeviceAuth(displayName = 'Builder') {
  const dev = loadDeviceAuth()
  if (dev.token) return { ok: true, device: dev }
  const res = await fetchJson('/auth/device', {
    method: 'POST',
    body: {
      device_id: dev.deviceId,
      deviceId: dev.deviceId,
      name: String(displayName || 'Builder').slice(0, 18),
      game: 'editcraft',
    },
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, device: dev, error: res.error }
  }
  const token = res.data?.token || res.data?.access_token || res.data?.jwt || null
  const playerId = res.data?.player_id || res.data?.playerId || res.data?.user_id || res.data?.id || dev.playerId
  const next = { ...dev, token, playerId }
  saveDeviceAuth(next)
  return { ok: true, device: next }
}

function normalizeOnlineBuild(raw) {
  if (!raw || typeof raw !== 'object') return null
  const inner = raw.build || raw.craft || raw.data || raw
  const blocks = normalizeBlocks(raw.blocks || inner.blocks || [])
  if (blocks.length === 0) return null
  const id = String(raw.id || raw.build_id || inner.id || `online-${Date.now().toString(36)}`)
  return {
    id,
    onlineId: id,
    isOnline: true,
    name: String(raw.name || raw.title || inner.name || 'World Craft').slice(0, 28),
    author: String(raw.author || raw.author_name || inner.author || 'Builder').slice(0, 18),
    realm: raw.realm || inner.realm || suggestRealm(blocks),
    blocks,
    likes: Number(raw.likes ?? raw.likes_count ?? raw.like_count ?? 0) || 0,
    likedByMe: Boolean(raw.liked ?? raw.liked_by_me ?? false),
    isMine: Boolean(raw.is_mine || raw.isMine || (cachedDevice?.playerId && raw.author_id === cachedDevice.playerId)),
    createdAt: raw.created_at ? Date.parse(raw.created_at) || Date.now() : Number(raw.createdAt) || Date.now(),
  }
}

/**
 * Calls POST /api/v1/craft/ai/build (DeepSeek AI backend).
 * Cleanly returns { ok, available: false } if offline or unavailable so UI falls back seamlessly.
 */
export async function requestAiCraft({ prompt, realm = 'auto', mode = 'replace', existingBlocks = [], displayName = 'Builder' }) {
  const auth = await ensureDeviceAuth(displayName)
  if (!auth.ok && auth.offline) {
    return { ok: false, available: false, offline: true, craft: null, error: auth.error }
  }
  const token = auth.device?.token || null
  const res = await fetchJson('/craft/ai/build', {
    method: 'POST',
    token,
    timeoutMs: 9000,
    body: {
      prompt: String(prompt || '').trim().slice(0, 160),
      realm: String(realm || 'auto'),
      mode: mode === 'edit' ? 'edit' : 'replace',
      existing_blocks: mode === 'edit' ? normalizeBlocks(existingBlocks).slice(0, 220) : undefined,
      existingBlocks: mode === 'edit' ? normalizeBlocks(existingBlocks).slice(0, 220) : undefined,
    },
  })
  if (!res.ok || !res.data || res.data.available === false) {
    return { ok: false, available: false, offline: res.offline, craft: null, error: res.error }
  }
  const blocks = normalizeBlocks(res.data.blocks || res.data.craft?.blocks || [])
  if (blocks.length === 0) {
    return { ok: false, available: false, offline: false, craft: null, error: 'Empty AI response' }
  }
  const craftRealm = res.data.realm || res.data.craft?.realm || (realm !== 'auto' ? realm : suggestRealm(blocks))
  return {
    ok: true,
    available: true,
    offline: false,
    craft: {
      name: String(res.data.name || res.data.craft?.name || prompt || 'AI Craft').slice(0, 28),
      realm: craftRealm,
      blocks,
      source: 'deepseek',
      summary: String(res.data.summary || `DeepSeek AI built ${blocks.length} blocks!`),
    },
  }
}

export async function fetchCraftWorldFeed({ limit = 24, realm = '', displayName = 'Builder' } = {}) {
  const auth = await ensureDeviceAuth(displayName)
  const token = auth.device?.token || null
  const qs = new URLSearchParams({ limit: String(limit) })
  if (realm) qs.set('realm', realm)
  const res = await fetchJson(`/craft/world/feed?${qs.toString()}`, { method: 'GET', token })
  if (!res.ok) {
    return { ok: false, offline: res.offline, builds: [], error: res.error }
  }
  const list = Array.isArray(res.data)
    ? res.data
    : res.data?.builds || res.data?.items || res.data?.feed || []
  return {
    ok: true,
    offline: false,
    builds: list.map(normalizeOnlineBuild).filter(Boolean),
  }
}

export async function publishCraftBuild({ build, author = 'Builder' }) {
  const auth = await ensureDeviceAuth(author)
  const token = auth.device?.token || null
  const blocks = normalizeBlocks(build?.blocks || [])
  const realm = build?.realm || suggestRealm(blocks)
  const res = await fetchJson('/craft/world/publish', {
    method: 'POST',
    token,
    body: {
      name: String(build?.name || 'My Craft').slice(0, 28),
      author: String(author || 'Builder').slice(0, 18),
      realm,
      blocks,
    },
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, error: res.error }
  }
  const returned = res.data?.build || res.data
  return {
    ok: true,
    offline: false,
    build: normalizeOnlineBuild({ ...build, ...returned, blocks, realm }),
  }
}

export async function likeCraftBuild(id, displayName = 'Builder') {
  if (!id) return { ok: false }
  const auth = await ensureDeviceAuth(displayName)
  return fetchJson('/craft/world/like', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { id, build_id: id, buildId: id },
  })
}

export async function unlikeCraftBuild(id, displayName = 'Builder') {
  if (!id) return { ok: false }
  const auth = await ensureDeviceAuth(displayName)
  return fetchJson('/craft/world/unlike', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { id, build_id: id, buildId: id },
  })
}

export async function deleteCraftBuild(id, displayName = 'Builder') {
  if (!id) return { ok: false }
  const auth = await ensureDeviceAuth(displayName)
  return fetchJson('/craft/world/delete', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { id, build_id: id, buildId: id },
  })
}
