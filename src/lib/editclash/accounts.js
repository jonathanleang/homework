import {
  THEMES,
  THEME_IDS,
  CASTLE_COLORS,
  TROOP_COLORS,
  clampTheme,
} from './constants.js'
import { createStarterVillage, normalizeBaseLayout, hashString } from './bases.js'
import {
  clashAuth,
  clashProfileGet,
  clashProfileSave,
  isValidPin,
  isValidUsername,
  normalizeUnixSeconds,
} from './api.js'

export const CLASH_STORAGE_KEY = 'editclash_v1'

export function createDefaultProfile(username = 'Builder', theme = 'sunny') {
  const safeTheme = clampTheme(theme)
  return {
    village: createStarterVillage(safeTheme, username),
    coins: 500,
    campaignStars: {},
    campaignReplays: {},
    unlockedThemes: THEMES.map((t) => t.id),
    castleColor: 1,
    troopColor: 4,
    wallTexture: '',
    towerTexture: '',
    customTextures: {},
    defenseLog: [],
    replays: [],
    publishedIds: [],
    milestones: {
      firstWin: false,
      firstPublish: false,
      aiArchitect: false,
      campaignClear: false,
      allThreeStars: false,
      defenseWin: false,
    },
    settings: {
      sound: true,
      music: true,
    },
    updatedAt: Math.floor(Date.now() / 1000),
  }
}

function sanitizeProfile(raw, username = 'Builder') {
  const base = createDefaultProfile(username)
  const src = raw && typeof raw === 'object' ? raw : {}
  const village = src.village && typeof src.village === 'object'
    ? normalizeBaseLayout(src.village, clampTheme(src.village.theme))
    : base.village

  const campaignStars = {}
  if (src.campaignStars && typeof src.campaignStars === 'object') {
    for (const [k, v] of Object.entries(src.campaignStars)) {
      const idx = Math.round(Number(k))
      if (idx >= 1 && idx <= 8) campaignStars[idx] = Math.max(0, Math.min(3, Math.round(Number(v) || 0)))
    }
  }

  const campaignReplays = {}
  if (src.campaignReplays && typeof src.campaignReplays === 'object') {
    for (const [k, v] of Object.entries(src.campaignReplays)) {
      const idx = Math.round(Number(k))
      if (idx >= 1 && idx <= 8 && v && Array.isArray(v.actions)) campaignReplays[idx] = v
    }
  }

  const defenseLog = Array.isArray(src.defenseLog)
    ? src.defenseLog.slice(0, 30).map((d, i) => ({
        id: String(d.id || `def_${i}`),
        attacker: String(d.attacker || '').trim().slice(0, 18) || 'Guest',
        stars: Math.max(0, Math.min(3, Math.round(Number(d.stars) || 0))),
        destructionPct: Math.max(0, Math.min(100, Math.round(Number(d.destructionPct) || 0))),
        ticks: Math.max(0, Math.round(Number(d.ticks) || 0)),
        at: normalizeUnixSeconds(d.at ?? d.createdAt),
      }))
    : []

  const customTextures = {}
  if (src.customTextures && typeof src.customTextures === 'object') {
    for (const [k, v] of Object.entries(src.customTextures)) {
      if (v && Array.isArray(v.palette) && Array.isArray(v.rows)) customTextures[k] = v
    }
  }

  return {
    village: {
      ...village,
      castleColor: village.castleColor ?? src.castleColor ?? 1,
      troopColor: village.troopColor ?? src.troopColor ?? 4,
      wallTexture: village.wallTexture ?? src.wallTexture ?? '',
      towerTexture: village.towerTexture ?? src.towerTexture ?? '',
    },
    coins: Math.max(0, Math.round(Number(src.coins ?? base.coins) || 0)),
    campaignStars,
    campaignReplays,
    unlockedThemes: THEMES.map((t) => t.id),
    castleColor: CASTLE_COLORS.includes(src.castleColor) ? src.castleColor : (village.castleColor ?? 1),
    troopColor: TROOP_COLORS.includes(src.troopColor) ? src.troopColor : (village.troopColor ?? 4),
    wallTexture: typeof src.wallTexture === 'string' ? src.wallTexture : (village.wallTexture || ''),
    towerTexture: typeof src.towerTexture === 'string' ? src.towerTexture : (village.towerTexture || ''),
    customTextures,
    defenseLog,
    replays: Array.isArray(src.replays) ? src.replays.filter((r) => r && Array.isArray(r.actions)).slice(0, 12) : [],
    publishedIds: Array.isArray(src.publishedIds) ? src.publishedIds.filter((n) => Number.isInteger(n)).slice(0, 20) : [],
    milestones: { ...base.milestones, ...(src.milestones && typeof src.milestones === 'object' ? src.milestones : {}) },
    settings: {
      sound: src.settings?.sound !== false,
      music: src.settings?.music !== false,
    },
    updatedAt: normalizeUnixSeconds(src.updatedAt ?? src.updated_at),
  }
}

