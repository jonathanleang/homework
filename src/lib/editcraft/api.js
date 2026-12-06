/**
 * EditCraft 3D — Online World, DeepSeek AI Builder & Community AI Texture API Client
 * Uses shared editbird-server base URL and device-auth conventions,
 * failing gracefully with zero uncaught console errors whenever offline or unavailable.
 */
import { normalizeBlocks, suggestRealm } from './shapes.js'
import {
  TEXTURE_PRESET_IDS,
  normalizeCustomTexture,
  generateLocalAiTexture,
} from './blockTextures.js'
import {
  cacheCustomTexture,
  cacheCustomTextures,
  getCachedCustomTextures,
} from './storage.js'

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

function serializeWireBlocks(blocks) {
  return normalizeBlocks(blocks).map((b) => {
    const item = {
      x: b.x,
      y: b.y,
      z: b.z,
      shape: b.shape,
      color: b.color,
      rot: b.rot,
    }
    if (b.texture) {
      item.t = b.texture
    }
    return item
  })
}

function collectReferencedCustomTextures(blocks, sourceMap = null) {
  const cached = getCachedCustomTextures()
  const bundled = {}
  for (const b of blocks) {
    const t = b.texture
    if (!t || TEXTURE_PRESET_IDS.has(t)) continue
    const def = (sourceMap && sourceMap[t]) || cached[t]
    if (def && def.palette && def.rows) {
      bundled[t] = {
        key: def.key || t,
        id: def.id || t,
        name: def.name,
        prompt: def.prompt,
        author: def.author,
        palette: def.palette,
        rows: def.rows,
      }
    }
  }
  return bundled
}

