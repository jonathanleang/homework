import { COLORS, clampColorIndex } from '../editdash/palette.js'
import { normalizeBaseLayout, sanitizeArmy } from './bases.js'
import { clampTheme, THEME_IDS, SPELL_IDS, DEFAULT_ARMY } from './constants.js'
import { normalizeCustomTexture } from '../editcraft/blockTextures.js'

export const API_BASE_URL = 'https://editbird-server.nerv.capi.fourfats.com/api/v1'
export const CLASH_DEVICE_STORAGE_KEY = 'editclash_device_v1'
const DEFAULT_TIMEOUT_MS = 5000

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
    return `ecl_${crypto.randomUUID()}`
  }
  return `ecl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export function loadClashDeviceAuth() {
  if (cachedDevice) return cachedDevice
  if (typeof localStorage === 'undefined') {
    cachedDevice = { deviceId: generateDeviceId(), token: null, playerId: null }
    return cachedDevice
  }
  try {
    const raw = localStorage.getItem(CLASH_DEVICE_STORAGE_KEY)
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
  } catch {}
  cachedDevice = { deviceId: generateDeviceId(), token: null, playerId: null }
  saveClashDeviceAuth(cachedDevice)
  return cachedDevice
}

function saveClashDeviceAuth(data) {
  cachedDevice = data
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(CLASH_DEVICE_STORAGE_KEY, JSON.stringify(data))
  } catch {}
}

export async function ensureClashDeviceAuth(displayName = 'Builder') {
  const dev = loadClashDeviceAuth()
  if (dev.token) return { ok: true, device: dev }
  const res = await fetchJson('/auth/device', {
    body: {
      device_id: dev.deviceId,
      deviceId: dev.deviceId,
      name: String(displayName || 'Builder').slice(0, 18),
      game: 'editclash',
    },
  })
  if (!res.ok) return { ok: false, offline: res.offline, status: res.status, device: dev, error: res.error }
  const token = res.data?.token || res.data?.access_token || null
  const playerId = res.data?.player_id || res.data?.playerId || res.data?.id || dev.playerId
  const next = { ...dev, token, playerId }
  saveClashDeviceAuth(next)
  return { ok: true, device: next }
}

export async function fetchJson(path, { method = 'POST', body = null, token = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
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
      error: err?.name === 'AbortError' ? 'Connection timed out' : 'EditClash server unreachable',
    }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export function normalizeUnixSeconds(value, fallback = null) {
  const n = Number(value)
  if (Number.isFinite(n) && n > 0) {
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n)
  }
  return fallback ?? Math.floor(Date.now() / 1000)
}

export function isValidUsername(username) {
  return typeof username === 'string' && /^[A-Za-z0-9 _-]{2,20}$/.test(username.trim())
}

export function isValidPin(pin) {
  return typeof pin === 'string' && /^\d{4}$/.test(pin)
}

/**
 * POST /api/v1/clash/auth
 * Body: { username, pin } -> { created, token, player: { id, username, createdAt }, profile }
 */
export async function clashAuth({ username, pin } = {}) {
  const cleanUser = String(username || '').trim()
  if (!isValidUsername(cleanUser)) {
    return { ok: false, offline: false, status: 400, error: 'Username must be 2–20 letters, numbers, spaces, _ or -' }
  }
  if (!isValidPin(pin)) {
    return { ok: false, offline: false, status: 400, error: 'PIN must be exactly 4 digits' }
  }
  const res = await fetchJson('/clash/auth', {
    body: { username: cleanUser, pin },
    timeoutMs: 6500,
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, error: res.error, data: res.data }
  }
  const d = res.data || {}
  const player = d.player || {}
  return {
    ok: true,
    offline: false,
    created: Boolean(d.created),
    token: d.token || d.access_token || null,
    player: {
      id: player.id ?? d.player_id ?? d.playerId ?? null,
      username: String(player.username || cleanUser),
      createdAt: normalizeUnixSeconds(player.createdAt ?? player.created_at),
    },
    profile: d.profile && typeof d.profile === 'object' ? d.profile : null,
  }
}

export async function clashProfileGet(token) {
  if (!token) return { ok: false, offline: false, error: 'Not signed in' }
  const res = await fetchJson('/clash/profile/get', { token, body: {} })
  if (!res.ok) return { ok: false, offline: res.offline, status: res.status, error: res.error }
  const profile = res.data?.profile || res.data || null
  return { ok: true, offline: false, profile, updatedAt: res.data?.updatedAt ?? res.data?.updated_at ?? null }
}

export async function clashProfileSave(token, profile) {
  if (!token) return { ok: false, offline: false, error: 'Not signed in' }
  const res = await fetchJson('/clash/profile/save', {
    token,
    body: { profile },
    timeoutMs: 5000,
  })
  if (!res.ok) return { ok: false, offline: res.offline, status: res.status, error: res.error }
  return { ok: true, offline: false, updatedAt: res.data?.updatedAt ?? res.data?.updated_at ?? null }
}

/**
 * POST /api/v1/clash/ai/build with { prompt, theme }
 */
export async function requestClashAiBuild({ prompt, theme = 'auto', token = null, displayName = 'Builder' } = {}) {
  const cleanPrompt = String(prompt || '').trim().slice(0, 200)
  if (!cleanPrompt) return { ok: false, available: false, error: 'Prompt required' }
  let authToken = token
  if (!authToken) {
    const dev = await ensureClashDeviceAuth(displayName)
    authToken = dev.device?.token || null
  }
  const res = await fetchJson('/clash/ai/build', {
    token: authToken,
    body: {
      prompt: cleanPrompt,
      theme: theme === 'auto' || THEME_IDS.has(theme) ? theme : 'auto',
    },
    timeoutMs: 14000,
  })
  if (!res.ok || !res.data || res.data.available === false) {
    return { ok: false, available: false, offline: res.offline, status: res.status, error: res.error }
  }
  const rawBase = res.data.base || res.data.village || res.data.layout || res.data.pack || res.data
  const mapped = mapWireBuildingTypes(rawBase)
  const base = normalizeBaseLayout({
    ...mapped,
    wallTexture: mapped.wallTexture ?? mapped.castleTexture ?? '',
    towerTexture: mapped.towerTexture ?? mapped.castleTexture ?? '',
    name: res.data.name || mapped.name || cleanPrompt,
    theme: res.data.theme || mapped.theme || (theme === 'auto' ? 'sunny' : theme),
  })
  return {
    ok: true,
    available: true,
    offline: false,
    source: res.data.source || 'deepseek',
    base,
  }
}

const TYPE_TO_WIRE = { spring_pad: 'spring_trap', confetti_bomb: 'bomb_trap' }
const TYPE_FROM_WIRE = { spring_trap: 'spring_pad', bomb_trap: 'confetti_bomb' }

function mapWireBuildingTypes(rawBase) {
  if (!rawBase || typeof rawBase !== 'object' || !Array.isArray(rawBase.buildings)) return rawBase
  return {
    ...rawBase,
    buildings: rawBase.buildings.map((b) => ({
      ...b,
      type: TYPE_FROM_WIRE[b?.type] || b?.type,
    })),
  }
}

export function serializeVillagePayload(base, customTextures = null) {
  const norm = normalizeBaseLayout(base)
  const hex = (idx, fallback = '#e53935') => COLORS[clampColorIndex(idx) || 1] || fallback
  const priority = { town_hall: 0, cannon: 1, archer_tower: 1, wizard_tower: 1, air_rocket: 1, star_vault: 2, gold_mine: 2, spring_pad: 3, confetti_bomb: 3, wall: 4, tree: 5, flag: 5 }
  const capped = [...norm.buildings]
    .sort((a, b) => (priority[a.type] ?? 9) - (priority[b.type] ?? 9))
    .slice(0, 80)
  const payload = {
    v: 1,
    name: norm.name,
    theme: norm.theme,
    accentColor: hex(norm.castleColor),
    castleTexture: norm.wallTexture || norm.towerTexture || '',
    castleColor: norm.castleColor,
    troopColor: norm.troopColor,
    troopAccentColor: hex(norm.troopColor, '#fdd835'),
    wallTexture: norm.wallTexture || '',
    towerTexture: norm.towerTexture || '',
    buildings: capped.map((b) => ({
      type: TYPE_TO_WIRE[b.type] || b.type,
      gx: b.gx,
      gz: b.gz,
      level: 1,
      color: hex(b.type === 'town_hall' ? norm.castleColor : b.type === 'wall' ? 8 : norm.troopColor),
    })),
  }
  const custom = customTextures || base?.customTextures
  if (custom && typeof custom === 'object') {
    const bundled = {}
    for (const key of [norm.wallTexture, norm.towerTexture]) {
      if (key && custom[key]?.palette && custom[key]?.rows) {
        const n = normalizeCustomTexture({ key, ...custom[key] })
        if (n) bundled[n.key] = { key: n.key, name: n.name, palette: n.palette, rows: n.rows }
      }
    }
    if (Object.keys(bundled).length > 0) payload.custom_textures = bundled
  }
  return payload
}

export function normalizeWorldItem(raw) {
  if (!raw || typeof raw !== 'object') return null
  const numericId = Number(raw.id ?? raw.item_id ?? raw.base_id)
  if (!Number.isInteger(numericId) || numericId <= 0) return null
  const inner = raw.base || raw.village || raw.layout || raw.pack || {}
  const mappedInner = mapWireBuildingTypes(typeof inner === 'object' ? inner : {})
  const base = normalizeBaseLayout({
    ...mappedInner,
    name: raw.name || mappedInner.name || 'Player Village',
    theme: raw.theme || mappedInner.theme || 'sunny',
    author: raw.authorName || raw.author_name || raw.author || mappedInner.author || 'Player',
  })
  return {
    id: numericId,
    name: base.name,
    authorName: String(raw.authorName || raw.author_name || raw.author || base.author || 'Player').slice(0, 18),
    authorId: raw.authorId ?? raw.author_id ?? raw.player_id ?? null,
    theme: base.theme,
    base,
    stars: Number(raw.best_stars ?? raw.stars ?? 0) || 0,
    raids: Number(raw.raids ?? raw.raid_count ?? raw.plays ?? 0) || 0,
    likes: Number(raw.likes ?? raw.likes_count ?? raw.like_count ?? 0) || 0,
    likedByMe: Boolean(raw.likedByMe ?? raw.liked ?? raw.liked_by_me ?? false),
    isMine: Boolean(raw.isMine ?? raw.is_mine ?? false),
    createdAt: normalizeUnixSeconds(raw.createdAt ?? raw.created_at),
  }
}

export async function publishClashBase({ base, token, authorName = 'Builder', customTextures = null } = {}) {
  const payload = serializeVillagePayload(base, customTextures)
  const res = await fetchJson('/clash/world/publish', {
    token,
    body: {
      name: payload.name,
      authorName: String(authorName || 'Builder').slice(0, 18),
      theme: payload.theme,
      village: payload,
      base: payload,
      layout: payload,
    },
  })
  if (!res.ok) return { ok: false, offline: res.offline, status: res.status, error: res.error }
  const returned = res.data?.item || res.data
  return {
    ok: true,
    offline: false,
    id: returned?.id ?? res.data?.id ?? null,
    item: normalizeWorldItem({ ...returned, base: returned?.base || payload }),
  }
}

export async function fetchClashWorldFeed({ sort = 'newest', theme = 'all', limit = 24, offset = 0, token = null } = {}) {
  const res = await fetchJson('/clash/world/feed', {
    token,
    body: {
      sort: ['newest', 'likes', 'top', 'popular', 'raids'].includes(sort) ? sort : 'newest',
      theme: theme === 'all' || THEME_IDS.has(theme) ? theme : 'all',
      limit: Math.max(1, Math.min(50, Math.round(limit) || 24)),
      offset: Math.max(0, Math.round(offset) || 0),
    },
  })
  if (!res.ok) return { ok: false, offline: res.offline, status: res.status, items: [], error: res.error }
  const list = Array.isArray(res.data) ? res.data : res.data?.items || res.data?.bases || res.data?.feed || []
  return {
    ok: true,
    offline: false,
    items: list.map(normalizeWorldItem).filter(Boolean),
  }
}

export async function submitClashWorldRaid({ id, stars, destructionPct, durationTicks = 0, replay, token } = {}) {
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) return { ok: false, error: 'Invalid base id' }
  const pct = Math.max(0, Math.min(100, Math.round(destructionPct) || 0))
  const actions = Array.isArray(replay) ? replay : Array.isArray(replay?.actions) ? replay.actions : []
  const ticks = Math.max(0, Math.round(durationTicks || replay?.ticks || (actions.length ? actions[actions.length - 1].tick + 300 : 0)))
  const res = await fetchJson('/clash/world/raid', {
    token,
    body: {
      villageId: numericId,
      id: numericId,
      stars: Math.max(0, Math.min(3, Math.round(stars) || 0)),
      destructionPct: pct,
      destruction: pct,
      durationTicks: ticks,
      replay: actions.map((a) => ({ tick: a.tick, type: a.type, kind: a.kind, x: a.x, z: a.z })),
    },
  })
  if (!res.ok) return { ok: false, offline: res.offline, status: res.status, error: res.error }
  return { ok: true, offline: false, data: res.data }
}

export async function fetchClashWorldReplays({ id, token } = {}) {
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) return { ok: false, replays: [] }
  const res = await fetchJson('/clash/world/replays', { token, body: { villageId: numericId, id: numericId } })
  if (!res.ok) return { ok: false, offline: res.offline, replays: [], error: res.error }
  const list = Array.isArray(res.data) ? res.data : res.data?.raids || res.data?.replays || res.data?.items || []
  return {
    ok: true,
    replays: list
      .map((r) => {
        const rawActions = Array.isArray(r.replay) ? r.replay : Array.isArray(r.replay?.actions) ? r.replay.actions : Array.isArray(r.actions) ? r.actions : null
        if (!rawActions) return null
        const actions = rawActions.map((a) => ({
          tick: Math.max(0, Math.round(Number(a.tick) || 0)),
          type: a.type || (SPELL_IDS.has(a.kind) ? 'spell' : 'deploy'),
          kind: a.kind,
          x: Number(a.x) || 0,
          z: Number(a.z) || 0,
        }))
        return {
          id: r.id,
          stars: Number(r.stars) || 0,
          destructionPct: Number(r.destructionPct ?? r.destruction ?? r.destruction_pct) || 0,
          attacker: String(r.attackerName || r.attacker || r.authorName || r.author_name || '').trim() || 'Guest',
          replay: {
            v: 1,
            baseId: r.replay?.baseId || `world-${numericId}`,
            seed: Number(r.replay?.seed ?? r.seed ?? 42) >>> 0,
            army: r.replay?.army || r.army || { ...DEFAULT_ARMY },
            actions,
          },
          createdAt: normalizeUnixSeconds(r.createdAt ?? r.created_at),
        }
      })
      .filter(Boolean),
  }
}

export async function likeClashItem(id, token = null) {
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) return { ok: false }
  const res = await fetchJson('/clash/world/like', { token, body: { id: numericId } })
  return res.ok ? { ok: true, data: res.data } : { ok: false, offline: res.offline, error: res.error }
}

export async function unlikeClashItem(id, token = null) {
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) return { ok: false }
  const res = await fetchJson('/clash/world/unlike', { token, body: { id: numericId } })
  return res.ok ? { ok: true, data: res.data } : { ok: false, offline: res.offline, error: res.error }
}

export async function deleteClashItem(id, token = null) {
  const numericId = Number(id)
  if (!Number.isInteger(numericId) || numericId <= 0) return { ok: false }
  const res = await fetchJson('/clash/world/delete', { token, body: { id: numericId } })
  return res.ok ? { ok: true, data: res.data } : { ok: false, offline: res.offline, error: res.error }
}

export { sanitizeArmy }
