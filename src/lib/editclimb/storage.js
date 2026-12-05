/**
 * LocalStorage persistence (editclimb_v1) and EDITCLIMB1:... share/import code codec.
 * Safe to import in both Node (verification scripts) and browser.
 */
import { PRESET_CLIMBERS, HERO_SIZE, cloneGrid, createBlankTower } from './presets.js'
import { normalizeTower, compressClimbInputs } from './climbSim.js'
import { clampColorIndex } from '../editdash/palette.js'

export const STORAGE_KEY = 'editclimb_v1'
export const SHARE_PREFIX = 'EDITCLIMB1:'

export function createDefaultState() {
  return {
    playerName: 'Climber',
    activeHero: cloneGrid(PRESET_CLIMBERS[0].grid),
    activeHeroName: PRESET_CLIMBERS[0].name,
    savedHeroes: [],
    draftTower: createBlankTower('Climber'),
    publishedTowers: [],
    stats: {}, // towerId -> { bestPct, bestStars, bestTime, bestGhostReplay, cleared, liked }
    lastReplay: null,
    settings: {
      sound: true,
      music: false,
      ghost: true,
    },
  }
}

export function sanitizeHeroGrid(grid) {
  if (!Array.isArray(grid) || grid.length !== HERO_SIZE) {
    return cloneGrid(PRESET_CLIMBERS[0].grid)
  }
  return grid.map((row) => {
    if (!Array.isArray(row) || row.length !== HERO_SIZE) {
      return Array(HERO_SIZE).fill(0)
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
      activeHero: sanitizeHeroGrid(parsed.activeHero),
      activeHeroName: typeof parsed.activeHeroName === 'string'
        ? parsed.activeHeroName.slice(0, 18)
        : fallback.activeHeroName,
      savedHeroes: Array.isArray(parsed.savedHeroes)
        ? parsed.savedHeroes
          .filter((h) => h && Array.isArray(h.grid))
          .map((h) => ({
            id: String(h.id || `hero-${Date.now()}`),
            name: String(h.name || 'Custom Climber').slice(0, 18),
            grid: sanitizeHeroGrid(h.grid),
          }))
        : [],
      draftTower: parsed.draftTower ? normalizeTower(parsed.draftTower) : fallback.draftTower,
      publishedTowers: Array.isArray(parsed.publishedTowers)
        ? parsed.publishedTowers.map((t) => ({
          ...normalizeTower(t),
          heroGrid: t.heroGrid ? sanitizeHeroGrid(t.heroGrid) : null,
          createdAt: Number(t.createdAt) || Date.now(),
          isUserTower: true,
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
 * Encodes a tower (and optional hero) into a lossless EDITCLIMB1:... share code.
 */
export function encodeShareCode({ tower = null, hero = null }) {
  const payload = { v: 1 }
  if (tower) {
    const norm = normalizeTower(tower)
    payload.tw = {
      n: norm.name.slice(0, 24),
      a: norm.author.slice(0, 18),
      d: norm.difficulty,
      th: norm.theme,
      h: norm.height,
      g: norm.goalRow,
      st: [norm.settings.gravity, norm.settings.bounce, norm.settings.speed],
      tl: norm.tiles,
      r: norm.replayInputs ? compressClimbInputs(norm.replayInputs) : null,
    }
  }
  if (hero) {
    const grid = sanitizeHeroGrid(hero.grid || hero)
    payload.hr = {
      n: String(hero.name || 'Shared Climber').slice(0, 18),
      g: grid.map((row) => row.map((v) => v.toString(16)).join('')).join(''),
    }
  }
  return SHARE_PREFIX + toBase64Url(JSON.stringify(payload))
}

/**
 * Decodes an EDITCLIMB1:... share code into { tower?, hero? }.
 */
export function decodeShareCode(code) {
  const trimmed = String(code || '').trim()
  if (!trimmed.startsWith(SHARE_PREFIX)) {
    throw new Error('Code must start with EDITCLIMB1:')
  }
  const jsonStr = fromBase64Url(trimmed.slice(SHARE_PREFIX.length))
  const parsed = JSON.parse(jsonStr)
  if (!parsed || parsed.v !== 1) {
    throw new Error('Unsupported EditClimb code version')
  }
  const out = {}
  if (parsed.tw) {
    const tw = parsed.tw
    out.tower = normalizeTower({
      id: `imported-${Date.now().toString(36)}`,
      name: tw.n || 'Imported Tower',
      author: tw.a || 'Friend',
      difficulty: tw.d || 'Medium',
      theme: tw.th || 'sunny',
      height: tw.h || 50,
      goalRow: tw.g || 46,
      settings: Array.isArray(tw.st)
        ? { gravity: tw.st[0], bounce: tw.st[1], speed: tw.st[2] }
        : { gravity: 5, bounce: 5, speed: 5 },
      tiles: Array.isArray(tw.tl) ? tw.tl : [],
      replayInputs: Array.isArray(tw.r) ? tw.r : null,
    })
  }
  if (parsed.hr && typeof parsed.hr.g === 'string' && parsed.hr.g.length === HERO_SIZE * HERO_SIZE) {
    const grid = []
    for (let r = 0; r < HERO_SIZE; r++) {
      const row = []
      for (let c = 0; c < HERO_SIZE; c++) {
        row.push(clampColorIndex(parseInt(parsed.hr.g[r * HERO_SIZE + c], 16)))
      }
      grid.push(row)
    }
    out.hero = {
      id: `imported-hero-${Date.now().toString(36)}`,
      name: String(parsed.hr.n || 'Friend Climber').slice(0, 18),
      grid,
    }
  }
  if (!out.tower && !out.hero) {
    throw new Error('Share code did not contain a tower or climber')
  }
  return out
}
