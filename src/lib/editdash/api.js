/**
 * Online WORLD, Leaderboards, Ghosts & AI Draw API client for EditDash.
 * Persists anonymous device auth under `editdash_device_v1` and fails gracefully
 * with friendly offline status whenever endpoints are unreachable or return 404/502.
 */
import { normalizeStage, compressReplayTicks } from './dashSim.js'
import { sanitizeHeroGrid } from './storage.js'
import { sanitizeAiGrid } from './magicDraw.js'

export const API_BASE_URL = 'https://editbird-server.nerv.capi.fourfats.com/api/v1'
export const DEVICE_STORAGE_KEY = 'editdash_device_v1'
const DEFAULT_TIMEOUT_MS = 6500

let cachedDevice = null

function generateDeviceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ed_${crypto.randomUUID()}`
  }
  return `ed_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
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
    // Ignore malformed localStorage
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
      error: err?.name === 'AbortError' ? 'Connection timed out' : 'Unable to reach EditDash World',
    }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Authenticates this anonymous device via POST /api/v1/auth/device and persists credentials.
 */
export async function ensureDeviceAuth(displayName = 'Dasher') {
  const dev = loadDeviceAuth()
  if (dev.token) {
    return { ok: true, device: dev }
  }
  const res = await fetchJson('/auth/device', {
    method: 'POST',
    body: {
      device_id: dev.deviceId,
      deviceId: dev.deviceId,
      name: String(displayName || 'Dasher').slice(0, 18),
      game: 'editdash',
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

function normalizeOnlineStage(raw) {
  if (!raw || typeof raw !== 'object') return null
  const inner = raw.stage_data || raw.stage || raw.data || raw
  const id = String(raw.id || raw.stage_id || inner.id || `online-${Date.now().toString(36)}`)
  const replayRaw = raw.replay_ticks || raw.replayTicks || inner.replay_ticks || inner.replayTicks || raw.top_replay || null
  const heroRaw = raw.hero_grid || raw.heroGrid || inner.hero_grid || inner.heroGrid || null

  const norm = normalizeStage({
    id,
    name: raw.name || raw.title || inner.name || 'World Stage',
    author: raw.author || raw.author_name || raw.creator || inner.author || 'Dasher',
    difficulty: raw.difficulty || inner.difficulty || 'Medium',
    theme: raw.theme || inner.theme || 'sunny',
    length: raw.length || inner.length || 60,
    goalCol: raw.goal_col || raw.goalCol || inner.goalCol || inner.goal_col,
    settings: raw.settings || inner.settings,
    tiles: raw.tiles || inner.tiles || [],
    replayTicks: Array.isArray(replayRaw) ? replayRaw : null,
  })

  return {
    ...norm,
    heroGrid: Array.isArray(heroRaw) ? sanitizeHeroGrid(heroRaw) : null,
    isOnline: true,
    onlineId: id,
    likes: Number(raw.likes ?? raw.likes_count ?? raw.like_count ?? 0) || 0,
    likedByMe: Boolean(raw.liked ?? raw.liked_by_me ?? false),
    plays: Number(raw.plays ?? raw.plays_count ?? 0) || 0,
    isMine: Boolean(raw.is_mine || raw.isMine || (cachedDevice?.playerId && raw.author_id === cachedDevice.playerId)),
    topGhostName: raw.top_player || raw.topGhostName || norm.author,
    createdAt: raw.created_at ? Date.parse(raw.created_at) || Date.now() : Number(raw.createdAt) || Date.now(),
  }
}

function normalizeBoardEntry(raw, idx) {
  if (!raw || typeof raw !== 'object') return null
  const replay = raw.replay_ticks || raw.replayTicks || raw.replay || null
  const hero = raw.hero_grid || raw.heroGrid || null
  return {
    rank: Number(raw.rank) || idx + 1,
    id: String(raw.id || raw.run_id || `run-${idx}`),
    playerName: String(raw.player_name || raw.playerName || raw.author || raw.name || 'Dasher').slice(0, 18),
    stars: Number(raw.stars ?? 0) || 0,
    ticks: Number(raw.ticks ?? raw.final_tick ?? raw.duration_ticks ?? 0) || 0,
    progress: Number(raw.progress ?? 100) || 100,
    replayTicks: Array.isArray(replay) ? replay : null,
    heroGrid: Array.isArray(hero) ? sanitizeHeroGrid(hero) : null,
    createdAt: raw.created_at || null,
  }
}

/**
 * Fetches online Explore stages via GET /api/v1/dash/feed.
 */
export async function fetchDashFeed({ limit = 30, displayName = 'Dasher' } = {}) {
  const auth = await ensureDeviceAuth(displayName)
  const token = auth.device?.token || null
  const res = await fetchJson(`/dash/feed?limit=${encodeURIComponent(limit)}`, { method: 'GET', token })
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, stages: [], error: res.error }
  }
  const list = Array.isArray(res.data)
    ? res.data
    : res.data?.stages || res.data?.items || res.data?.feed || []
  const stages = list.map(normalizeOnlineStage).filter(Boolean)
  return { ok: true, offline: false, stages }
}

/**
 * Publishes a verified custom stage online via POST /api/v1/dash/stage/publish.
 */
export async function publishDashStage({ stage, heroGrid, replayTicks, author }) {
  const auth = await ensureDeviceAuth(author)
  const token = auth.device?.token || null
  const norm = normalizeStage(stage)
  const rle = replayTicks ? compressReplayTicks(replayTicks) : []
  const cleanHero = heroGrid ? sanitizeHeroGrid(heroGrid) : null

  const res = await fetchJson('/dash/stage/publish', {
    method: 'POST',
    token,
    body: {
      name: norm.name,
      author: author || norm.author,
      difficulty: norm.difficulty,
      theme: norm.theme,
      length: norm.length,
      goal_col: norm.goalCol,
      goalCol: norm.goalCol,
      settings: norm.settings,
      tiles: norm.tiles,
      replay_ticks: rle,
      replayTicks: rle,
      hero_grid: cleanHero,
      heroGrid: cleanHero,
      stage: norm,
    },
  })

  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, error: res.error }
  }
  const returned = res.data?.stage || res.data
  const onlineStage = normalizeOnlineStage({ ...norm, ...returned, heroGrid: cleanHero, replayTicks: rle })
  return { ok: true, offline: false, stage: onlineStage }
}

