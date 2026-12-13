/**
 * EditSurf 3D — Lossless `EDITSURF1:` Share Codes.
 * Encodes runners, hoverboards, train configs, 3-lane courses, or full packs
 * (plus embedded custom/community AI 16×16 textures) into compact base64url.
 * Pure JS — works in both browser and Node verification.
 */
import { SHAPE_LIST, normalizeBlock } from '../editcraft/shapes.js'
import { TEXTURE_PRESET_IDS, normalizeCustomTexture, sanitizeTextureId } from '../editcraft/blockTextures.js'
import { cacheCustomTexture } from '../editcraft/storage.js'
import { SEGMENT_TYPE_IDS, POWERUP_IDS, clampTheme } from './constants.js'
import { normalizeCourse } from './course.js'
import { normalizeStudioBlocks, normalizeTrainConfig, RUNNER_GRID, BOARD_GRID } from './presets.js'

export const SURF_SHARE_PREFIX = 'EDITSURF1:'
export const SURF_KINDS = new Set(['pack', 'runner', 'board', 'train', 'course'])

const SHAPE_TO_CODE = Object.fromEntries(SHAPE_LIST.map((s, i) => [s.id, i]))
const CODE_TO_SHAPE = SHAPE_LIST.map((s) => s.id)
const PARTS = ['auto', 'body', 'head', 'armL', 'armR', 'legL', 'legR']
const SEG_CODES = ['empty', 'coins', 'low_barrier', 'high_barrier', 'train', 'ramp', 'moving_train']
const POWER_CODES = ['none', 'jetpack', 'magnet', 'sneakers', 'multiplier', 'board']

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

function packBlocks(blocks, texToIdx, collectTex) {
  return blocks.map((blk) => {
    const tuple = [
      blk.x,
      blk.y,
      blk.z,
      SHAPE_TO_CODE[blk.shape] ?? 0,
      blk.color,
      blk.rot || 0,
    ]
    if (blk.texture) {
      collectTex(blk.texture)
      tuple.push(texToIdx.get(blk.texture))
      if (blk.part) tuple.push(PARTS.indexOf(blk.part) >= 0 ? PARTS.indexOf(blk.part) : 0)
    } else if (blk.part) {
      tuple.push(-1, PARTS.indexOf(blk.part) >= 0 ? PARTS.indexOf(blk.part) : 0)
    }
    return tuple
  })
}

function unpackBlocks(list, texTable) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const t of list) {
    if (!Array.isArray(t) || t.length < 5) continue
    let texture = ''
    if (typeof t[6] === 'number' && t[6] >= 0) texture = sanitizeTextureId(texTable[t[6]] || '')
    else if (typeof t[6] === 'string') texture = sanitizeTextureId(t[6])
    const blk = normalizeBlock({
      x: t[0],
      y: t[1],
      z: t[2],
      shape: CODE_TO_SHAPE[t[3]] || 'box',
      color: t[4],
      rot: t[5] || 0,
      texture,
    })
    const partIdx = t[7]
    if (Number.isInteger(partIdx) && partIdx > 0 && partIdx < PARTS.length) {
      blk.part = PARTS[partIdx]
    }
    out.push(blk)
  }
  return out
}

export function normalizeSurfPack(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const kind = SURF_KINDS.has(src.kind) ? src.kind : 'pack'
  const pack = {
    kind,
    name: String(src.name || 'EditSurf Pack').slice(0, 28),
    theme: clampTheme(src.theme),
    author: String(src.author || src.authorName || 'Surfer').slice(0, 18),
  }
  if (kind === 'pack' || kind === 'runner') {
    pack.runner = normalizeStudioBlocks(src.runner || src.runnerBlocks || [], RUNNER_GRID)
  }
  if (kind === 'pack' || kind === 'board') {
    pack.board = normalizeStudioBlocks(src.board || src.boardBlocks || [], BOARD_GRID)
  }
  if (kind === 'pack' || kind === 'train') {
    pack.train = normalizeTrainConfig(src.train || {})
  }
  if (kind === 'pack' || kind === 'course') {
    pack.course = normalizeCourse(src.course || {})
  }
  if (src.customTextures && typeof src.customTextures === 'object') {
    pack.customTextures = src.customTextures
  }
  return pack
}

