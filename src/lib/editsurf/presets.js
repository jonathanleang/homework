/**
 * EditSurf 3D — Premade Runners (6), Hoverboards (6) & Train Styles (4).
 * Blocks reuse EditCraft's primitive shapes + EditBird crayon palette + 16x16 textures.
 *
 * Runner grid: x ∈ [-3..3], y ∈ [0..8], z ∈ [-2..2] (1 unit ≈ 0.21 world units).
 * Board grid:  x ∈ [-3..3], y ∈ [0..2], z ∈ [-4..4] (1 unit ≈ 0.24 world units).
 * Optional `part`: 'body' | 'head' | 'armL' | 'armR' | 'legL' | 'legR' ('auto' = infer by zone).
 */
import { normalizeBlock } from '../editcraft/shapes.js'

export const RUNNER_GRID = { minX: -3, maxX: 3, minY: 0, maxY: 8, minZ: -2, maxZ: 2, unit: 0.205 }
export const BOARD_GRID = { minX: -3, maxX: 3, minY: 0, maxY: 2, minZ: -4, maxZ: 4, unit: 0.24 }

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
  if (block.y >= 6) return 'head'
  if (block.y <= 2 && Math.abs(block.x) <= 1) return block.x < 0 ? 'legL' : 'legR'
  if (block.x <= -2 && block.y >= 2 && block.y <= 5) return 'armL'
  if (block.x >= 2 && block.y >= 2 && block.y <= 5) return 'armR'
  if (block.y <= 1 && block.x < 0) return 'legL'
  if (block.y <= 1 && block.x > 0) return 'legR'
  return 'body'
}

function rb(x, y, z, shape, color, opts = {}) {
  const base = normalizeBlock({ x, y, z, shape, color, rot: opts.rot || 0, texture: opts.texture || '' })
  return opts.part ? { ...base, part: opts.part } : base
}

function buildEditBirdSurfer() {
  const out = []
  // Sneakers & legs
  out.push(rb(-1, 0, 0, 'box', 14, { part: 'legL' }), rb(1, 0, 0, 'box', 14, { part: 'legR' }))
  out.push(rb(-1, 0, 1, 'slab', 1, { part: 'legL' }), rb(1, 0, 1, 'slab', 1, { part: 'legR' }))
  out.push(rb(-1, 1, 0, 'box', 2, { part: 'legL' }), rb(1, 1, 0, 'box', 2, { part: 'legR' }))
  out.push(rb(-1, 2, 0, 'box', 2, { part: 'legL' }), rb(1, 2, 0, 'box', 2, { part: 'legR' }))
  // Cyan hoodie torso
  for (let y = 3; y <= 5; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, y, 0, 'box', 6, { part: 'body' }))
      if (y === 4 && x === 0) out.push(rb(0, y, 1, 'slab', 4, { part: 'body' }))
    }
  }
  out.push(rb(-1, 5, 1, 'slab', 14, { part: 'body' }), rb(1, 5, 1, 'slab', 14, { part: 'body' }))
  // Arms
  for (let y = 3; y <= 5; y++) {
    out.push(rb(-2, y, 0, 'box', y === 3 ? 4 : 6, { part: 'armL' }))
    out.push(rb(2, y, 0, 'box', y === 3 ? 4 : 6, { part: 'armR' }))
  }
  // Chick head + red cap + beak
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      out.push(rb(x, 6, z, 'box', 4, { part: 'head' }))
      out.push(rb(x, 7, z, 'box', 4, { part: 'head' }))
      if (x === 0 && z === -1) out.push(rb(x, 8, z, 'cone', 1, { part: 'head' }))
      else out.push(rb(x, 8, z, 'slab', 1, { part: 'head' }))
    }
  }
  out.push(rb(0, 6, 1, 'box', 9, { part: 'head' }))
  out.push(rb(-1, 7, 1, 'slab', 5, { part: 'head' }), rb(1, 7, 1, 'slab', 5, { part: 'head' }))
  return out
}

