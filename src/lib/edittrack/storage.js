/**
 * LocalStorage persistence (edittrack_v1) and EDITTRACK1:... share/import code codec.
 * Safe to import in both Node (verification scripts) and browser.
 */
import { PRESET_CARS, CAR_SIZE, cloneGrid, createBlankTrack } from './presets.js'
import { normalizeTrack, compressSteerInputs } from './trackSim.js'
import { clampColorIndex } from '../editdash/palette.js'

export const STORAGE_KEY = 'edittrack_v1'
export const SHARE_PREFIX = 'EDITTRACK1:'

export function createDefaultState() {
  return {
    playerName: 'Racer',
    activeCar: cloneGrid(PRESET_CARS[0].grid),
    activeCarName: PRESET_CARS[0].name,
    savedCars: [],
    draftTrack: createBlankTrack('Racer'),
    publishedTracks: [],
    stats: {}, // trackId -> { bestTime, bestLap, bestGhostReplay, cleared, liked }
    lastReplay: null,
    settings: {
      sound: true,
      music: false,
      ghost: true,
    },
  }
}

export function sanitizeCarGrid(grid) {
  if (!Array.isArray(grid) || grid.length !== CAR_SIZE) {
    return cloneGrid(PRESET_CARS[0].grid)
  }
  return grid.map((row) => {
    if (!Array.isArray(row) || row.length !== CAR_SIZE) {
      return Array(CAR_SIZE).fill(0)
    }
    return row.map((v) => clampColorIndex(v))
  })
}

export function loadState() {
  const fallback = createDefaultState()
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return fallback
    return {
      playerName: typeof parsed.playerName === 'string' && parsed.playerName.trim()
        ? parsed.playerName.trim().slice(0, 18)
        : fallback.playerName,
      activeCar: sanitizeCarGrid(parsed.activeCar),
      activeCarName: typeof parsed.activeCarName === 'string'
        ? parsed.activeCarName.slice(0, 18)
        : fallback.activeCarName,
      savedCars: Array.isArray(parsed.savedCars)
        ? parsed.savedCars
          .filter((c) => c && Array.isArray(c.grid))
          .map((c) => ({
            id: String(c.id || `car-${Date.now()}`),
            name: String(c.name || 'Custom Car').slice(0, 18),
            grid: sanitizeCarGrid(c.grid),
          }))
        : [],
      draftTrack: parsed.draftTrack ? normalizeTrack(parsed.draftTrack) : fallback.draftTrack,
      publishedTracks: Array.isArray(parsed.publishedTracks)
        ? parsed.publishedTracks.map((t) => ({
          ...normalizeTrack(t),
          carGrid: t.carGrid ? sanitizeCarGrid(t.carGrid) : null,
          createdAt: Number(t.createdAt) || Date.now(),
          isUserTrack: true,
        }))
        : [],
      stats: parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {},
      lastReplay: parsed.lastReplay && typeof parsed.lastReplay === 'object' ? parsed.lastReplay : null,
      settings: {
        sound: parsed.settings?.sound !== false,
        music: Boolean(parsed.settings?.music),
        ghost: parsed.settings?.ghost !== false,
      },
    }
  } catch {
    return fallback
  }
}

export function saveState(state) {
  if (typeof localStorage === 'undefined') return false
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

function toBase64Url(str) {
  let base64
  if (typeof Buffer !== 'undefined') {
    base64 = Buffer.from(str, 'utf8').toString('base64')
  } else {
    const bytes = new TextEncoder().encode(str)
    let bin = ''
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    base64 = btoa(bin)
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(b64url) {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/')
  while (b64.length % 4) b64 += '='
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(b64, 'base64').toString('utf8')
  }
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

/**
 * Encodes a track (and optional car) into a compact lossless EDITTRACK1:... share code.
 */
export function encodeShareCode({ track = null, car = null }) {
  const payload = { v: 1 }
  if (track) {
    const norm = normalizeTrack(track)
    payload.t = {
      n: norm.name.slice(0, 24),
      a: norm.author.slice(0, 18),
      d: norm.difficulty,
      th: norm.theme,
      sd: norm.startDir,
      st: [norm.settings.speed, norm.settings.grip, norm.settings.laps],
      tl: norm.tiles,
      r: norm.replayInputs ? compressSteerInputs(norm.replayInputs) : null,
    }
  }
  if (car) {
    const grid = sanitizeCarGrid(car.grid || car)
    payload.c = {
      n: String(car.name || 'Shared Car').slice(0, 18),
      g: grid.map((row) => row.map((v) => v.toString(16)).join('')).join(''),
    }
  }
  return SHARE_PREFIX + toBase64Url(JSON.stringify(payload))
}

/**
 * Decodes an EDITTRACK1:... share code into { track?, car? }.
 */
export function decodeShareCode(code) {
  const trimmed = String(code || '').trim()
  if (!trimmed.startsWith(SHARE_PREFIX)) {
    throw new Error('Code must start with EDITTRACK1:')
  }
  const jsonStr = fromBase64Url(trimmed.slice(SHARE_PREFIX.length))
  const parsed = JSON.parse(jsonStr)
  if (!parsed || parsed.v !== 1) {
    throw new Error('Unsupported EditTrack code version')
  }
  const out = {}
  if (parsed.t) {
    const t = parsed.t
    out.track = normalizeTrack({
      id: `imported-${Date.now().toString(36)}`,
      name: t.n || 'Imported Track',
      author: t.a || 'Friend',
      difficulty: t.d || 'Medium',
      theme: t.th || 'meadow',
      startDir: t.sd ?? 0,
      settings: Array.isArray(t.st)
        ? { speed: t.st[0], grip: t.st[1], laps: t.st[2] }
        : { speed: 5, grip: 6, laps: 2 },
      tiles: Array.isArray(t.tl) ? t.tl : [],
      replayInputs: Array.isArray(t.r) ? t.r : null,
    })
  }
  if (parsed.c && typeof parsed.c.g === 'string' && parsed.c.g.length === CAR_SIZE * CAR_SIZE) {
    const grid = []
    for (let r = 0; r < CAR_SIZE; r++) {
      const row = []
      for (let c = 0; c < CAR_SIZE; c++) {
        row.push(clampColorIndex(parseInt(parsed.c.g[r * CAR_SIZE + c], 16)))
      }
      grid.push(row)
    }
    out.car = {
      id: `imported-car-${Date.now().toString(36)}`,
      name: String(parsed.c.n || 'Friend Car').slice(0, 18),
      grid,
    }
  }
  if (!out.track && !out.car) {
    throw new Error('Share code did not contain a track or car')
  }
  return out
}