export function encodeSurfShareCode(input, customTextures = null) {
  const pack = normalizeSurfPack(input)
  const sourceCustom = customTextures || input?.customTextures || null
  const texTable = []
  const texToIdx = new Map()
  const embeddedCustom = {}

  const collectTex = (t) => {
    const clean = sanitizeTextureId(t)
    if (!clean) return
    if (!texToIdx.has(clean)) {
      texToIdx.set(clean, texTable.length)
      texTable.push(clean)
    }
    if (!TEXTURE_PRESET_IDS.has(clean) && !embeddedCustom[clean]) {
      const def = sourceCustom?.[clean] || null
      if (def && def.palette && def.rows) {
        const norm = normalizeCustomTexture({ key: clean, ...def })
        if (norm) {
          embeddedCustom[clean] = {
            i: norm.id,
            n: norm.name,
            p: norm.prompt,
            a: norm.author,
            c: norm.palette,
            w: norm.rows,
          }
        }
      }
    }
  }

  const payload = {
    v: 1,
    k: pack.kind,
    n: pack.name,
    t: pack.theme,
    a: pack.author,
  }

  if (pack.runner) payload.r = packBlocks(pack.runner, texToIdx, collectTex)
  if (pack.board) payload.b = packBlocks(pack.board, texToIdx, collectTex)
  if (pack.train) {
    payload.tr = [pack.train.styleId, pack.train.primary, pack.train.accent]
    if (pack.train.texture) collectTex(pack.train.texture)
    if (pack.train.roofTexture) collectTex(pack.train.roofTexture)
    if (pack.train.texture) payload.tr[3] = texToIdx.get(pack.train.texture)
    if (pack.train.roofTexture) payload.tr[4] = texToIdx.get(pack.train.roofTexture)
  }
  if (pack.course) {
    payload.c = pack.course.segments.map((s) => [
      s.lanes.map((l) => Math.max(0, SEG_CODES.indexOf(l))),
      Math.max(0, POWER_CODES.indexOf(s.powerup)),
      s.powerupLane,
    ])
  }
  if (texTable.length > 0) payload.tp = texTable
  if (Object.keys(embeddedCustom).length > 0) payload.ct = embeddedCustom

  return SURF_SHARE_PREFIX + toBase64Url(JSON.stringify(payload))
}

export function decodeSurfShareCode(code, customTexturesTarget = null) {
  try {
    const raw = String(code || '').trim()
    if (!raw.startsWith(SURF_SHARE_PREFIX)) {
      return { ok: false, error: `Share code must start with ${SURF_SHARE_PREFIX}` }
    }
    const parsed = JSON.parse(fromBase64Url(raw.slice(SURF_SHARE_PREFIX.length)))
    if (!parsed || typeof parsed !== 'object' || !SURF_KINDS.has(parsed.k)) {
      return { ok: false, error: 'Invalid EditSurf share code data' }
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
            author: rawDef.a || parsed.a || 'Surfer',
            palette: rawDef.c || rawDef.palette,
            rows: rawDef.w || rawDef.rows,
          },
          customTexturesTarget
        )
        if (norm) importedCustomTextures[norm.key] = norm
      }
    }

    const texTable = Array.isArray(parsed.tp) ? parsed.tp : []
    const kind = parsed.k
    const pack = {
      kind,
      name: String(parsed.n || 'Imported Pack').slice(0, 28),
      theme: clampTheme(parsed.t),
      author: String(parsed.a || 'Surfer').slice(0, 18),
      customTextures: importedCustomTextures,
    }

    if (kind === 'pack' || kind === 'runner') {
      pack.runner = normalizeStudioBlocks(unpackBlocks(parsed.r, texTable), RUNNER_GRID)
      if (pack.runner.length === 0) return { ok: false, error: 'Share code has no runner blocks' }
    }
    if (kind === 'pack' || kind === 'board') {
      pack.board = normalizeStudioBlocks(unpackBlocks(parsed.b, texTable), BOARD_GRID)
      if (pack.board.length === 0) return { ok: false, error: 'Share code has no hoverboard blocks' }
    }
    if (kind === 'pack' || kind === 'train') {
      const tr = Array.isArray(parsed.tr) ? parsed.tr : []
      pack.train = normalizeTrainConfig({
        styleId: tr[0],
        primary: tr[1],
        accent: tr[2],
        texture: typeof tr[3] === 'number' ? texTable[tr[3]] : '',
        roofTexture: typeof tr[4] === 'number' ? texTable[tr[4]] : '',
      })
    }
    if (kind === 'pack' || kind === 'course') {
      if (!Array.isArray(parsed.c) || parsed.c.length === 0) {
        return { ok: false, error: 'Share code has no course segments' }
      }
      pack.course = normalizeCourse({
        name: pack.name,
        theme: pack.theme,
        author: pack.author,
        segments: parsed.c.map((row) => ({
          lanes: (row?.[0] || []).map((idx) => SEG_CODES[idx] || 'empty'),
          powerup: POWER_CODES[row?.[1]] || 'none',
          powerupLane: row?.[2] ?? 1,
        })),
      })
    }

    return { ok: true, pack, customTextures: importedCustomTextures }
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not decode EditSurf share code' }
  }
}

export { SEGMENT_TYPE_IDS, POWERUP_IDS }