/**
 * Submits a Normal Mode run/ghost to POST /api/v1/dash/stage/run.
 */
export async function submitDashRun({ stageId, replayTicks, stars, progress, won, ticks, heroGrid, playerName }) {
  if (!stageId) return { ok: false, offline: false, error: 'Missing stageId' }
  const auth = await ensureDeviceAuth(playerName)
  const token = auth.device?.token || null
  const rle = replayTicks ? compressReplayTicks(replayTicks) : []
  const res = await fetchJson('/dash/stage/run', {
    method: 'POST',
    token,
    body: {
      stage_id: stageId,
      stageId,
      player_name: playerName || 'Dasher',
      playerName: playerName || 'Dasher',
      stars: Number(stars) || 0,
      progress: Number(progress) || 0,
      won: Boolean(won),
      ticks: Number(ticks) || 0,
      replay_ticks: rle,
      replayTicks: rle,
      hero_grid: heroGrid ? sanitizeHeroGrid(heroGrid) : null,
      heroGrid: heroGrid ? sanitizeHeroGrid(heroGrid) : null,
    },
  })
  return { ok: res.ok, offline: res.offline, status: res.status, data: res.data, error: res.error }
}

/**
 * Fetches leaderboard & top ghosts for a stage via GET /api/v1/dash/stage/board.
 */
export async function fetchStageBoard(stageId, displayName = 'Dasher') {
  if (!stageId) return { ok: false, offline: false, entries: [] }
  const auth = await ensureDeviceAuth(displayName)
  const token = auth.device?.token || null
  const res = await fetchJson(`/dash/stage/board?stage_id=${encodeURIComponent(stageId)}`, {
    method: 'GET',
    token,
  })
  if (!res.ok) {
    return { ok: false, offline: res.offline, status: res.status, entries: [], error: res.error }
  }
  const rawList = Array.isArray(res.data)
    ? res.data
    : res.data?.entries || res.data?.board || res.data?.leaderboard || res.data?.runs || []
  const entries = rawList.map(normalizeBoardEntry).filter(Boolean)
  return { ok: true, offline: false, entries }
}

export async function likeDashStage(stageId, displayName = 'Dasher') {
  if (!stageId) return { ok: false }
  const auth = await ensureDeviceAuth(displayName)
  return fetchJson('/dash/stage/like', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { stage_id: stageId, stageId },
  })
}

export async function unlikeDashStage(stageId, displayName = 'Dasher') {
  if (!stageId) return { ok: false }
  const auth = await ensureDeviceAuth(displayName)
  return fetchJson('/dash/stage/unlike', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { stage_id: stageId, stageId },
  })
}

export async function deleteDashStage(stageId, displayName = 'Dasher') {
  if (!stageId) return { ok: false }
  const auth = await ensureDeviceAuth(displayName)
  return fetchJson('/dash/stage/delete', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { stage_id: stageId, stageId },
  })
}

/**
 * Calls POST /api/v1/dash/ai/draw. Returns { ok, available, grid } cleanly;
 * callers fall back immediately to local Magic Draw whenever available !== true.
 */
export async function requestAiDraw(prompt, displayName = 'Dasher') {
  const auth = await ensureDeviceAuth(displayName)
  const res = await fetchJson('/dash/ai/draw', {
    method: 'POST',
    token: auth.device?.token || null,
    body: { prompt: String(prompt || '').trim().slice(0, 80), size: 12 },
    timeoutMs: 5000,
  })
  if (!res.ok || !res.data || res.data.available !== true) {
    return { ok: false, available: false, offline: res.offline, grid: null }
  }
  const grid = sanitizeAiGrid(res.data.grid || res.data.pixels)
  if (!grid) {
    return { ok: false, available: false, offline: false, grid: null }
  }
  return {
    ok: true,
    available: true,
    offline: false,
    grid,
    name: String(res.data.name || prompt || 'AI Hero').slice(0, 18),
  }
}
