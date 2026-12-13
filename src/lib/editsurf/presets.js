/**
 * EditSurf 3D — Premade Runners (6), Hoverboards (6) & Train Styles (4).
 * Aligned with the live EditSurf backend limits:
 * - Runner: 1..48 blocks, x,z ∈ [-3..3], y ∈ [0..6], shapes box/slab/wedge(ramp)/cylinder/cone/sphere.
 * - Board:  1..32 blocks, x ∈ [-3..3], y ∈ [0..2], z ∈ [-5..5].
 * Colors use EditBird crayon indices 1..14 (serialized as #rrggbb on the wire).
 */
import { normalizeBlock } from '../editcraft/shapes.js'
import { SURF_SHAPE_IDS, MAX_RUNNER_BLOCKS, MAX_BOARD_BLOCKS } from './constants.js'

export const RUNNER_GRID = { minX: -3, maxX: 3, minY: 0, maxY: 6, minZ: -3, maxZ: 3, unit: 0.25 }
export const BOARD_GRID = { minX: -3, maxX: 3, minY: 0, maxY: 2, minZ: -5, maxZ: 5, unit: 0.25 }

/**
 * Grid-space pivot points for the 7-block runner rig.
 * Torso spans x ∈ [-1.5, 1.5], y ∈ [1.5, 4.5]; legs y ∈ [0, 1.5]; head y ∈ [4.5, 5.5]+.
 * Mesh local position = (blockCoord - pivot) * unit, so limbs sit flush with zero gaps.
 */
export const RUNNER_PIVOTS = {
  body: { x: 0, y: 0, z: 0 },
  head: { x: 0, y: 4.5, z: 0 },
  armL: { x: -1.5, y: 4.5, z: 0 },
  armR: { x: 1.5, y: 4.5, z: 0 },
  legL: { x: -1, y: 1.5, z: 0 },
  legR: { x: 1, y: 1.5, z: 0 },
}

export const RIG_PARTS = [
  { id: 'auto', label: 'Auto Rig', emoji: '✨' },
  { id: 'body', label: 'Body', emoji: '🧥' },
  { id: 'head', label: 'Head', emoji: '🙂' },
  { id: 'armL', label: 'Left Arm', emoji: '💪' },
  { id: 'armR', label: 'Right Arm', emoji: '💪' },
  { id: 'legL', label: 'Left Leg', emoji: '🦵' },
  { id: 'legR', label: 'Right Leg', emoji: '🦵' },
]

export function inferRunnerPart(block) {
  if (block.part && block.part !== 'auto') return block.part
  if (block.y >= 5) return 'head'
  if (block.x <= -2 && block.y >= 1 && block.y <= 4) return 'armL'
  if (block.x >= 2 && block.y >= 1 && block.y <= 4) return 'armR'
  if (block.y <= 1 && block.x < 0) return 'legL'
  if (block.y <= 1 && block.x > 0) return 'legR'
  return 'body'
}

function rb(x, y, z, shape, color, opts = {}) {
  const base = normalizeBlock({ x, y, z, shape, color, rot: opts.rot || 0, texture: opts.texture || '' })
  return opts.part ? { ...base, part: opts.part } : base
}

function torso(out, color, texture = '') {
  for (let y = 2; y <= 4; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, y, 0, 'box', color, { part: 'body', texture: y === 3 ? texture : '' }))
    }
  }
}

function arms(out, color, handColor = color) {
  for (const sx of [-2, 2]) {
    const part = sx < 0 ? 'armL' : 'armR'
    out.push(rb(sx, 4, 0, 'box', color, { part }))
    out.push(rb(sx, 3, 0, 'box', color, { part }))
    out.push(rb(sx, 2, 0, 'box', handColor, { part }))
  }
}

function legs(out, legColor, shoeColor) {
  for (const sx of [-1, 1]) {
    const part = sx < 0 ? 'legL' : 'legR'
    out.push(rb(sx, 0, 0, 'box', shoeColor, { part }))
    out.push(rb(sx, 0, 1, 'slab', shoeColor, { part }))
    out.push(rb(sx, 1, 0, 'box', legColor, { part }))
  }
}

function headBase(out, skin, backZ = -1) {
  for (let x = -1; x <= 1; x++) {
    out.push(rb(x, 5, 0, 'box', skin, { part: 'head' }))
    out.push(rb(x, 5, backZ, 'box', skin, { part: 'head' }))
  }
}

