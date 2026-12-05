/**
 * LocalStorage persistence (editdash_v1) and EDITDASH1:... share/import code codec.
 * Safe to import in both Node (verification tests) and browser.
 */
import { PRESET_HEROES, HERO_SIZE, cloneGrid, createBlankStage } from './presets.js'
import { normalizeStage, compressReplayTicks } from './dashSim.js'
import { clampColorIndex } from './palette.js'

export const STORAGE_KEY = 'editdash_v1'
export const SHARE_PREFIX = 'EDITDASH1:'
export const STAR_BANK_KEY = 'kids_homework_stars_v1'

/**
 * Safely reads unlocked Star Bank rewards from localStorage without importing starBank.js.
 */
export function getStarBankUnlocks() {
  const fallback = { unlockedRewards: [], hasRainbowHero: false, hasGalaxyTheme: false }
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(STAR_BANK_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    const unlockedRewards = Array.isArray(parsed?.unlockedRewards) ? parsed.unlockedRewards : []
    return {
      unlockedRewards,
      hasRainbowHero: unlockedRewards.includes('rainbow_hero'),
      hasGalaxyTheme: unlockedRewards.includes('galaxy_theme'),
    }
  } catch {
    return fallback
  }
}

export function createDefaultState() {
  return {
    playerName: 'Dasher',
    activeHero: cloneGrid(PRESET_HEROES[0].grid),
    activeHeroName: PRESET_HEROES[0].name,
    savedHeroes: [],
    draftStage: createBlankStage('Dasher'),
    publishedStages: [],
    stats: {}, // stageId -> { bestPct, bestStars, cleared, liked }
    lastReplay: null,
    settings: {
      sound: true,
      music: false,
      ghost: true,
      practice: false,
    },
  }
}

export function sanitizeHeroGrid(grid) {
  if (!Array.isArray(grid) || grid.length !== HERO_SIZE) {
    return cloneGrid(PRESET_HEROES[0].grid)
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
            name: String(h.name || 'Custom Hero').slice(0, 18),
            grid: sanitizeHeroGrid(h.grid),
          }))
        : [],
      draftStage: parsed.draftStage ? normalizeStage(parsed.draftStage) : fallback.draftStage,
      publishedStages: Array.isArray(parsed.publishedStages)
        ? parsed.publishedStages.map((s) => ({
          ...normalizeStage(s),
          heroGrid: s.heroGrid ? sanitizeHeroGrid(s.heroGrid) : null,
          createdAt: Number(s.createdAt) || Date.now(),
          onlineId: s.onlineId || null,
          isUserStage: true,
        }))
        : [],
      stats: parsed.stats && typeof parsed.stats === 'object' ? parsed.stats : {},
      lastReplay: parsed.lastReplay && typeof parsed.lastReplay === 'object' ? parsed.lastReplay : null,
      settings: {
        sound: parsed.settings?.sound !== false,
        music: Boolean(parsed.settings?.music),
        ghost: parsed.settings?.ghost !== false,
        practice: Boolean(parsed.settings?.practice),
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

// ============================================================================
// URL-safe Base64 Share/Import Codec (EDITDASH1:...)
// ============================================================================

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
 * Encodes a stage (and optional heroGrid) into a compact EDITDASH1:... share string.
 */
export function encodeShareCode({ stage = null, hero = null }) {
  const payload = { v: 1 }
  if (stage) {
    const norm = normalizeStage(stage)
    payload.s = {
      n: norm.name.slice(0, 24),
      a: norm.author.slice(0, 18),
      d: norm.difficulty,
      th: norm.theme,
      l: norm.length,
      g: norm.goalCol,
      st: [norm.settings.speed, norm.settings.gravity, norm.settings.jump],
      t: norm.tiles,
      r: norm.replayTicks ? compressReplayTicks(norm.replayTicks) : null,
    }
  }
  if (hero) {
    const grid = sanitizeHeroGrid(hero.grid || hero)
    payload.h = {
      n: String(hero.name || 'Shared Hero').slice(0, 18),
      g: grid.map((row) => row.map((v) => v.toString(16)).join('')).join(''),
    }
  }
  return SHARE_PREFIX + toBase64Url(JSON.stringify(payload))
}

/**
 * Decodes an EDITDASH1:... share code into { stage?, hero? }.
 * Throws an Error with a helpful message on invalid codes.
 */
export function decodeShareCode(code) {
  const trimmed = String(code || '').trim()
  if (!trimmed.startsWith(SHARE_PREFIX)) {
    throw new Error('Code must start with EDITDASH1:')
  }
  const jsonStr = fromBase64Url(trimmed.slice(SHARE_PREFIX.length))
  const parsed = JSON.parse(jsonStr)
  if (!parsed || parsed.v !== 1) {
    throw new Error('Unsupported EditDash code version')
  }
  const out = {}
  if (parsed.s) {
    const s = parsed.s
    out.stage = normalizeStage({
      id: `imported-${Date.now().toString(36)}`,
      name: s.n || 'Imported Stage',
      author: s.a || 'Friend',
      difficulty: s.d || 'Medium',
      theme: s.th || 'sunny',
      length: s.l || 60,
      goalCol: s.g || 55,
      settings: Array.isArray(s.st)
        ? { speed: s.st[0], gravity: s.st[1], jump: s.st[2] }
        : { speed: 5, gravity: 5, jump: 5 },
      tiles: Array.isArray(s.t) ? s.t : [],
      replayTicks: Array.isArray(s.r) ? s.r : null,
    })
  }
  if (parsed.h && typeof parsed.h.g === 'string' && parsed.h.g.length === HERO_SIZE * HERO_SIZE) {
    const grid = []
    for (let r = 0; r < HERO_SIZE; r++) {
      const row = []
      for (let c = 0; c < HERO_SIZE; c++) {
        row.push(clampColorIndex(parseInt(parsed.h.g[r * HERO_SIZE + c], 16)))
      }
      grid.push(row)
    }
    out.hero = {
      id: `imported-hero-${Date.now().toString(36)}`,
      name: String(parsed.h.n || 'Friend Hero').slice(0, 18),
      grid,
    }
  }
  if (!out.stage && !out.hero) {
    throw new Error('Share code did not contain a stage or hero')
  }
  return out
}
