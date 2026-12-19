import {
  GRID_SIZE,
  BUILDING_DEFS,
  BUILDING_IDS,
  DEFENSE_TYPES,
  DEFAULT_ARMY,
  TROOP_IDS,
  SPELL_IDS,
  clampTheme,
  isBuildableCell,
  isDeploymentCell,
} from './constants.js'
import { normalizeCustomTexture, TEXTURE_PRESET_IDS, sanitizeTextureId } from '../editcraft/blockTextures.js'

export const SHARE_PREFIX = 'EDITCLASH1:'

export function hashString(str) {
  const s = String(str || '')
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function makeRng(seed = 1) {
  let a = (Number(seed) >>> 0) || 1
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1))
  next.pick = (arr) => arr[Math.floor(next() * arr.length)]
  return next
}

export function createOccupancyGrid() {
  return Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null))
}

export function footprintCells(type, gx, gz) {
  const def = BUILDING_DEFS[type]
  if (!def) return []
  const cells = []
  for (let dz = 0; dz < def.h; dz++) {
    for (let dx = 0; dx < def.w; dx++) {
      cells.push([gx + dx, gz + dz])
    }
  }
  return cells
}

export function createPlacer() {
  const grid = createOccupancyGrid()
  const buildings = []
  let seq = 0
  const canPlace = (type, gx, gz, ignoreId = null) => {
    const def = BUILDING_DEFS[type]
    if (!def) return false
    for (const [cx, cz] of footprintCells(type, gx, gz)) {
      if (!isBuildableCell(cx, cz)) return false
      const occ = grid[cz]?.[cx]
      if (occ && occ !== ignoreId) return false
    }
    return true
  }
  const place = (type, gx, gz) => {
    if (!canPlace(type, gx, gz)) return null
    seq += 1
    const b = { id: `b${seq}`, type, gx, gz }
    for (const [cx, cz] of footprintCells(type, gx, gz)) grid[cz][cx] = b.id
    buildings.push(b)
    return b
  }
  return { grid, buildings, canPlace, place }
}

export function validateBaseLayout(base) {
  const errors = []
  const list = Array.isArray(base?.buildings) ? base.buildings : []
  const grid = createOccupancyGrid()
  let townHalls = 0
  list.forEach((b, idx) => {
    if (!b || !BUILDING_IDS.has(b.type)) {
      errors.push({ code: 'unknown_type', index: idx, message: `Unknown building type at index ${idx}` })
      return
    }
    if (b.type === 'town_hall') townHalls += 1
    for (const [cx, cz] of footprintCells(b.type, b.gx, b.gz)) {
      if (cx < 0 || cz < 0 || cx >= GRID_SIZE || cz >= GRID_SIZE) {
        errors.push({ code: 'out_of_bounds', index: idx, message: `${b.type} out of bounds at ${cx},${cz}` })
        continue
      }
      if (isDeploymentCell(cx, cz)) {
        errors.push({ code: 'deployment_ring_blocked', index: idx, message: `${b.type} blocks outer ring at ${cx},${cz}` })
        continue
      }
      if (grid[cz][cx]) {
        errors.push({ code: 'overlap', index: idx, message: `${b.type} overlaps ${grid[cz][cx]} at ${cx},${cz}` })
      }
      grid[cz][cx] = b.id || `idx${idx}`
    }
  })
  if (townHalls !== 1) {
    errors.push({ code: 'town_hall_count', message: `Expected exactly 1 Town Hall, got ${townHalls}` })
  }
  return { valid: errors.length === 0, errors, grid }
}