function buildEditBirdSurfer() {
  const out = []
  legs(out, 2, 14)
  torso(out, 6)
  out.push(rb(0, 3, 1, 'slab', 4, { part: 'body' }))
  arms(out, 6, 4)
  headBase(out, 4)
  out.push(rb(0, 5, 1, 'box', 9, { part: 'head' }))
  out.push(rb(-1, 5, 1, 'slab', 5, { part: 'head' }), rb(1, 5, 1, 'slab', 5, { part: 'head' }))
  for (let x = -1; x <= 1; x++) out.push(rb(x, 6, 0, 'slab', 1, { part: 'head' }))
  out.push(rb(0, 6, 1, 'slab', 1, { part: 'head' }))
  out.push(rb(0, 6, -1, 'cone', 1, { part: 'head' }))
  return out
}

function buildPixelOwl() {
  const out = []
  legs(out, 12, 9)
  torso(out, 12, 'wool')
  out.push(rb(0, 3, 1, 'slab', 4, { part: 'body' }))
  out.push(rb(-1, 3, 1, 'slab', 14, { part: 'body' }), rb(1, 3, 1, 'slab', 14, { part: 'body' }))
  arms(out, 12)
  headBase(out, 12)
  out.push(rb(-1, 5, 1, 'box', 14, { part: 'head' }), rb(1, 5, 1, 'box', 14, { part: 'head' }))
  out.push(rb(0, 5, 1, 'cone', 9, { part: 'head' }))
  out.push(rb(-1, 6, 0, 'cone', 12, { part: 'head' }), rb(1, 6, 0, 'cone', 12, { part: 'head' }))
  return out
}

function buildRoboBot() {
  const out = []
  legs(out, 8, 5)
  torso(out, 8, 'metal_plate')
  out.push(rb(0, 3, 1, 'slab', 6, { part: 'body', texture: 'circuit' }))
  arms(out, 8, 14)
  headBase(out, 14)
  out.push(rb(-1, 5, 1, 'slab', 6, { part: 'head' }), rb(1, 5, 1, 'slab', 6, { part: 'head' }))
  out.push(rb(0, 6, 0, 'sphere', 1, { part: 'head' }))
  return out
}

function buildDinoKid() {
  const out = []
  legs(out, 3, 9)
  torso(out, 3)
  out.push(rb(0, 3, 1, 'slab', 13, { part: 'body' }))
  out.push(rb(0, 4, -1, 'cone', 4, { part: 'body' }), rb(0, 3, -1, 'cone', 4, { part: 'body' }))
  arms(out, 3, 4)
  headBase(out, 4)
  out.push(rb(-1, 5, 1, 'slab', 5, { part: 'head' }), rb(1, 5, 1, 'slab', 5, { part: 'head' }))
  out.push(rb(0, 6, 0, 'cone', 4, { part: 'head' }))
  out.push(rb(-1, 6, 0, 'cone', 3, { part: 'head' }), rb(1, 6, 0, 'cone', 3, { part: 'head' }))
  return out
}

function buildSpaceExplorer() {
  const out = []
  legs(out, 14, 8)
  torso(out, 14, 'space_hull')
  out.push(rb(0, 3, 1, 'slab', 2, { part: 'body' }))
  out.push(rb(-1, 3, -1, 'cylinder', 9, { part: 'body' }), rb(1, 3, -1, 'cylinder', 9, { part: 'body' }))
  arms(out, 14)
  headBase(out, 14)
  out.push(rb(-1, 5, 1, 'slab', 4, { part: 'head' }), rb(0, 5, 1, 'slab', 4, { part: 'head' }), rb(1, 5, 1, 'slab', 4, { part: 'head' }))
  out.push(rb(0, 6, 0, 'sphere', 6, { part: 'head' }))
  return out
}

function buildNinjaCat() {
  const out = []
  legs(out, 5, 10)
  torso(out, 5)
  out.push(rb(0, 3, 1, 'slab', 10, { part: 'body' }))
  out.push(rb(0, 2, -1, 'cylinder', 5, { part: 'body' }))
  arms(out, 5)
  headBase(out, 8)
  out.push(rb(0, 5, 1, 'slab', 1, { part: 'head' }))
  out.push(rb(-1, 5, 1, 'slab', 4, { part: 'head' }), rb(1, 5, 1, 'slab', 4, { part: 'head' }))
  out.push(rb(-1, 6, 0, 'cone', 5, { part: 'head' }), rb(1, 6, 0, 'cone', 5, { part: 'head' }))
  out.push(rb(0, 6, 0, 'slab', 11, { part: 'head' }))
  return out
}