function buildPixelOwl() {
  const out = []
  out.push(rb(-1, 0, 0, 'slab', 9, { part: 'legL' }), rb(1, 0, 0, 'slab', 9, { part: 'legR' }))
  out.push(rb(-1, 1, 0, 'box', 12, { part: 'legL' }), rb(1, 1, 0, 'box', 12, { part: 'legR' }))
  out.push(rb(-1, 2, 0, 'box', 12, { part: 'legL' }), rb(1, 2, 0, 'box', 12, { part: 'legR' }))
  for (let y = 3; y <= 5; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, y, 0, 'box', 12, { part: 'body', texture: y === 4 ? 'wool' : '' }))
    }
    out.push(rb(0, y, 1, 'slab', 4, { part: 'body' }))
  }
  out.push(rb(-1, 4, 1, 'slab', 14, { part: 'body' }), rb(1, 4, 1, 'slab', 14, { part: 'body' }))
  for (let y = 3; y <= 5; y++) {
    out.push(rb(-2, y, 0, 'wing', 12, { part: 'armL' }))
    out.push(rb(2, y, 0, 'wing', 12, { part: 'armR' }))
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      out.push(rb(x, 6, z, 'box', 12, { part: 'head' }))
      out.push(rb(x, 7, z, 'box', 12, { part: 'head' }))
    }
  }
  // Big white owl eyes + beak + ear tufts
  out.push(rb(-1, 7, 1, 'box', 14, { part: 'head' }), rb(1, 7, 1, 'box', 14, { part: 'head' }))
  out.push(rb(0, 6, 1, 'cone', 9, { part: 'head' }))
  out.push(rb(-1, 8, 0, 'cone', 12, { part: 'head' }), rb(1, 8, 0, 'cone', 12, { part: 'head' }))
  return out
}

function buildRoboBot() {
  const out = []
  out.push(rb(-1, 0, 0, 'box', 8, { part: 'legL', texture: 'metal_plate' }), rb(1, 0, 0, 'box', 8, { part: 'legR', texture: 'metal_plate' }))
  out.push(rb(-1, 1, 0, 'cylinder', 8, { part: 'legL' }), rb(1, 1, 0, 'cylinder', 8, { part: 'legR' }))
  out.push(rb(-1, 2, 0, 'box', 14, { part: 'legL', texture: 'metal_plate' }), rb(1, 2, 0, 'box', 14, { part: 'legR', texture: 'metal_plate' }))
  for (let y = 3; y <= 5; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, y, 0, 'box', 8, { part: 'body', texture: 'metal_plate' }))
    }
  }
  out.push(rb(0, 4, 1, 'slab', 6, { part: 'body', texture: 'circuit' }))
  out.push(rb(-1, 5, 1, 'slab', 1, { part: 'body' }), rb(1, 5, 1, 'slab', 13, { part: 'body' }))
  for (let y = 3; y <= 5; y++) {
    out.push(rb(-2, y, 0, y === 4 ? 'cylinder' : 'box', 8, { part: 'armL' }))
    out.push(rb(2, y, 0, y === 4 ? 'cylinder' : 'box', 8, { part: 'armR' }))
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      out.push(rb(x, 6, z, 'box', 14, { part: 'head', texture: 'metal_plate' }))
      out.push(rb(x, 7, z, 'box', 8, { part: 'head' }))
    }
  }
  out.push(rb(-1, 7, 1, 'slab', 6, { part: 'head' }), rb(1, 7, 1, 'slab', 6, { part: 'head' }))
  out.push(rb(0, 8, 0, 'sphere', 1, { part: 'head' }))
  return out
}

function buildDinoKid() {
  const out = []
  out.push(rb(-1, 0, 0, 'box', 9, { part: 'legL' }), rb(1, 0, 0, 'box', 9, { part: 'legR' }))
  out.push(rb(-1, 1, 0, 'box', 3, { part: 'legL' }), rb(1, 1, 0, 'box', 3, { part: 'legR' }))
  out.push(rb(-1, 2, 0, 'box', 3, { part: 'legL' }), rb(1, 2, 0, 'box', 3, { part: 'legR' }))
  for (let y = 3; y <= 5; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, y, 0, 'box', 3, { part: 'body' }))
    }
    out.push(rb(0, y, 1, 'slab', 13, { part: 'body' }))
  }
  // Dino back spikes & tail
  out.push(rb(0, 4, -1, 'cone', 4, { part: 'body' }), rb(0, 5, -1, 'cone', 4, { part: 'body' }))
  out.push(rb(0, 3, -2, 'cone', 3, { part: 'body', rot: 2 }))
  for (let y = 3; y <= 5; y++) {
    out.push(rb(-2, y, 0, 'box', y === 3 ? 4 : 3, { part: 'armL' }))
    out.push(rb(2, y, 0, 'box', y === 3 ? 4 : 3, { part: 'armR' }))
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      out.push(rb(x, 6, z, 'box', 4, { part: 'head' }))
      out.push(rb(x, 7, z, 'box', 3, { part: 'head' }))
    }
  }
  out.push(rb(-1, 7, 1, 'slab', 5, { part: 'head' }), rb(1, 7, 1, 'slab', 5, { part: 'head' }))
  out.push(rb(0, 8, 0, 'cone', 4, { part: 'head' }))
  out.push(rb(-1, 8, -1, 'cone', 4, { part: 'head' }), rb(1, 8, -1, 'cone', 4, { part: 'head' }))
  return out
}