export function normalizeBaseLayout(input, fallbackTheme = 'sunny') {
  const src = input && typeof input === 'object' ? input : {}
  const rawList = Array.isArray(src.buildings) ? src.buildings : []
  const placer = createPlacer()
  let townHallPlaced = false

  const sorted = [...rawList].sort((a, b) => {
    const aw = BUILDING_DEFS[a?.type]?.w || 1
    const bw = BUILDING_DEFS[b?.type]?.w || 1
    return bw - aw
  })

  for (const raw of sorted) {
    if (!raw || !BUILDING_IDS.has(raw.type)) continue
    const gx = Math.round(Number(raw.gx))
    const gz = Math.round(Number(raw.gz))
    if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue
    if (raw.type === 'town_hall') {
      if (townHallPlaced) continue
      const spot = placer.canPlace('town_hall', gx, gz)
        ? [gx, gz]
        : findFirstFit(placer, 'town_hall', 7, 7)
      if (spot && placer.place('town_hall', spot[0], spot[1])) townHallPlaced = true
      continue
    }
    if (placer.canPlace(raw.type, gx, gz)) {
      placer.place(raw.type, gx, gz)
    }
  }

  if (!townHallPlaced) {
    const spot = findFirstFit(placer, 'town_hall', 7, 7) || [7, 7]
    placer.place('town_hall', spot[0], spot[1])
  }

  return {
    id: String(src.id || 'custom-village').slice(0, 40),
    name: String(src.name || 'My Village').slice(0, 28),
    author: String(src.author || 'Builder').slice(0, 18),
    theme: clampTheme(src.theme || fallbackTheme),
    castleColor: Number.isInteger(src.castleColor) ? src.castleColor : 2,
    troopColor: Number.isInteger(src.troopColor) ? src.troopColor : 4,
    wallTexture: typeof src.wallTexture === 'string' ? sanitizeTextureId(src.wallTexture) : '',
    towerTexture: typeof src.towerTexture === 'string' ? sanitizeTextureId(src.towerTexture) : '',
    buildings: placer.buildings,
  }
}

function findFirstFit(placer, type, prefX = 7, prefZ = 7) {
  let best = null
  let bestD = Infinity
  for (let gz = 1; gz <= 14; gz++) {
    for (let gx = 1; gx <= 14; gx++) {
      if (!placer.canPlace(type, gx, gz)) continue
      const d = Math.abs(gx - prefX) + Math.abs(gz - prefZ)
      if (d < bestD) {
        bestD = d
        best = [gx, gz]
      }
    }
  }
  return best
}