function buildRainbowBoard() {
  const out = []
  const stripes = [1, 9, 4, 3, 6, 2, 10]
  for (let z = -3; z <= 3; z++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, 0, z, Math.abs(z) === 3 ? 'slab' : 'box', stripes[z + 3]))
    }
  }
  out.push(rb(0, 1, -3, 'wedge', 11))
  return out
}

function buildRocketBoard() {
  const out = []
  for (let z = -3; z <= 3; z++) {
    out.push(rb(0, 0, z, z === 3 ? 'cone' : 'box', 1))
    if (z > -3) {
      out.push(rb(-1, 0, z, 'box', 14), rb(1, 0, z, 'box', 14))
    }
  }
  out.push(rb(-1, 1, -2, 'slab', 1), rb(1, 1, -2, 'slab', 1))
  out.push(rb(0, 1, -1, 'cylinder', 9))
  return out
}

function buildEmeraldPlank() {
  const out = []
  for (let z = -3; z <= 3; z++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, 0, z, 'box', 3, { texture: 'emerald' }))
    }
  }
  out.push(rb(0, 1, 0, 'sphere', 3, { texture: 'emerald' }))
  out.push(rb(0, 1, -3, 'slab', 4))
  return out
}

function buildPixelDragon() {
  const out = []
  for (let z = -3; z <= 3; z++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, 0, z, 'box', x === 0 ? 13 : 3, x === 0 ? {} : { texture: 'leaves' }))
    }
  }
  out.push(rb(-1, 1, 2, 'cone', 4), rb(1, 1, 2, 'cone', 4))
  out.push(rb(-1, 1, -2, 'slab', 13), rb(1, 1, -2, 'slab', 13))
  out.push(rb(0, 1, 3, 'cone', 3))
  return out
}

function buildCandySurf() {
  const out = []
  for (let z = -3; z <= 3; z++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, 0, z, 'box', (x + z) % 2 === 0 ? 11 : 14, { texture: 'wool' }))
    }
  }
  out.push(rb(0, 1, 2, 'sphere', 11))
  out.push(rb(0, 1, -2, 'cylinder', 1))
  return out
}

function buildStarCruiser() {
  const out = []
  for (let z = -3; z <= 3; z++) {
    out.push(rb(0, 0, z, 'box', 10, { texture: 'space_hull' }))
    out.push(rb(-1, 0, z, 'slab', 14), rb(1, 0, z, 'slab', 14))
  }
  out.push(rb(0, 1, 1, 'sphere', 4, { texture: 'gold_block' }))
  out.push(rb(-1, 1, -2, 'slab', 6), rb(1, 1, -2, 'slab', 6))
  return out
}

export const PRESET_RUNNERS = [
  { id: 'runner-editbird', name: 'EditBird Surfer', emoji: '🐤', kind: 'runner', blocks: normalizeStudioBlocks(buildEditBirdSurfer(), RUNNER_GRID) },
  { id: 'runner-owl', name: 'Pixel Owl', emoji: '🦉', kind: 'runner', blocks: normalizeStudioBlocks(buildPixelOwl(), RUNNER_GRID) },
  { id: 'runner-robo', name: 'Robo-Bot', emoji: '🤖', kind: 'runner', blocks: normalizeStudioBlocks(buildRoboBot(), RUNNER_GRID) },
  { id: 'runner-dino', name: 'Dino Kid', emoji: '🦖', kind: 'runner', blocks: normalizeStudioBlocks(buildDinoKid(), RUNNER_GRID) },
  { id: 'runner-space', name: 'Space Explorer', emoji: '🧑‍🚀', kind: 'runner', blocks: normalizeStudioBlocks(buildSpaceExplorer(), RUNNER_GRID) },
  { id: 'runner-ninja', name: 'Ninja Cat', emoji: '🐱', kind: 'runner', blocks: normalizeStudioBlocks(buildNinjaCat(), RUNNER_GRID) },
]