export function hashPin(username, pin) {
  return hashString(`editclash_pin_v1:${String(username).trim().toLowerCase()}:${pin}`).toString(36)
}

function emptyStore() {
  return {
    v: 1,
    activeKey: null,
    players: {},
  }
}

export function loadClashStore() {
  if (typeof localStorage === 'undefined') return emptyStore()
  try {
    const raw = localStorage.getItem(CLASH_STORAGE_KEY)
    if (!raw) return emptyStore()
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !parsed.players || typeof parsed.players !== 'object') {
      return emptyStore()
    }
    const players = {}
    for (const [key, entry] of Object.entries(parsed.players)) {
      if (!entry || typeof entry !== 'object') continue
      const username = String(entry.username || key).slice(0, 20)
      players[key.toLowerCase()] = {
        username,
        isGuest: Boolean(entry.isGuest),
        pinHash: typeof entry.pinHash === 'string' ? entry.pinHash : null,
        token: typeof entry.token === 'string' ? entry.token : null,
        playerId: entry.playerId ?? null,
        createdAt: normalizeUnixSeconds(entry.createdAt),
        profile: sanitizeProfile(entry.profile, username),
        dirty: Boolean(entry.dirty),
      }
    }
    const activeKey = parsed.activeKey && players[String(parsed.activeKey).toLowerCase()]
      ? String(parsed.activeKey).toLowerCase()
      : null
    return { v: 1, activeKey, players }
  } catch {
    return emptyStore()
  }
}

export function saveClashStore(store) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(CLASH_STORAGE_KEY, JSON.stringify(store))
  } catch {}
}

export function listSavedPlayers(store) {
  return Object.values(store.players)
    .filter((p) => !p.isGuest)
    .sort((a, b) => a.username.localeCompare(b.username))
    .map((p) => ({ username: p.username, isGuest: p.isGuest, createdAt: p.createdAt }))
}

export function mergeProfiles(localProf, serverProf, username) {
  if (!serverProf || typeof serverProf !== 'object') return localProf
  const cleanServer = sanitizeProfile(serverProf, username)
  const localTime = localProf?.updatedAt || 0
  const serverTime = cleanServer.updatedAt || 0

  // Keep whichever village was edited most recently, and union campaign stars.
  const merged = serverTime >= localTime ? cleanServer : { ...localProf }
  if (localProf?.village && localTime > serverTime) {
    merged.village = localProf.village
    merged.castleColor = localProf.castleColor
    merged.troopColor = localProf.troopColor
    merged.wallTexture = localProf.wallTexture
    merged.towerTexture = localProf.towerTexture
  }
  merged.campaignStars = { ...(localProf?.campaignStars || {}) }
  for (const [k, v] of Object.entries(cleanServer.campaignStars || {})) {
    merged.campaignStars[k] = Math.max(merged.campaignStars[k] || 0, v)
  }
  merged.campaignReplays = {
    ...(cleanServer.campaignReplays || {}),
    ...(localProf?.campaignReplays || {}),
  }
  merged.coins = Math.max(localProf?.coins || 0, cleanServer.coins || 0)
  merged.defenseLog = [...(cleanServer.defenseLog || []), ...(localProf?.defenseLog || [])].slice(0, 30)
  merged.milestones = { ...(localProf?.milestones || {}), ...(cleanServer.milestones || {}) }
  for (const k of Object.keys(merged.milestones)) {
    merged.milestones[k] = Boolean(localProf?.milestones?.[k] || cleanServer.milestones?.[k])
  }
  merged.customTextures = { ...(cleanServer.customTextures || {}), ...(localProf?.customTextures || {}) }
  merged.settings = { ...cleanServer.settings, ...(localProf?.settings || {}) }
  merged.updatedAt = Math.max(localTime, serverTime)
  return merged
}

let syncTimer = null

