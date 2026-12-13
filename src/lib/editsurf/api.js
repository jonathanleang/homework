/**
 * EditSurf 3D — DeepSeek AI Creator & Online World API Client.
 * Base URL: https://editbird-server.nerv.capi.fourfats.com/api/v1
 *
 * Wire format (aligned with live editbird-server Item 16):
 * - Blocks: { x, y, z, s: "box"|"slab"|"ramp"|"cylinder"|"cone"|"sphere", c: "#rrggbb", t?: string }
 *   - runner: 1..48 blocks, x,z ∈ [-3..3], y ∈ [0..6]
 *   - board:  1..32 blocks, x ∈ [-3..3], y ∈ [0..2], z ∈ [-5..5]
 * - Pack: { v: 1, name, theme, sky: "#rrggbb", ground: "#rrggbb",
 *           runner: { name, blocks }, board: { name, blocks },
 *           train: { name, primaryColor: "#rrggbb", accentColor: "#rrggbb", texture, stripeTexture },
 *           segments: [{ lanes: [l0,l1,l2], powerup: string|null, coinHeight }] }
 * - Like / Unlike / Delete: { id: <integer> }
 */
import { COLORS, clampColorIndex, hexToRgb } from '../editdash/palette.js'
import { normalizeCustomTexture } from '../editcraft/blockTextures.js'
import {
  THEME_BY_ID,
  THEME_IDS,
  SURF_SHAPE_IDS,
  SEGMENT_TYPE_IDS,
  POWERUP_IDS,
  clampTheme,
} from './constants.js'
import { normalizeCourse } from './course.js'
import {
  RUNNER_GRID,
  BOARD_GRID,
  maxBlocksForGrid,
  normalizeStudioBlocks,
  normalizeTrainConfig,
} from './presets.js'

export const API_BASE_URL = 'https://editbird-server.nerv.capi.fourfats.com/api/v1'
export const SURF_DEVICE_STORAGE_KEY = 'editsurf_device_v1'
const DEFAULT_TIMEOUT_MS = 6500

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

export function clearSurfToken() {
  if (!cachedDevice) return
  cachedDevice = { ...cachedDevice, token: null }
  saveSurfDeviceAuth(cachedDevice)
}