export const PRESET_BOARDS = [
  { id: 'board-rainbow', name: 'Rainbow Board', emoji: '🌈', kind: 'board', blocks: normalizeStudioBlocks(buildRainbowBoard(), BOARD_GRID) },
  { id: 'board-rocket', name: 'Rocket Board', emoji: '🚀', kind: 'board', blocks: normalizeStudioBlocks(buildRocketBoard(), BOARD_GRID) },
  { id: 'board-emerald', name: 'Emerald Plank', emoji: '💚', kind: 'board', blocks: normalizeStudioBlocks(buildEmeraldPlank(), BOARD_GRID) },
  { id: 'board-dragon', name: 'Pixel Dragon', emoji: '🐉', kind: 'board', blocks: normalizeStudioBlocks(buildPixelDragon(), BOARD_GRID) },
  { id: 'board-candy', name: 'Candy Surf', emoji: '🍭', kind: 'board', blocks: normalizeStudioBlocks(buildCandySurf(), BOARD_GRID) },
  { id: 'board-star', name: 'Star Cruiser', emoji: '⭐', kind: 'board', blocks: normalizeStudioBlocks(buildStarCruiser(), BOARD_GRID) },
]

export const TRAIN_STYLES = [
  {
    id: 'metro',
    name: 'Metro Cruiser',
    emoji: '🚆',
    kind: 'train',
    primary: 2,
    accent: 4,
    texture: 'metal_plate',
    roofTexture: 'metal_plate',
    windowColor: 6,
  },
  {
    id: 'candy',
    name: 'Candy Loco',
    emoji: '🍭',
    kind: 'train',
    primary: 11,
    accent: 14,
    texture: 'wool',
    roofTexture: 'snow',
    windowColor: 6,
  },
  {
    id: 'dino',
    name: 'Dino Hauler',
    emoji: '🦕',
    kind: 'train',
    primary: 3,
    accent: 9,
    texture: 'cobble',
    roofTexture: 'metal_plate',
    windowColor: 6,
  },
  {
    id: 'astro',
    name: 'Astro Express',
    emoji: '🛸',
    kind: 'train',
    primary: 14,
    accent: 10,
    texture: 'space_hull',
    roofTexture: 'space_hull',
    windowColor: 6,
  },
]

export const TRAIN_STYLE_BY_ID = Object.fromEntries(TRAIN_STYLES.map((t) => [t.id, t]))

export function maxBlocksForGrid(grid) {
  return grid === BOARD_GRID ? MAX_BOARD_BLOCKS : MAX_RUNNER_BLOCKS
}

export function normalizeStudioBlocks(blocks, grid = RUNNER_GRID) {
  if (!Array.isArray(blocks)) return []
  const maxBlocks = maxBlocksForGrid(grid)
  const map = new Map()
  for (const raw of blocks) {
    if (!raw || typeof raw !== 'object') continue
    if (raw.x < grid.minX || raw.x > grid.maxX || raw.y < grid.minY || raw.y > grid.maxY || raw.z < grid.minZ || raw.z > grid.maxZ) continue
    const safeShape = SURF_SHAPE_IDS.has(raw.shape) ? raw.shape : 'box'
    const b = normalizeBlock({ ...raw, shape: safeShape })
    const part = typeof raw.part === 'string' && raw.part !== 'auto' ? raw.part : undefined
    const entry = { ...b }
    if (part) entry.part = part
    if (typeof raw.hexColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.hexColor)) {
      entry.hexColor = raw.hexColor.toLowerCase()
    }
    map.set(`${b.x},${b.y},${b.z}`, entry)
    if (map.size >= maxBlocks) break
  }
  return Array.from(map.values())
}

export function normalizeTrainConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const base = TRAIN_STYLE_BY_ID[src.styleId || src.id] || TRAIN_STYLES[0]
  const clampC = (v, fb) => Math.max(1, Math.min(14, Math.round(Number(v) || fb)))
  const out = {
    styleId: base.id,
    name: String(src.name || base.name).slice(0, 28),
    primary: clampC(src.primary, base.primary),
    accent: clampC(src.accent, base.accent),
    texture: typeof src.texture === 'string' ? src.texture : base.texture,
    roofTexture: typeof src.roofTexture === 'string' ? src.roofTexture : (src.stripeTexture ?? base.roofTexture),
  }
  if (typeof src.primaryHex === 'string') out.primaryHex = src.primaryHex
  if (typeof src.accentHex === 'string') out.accentHex = src.accentHex
  return out
}