export function normalizeOnlineBuild(raw) {
  if (!raw || typeof raw !== 'object') return null
  const inner = raw.build || raw.craft || raw.data || raw
  const rawCustom =
    raw.custom_textures ||
    raw.customTextures ||
    inner.custom_textures ||
    inner.customTextures ||
    null
  const customTextures = {}
  if (rawCustom) {
    for (const norm of cacheCustomTextures(rawCustom)) {
      customTextures[norm.key] = norm
    }
  }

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
    customTextures,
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
  const wireExisting = mode === 'edit' ? serializeWireBlocks(existingBlocks).slice(0, 220) : undefined
  const res = await fetchJson('/craft/ai/build', {
    method: 'POST',
    token,
    timeoutMs: 9000,
    body: {
      prompt: String(prompt || '').trim().slice(0, 160),
      realm: String(realm || 'auto'),
      mode: mode === 'edit' ? 'edit' : 'replace',
      existing_blocks: wireExisting,
      existingBlocks: wireExisting,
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

export async function publishCraftBuild({ build, author = 'Builder', customTextures = null }) {
  const auth = await ensureDeviceAuth(author)
  const token = auth.device?.token || null
  const blocks = normalizeBlocks(build?.blocks || [])
  const wireBlocks = serializeWireBlocks(blocks)
  const bundledCustom = collectReferencedCustomTextures(
    blocks,
    customTextures || build?.customTextures || null
  )
  const realm = build?.realm || suggestRealm(blocks)
  const body = {
    name: String(build?.name || 'My Craft').slice(0, 28),
    author: String(author || 'Builder').slice(0, 18),
    realm,
    blocks: wireBlocks,
  }
  if (Object.keys(bundledCustom).length > 0) {
    body.custom_textures = bundledCustom
    body.customTextures = bundledCustom
  }
  const res = await fetchJson('/craft/world/publish', {
    method: 'POST',
    token,
    body,
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, error: res.error }
  }
  const returned = res.data?.build || res.data
  return {
    ok: true,
    offline: false,
    build: normalizeOnlineBuild({
      ...build,
      ...returned,
      blocks: returned?.blocks || blocks,
      custom_textures: returned?.custom_textures || bundledCustom,
      realm,
    }),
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

// ============================================================================
// DeepSeek AI & Shared Community 16×16 Texture Library Endpoints
// ============================================================================

/**
 * Calls POST /api/v1/craft/textures/ai to generate & share a 16×16 pixel-art texture
 * via DeepSeek AI, falling back deterministically to `generateLocalAiTexture` if
 * offline, 404, or unavailable.
 */
export async function requestAiTexture(promptOrOpts, displayName = 'Builder') {
  const prompt =
    typeof promptOrOpts === 'object' && promptOrOpts !== null
      ? promptOrOpts.prompt
      : promptOrOpts
  const author =
    (typeof promptOrOpts === 'object' && promptOrOpts !== null
      ? promptOrOpts.displayName || promptOrOpts.author
      : displayName) || 'Builder'
  const cleanPrompt = String(prompt || '').trim().slice(0, 120)
  const cleanAuthor = String(author).trim().slice(0, 18) || 'Builder'

  if (!cleanPrompt) {
    return { ok: false, available: false, source: 'none', texture: null, error: 'Prompt required' }
  }

  const auth = await ensureDeviceAuth(cleanAuthor)
  if (auth.ok || !auth.offline) {
    const res = await fetchJson('/craft/textures/ai', {
      method: 'POST',
      token: auth.device?.token || null,
      timeoutMs: 11000,
      body: {
        prompt: cleanPrompt,
        author: cleanAuthor,
        display_name: cleanAuthor,
        displayName: cleanAuthor,
      },
    })
    if (res.ok && res.data && res.data.available !== false) {
      const candidate = res.data.texture || res.data.item || res.data
      const tex = normalizeCustomTexture({
        author: cleanAuthor,
        prompt: cleanPrompt,
        ...candidate,
        source: 'ai',
      })
      if (tex) {
        cacheCustomTexture(tex)
        return {
          ok: true,
          available: true,
          offline: false,
          source: res.data.source || 'deepseek',
          texture: tex,
        }
      }
    }
  }

  const localTex = generateLocalAiTexture(cleanPrompt, cleanAuthor)
  cacheCustomTexture(localTex)
  return {
    ok: true,
    available: false,
    offline: true,
    source: 'local',
    texture: localTex,
  }
}

/**
 * Calls POST /api/v1/craft/textures/list to fetch shared Community AI textures.
 */
export async function fetchCommunityTextures({
  cursor = null,
  sort = 'newest',
  q = '',
  limit = 36,
  displayName = 'Builder',
} = {}) {
  const auth = await ensureDeviceAuth(displayName)
  if (!auth.ok && auth.offline) {
    return { ok: false, offline: true, textures: [], nextCursor: null, error: auth.error }
  }
  const body = {
    sort: sort === 'likes' || sort === 'popular' || sort === 'top' ? 'likes' : 'newest',
    limit,
  }
  if (cursor) body.cursor = cursor
  const cleanQ = String(q || '').trim().slice(0, 80)
  if (cleanQ) body.q = cleanQ

  const res = await fetchJson('/craft/textures/list', {
    method: 'POST',
    token: auth.device?.token || null,
    body,
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, textures: [], nextCursor: null, error: res.error }
  }
  const rawList = Array.isArray(res.data)
    ? res.data
    : res.data?.textures || res.data?.items || res.data?.list || []
  const textures = rawList
    .map((item) => normalizeCustomTexture({ ...item, source: 'ai' }))
    .filter(Boolean)
  cacheCustomTextures(textures)
  return {
    ok: true,
    offline: false,
    textures,
    nextCursor: res.data?.next_cursor || res.data?.nextCursor || res.data?.cursor || null,
  }
}

function cleanServerTextureId(idOrKey) {
  const s = String(idOrKey || '').trim()
  return s.replace(/^ai:/i, '')
}

export async function likeCommunityTexture(id, displayName = 'Builder') {
  if (!id || String(id).startsWith('local:')) return { ok: false, local: true }
  const cleanId = cleanServerTextureId(id)
  const auth = await ensureDeviceAuth(displayName)
  if (!auth.ok && auth.offline) return { ok: false, offline: true }
  return fetchJson('/craft/textures/like', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { id: cleanId, texture_id: cleanId, textureId: cleanId, key: String(id) },
  })
}

export async function unlikeCommunityTexture(id, displayName = 'Builder') {
  if (!id || String(id).startsWith('local:')) return { ok: false, local: true }
  const cleanId = cleanServerTextureId(id)
  const auth = await ensureDeviceAuth(displayName)
  if (!auth.ok && auth.offline) return { ok: false, offline: true }
  return fetchJson('/craft/textures/unlike', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { id: cleanId, texture_id: cleanId, textureId: cleanId, key: String(id) },
  })
}

export async function markCommunityTextureUsed(id, displayName = 'Builder') {
  if (!id || String(id).startsWith('local:')) return { ok: true, local: true }
  const cleanId = cleanServerTextureId(id)
  const auth = await ensureDeviceAuth(displayName)
  if (!auth.ok && auth.offline) return { ok: false, offline: true }
  return fetchJson('/craft/textures/use', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { id: cleanId, texture_id: cleanId, textureId: cleanId, key: String(id) },
  })
}