export async function ensureSurfDeviceAuth(displayName = 'Surfer', forceRefresh = false) {
  if (forceRefresh) clearSurfToken()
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

function isAuthError(res) {
  return res && (res.status === 401 || res.status === 403 || /sign in again|unauthorized|invalid token/i.test(res.error || ''))
}

async function withSurfAuth(displayName, makeRequest) {
  let auth = await ensureSurfDeviceAuth(displayName)
  if (!auth.ok && auth.offline) return { ok: false, available: false, offline: true, error: auth.error }
  let res = await makeRequest(auth.device?.token || null)
  if (isAuthError(res)) {
    auth = await ensureSurfDeviceAuth(displayName, true)
    if (auth.ok) res = await makeRequest(auth.device?.token || null)
  }
  return res
}

// ============================================================================
// Wire <-> Internal Block & Pack Serialization
// ============================================================================
const HEX_RE = /^#[0-9a-fA-F]{6}$/

export function crayonIndexToHex(idx) {
  return COLORS[clampColorIndex(idx) || 1]
}

export function hexToCrayonIndex(hex) {
  if (typeof hex !== 'string' || !HEX_RE.test(hex)) return 1
  const clean = hex.toLowerCase()
  const exact = COLORS.findIndex((c, i) => i > 0 && c.toLowerCase() === clean)
  if (exact > 0) return exact
  const target = hexToRgb(clean)
  let best = 1
  let bestDist = Infinity
  for (let i = 1; i < COLORS.length; i++) {
    const c = hexToRgb(COLORS[i])
    const d = (c.r - target.r) ** 2 + (c.g - target.g) ** 2 + (c.b - target.b) ** 2
    if (d < bestDist) {
      bestDist = d
      best = i
    }
  }
  return best
}

export function shapeToWire(shape) {
  if (shape === 'wedge' || shape === 'ramp') return 'ramp'
  return SURF_SHAPE_IDS.has(shape) ? shape : 'box'
}

export function shapeFromWire(s) {
  if (s === 'ramp' || s === 'wedge') return 'wedge'
  return SURF_SHAPE_IDS.has(s) ? s : 'box'
}

export function serializeWireBlocks(blocks, grid = RUNNER_GRID) {
  if (!Array.isArray(blocks)) return []
  const max = maxBlocksForGrid(grid)
  const out = []
  const seen = new Set()
  for (const raw of blocks) {
    if (!raw || typeof raw !== 'object') continue
    const x = Math.round(Number(raw.x))
    const y = Math.round(Number(raw.y))
    const z = Math.round(Number(raw.z))
    if (![x, y, z].every(Number.isFinite)) continue
    if (x < grid.minX || x > grid.maxX || y < grid.minY || y > grid.maxY || z < grid.minZ || z > grid.maxZ) continue
    const key = `${x},${y},${z}`
    if (seen.has(key)) continue
    seen.add(key)
    const hex = typeof raw.hexColor === 'string' && HEX_RE.test(raw.hexColor)
      ? raw.hexColor.toLowerCase()
      : crayonIndexToHex(raw.color)
    const item = {
      x,
      y,
      z,
      s: shapeToWire(raw.shape || raw.s),
      c: hex,
    }
    const tex = typeof raw.texture === 'string' ? raw.texture : typeof raw.t === 'string' ? raw.t : ''
    if (tex) item.t = tex
    out.push(item)
    if (out.length >= max) break
  }
  return out
}

export function normalizeWireBlocks(rawBlocks, grid = RUNNER_GRID) {
  if (!Array.isArray(rawBlocks)) return []
  const mapped = []
  for (const raw of rawBlocks) {
    if (!raw || typeof raw !== 'object') continue
    const shape = raw.shape ? shapeFromWire(raw.shape) : shapeFromWire(raw.s)
    const hex = typeof raw.c === 'string' && HEX_RE.test(raw.c) ? raw.c.toLowerCase() : ''
    const color = raw.color != null ? clampColorIndex(raw.color) || 1 : hexToCrayonIndex(hex)
    mapped.push({
      x: raw.x,
      y: raw.y,
      z: raw.z,
      shape,
      color,
      rot: raw.rot || 0,
      texture: raw.texture ?? raw.t ?? '',
      part: raw.part,
      ...(hex ? { hexColor: hex } : {}),
    })
  }
  return normalizeStudioBlocks(mapped, grid)
}

function themeHex(themeId, key, fallback) {
  const val = THEME_BY_ID[themeId]?.[key]
  if (typeof val === 'number') return `#${val.toString(16).padStart(6, '0')}`
  return fallback
}

function normalizeSegments(rawSegments) {
  if (!Array.isArray(rawSegments)) return []
  return rawSegments.map((row) => {
    const lanes = [0, 1, 2].map((i) => {
      const t = Array.isArray(row?.lanes) ? row.lanes[i] : 'empty'
      return SEGMENT_TYPE_IDS.has(t) ? t : 'empty'
    })
    const pu = POWERUP_IDS.has(row?.powerup) && row.powerup !== 'none' ? row.powerup : 'none'
    const coinHeight = ['low', 'arc', 'high'].includes(row?.coinHeight) ? row.coinHeight : 'low'
    return { lanes, powerup: pu, powerupLane: 1, coinHeight }
  })
}

/**
 * Normalizes either a live-server pack (runner:{name,blocks}, segments:[...])
 * or an internal/local pack (runner:[...], course:{segments}) into a consistent
 * internal representation used by the runner, studio, and course designer.
 */
export function normalizeSurfPack(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const kind = ['pack', 'runner', 'board', 'train', 'course'].includes(src.kind) ? src.kind : 'pack'
  const theme = clampTheme(src.theme)
  const pack = {
    kind,
    name: String(src.name || 'EditSurf Pack').slice(0, 28),
    theme,
    author: String(src.author || src.authorName || 'Surfer').slice(0, 18),
    sky: typeof src.sky === 'string' && HEX_RE.test(src.sky) ? src.sky.toLowerCase() : themeHex(theme, 'sky', '#7dd3fc'),
    ground: typeof src.ground === 'string' && HEX_RE.test(src.ground) ? src.ground.toLowerCase() : themeHex(theme, 'ground', '#475569'),
  }

  const rawRunner = Array.isArray(src.runner) ? src.runner : Array.isArray(src.runner?.blocks) ? src.runner.blocks : src.runnerBlocks
  const rawBoard = Array.isArray(src.board) ? src.board : Array.isArray(src.board?.blocks) ? src.board.blocks : src.boardBlocks
  if (kind === 'pack' || kind === 'runner' || rawRunner) {
    pack.runner = normalizeWireBlocks(rawRunner || [], RUNNER_GRID)
    pack.runnerName = String(src.runner?.name || src.runnerName || `${pack.name} Runner`).slice(0, 28)
  }
  if (kind === 'pack' || kind === 'board' || rawBoard) {
    pack.board = normalizeWireBlocks(rawBoard || [], BOARD_GRID)
    pack.boardName = String(src.board?.name || src.boardName || `${pack.name} Board`).slice(0, 28)
  }
  if (kind === 'pack' || kind === 'train' || src.train) {
    const tr = src.train && typeof src.train === 'object' ? src.train : {}
    pack.train = normalizeTrainConfig({
      ...tr,
      primary: tr.primary ?? (tr.primaryColor ? hexToCrayonIndex(tr.primaryColor) : undefined),
      accent: tr.accent ?? (tr.accentColor ? hexToCrayonIndex(tr.accentColor) : undefined),
      primaryHex: HEX_RE.test(tr.primaryColor || '') ? tr.primaryColor.toLowerCase() : undefined,
      accentHex: HEX_RE.test(tr.accentColor || '') ? tr.accentColor.toLowerCase() : undefined,
      roofTexture: tr.roofTexture ?? tr.stripeTexture,
    })
  }
  if (kind === 'pack' || kind === 'course' || src.segments || src.course) {
    const segs = Array.isArray(src.segments) ? normalizeSegments(src.segments) : src.course?.segments
    pack.course = normalizeCourse({
      id: src.course?.id,
      name: src.course?.name || pack.name,
      theme,
      author: pack.author,
      segments: segs,
    })
  }
  if (src.customTextures && typeof src.customTextures === 'object') {
    pack.customTextures = src.customTextures
  }
  return pack
}

/**
 * Serializes an internal/local pack into the exact live-server `pack` payload.
 */
export function serializeSurfPack(input) {
  const norm = normalizeSurfPack(input)
  const theme = norm.theme
  const course = norm.course || normalizeCourse({ name: norm.name, theme })
  const train = norm.train || normalizeTrainConfig({})
  return {
    v: 1,
    name: norm.name,
    theme,
    sky: norm.sky || themeHex(theme, 'sky', '#7dd3fc'),
    ground: norm.ground || themeHex(theme, 'ground', '#475569'),
    runner: {
      name: String(input?.runnerName || norm.runnerName || `${norm.name} Runner`).slice(0, 28),
      blocks: serializeWireBlocks(norm.runner || [], RUNNER_GRID),
    },
    board: {
      name: String(input?.boardName || norm.boardName || `${norm.name} Board`).slice(0, 28),
      blocks: serializeWireBlocks(norm.board || [], BOARD_GRID),
    },
    train: {
      name: String(train.name || 'Surf Train').slice(0, 28),
      primaryColor: train.primaryHex || crayonIndexToHex(train.primary),
      accentColor: train.accentHex || crayonIndexToHex(train.accent),
      texture: train.texture || '',
      stripeTexture: train.roofTexture || '',
    },
    segments: course.segments.map((s) => ({
      lanes: [s.lanes[0], s.lanes[1], s.lanes[2]],
      powerup: s.powerup && s.powerup !== 'none' ? s.powerup : null,
      coinHeight: ['low', 'arc', 'high'].includes(s.coinHeight) ? s.coinHeight : 'low',
    })),
  }
}

/**
 * POST /api/v1/surf/ai/build
 * Body: { prompt, kind: "pack"|"runner"|"board"|"train"|"course", theme: "city"|"candy"|"dino"|"space"|"auto" }
 */
export async function requestAiSurf({ prompt, kind = 'pack', theme = 'auto', displayName = 'Surfer' } = {}) {
  const cleanPrompt = String(prompt || '').trim().slice(0, 160)
  if (!cleanPrompt) {
    return { ok: false, available: false, error: 'Prompt required' }
  }
  const res = await withSurfAuth(displayName, (token) =>
    fetchJson('/surf/ai/build', {
      token,
      timeoutMs: 16000,
      body: {
        prompt: cleanPrompt,
        kind: ['pack', 'runner', 'board', 'train', 'course'].includes(kind) ? kind : 'pack',
        theme: theme === 'auto' || THEME_IDS.has(theme) ? theme : 'auto',
      },
    })
  )
  if (!res.ok || !res.data || res.data.available === false) {
    return { ok: false, available: false, offline: res.offline, status: res.status, error: res.error }
  }
  const rawPack = res.data.pack || res.data
  const pack = normalizeSurfPack({
    ...rawPack,
    kind: res.data.kind || kind,
    name: res.data.name || rawPack.name || cleanPrompt,
    theme: res.data.theme || rawPack.theme || theme,
  })
  if (
    (pack.kind === 'runner' && (!pack.runner || pack.runner.length === 0)) ||
    (pack.kind === 'board' && (!pack.board || pack.board.length === 0)) ||
    (pack.kind === 'course' && (!pack.course || pack.course.segments.length === 0))
  ) {
    return { ok: false, available: false, offline: false, error: 'Empty AI response' }
  }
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
 * Body: { name, authorName, theme, kind, pack } (pack in exact live wire format)
 */
export async function publishSurfPack({ name, authorName = 'Surfer', theme = 'city', kind = 'pack', pack, customTextures = null }) {
  const wirePack = serializeSurfPack({ ...pack, name, theme, kind })
  const customMap = customTextures || pack?.customTextures || null
  if (customMap && typeof customMap === 'object') {
    const bundled = {}
    for (const [k, v] of Object.entries(customMap)) {
      const norm = normalizeCustomTexture({ key: k, ...v })
      if (norm) bundled[norm.key] = { key: norm.key, name: norm.name, palette: norm.palette, rows: norm.rows }
    }
    if (Object.keys(bundled).length > 0) wirePack.custom_textures = bundled
  }

  const res = await withSurfAuth(authorName, (token) =>
    fetchJson('/surf/world/publish', {
      token,
      body: {
        name: wirePack.name,
        authorName: String(authorName || 'Surfer').slice(0, 18),
        theme: wirePack.theme,
        kind: ['pack', 'runner', 'board', 'train', 'course'].includes(kind) ? kind : 'pack',
        pack: wirePack,
      },
    })
  )
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, error: res.error }
  }
  const returned = res.data?.item || res.data
  return {
    ok: true,
    offline: false,
    id: returned?.id ?? res.data?.id ?? null,
    item: normalizeOnlineSurfItem({ ...returned, pack: returned?.pack || wirePack }),
  }
}