function buildSpaceExplorer() {
  const out = []
  out.push(rb(-1, 0, 0, 'box', 8, { part: 'legL' }), rb(1, 0, 0, 'box', 8, { part: 'legR' }))
  out.push(rb(-1, 1, 0, 'box', 14, { part: 'legL' }), rb(1, 1, 0, 'box', 14, { part: 'legR' }))
  out.push(rb(-1, 2, 0, 'box', 14, { part: 'legL', texture: 'space_hull' }), rb(1, 2, 0, 'box', 14, { part: 'legR', texture: 'space_hull' }))
  for (let y = 3; y <= 5; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, y, 0, 'box', 14, { part: 'body', texture: 'space_hull' }))
    }
  }
  out.push(rb(0, 4, 1, 'slab', 2, { part: 'body' }))
  out.push(rb(-1, 4, -1, 'cylinder', 9, { part: 'body' }), rb(1, 4, -1, 'cylinder', 9, { part: 'body' }))
  for (let y = 3; y <= 5; y++) {
    out.push(rb(-2, y, 0, 'box', 14, { part: 'armL' }))
    out.push(rb(2, y, 0, 'box', 14, { part: 'armR' }))
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      out.push(rb(x, 6, z, 'box', 14, { part: 'head', texture: 'space_hull' }))
      out.push(rb(x, 7, z, 'box', 14, { part: 'head', texture: 'space_hull' }))
    }
  }
  out.push(rb(0, 6, 1, 'glass', 4, { part: 'head' }), rb(-1, 7, 1, 'glass', 4, { part: 'head' }), rb(1, 7, 1, 'glass', 4, { part: 'head' }))
  out.push(rb(0, 8, 0, 'sphere', 6, { part: 'head' }))
  return out
}

function buildNinjaCat() {
  const out = []
  out.push(rb(-1, 0, 0, 'box', 10, { part: 'legL' }), rb(1, 0, 0, 'box', 10, { part: 'legR' }))
  out.push(rb(-1, 1, 0, 'box', 5, { part: 'legL' }), rb(1, 1, 0, 'box', 5, { part: 'legR' }))
  out.push(rb(-1, 2, 0, 'box', 5, { part: 'legL' }), rb(1, 2, 0, 'box', 5, { part: 'legR' }))
  for (let y = 3; y <= 5; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, y, 0, 'box', 5, { part: 'body' }))
    }
  }
  out.push(rb(0, 4, 1, 'slab', 10, { part: 'body' }))
  out.push(rb(0, 3, -1, 'cylinder', 5, { part: 'body' }))
  for (let y = 3; y <= 5; y++) {
    out.push(rb(-2, y, 0, 'box', 5, { part: 'armL' }))
    out.push(rb(2, y, 0, 'box', 5, { part: 'armR' }))
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      out.push(rb(x, 6, z, 'box', 8, { part: 'head' }))
      out.push(rb(x, 7, z, 'box', 5, { part: 'head' }))
    }
  }
  out.push(rb(0, 7, 1, 'slab', 1, { part: 'head' }))
  out.push(rb(-1, 7, 1, 'slab', 4, { part: 'head' }), rb(1, 7, 1, 'slab', 4, { part: 'head' }))
  out.push(rb(-1, 8, 0, 'cone', 5, { part: 'head' }), rb(1, 8, 0, 'cone', 5, { part: 'head' }))
  out.push(rb(0, 8, 0, 'slab', 11, { part: 'head' }))
  return out
}

function buildRainbowBoard() {
  const out = []
  const stripes = [1, 9, 4, 3, 6, 2, 10]
  for (let z = -4; z <= 4; z++) {
    for (let x = -1; x <= 1; x++) {
      const col = stripes[(z + 4) % stripes.length]
      out.push(rb(x, 0, z, Math.abs(z) === 4 ? 'slab' : 'box', col))
    }
    out.push(rb(-2, 0, z, 'slab', 14), rb(2, 0, z, 'slab', 14))
  }
  out.push(rb(0, 1, -4, 'wedge', 11))
  return out
}

