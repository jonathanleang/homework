/**
 * EditCraft 3D — Persistence, Custom AI Texture Cache, Island Town Stamps &
 * Lossless EDITCRAFT1 Share Codes (with compact embedded AI textures!).
 * Works cleanly in both browser (localStorage) and pure Node verification scripts.
 */
import { normalizeBlocks, suggestRealm, SHAPE_LIST } from './shapes.js'
import { PRESET_BLUEPRINTS } from './presets.js'
import {
  TEXTURE_PRESET_IDS,
  normalizeCustomTexture,
  sanitizeTextureId,
} from './blockTextures.js'

export const STORAGE_KEY = 'editcraft_v1'
export const SHARE_PREFIX = 'EDITCRAFT1:'
const MAX_CACHED_CUSTOM_TEXTURES = 120

const SHAPE_TO_CODE = Object.fromEntries(SHAPE_LIST.map((s, i) => [s.id, i]))
const CODE_TO_SHAPE = SHAPE_LIST.map((s) => s.id)

// In-memory custom texture cache synced with persisted state & share codes
const runtimeCustomTextures = new Map()

export function getCachedCustomTextures() {
  return Object.fromEntries(runtimeCustomTextures.entries())
}

export function cacheCustomTexture(rawTex, targetMap = null) {
  const norm = normalizeCustomTexture(rawTex)
  if (!norm) return null
  runtimeCustomTextures.set(norm.key, norm)
  if (runtimeCustomTextures.size > MAX_CACHED_CUSTOM_TEXTURES) {
    const oldestKey = runtimeCustomTextures.keys().next().value
    if (oldestKey && oldestKey !== norm.key) runtimeCustomTextures.delete(oldestKey)
  }
  if (targetMap && typeof targetMap === 'object') {
    targetMap[norm.key] = toCompactStoredTexture(norm)
  }
  return norm
}

export function cacheCustomTextures(listOrMap, targetMap = null) {
  if (!listOrMap) return []
  const items = Array.isArray(listOrMap)
    ? listOrMap
    : Object.entries(listOrMap).map(([k, v]) => (v && typeof v === 'object' ? { key: k, ...v } : null))
  const out = []
  for (const item of items) {
    const norm = cacheCustomTexture(item, targetMap)
    if (norm) out.push(norm)
  }
  return out
}

function toCompactStoredTexture(norm) {
  return {
    key: norm.key,
    id: norm.id,
    name: norm.name,
    prompt: norm.prompt,
    author: norm.author,
    palette: norm.palette,
    rows: norm.rows,
    likes: norm.likes || 0,
    liked: Boolean(norm.liked),
    uses: norm.uses || 0,
    primaryColor: norm.primaryColor,
    source: norm.source || 'ai',
    createdAt: norm.createdAt || Date.now(),
  }
}

function sanitizeCustomTexturesMap(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  let count = 0
  for (const [k, v] of Object.entries(raw)) {
    if (count >= MAX_CACHED_CUSTOM_TEXTURES) break
    if (!v || typeof v !== 'object') continue
    const norm = normalizeCustomTexture({ key: k, ...v })
    if (norm) {
      out[norm.key] = toCompactStoredTexture(norm)
      runtimeCustomTextures.set(norm.key, norm)
      count++
    }
  }
  return out
}

function toBase64Url(str) {
  let b64
  if (typeof Buffer !== 'undefined') {
    b64 = Buffer.from(str, 'utf8').toString('base64')
  } else {
    const bytes = new TextEncoder().encode(str)
    let bin = ''
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
    b64 = btoa(bin)
  }
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8')
  }
  const bin = atob(padded)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

function lookupCustomTex(key, extraMap) {
  if (extraMap) {
    const direct = extraMap instanceof Map ? extraMap.get(key) : extraMap[key]
    if (direct) {
      const norm = direct.rows && direct.palette ? normalizeCustomTexture({ key, ...direct }) : null
      if (norm) return norm
    }
  }
  return runtimeCustomTextures.get(key) || null
}

/**
 * Lossless compact EDITCRAFT1 share-code encoder.
 * Preserves per-block `texture` IDs via an indexed `tp` table and embeds any
 * referenced custom/community AI texture definitions compactly inside `ct`.
 */