export function normalizeOnlineSurfItem(raw) {
  if (!raw || typeof raw !== 'object') return null
  const inner = raw.pack && typeof raw.pack === 'object' ? raw.pack : raw
  const rawId = raw.id ?? raw.item_id ?? raw.pack_id
  const numericId = Number(rawId)
  const id = Number.isInteger(numericId) && numericId > 0 ? numericId : String(rawId || `surf-${Date.now().toString(36)}`)
  const pack = normalizeSurfPack({
    ...inner,
    kind: raw.kind || inner.kind || 'pack',
    name: raw.name || inner.name || 'Online Pack',
    theme: raw.theme || inner.theme || 'city',
    author: raw.authorName || raw.author || inner.author || 'Surfer',
  })
  const rawCreated = raw.created_at ? Date.parse(raw.created_at) : Number(raw.createdAt) || Date.now()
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
    likedByMe: Boolean(raw.likedByMe ?? raw.liked ?? raw.liked_by_me ?? false),
    plays: Number(raw.plays ?? 0) || 0,
    isMine: Boolean(raw.isMine || raw.is_mine || (cachedDevice?.playerId && raw.authorId === cachedDevice.playerId)),
    createdAt: rawCreated > 0 && rawCreated < 1e12 ? rawCreated * 1000 : rawCreated,
  }
}