function buildRocketBoard() {
  const out = []
  for (let z = -4; z <= 4; z++) {
    out.push(rb(0, 0, z, z === 4 ? 'cone' : 'box', 1))
    if (z > -4) {
      out.push(rb(-1, 0, z, 'box', 14), rb(1, 0, z, 'box', 14))
    }
  }
  out.push(rb(-2, 1, -3, 'wing', 1), rb(2, 1, -3, 'wing', 1))
  out.push(rb(-1, 0, -4, 'thruster', 9), rb(1, 0, -4, 'thruster', 9))
  return out
}

function buildEmeraldPlank() {
  const out = []
  for (let z = -4; z <= 4; z++) {
    for (let x = -2; x <= 2; x++) {
      if (Math.abs(z) === 4 && Math.abs(x) === 2) continue
      out.push(rb(x, 0, z, 'box', 3, { texture: Math.abs(x) === 2 ? 'emerald' : 'oak_plank' }))
    }
  }
  out.push(rb(0, 1, 0, 'sphere', 3, { texture: 'emerald' }))
  return out
}

function buildPixelDragon() {
  const out = []
  for (let z = -4; z <= 4; z++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, 0, z, 'box', 3, { texture: 'leaves' }))
    }
    out.push(rb(-2, 0, z, 'slab', 4), rb(2, 0, z, 'slab', 4))
  }
  out.push(rb(-1, 1, 3, 'cone', 4), rb(1, 1, 3, 'cone', 4))
  out.push(rb(-2, 1, -1, 'wing', 13), rb(2, 1, -1, 'wing', 13))
  out.push(rb(0, 1, -4, 'thruster', 1))
  return out
}

function buildCandySurf() {
  const out = []
  for (let z = -4; z <= 4; z++) {
    for (let x = -1; x <= 1; x++) {
      out.push(rb(x, 0, z, 'box', (x + z) % 2 === 0 ? 11 : 14, { texture: 'wool' }))
    }
    out.push(rb(-2, 0, z, 'slab', 4), rb(2, 0, z, 'slab', 4))
  }
  out.push(rb(0, 1, 3, 'sphere', 11))
  return out
}

function buildStarCruiser() {
  const out = []
  for (let z = -4; z <= 4; z++) {
    out.push(rb(0, 0, z, 'box', 10, { texture: 'space_hull' }))
    out.push(rb(-1, 0, z, 'slab', 14), rb(1, 0, z, 'slab', 14))
    if (z % 2 === 0) {
      out.push(rb(-2, 0, z, 'wing', 6), rb(2, 0, z, 'wing', 6))
    }
  }
  out.push(rb(0, 1, 1, 'sphere', 4, { texture: 'gold_block' }))
  out.push(rb(0, 1, -4, 'thruster', 6))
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
    roofTexture: 'carbon',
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
    roofTexture: 'leaves',
    windowColor: 4,
  },
  {
    id: 'astro',
    name: 'Astro Express',
    emoji: '🛸',
    kind: 'train',
    primary: 14,
    accent: 10,
    texture: 'space_hull',
    roofTexture: 'circuit',
    windowColor: 6,
  },
]

export const TRAIN_STYLE_BY_ID = Object.fromEntries(TRAIN_STYLES.map((t) => [t.id, t]))

export function normalizeStudioBlocks(blocks, grid = RUNNER_GRID) {
  if (!Array.isArray(blocks)) return []
  const map = new Map()
  for (const raw of blocks) {
    if (!raw || typeof raw !== 'object') continue
    if (raw.x < grid.minX || raw.x > grid.maxX || raw.y < grid.minY || raw.y > grid.maxY || raw.z < grid.minZ || raw.z > grid.maxZ) continue
    const b = normalizeBlock(raw)
    const part = typeof raw.part === 'string' && raw.part !== 'auto' ? raw.part : undefined
    map.set(`${b.x},${b.y},${b.z}`, part ? { ...b, part } : b)
  }
  return Array.from(map.values())
}

export function normalizeTrainConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const base = TRAIN_STYLE_BY_ID[src.styleId || src.id] || TRAIN_STYLES[0]
  const clampC = (v, fb) => Math.max(1, Math.min(14, Math.round(Number(v) || fb)))
  return {
    styleId: base.id,
    name: String(src.name || base.name).slice(0, 28),
    primary: clampC(src.primary, base.primary),
    accent: clampC(src.accent, base.accent),
    texture: typeof src.texture === 'string' ? src.texture : base.texture,
    roofTexture: typeof src.roofTexture === 'string' ? src.roofTexture : base.roofTexture,
  }
}