export async function authenticateOrCreate({ username, pin, preferredTheme = 'sunny' } = {}) {
  const cleanUser = String(username || '').trim()
  if (!isValidUsername(cleanUser)) {
    return { ok: false, error: 'Username must be 2–20 characters (letters, numbers, spaces, _ or -).' }
  }
  if (!isValidPin(pin)) {
    return { ok: false, error: 'Please enter a 4-digit PIN.' }
  }

  const key = cleanUser.toLowerCase()
  const store = loadClashStore()
  const localEntry = store.players[key]
  const pinHash = hashPin(cleanUser, pin)

  const res = await clashAuth({ username: cleanUser, pin })

  if (res.ok) {
    let profile = localEntry
      ? mergeProfiles(localEntry.profile, res.profile, cleanUser)
      : res.profile
        ? sanitizeProfile(res.profile, cleanUser)
        : createDefaultProfile(cleanUser, preferredTheme)
    if (!localEntry && !res.profile) {
      profile = createDefaultProfile(cleanUser, preferredTheme)
    }
    store.players[key] = {
      username: res.player.username || cleanUser,
      isGuest: false,
      pinHash,
      token: res.token,
      playerId: res.player.id,
      createdAt: res.player.createdAt,
      profile,
      dirty: false,
    }
    store.activeKey = key
    saveClashStore(store)
    return {
      ok: true,
      created: res.created,
      offline: false,
      username: store.players[key].username,
      profile,
      token: res.token,
    }
  }

  if (!res.offline && (res.status === 401 || res.status === 403)) {
    return { ok: false, offline: false, error: 'Incorrect PIN for this username. Try again!' }
  }

  // Offline / endpoint not yet deployed: fall back to local account store
  if (localEntry && !localEntry.isGuest) {
    if (localEntry.pinHash && localEntry.pinHash !== pinHash) {
      return { ok: false, offline: true, error: 'Incorrect PIN for this saved player. Try again!' }
    }
    store.activeKey = key
    localEntry.token = localEntry.token || null
    saveClashStore(store)
    return { ok: true, created: false, offline: true, username: localEntry.username, profile: localEntry.profile, token: localEntry.token }
  }

  const profile = createDefaultProfile(cleanUser, preferredTheme)
  store.players[key] = {
    username: cleanUser,
    isGuest: false,
    pinHash,
    token: null,
    playerId: null,
    createdAt: Math.floor(Date.now() / 1000),
    profile,
    dirty: true,
  }
  store.activeKey = key
  saveClashStore(store)
  return { ok: true, created: true, offline: true, username: cleanUser, profile, token: null }
}

export function playAsGuest(preferredTheme = 'sunny') {
  const store = loadClashStore()
  const guestKey = '__guest__'
  if (!store.players[guestKey]) {
    store.players[guestKey] = {
      username: 'Guest',
      isGuest: true,
      pinHash: null,
      token: null,
      playerId: null,
      createdAt: Math.floor(Date.now() / 1000),
      profile: createDefaultProfile('Guest', preferredTheme),
      dirty: false,
    }
  }
  store.activeKey = guestKey
  saveClashStore(store)
  return { ok: true, username: 'Guest', isGuest: true, profile: store.players[guestKey].profile }
}

export function signOutPlayer() {
  const store = loadClashStore()
  store.activeKey = null
  saveClashStore(store)
}

export function getActiveSession() {
  const store = loadClashStore()
  if (!store.activeKey || !store.players[store.activeKey]) return null
  const entry = store.players[store.activeKey]
  return {
    key: store.activeKey,
    username: entry.username,
    isGuest: entry.isGuest,
    token: entry.token,
    playerId: entry.playerId,
    profile: entry.profile,
  }
}

export function updateActiveProfile(updater, { syncCloud = true } = {}) {
  const store = loadClashStore()
  if (!store.activeKey || !store.players[store.activeKey]) return null
  const entry = store.players[store.activeKey]
  const next = typeof updater === 'function' ? updater(entry.profile) : updater
  entry.profile = sanitizeProfile(
    { ...next, updatedAt: Math.floor(Date.now() / 1000) },
    entry.username
  )
  entry.dirty = true
  saveClashStore(store)

  if (syncCloud && entry.token && !entry.isGuest) {
    if (syncTimer) clearTimeout(syncTimer)
    const token = entry.token
    const key = store.activeKey
    syncTimer = setTimeout(async () => {
      const latest = loadClashStore()
      const target = latest.players[key]
      if (!target?.token || !target.dirty) return
      const res = await clashProfileSave(token, target.profile)
      if (res.ok) {
        const after = loadClashStore()
        if (after.players[key]) {
          after.players[key].dirty = false
          saveClashStore(after)
        }
      }
    }, 900)
  }
  return entry.profile
}

export async function refreshProfileFromCloud() {
  const session = getActiveSession()
  if (!session?.token || session.isGuest) return { ok: false, offline: true }
  const res = await clashProfileGet(session.token)
  if (!res.ok) return res
  const store = loadClashStore()
  const entry = store.players[session.key]
  if (!entry) return { ok: false }
  entry.profile = mergeProfiles(entry.profile, res.profile, session.username)
  saveClashStore(store)
  return { ok: true, profile: entry.profile }
}

export { THEME_IDS }