export async function fetchSurfWorldFeed({ sort = 'newest', theme = 'all', limit = 24, offset = 0, displayName = 'Surfer' } = {}) {
  const res = await withSurfAuth(displayName, (token) =>
    fetchJson('/surf/world/feed', {
      token,
      body: {
        sort: ['newest', 'likes', 'popular', 'top'].includes(sort) ? (sort === 'newest' ? 'newest' : 'likes') : 'newest',
        theme: cleanTheme(theme),
        limit: Math.max(1, Math.min(50, Math.round(limit) || 24)),
        offset: Math.max(0, Math.round(offset) || 0),
      },
    })
  )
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

function wireId(id) {
  const n = Number(id)
  return Number.isInteger(n) && n > 0 ? n : id
}

export async function likeSurfItem(id, displayName = 'Surfer') {
  if (!id) return { ok: false }
  const auth = await ensureSurfDeviceAuth(displayName)
  return fetchJson('/surf/world/like', { token: auth.device?.token || null, body: { id: wireId(id) } })
}

export async function unlikeSurfItem(id, displayName = 'Surfer') {
  if (!id) return { ok: false }
  const auth = await ensureSurfDeviceAuth(displayName)
  return fetchJson('/surf/world/unlike', { token: auth.device?.token || null, body: { id: wireId(id) } })
}

export async function deleteSurfItem(id, displayName = 'Surfer') {
  if (!id) return { ok: false }
  const auth = await ensureSurfDeviceAuth(displayName)
  return fetchJson('/surf/world/delete', { token: auth.device?.token || null, body: { id: wireId(id) } })
}