export function encodeShareCode(build, customTextures = null) {
  const blocks = normalizeBlocks(build?.blocks || [])
  const sourceCustom = customTextures || build?.customTextures || null

  const texTable = []
  const texToIdx = new Map()
  const embeddedCustom = {}

  for (const blk of blocks) {
    const t = sanitizeTextureId(blk.texture)
    if (!t) continue
    if (!texToIdx.has(t)) {
      texToIdx.set(t, texTable.length)
      texTable.push(t)
    }
    if (!TEXTURE_PRESET_IDS.has(t) && !embeddedCustom[t]) {
      const def = lookupCustomTex(t, sourceCustom)
      if (def) {
        embeddedCustom[t] = {
          i: def.id,
          n: def.name,
          p: def.prompt,
          a: def.author,
          c: def.palette,
          w: def.rows,
        }
      }
    }
  }

  const payload = {
    v: 2,
    n: String(build?.name || 'My Craft').slice(0, 28),
    r: String(build?.realm || suggestRealm(blocks)),
    a: String(build?.author || 'Builder').slice(0, 18),
    b: blocks.map((blk) => {
      const tuple = [
        blk.x,
        blk.y,
        blk.z,
        SHAPE_TO_CODE[blk.shape] ?? 0,
        blk.color,
        blk.rot,
      ]
      if (blk.texture && texToIdx.has(blk.texture)) {
        tuple.push(texToIdx.get(blk.texture))
      }
      return tuple
    }),
  }

  if (texTable.length > 0) {
    payload.tp = texTable
  }
  if (Object.keys(embeddedCustom).length > 0) {
    payload.ct = embeddedCustom
  }

  return SHARE_PREFIX + toBase64Url(JSON.stringify(payload))
}

/**
 * Decodes an EDITCRAFT1:... share code into a normalized build object,
 * importing any embedded custom AI textures cleanly into cache.
 */
export function decodeShareCode(code, customTexturesTarget = null) {
  try {
    const raw = String(code || '').trim()
    if (!raw.startsWith(SHARE_PREFIX)) {
      return { ok: false, error: 'Share code must start with EDITCRAFT1:' }
    }
    const json = fromBase64Url(raw.slice(SHARE_PREFIX.length))
    const parsed = JSON.parse(json)
    if (!parsed || !Array.isArray(parsed.b)) {
      return { ok: false, error: 'Invalid share code data' }
    }

    const importedCustomTextures = {}
    if (parsed.ct && typeof parsed.ct === 'object') {
      for (const [k, rawDef] of Object.entries(parsed.ct)) {
        if (!rawDef || typeof rawDef !== 'object') continue
        const norm = cacheCustomTexture(
          {
            key: k,
            id: rawDef.i || k,
            name: rawDef.n || 'Imported Texture',
            prompt: rawDef.p || rawDef.n || 'Imported Texture',
            author: rawDef.a || parsed.a || 'Builder',
            palette: rawDef.c || rawDef.palette,
            rows: rawDef.w || rawDef.rows,
          },
          customTexturesTarget
        )
        if (norm) {
          importedCustomTextures[norm.key] = toCompactStoredTexture(norm)
        }
      }
    }

    const texTable = Array.isArray(parsed.tp) ? parsed.tp : []
    const blocks = normalizeBlocks(
      parsed.b.map((t) => {
        let texture = ''
        if (t.length >= 7 && t[6] !== undefined && t[6] !== null) {
          if (typeof t[6] === 'number') {
            texture = sanitizeTextureId(texTable[t[6]] || '')
          } else if (typeof t[6] === 'string') {
            texture = sanitizeTextureId(t[6])
          }
        }
        return {
          x: t[0],
          y: t[1],
          z: t[2],
          shape: CODE_TO_SHAPE[t[3]] || 'box',
          color: t[4],
          rot: t[5],
          texture,
        }
      })
    )
    if (blocks.length === 0) {
      return { ok: false, error: 'Share code contains no blocks' }
    }
    return {
      ok: true,
      customTextures: importedCustomTextures,
      build: {
        id: `import-${Date.now().toString(36)}`,
        name: String(parsed.n || 'Imported Craft').slice(0, 28),
        realm: parsed.r || suggestRealm(blocks),
        author: String(parsed.a || 'Builder').slice(0, 18),
        blocks,
        customTextures: importedCustomTextures,
      },
    }
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not decode share code' }
  }
}