function mirrorLayout(buildings, mode = 'both') {
  const out = []
  const seen = new Set()
  const push = (type, gx, gz) => {
    const key = `${type}:${gx}:${gz}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ type, gx, gz })
  }
  for (const b of buildings) {
    push(b.type, b.gx, b.gz)
    const def = BUILDING_DEFS[b.type]
    if (mode === 'both' || mode === 'x') {
      if (b.type === 'town_hall') push(b.type, 14 - (b.gx + 1), b.gz)
      else push(b.type, 15 - b.gx, b.gz)
    }
    if (mode === 'both' || mode === 'z') {
      if (b.type === 'town_hall') push(b.type, b.gx, 14 - (b.gz + 1))
      else push(b.type, b.gx, 15 - b.gz)
    }
    if (mode === 'both') {
      if (b.type === 'town_hall') push(b.type, 14 - (b.gx + 1), 14 - (b.gz + 1))
      else push(b.type, 15 - b.gx, 15 - b.gz)
    }
    void def
  }
  return out
}

function wallRingPoints(cx, cz, half, gaps = []) {
  const out = []
  for (let z = cz - half; z <= cz + half; z++) {
    for (let x = cx - half; x <= cx + half; x++) {
      const edge = x === cx - half || x === cx + half || z === cz - half || z === cz + half
      if (!edge) continue
      if (gaps.some(([gx, gz]) => gx === x && gz === z)) continue
      out.push([x, z])
    }
  }
  return out
}

function ringWalls(cx, cz, half, gaps = []) {
  return wallRingPoints(cx, cz, half, gaps).map(([gx, gz]) => ({ type: 'wall', gx, gz }))
}

export const AUTO_LAYOUTS = [
  {
    id: 'ring',
    name: 'Royal Ring',
    emoji: '⭕',
    desc: 'Double wall ring guarding the Town Hall & towers',
    build(theme = 'sunny') {
      const core = [
        { type: 'town_hall', gx: 7, gz: 7 },
        { type: 'cannon', gx: 5, gz: 5 },
        { type: 'cannon', gx: 9, gz: 9 },
        { type: 'archer_tower', gx: 9, gz: 5 },
        { type: 'wizard_tower', gx: 5, gz: 9 },
        { type: 'gold_mine', gx: 4, gz: 7 },
        { type: 'star_vault', gx: 10, gz: 7 },
        ...ringWalls(7, 7, 4, [[7, 3], [11, 7]]),
        ...ringWalls(7, 7, 6, [[2, 7], [7, 13], [13, 8]]),
        { type: 'spring_pad', gx: 7, gz: 4 },
        { type: 'confetti_bomb', gx: 8, gz: 4 },
        { type: 'tree', gx: 2, gz: 2 },
        { type: 'tree', gx: 13, gz: 2 },
        { type: 'flag', gx: 6, gz: 6 },
      ]
      return normalizeBaseLayout({ id: 'auto-ring', name: 'Royal Ring', theme, buildings: core })
    },
  },
  {
    id: 'diamond',
    name: 'Diamond Bastion',
    emoji: '💎',
    desc: 'Four corner defenses around a central keep',
    build(theme = 'sunny') {
      const core = [
        { type: 'town_hall', gx: 7, gz: 7 },
        { type: 'cannon', gx: 7, gz: 4 },
        { type: 'cannon', gx: 7, gz: 10 },
        { type: 'archer_tower', gx: 4, gz: 7 },
        { type: 'archer_tower', gx: 10, gz: 7 },
        { type: 'air_rocket', gx: 6, gz: 6 },
        { type: 'air_rocket', gx: 8, gz: 8 },
        { type: 'gold_mine', gx: 3, gz: 3 },
        { type: 'star_vault', gx: 11, gz: 11 },
      ]
      for (let i = 0; i <= 4; i++) {
        core.push({ type: 'wall', gx: 5 + i, gz: 3 + i })
        core.push({ type: 'wall', gx: 10 - i, gz: 3 + i })
        core.push({ type: 'wall', gx: 5 + i, gz: 12 - i })
        core.push({ type: 'wall', gx: 10 - i, gz: 12 - i })
      }
      core.push({ type: 'spring_pad', gx: 7, gz: 6 }, { type: 'confetti_bomb', gx: 7, gz: 9 })
      core.push({ type: 'tree', gx: 2, gz: 12 }, { type: 'flag', gx: 12, gz: 2 })
      return normalizeBaseLayout({ id: 'auto-diamond', name: 'Diamond Bastion', theme, buildings: core })
    },
  },
  {
    id: 'maze',
    name: 'Honeycomb Maze',
    emoji: '🌀',
    desc: 'Offset wall lanes that split raiders apart',
    build(theme = 'sunny') {
      const core = [
        { type: 'town_hall', gx: 6, gz: 6 },
        { type: 'cannon', gx: 4, gz: 9 },
        { type: 'archer_tower', gx: 10, gz: 5 },
        { type: 'wizard_tower', gx: 9, gz: 9 },
        { type: 'air_rocket', gx: 5, gz: 10 },
        { type: 'gold_mine', gx: 3, gz: 4 },
        { type: 'gold_mine', gx: 11, gz: 10 },
        { type: 'star_vault', gx: 10, gz: 7 },
      ]
      for (let x = 3; x <= 12; x++) {
        if (x !== 6 && x !== 9) core.push({ type: 'wall', gx: x, gz: 4 })
        if (x !== 5 && x !== 10) core.push({ type: 'wall', gx: x, gz: 8 })
        if (x !== 7 && x !== 11) core.push({ type: 'wall', gx: x, gz: 12 })
      }
      for (let z = 5; z <= 11; z++) {
        if (z !== 6) core.push({ type: 'wall', gx: 3, gz: z })
        if (z !== 9) core.push({ type: 'wall', gx: 12, gz: z })
      }
      core.push({ type: 'spring_pad', gx: 7, gz: 8 }, { type: 'confetti_bomb', gx: 8, gz: 8 })
      core.push({ type: 'tree', gx: 2, gz: 2 }, { type: 'tree', gx: 13, gz: 13 })
      return normalizeBaseLayout({ id: 'auto-maze', name: 'Honeycomb Maze', theme, buildings: core })
    },
  },
]

function buildCampaign(id, name, theme, armyBonus, builder) {
  const placer = createPlacer()
  builder(placer)
  const base = normalizeBaseLayout({
    id,
    name,
    author: 'EditClash',
    theme,
    buildings: placer.buildings,
  })
  const army = { ...DEFAULT_ARMY }
  for (const [k, v] of Object.entries(armyBonus || {})) {
    army[k] = Math.max(0, (army[k] || 0) + Number(v || 0))
  }
  return {
    ...base,
    campaignIndex: 0,
    army,
  }
}

const rawCampaign = [
  buildCampaign('meadow-outpost', 'Meadow Outpost', 'sunny', { brawler: 2 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('cannon', 6, 5)
    p.place('archer_tower', 9, 9)
    p.place('gold_mine', 4, 8)
    p.place('gold_mine', 10, 6)
    p.place('star_vault', 8, 5)
    for (const [x, z] of [[6, 6], [7, 6], [8, 6], [9, 6], [6, 7], [6, 8], [6, 9], [7, 9], [8, 9], [9, 9]]) {
      if ((x === 8 && z === 6) || (x === 6 && z === 8)) continue
      p.place('wall', x, z)
    }
    p.place('tree', 3, 3)
    p.place('tree', 12, 11)
    p.place('flag', 7, 5)
  }),
  buildCampaign('candy-crossroads', 'Candy Crossroads', 'candy', { archer: 2 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('cannon', 5, 7)
    p.place('cannon', 9, 7)
    p.place('archer_tower', 7, 5)
    p.place('gold_mine', 4, 4)
    p.place('star_vault', 10, 10)
    p.place('gold_mine', 10, 4)
    for (let i = 3; i <= 11; i++) {
      if (i === 7) continue
      p.place('wall', i, 3)
      p.place('wall', i, 11)
      p.place('wall', 3, i)
      p.place('wall', 11, i)
    }
    p.place('spring_pad', 7, 6)
    p.place('tree', 2, 12)
    p.place('flag', 12, 2)
  }),
  buildCampaign('dino-den', 'Dino Den', 'dino', { wallbreaker: 2 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('cannon', 5, 5)
    p.place('cannon', 9, 9)
    p.place('archer_tower', 9, 5)
    p.place('archer_tower', 5, 9)
    p.place('wizard_tower', 7, 5)
    p.place('gold_mine', 3, 7)
    p.place('gold_mine', 11, 7)
    p.place('star_vault', 7, 10)
    for (const [x, z] of wallRingPoints(7, 7, 3)) {
      if ((x === 7 && z === 4) || (x === 4 && z === 7) || (x === 10 && z === 7)) continue
      p.place('wall', x, z)
    }
    p.place('spring_pad', 7, 6)
    p.place('confetti_bomb', 8, 6)
    p.place('tree', 2, 2)
    p.place('tree', 13, 12)
  }),
  buildCampaign('rocket-ridge', 'Rocket Ridge', 'sunny', { dragon: 1, healer: 1 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('cannon', 6, 8)
    p.place('archer_tower', 5, 6)
    p.place('archer_tower', 10, 8)
    p.place('air_rocket', 5, 9)
    p.place('air_rocket', 9, 6)
    p.place('wizard_tower', 8, 6)
    p.place('gold_mine', 3, 5)
    p.place('star_vault', 11, 9)
    for (const [x, z] of wallRingPoints(7, 7, 4, [[7, 3], [11, 7], [5, 11]])) {
      p.place('wall', x, z)
    }
    p.place('spring_pad', 7, 6)
    p.place('confetti_bomb', 6, 6)
    p.place('flag', 7, 10)
  }),
  buildCampaign('crystal-ring', 'Crystal Ring', 'candy', { giant: 1, brawler: 2 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('wizard_tower', 6, 6)
    p.place('wizard_tower', 8, 8)
    p.place('archer_tower', 8, 6)
    p.place('archer_tower', 6, 8)
    p.place('air_rocket', 7, 6)
    p.place('cannon', 7, 8)
    p.place('gold_mine', 3, 3)
    p.place('gold_mine', 11, 3)
    p.place('gold_mine', 3, 11)
    p.place('star_vault', 11, 11)
    for (const [x, z] of wallRingPoints(7, 7, 3, [[7, 4]])) p.place('wall', x, z)
    for (const [x, z] of wallRingPoints(7, 7, 5, [[2, 7], [12, 7], [7, 2]])) p.place('wall', x, z)
    p.place('spring_pad', 7, 5)
    p.place('confetti_bomb', 6, 5)
    p.place('confetti_bomb', 8, 5)
    p.place('tree', 2, 2)
    p.place('tree', 13, 13)
  }),
  buildCampaign('ember-fort', 'Ember Fort', 'dino', { dragon: 1, zap: 1 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('cannon', 5, 6)
    p.place('cannon', 9, 8)
    p.place('archer_tower', 6, 9)
    p.place('archer_tower', 8, 5)
    p.place('wizard_tower', 5, 8)
    p.place('wizard_tower', 9, 6)
    p.place('air_rocket', 6, 5)
    p.place('air_rocket', 8, 9)
    p.place('gold_mine', 3, 4)
    p.place('gold_mine', 11, 10)
    p.place('star_vault', 4, 7)
    for (let x = 3; x <= 11; x++) {
      if (x !== 5 && x !== 9) p.place('wall', x, 4)
      if (x !== 6 && x !== 10) p.place('wall', x, 10)
    }
    for (let z = 4; z <= 10; z++) {
      if (z !== 6 && z !== 8) p.place('wall', 3, z)
      if (z !== 5 && z !== 9) p.place('wall', 11, z)
    }
    for (const [x, z] of [[6, 6], [8, 6], [6, 8], [8, 8], [7, 6], [7, 8]]) p.place('wall', x, z)
    p.place('spring_pad', 7, 7 - 1)
    p.place('confetti_bomb', 7, 8 - 1)
    p.place('tree', 2, 12)
  }),
  buildCampaign('lunar-bastion', 'Lunar Bastion', 'space', { heal: 1, wallbreaker: 1 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('cannon', 5, 5)
    p.place('cannon', 9, 9)
    p.place('archer_tower', 9, 5)
    p.place('archer_tower', 5, 9)
    p.place('archer_tower', 7, 5)
    p.place('wizard_tower', 6, 7)
    p.place('wizard_tower', 8, 7)
    p.place('air_rocket', 5, 7)
    p.place('air_rocket', 9, 7)
    p.place('gold_mine', 2, 2)
    p.place('star_vault', 12, 12)
    for (const [x, z] of wallRingPoints(7, 7, 4, [[7, 3], [3, 7], [11, 7]])) p.place('wall', x, z)
    for (const [x, z] of wallRingPoints(7, 7, 2)) {
      if (x === 7 && z === 5) continue
      p.place('wall', x, z)
    }
    p.place('spring_pad', 7, 6)
    p.place('spring_pad', 6, 8)
    p.place('confetti_bomb', 8, 6)
    p.place('flag', 6, 6)
  }),
  buildCampaign('star-citadel', 'Star Citadel', 'space', { dragon: 2, giant: 1, heal: 1, zap: 1 }, (p) => {
    p.place('town_hall', 7, 7)
    p.place('cannon', 5, 5)
    p.place('cannon', 9, 9)
    p.place('archer_tower', 9, 5)
    p.place('archer_tower', 5, 9)
    p.place('archer_tower', 7, 10)
    p.place('wizard_tower', 6, 8)
    p.place('wizard_tower', 8, 6)
    p.place('air_rocket', 6, 6)
    p.place('air_rocket', 8, 8)
    p.place('gold_mine', 2, 3)
    p.place('gold_mine', 12, 3)
    p.place('star_vault', 3, 11)
    p.place('star_vault', 11, 11)
    for (const [x, z] of wallRingPoints(7, 7, 3, [[7, 4]])) p.place('wall', x, z)
    for (const [x, z] of wallRingPoints(7, 7, 5, [[2, 8], [12, 8], [8, 2]])) p.place('wall', x, z)
    p.place('spring_pad', 7, 6)
    p.place('spring_pad', 7, 5)
    p.place('confetti_bomb', 6, 5)
    p.place('confetti_bomb', 8, 7)
    p.place('tree', 2, 2)
    p.place('flag', 12, 12)
  }),
]

export const CAMPAIGN_BASES = rawCampaign.map((b, i) => ({
  ...b,
  campaignIndex: i + 1,
  starReward: 2 + Math.floor(i / 2),
}))

export function getCampaignBase(idOrIndex) {
  if (typeof idOrIndex === 'number') {
    return CAMPAIGN_BASES.find((b) => b.campaignIndex === idOrIndex) || CAMPAIGN_BASES[0]
  }
  return CAMPAIGN_BASES.find((b) => b.id === idOrIndex) || CAMPAIGN_BASES[0]
}

export function createStarterVillage(theme = 'sunny', ownerName = 'Builder') {
  return normalizeBaseLayout({
    ...AUTO_LAYOUTS[0].build(theme),
    id: 'my-village',
    name: `${ownerName}'s Village`.slice(0, 28),
    author: ownerName,
    theme,
    castleColor: 1,
    troopColor: 4,
  })
}