export function createDefaultState() {
  const starter = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-buggy') || PRESET_BLUEPRINTS[0]
  const cottage = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-cottage')
  const castle = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-castle')
  return {
    currentBuild: {
      name: starter.name,
      realm: starter.realm,
      blocks: starter.blocks.map((b) => ({ ...b })),
    },
    savedBuilds: [],
    townBuildings: [
      cottage && {
        id: 'town-starter-cottage',
        name: cottage.name,
        x: -24,
        z: 14,
        rotY: Math.PI * 0.25,
        blocks: cottage.blocks.map((b) => ({ ...b })),
      },
      castle && {
        id: 'town-starter-castle',
        name: castle.name,
        x: 26,
        z: -16,
        rotY: -Math.PI * 0.2,
        blocks: castle.blocks.map((b) => ({ ...b })),
      },
    ].filter(Boolean),
    customTextures: getCachedCustomTextures(),
    recentTextureKeys: [],
    settings: {
      sound: true,
      author: 'Builder',
    },
    stats: {
      ringsCollected: 0,
      buildsCreated: 0,
      blocksBroken: 0,
    },
    voxelDiffs: {
      land: {},
      sea: {},
      air: {},
      space: {},
    },
  }
}

function sanitizeVoxelDiffs(raw) {
  const realms = ['land', 'sea', 'air', 'space']
  const out = { land: {}, sea: {}, air: {}, space: {} }
  if (!raw || typeof raw !== 'object') return out
  for (const r of realms) {
    const map = raw[r]
    if (!map || typeof map !== 'object') continue
    const clean = {}
    let count = 0
    for (const [k, v] of Object.entries(map)) {
      if (count >= 4000) break
      if (v === null || typeof v === 'string') {
        clean[k] = v
        count++
      }
    }
    out[r] = clean
  }
  return out
}

export function loadState() {
  const fallback = createDefaultState()
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return fallback
    const customTextures = sanitizeCustomTexturesMap(parsed.customTextures)
    const curBlocks = normalizeBlocks(parsed.currentBuild?.blocks)
    return {
      currentBuild: curBlocks.length > 0
        ? {
            name: String(parsed.currentBuild?.name || 'My Craft').slice(0, 28),
            realm: parsed.currentBuild?.realm || suggestRealm(curBlocks),
            blocks: curBlocks,
          }
        : fallback.currentBuild,
      savedBuilds: Array.isArray(parsed.savedBuilds)
        ? parsed.savedBuilds
            .map((sb) => ({
              id: String(sb.id || `my-${Date.now()}`),
              name: String(sb.name || 'My Craft').slice(0, 28),
              realm: sb.realm || suggestRealm(sb.blocks),
              author: String(sb.author || 'Builder').slice(0, 18),
              blocks: normalizeBlocks(sb.blocks),
              createdAt: Number(sb.createdAt) || Date.now(),
            }))
            .filter((sb) => sb.blocks.length > 0)
        : [],
      townBuildings: Array.isArray(parsed.townBuildings)
        ? parsed.townBuildings
            .map((tb) => ({
              id: String(tb.id || `town-${Date.now()}`),
              name: String(tb.name || 'Town Building').slice(0, 28),
              x: Number(tb.x) || 0,
              z: Number(tb.z) || 0,
              rotY: Number(tb.rotY) || 0,
              blocks: normalizeBlocks(tb.blocks),
            }))
            .filter((tb) => tb.blocks.length > 0)
        : fallback.townBuildings,
      customTextures,
      recentTextureKeys: Array.isArray(parsed.recentTextureKeys)
        ? parsed.recentTextureKeys.map(sanitizeTextureId).filter(Boolean).slice(0, 12)
        : [],
      settings: {
        sound: parsed.settings?.sound !== false,
        author: String(parsed.settings?.author || 'Builder').slice(0, 18),
      },
      stats: {
        ringsCollected: Number(parsed.stats?.ringsCollected) || 0,
        buildsCreated: Number(parsed.stats?.buildsCreated) || 0,
        blocksBroken: Number(parsed.stats?.blocksBroken) || 0,
      },
      voxelDiffs: sanitizeVoxelDiffs(parsed.voxelDiffs),
    }
  } catch {
    return fallback
  }
}

export function saveState(state) {
  if (state?.customTextures && typeof state.customTextures === 'object') {
    sanitizeCustomTexturesMap(state.customTextures)
  }
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore quota errors
  }
}