const AI_NAME_A = ['Sunny', 'Candy', 'Dino', 'Cosmic', 'Royal', 'Turbo', 'Mossy', 'Crystal', 'Golden', 'Bouncy']
const AI_NAME_B = ['Citadel', 'Burrow', 'Keep', 'Outpost', 'Fortress', 'Sanctuary', 'Stronghold', 'Garden', 'Bastion', 'Nook']

export function generateLocalVillage({ prompt = '', theme = 'auto', seed = null } = {}) {
  const cleanPrompt = String(prompt || 'cozy kingdom').trim().slice(0, 160) || 'cozy kingdom'
  const lower = cleanPrompt.toLowerCase()
  const baseSeed = seed == null ? hashString(`${lower}|${theme}`) : Number(seed) >>> 0
  const rng = makeRng(baseSeed)
  let resolvedTheme = theme
  if (!resolvedTheme || resolvedTheme === 'auto') {
    if (/candy|pink|sweet|cupcake|sugar/.test(lower)) resolvedTheme = 'candy'
    else if (/dino|jungle|moss|prehistoric|rex/.test(lower)) resolvedTheme = 'dino'
    else if (/space|star|galaxy|neon|cosmic|lunar|rocket/.test(lower)) resolvedTheme = 'space'
    else resolvedTheme = rng.pick(['sunny', 'sunny', 'candy', 'dino', 'space'])
  }
  resolvedTheme = clampTheme(resolvedTheme)

  const styleRoll = rng.next ? rng.next() : rng()
  const style = /maze|lane|honeycomb/.test(lower)
    ? 'maze'
    : /diamond|cross/.test(lower)
      ? 'diamond'
      : /ring|circle|round|turtle|compact/.test(lower)
        ? 'ring'
        : ['ring', 'diamond', 'maze'][Math.floor(styleRoll * 3)]

  const template = AUTO_LAYOUTS.find((t) => t.id === style) || AUTO_LAYOUTS[0]
  const village = template.build(resolvedTheme)
  const placer = createPlacer()
  for (const b of village.buildings) placer.place(b.type, b.gx, b.gz)

  const extras = /air|dragon|sky/.test(lower)
    ? ['air_rocket', 'archer_tower', 'wizard_tower']
    : /wall|tank|ground/.test(lower)
      ? ['cannon', 'spring_pad', 'wall']
      : ['gold_mine', 'archer_tower', 'confetti_bomb', 'tree']

  const extraCount = 3 + rng.int(0, 3)
  for (let i = 0; i < extraCount * 4 && extras.length > 0; i++) {
    const type = rng.pick(extras)
    const gx = rng.int(2, 12)
    const gz = rng.int(2, 12)
    if (placer.canPlace(type, gx, gz)) placer.place(type, gx, gz)
  }

  const name = `${rng.pick(AI_NAME_A)} ${rng.pick(AI_NAME_B)}`
  return normalizeBaseLayout({
    id: `ai-${baseSeed.toString(36)}`,
    name,
    author: 'DeepSeek Architect',
    theme: resolvedTheme,
    castleColor: rng.pick([1, 2, 3, 4, 7, 9, 10, 11]),
    troopColor: rng.pick([1, 2, 3, 4, 6, 9, 10, 11, 13]),
    wallTexture: /brick|stone|mossy/.test(lower) ? 'stone_brick' : '',
    buildings: placer.buildings,
  })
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

const SHARE_TYPES = Object.keys(BUILDING_DEFS)
const THEME_CODES = ['sunny', 'candy', 'dino', 'space']

export function encodeClashShareCode(input, customTextures = null) {
  const base = normalizeBaseLayout(input)
  const sourceCustom = customTextures || input?.customTextures || null
  const texTable = []
  const texToIdx = new Map()
  const embeddedCustom = {}

  const collectTex = (t) => {
    const clean = sanitizeTextureId(t)
    if (!clean) return -1
    if (!texToIdx.has(clean)) {
      texToIdx.set(clean, texTable.length)
      texTable.push(clean)
    }
    if (!TEXTURE_PRESET_IDS.has(clean) && !embeddedCustom[clean] && sourceCustom?.[clean]) {
      const norm = normalizeCustomTexture({ key: clean, ...sourceCustom[clean] })
      if (norm) {
        embeddedCustom[clean] = { i: norm.id, n: norm.name, c: norm.palette, w: norm.rows }
      }
    }
    return texToIdx.get(clean)
  }

  const wt = collectTex(base.wallTexture)
  const tt = collectTex(base.towerTexture)
  const payload = {
    v: 1,
    n: base.name,
    t: Math.max(0, THEME_CODES.indexOf(base.theme)),
    a: base.author,
    cc: base.castleColor,
    tc: base.troopColor,
    b: base.buildings.map((b) => [SHARE_TYPES.indexOf(b.type), b.gx, b.gz]),
  }
  if (wt >= 0) payload.wt = wt
  if (tt >= 0) payload.tt = tt
  if (texTable.length > 0) payload.tp = texTable
  if (Object.keys(embeddedCustom).length > 0) payload.ct = embeddedCustom
  return SHARE_PREFIX + toBase64Url(JSON.stringify(payload))
}

export function decodeClashShareCode(code, customTexturesTarget = null) {
  try {
    const raw = String(code || '').trim()
    if (!raw.startsWith(SHARE_PREFIX)) {
      return { ok: false, error: `Share code must start with ${SHARE_PREFIX}` }
    }
    const parsed = JSON.parse(fromBase64Url(raw.slice(SHARE_PREFIX.length)))
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || !Array.isArray(parsed.b)) {
      return { ok: false, error: 'Invalid EditClash share code data' }
    }
    const importedCustomTextures = {}
    if (parsed.ct && typeof parsed.ct === 'object') {
      for (const [k, rawDef] of Object.entries(parsed.ct)) {
        const norm = normalizeCustomTexture({
          key: k,
          id: rawDef.i || k,
          name: rawDef.n || 'Imported Texture',
          palette: rawDef.c || rawDef.palette,
          rows: rawDef.w || rawDef.rows,
        })
        if (norm) {
          importedCustomTextures[norm.key] = norm
          if (customTexturesTarget && typeof customTexturesTarget === 'object') {
            customTexturesTarget[norm.key] = norm
          }
        }
      }
    }
    const texTable = Array.isArray(parsed.tp) ? parsed.tp : []
    const buildings = []
    for (const row of parsed.b) {
      if (!Array.isArray(row) || row.length < 3) continue
      const type = SHARE_TYPES[row[0]]
      if (!type) continue
      buildings.push({ type, gx: row[1], gz: row[2] })
    }
    const base = normalizeBaseLayout({
      id: `import-${hashString(raw).toString(36)}`,
      name: String(parsed.n || 'Imported Village').slice(0, 28),
      author: String(parsed.a || 'Friend').slice(0, 18),
      theme: THEME_CODES[parsed.t] || 'sunny',
      castleColor: parsed.cc,
      troopColor: parsed.tc,
      wallTexture: typeof parsed.wt === 'number' ? texTable[parsed.wt] || '' : '',
      towerTexture: typeof parsed.tt === 'number' ? texTable[parsed.tt] || '' : '',
      buildings,
    })
    const check = validateBaseLayout(base)
    if (!check.valid) return { ok: false, error: check.errors[0]?.message || 'Invalid village layout' }
    return { ok: true, base, customTextures: importedCustomTextures }
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not decode EditClash share code' }
  }
}

export function sanitizeArmy(raw) {
  const out = {}
  for (const id of [...TROOP_IDS, ...SPELL_IDS]) {
    out[id] = Math.max(0, Math.min(30, Math.floor(Number(raw?.[id]) || 0)))
  }
  return out
}

export function isDefenseType(type) {
  return DEFENSE_TYPES.has(type)
}
