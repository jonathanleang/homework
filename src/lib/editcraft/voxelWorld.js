/**
 * EditCraft 3D — Pure Voxel World Engine (Zero Three.js / DOM dependencies)
 *
 * Deterministic Minecraft-style cubic voxel worlds for Land, Sea, Air, and Space
 * with shell/top-exposed rendering, lazy subsurface layer materialization
 * (grass -> dirt -> stone -> gold -> bedrock), live column height cache,
 * and compact diff export/import for localStorage persistence.
 */

export const VOXEL_SIZE = 2

export const VOXEL_TYPES = [
  'grass',
  'dirt',
  'stone',
  'road',
  'sand',
  'wood',
  'leaves',
  'water',
  'brick',
  'cloud',
  'asteroid',
  'crystal',
  'gold',
  'bedrock',
  'glass',
]

export const VOXEL_TYPE_SET = new Set(VOXEL_TYPES)

export const PLACEABLE_VOXEL_TYPES = [
  { id: 'grass', label: 'Grass', swatch: '#4ade80' },
  { id: 'dirt', label: 'Dirt', swatch: '#92400e' },
  { id: 'stone', label: 'Stone', swatch: '#94a3b8' },
  { id: 'wood', label: 'Wood', swatch: '#a16207' },
  { id: 'leaves', label: 'Leaves', swatch: '#16a34a' },
  { id: 'sand', label: 'Sand', swatch: '#fde047' },
  { id: 'brick', label: 'Brick', swatch: '#dc2626' },
  { id: 'gold', label: 'Gold', swatch: '#facc15' },
  { id: 'glass', label: 'Glass', swatch: '#67e8f9' },
]

export const WORLD_MIN_G = -32
export const WORLD_MAX_G = 32
export const WORLD_MIN_Y = 0
export const WORLD_MAX_Y = 28

const NEIGHBOR_DIRS = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]

const TRANSPARENT_TYPES = new Set(['water', 'glass', 'leaves', 'cloud'])

export function voxelKey(gx, gy, gz) {
  return `${gx},${gy},${gz}`
}

export function parseVoxelKey(key) {
  const parts = String(key).split(',')
  if (parts.length !== 3) return null
  const gx = Number(parts[0])
  const gy = Number(parts[1])
  const gz = Number(parts[2])
  if (!Number.isInteger(gx) || !Number.isInteger(gy) || !Number.isInteger(gz)) return null
  return [gx, gy, gz]
}

export function colKey(gx, gz) {
  return `${gx},${gz}`
}

export function worldToGrid(worldCoord) {
  return Math.round(worldCoord / VOXEL_SIZE)
}

export function gridToWorld(gridCoord) {
  return gridCoord * VOXEL_SIZE
}

// ============================================================================
// Deterministic Hash & Smooth Value Noise (pure math, reproducible everywhere)
// ============================================================================
function hash2(x, z, seed = 1337) {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function hash3(x, y, z, seed = 7919) {
  let n =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(z, 2147483647) +
    Math.imul(seed, 1597334677)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function smoothstep(t) {
  return t * t * (3 - 2 * t)
}

function valueNoise2(x, z, seed = 1337) {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = smoothstep(x - ix)
  const fz = smoothstep(z - iz)
  const a = hash2(ix, iz, seed)
  const b = hash2(ix + 1, iz, seed)
  const c = hash2(ix, iz + 1, seed)
  const d = hash2(ix + 1, iz + 1, seed)
  const ab = a + (b - a) * fx
  const cd = c + (d - c) * fx
  return ab + (cd - ab) * fz
}

// ============================================================================
// Land Realm Column & Subsurface Model
// ============================================================================
function getLandColumnSpec(gx, gz) {
  if (gx < -28 || gx > 28 || gz < -28 || gz > 28) return null
  const dist = Math.hypot(gx, gz)

  // Surrounding voxel ocean rim
  if (dist > 24.2 || Math.abs(gx) > 24 || Math.abs(gz) > 24) {
    return { surfaceGy: 0, topType: 'water', isWater: true }
  }

  // East cove pond carved neatly inside the island
  const pondDist = Math.hypot(gx - 19, gz - 8)
  if (pondDist < 3.4) {
    return { surfaceGy: 0, topType: 'water', isWater: true }
  }

  // Flat central plaza (y = 1) with crisp stone center & grassy apron
  if (dist <= 6.2) {
    const isStonePad = Math.abs(gx) <= 4 && Math.abs(gz) <= 4
    return { surfaceGy: 1, topType: isStonePad ? 'stone' : 'grass', isWater: false }
  }

  // Straight starter driveway along +Z from plaza out to the road loop
  if (Math.abs(gx) <= 2 && gz >= 5 && gz <= 18) {
    return { surfaceGy: 1, topType: Math.abs(gx) <= 1 ? 'road' : 'grass', isWater: false }
  }

  // Circular blocky paved road loop (radius ~16..18.5 grid cells -> 32..37 world units)
  const onRoad = dist >= 15.2 && dist <= 18.2
  if (onRoad) {
    // 4 stepped voxel jump ramps placed around the loop
    const ramps = [
      { cx: 0, cz: 17, axis: 'x' },
      { cx: 17, cz: 0, axis: 'z' },
      { cx: 0, cz: -17, axis: 'x' },
      { cx: -17, cz: 0, axis: 'z' },
    ]
    for (const r of ramps) {
      const dx = gx - r.cx
      const dz = gz - r.cz
      if (Math.abs(dx) <= 2 && Math.abs(dz) <= 2) {
        const along = Math.abs(r.axis === 'x' ? dx : dz)
        const rampGy = along === 0 ? 3 : along === 1 ? 2 : 1
        return {
          surfaceGy: rampGy,
          topType: rampGy >= 2 ? 'brick' : 'road',
          isWater: false,
        }
      }
    }
    return { surfaceGy: 1, topType: 'road', isWater: false }
  }

  // Sandy shoreline beach
  if (dist > 21.8) {
    return { surfaceGy: 1, topType: 'sand', isWater: false }
  }

  // Terraced Minecraft voxel hills & meadows
  const n1 = valueNoise2(gx * 0.14, gz * 0.14, 101)
  const n2 = valueNoise2(gx * 0.28 + 11, gz * 0.28 - 7, 307)
  const hillNoise = n1 * 0.72 + n2 * 0.28

  // Keep inner ring gentler and outer hills taller for dramatic silhouettes
  const outerBoost = dist > 18.2 ? 2.4 : 1.0
  const nearRoadFade = Math.min(1, Math.abs(dist - 16.7) / 2.6)
  const nearPlazaFade = Math.min(1, Math.max(0, (dist - 6.2) / 3.5))
  const rawHeight = 1.6 + hillNoise * 4.2 * outerBoost * nearRoadFade * nearPlazaFade
  const surfaceGy = Math.max(2, Math.min(7, Math.round(rawHeight)))

  return { surfaceGy, topType: 'grass', isWater: false }
}

function getLandNaturalVoxel(gx, gy, gz) {
  const spec = getLandColumnSpec(gx, gz)
  if (!spec) return null
  if (spec.isWater) {
    return gy === 0 ? 'water' : null
  }
  if (gy < 0 || gy > spec.surfaceGy) return null
  if (gy === 0) return 'bedrock'
  if (gy === spec.surfaceGy) return spec.topType
  if (gy === spec.surfaceGy - 1) {
    return spec.topType === 'sand' ? 'sand' : 'dirt'
  }
  // Subsurface stone with deterministic gold ore seams!
  if (hash3(gx, gy, gz, 991) < 0.15) return 'gold'
  return 'stone'
}

// ============================================================================
// Sea Realm Column & Island Model
// ============================================================================
const SEA_ISLANDS = [
  { cx: -11, cz: 18, r: 6.2, h: 3, lighthouse: true },
  { cx: 15, cz: 15, r: 6.0, h: 3, lighthouse: false },
  { cx: 16, cz: -13, r: 6.8, h: 4, lighthouse: false },
  { cx: -16, cz: -14, r: 5.8, h: 3, lighthouse: false },
  { cx: 0, cz: -19, r: 4.4, h: 2, lighthouse: false, treasure: true },
]

function getSeaColumnSpec(gx, gz) {
  if (gx < -26 || gx > 26 || gz < -26 || gz > 26) return null
  for (const isl of SEA_ISLANDS) {
    const d = Math.hypot(gx - isl.cx, gz - isl.cz)
    if (d <= isl.r) {
      const t = 1 - d / isl.r
      if (d > isl.r - 1.9) {
        return { surfaceGy: 1, topType: 'sand', isWater: false, island: isl }
      }
      const gy = Math.max(2, Math.min(isl.h, Math.round(1.5 + t * isl.h)))
      return { surfaceGy: gy, topType: 'grass', isWater: false, island: isl }
    }
  }
  return { surfaceGy: 0, topType: 'water', isWater: true }
}

function getSeaNaturalVoxel(gx, gy, gz) {
  const spec = getSeaColumnSpec(gx, gz)
  if (!spec) return null
  if (spec.isWater) {
    return gy === 0 ? 'water' : null
  }
  if (gy < 0 || gy > spec.surfaceGy) return null
  if (gy === 0) return 'bedrock'
  if (gy === spec.surfaceGy) return spec.topType
  if (gy === spec.surfaceGy - 1) return spec.topType === 'sand' ? 'sand' : 'dirt'
  if (hash3(gx, gy, gz, 521) < 0.16) return 'gold'
  return 'stone'
}

// ============================================================================
// Air Realm Floating Sky Islands & Cloud Model
// ============================================================================
const AIR_ISLANDS = [
  { cx: -13, cy: 9, cz: 12, r: 5.4, depth: 4 },
  { cx: 14, cy: 11, cz: 15, r: 5.8, depth: 5 },
  { cx: 16, cy: 13, cz: -11, r: 5.5, depth: 4 },
  { cx: -15, cy: 10, cz: -13, r: 5.2, depth: 4 },
  { cx: 0, cy: 5, cz: -16, r: 5.0, depth: 4 },
  { cx: 2, cy: 6, cz: 22, r: 4.8, depth: 4 },
  { cx: -22, cy: 14, cz: 2, r: 4.5, depth: 3 },
  { cx: 22, cy: 8, cz: 3, r: 4.6, depth: 4 },
]

function getAirIslandNaturalVoxel(gx, gy, gz) {
  for (const isl of AIR_ISLANDS) {
    const d = Math.hypot(gx - isl.cx, gz - isl.cz)
    if (d > isl.r) continue
    const taper = Math.max(0, 1 - d / isl.r)
    const minGy = Math.round(isl.cy - 1 - taper * isl.depth)
    const topGy = isl.cy + (d < isl.r * 0.45 ? 1 : 0)
    if (gy < minGy || gy > topGy) continue
    if (gy === topGy) return 'grass'
    if (gy === topGy - 1) return 'dirt'
    if (gy === minGy && d < 1.5) return 'crystal'
    if (hash3(gx, gy, gz, 881) < 0.14) return 'gold'
    return 'stone'
  }
  return null
}

// ============================================================================
// Space Realm Asteroids, Moon & Ringed Planet Model
// ============================================================================
const SPACE_ASTEROIDS = [
  { cx: -11, cy: 11, cz: 10, r: 2.7 },
  { cx: 12, cy: 13, cz: 9, r: 2.9 },
  { cx: -16, cy: 8, cz: 16, r: 2.5 },
  { cx: 5, cy: 7, cz: 14, r: 2.4 },
  { cx: -9, cy: 16, cz: -11, r: 2.8 },
  { cx: 14, cy: 10, cz: -12, r: 3.0 },
  { cx: -19, cy: 13, cz: -3, r: 2.6 },
  { cx: 20, cy: 15, cz: -2, r: 2.5 },
  { cx: 2, cy: 18, cz: -17, r: 2.7 },
  { cx: -6, cy: 5, cz: -18, r: 2.4 },
  { cx: 9, cy: 19, cz: 15, r: 2.3 },
  { cx: -14, cy: 18, cz: 13, r: 2.6 },
]

const SPACE_MOON = { cx: -15, cy: 14, cz: 24, r: 4.2 }
const SPACE_PLANET = { cx: 14, cy: 12, cz: 25, r: 4.5 }

function getSpaceNaturalVoxel(gx, gy, gz) {
  // Blocky voxel moon
  const dm = Math.hypot(gx - SPACE_MOON.cx, gy - SPACE_MOON.cy, gz - SPACE_MOON.cz)
  if (dm <= SPACE_MOON.r) {
    if (dm < 1.8 && hash3(gx, gy, gz, 313) < 0.35) return 'gold'
    return hash3(gx, gy, gz, 419) < 0.35 ? 'asteroid' : 'stone'
  }

  // Blocky ringed planet body
  const dp = Math.hypot(gx - SPACE_PLANET.cx, gy - SPACE_PLANET.cy, gz - SPACE_PLANET.cz)
  if (dp <= SPACE_PLANET.r) {
    if (dp < 2.2) return 'gold'
    const band = Math.abs(gy - SPACE_PLANET.cy) % 2
    return band === 0 ? 'sand' : 'gold'
  }

  // Tilted blocky voxel ring around the planet
  const rx = gx - SPACE_PLANET.cx
  const ry = gy - SPACE_PLANET.cy
  const rz = gz - SPACE_PLANET.cz
  // Ring plane tilted slightly along X
  const ringPlaneErr = Math.abs(ry - Math.round(rx * 0.32))
  const ringDist = Math.hypot(rx, rz)
  if (ringPlaneErr === 0 && ringDist >= 6.1 && ringDist <= 8.6) {
    return (Math.abs(rx + rz) % 3 === 0) ? 'crystal' : 'brick'
  }

  // Chunky asteroids with glowing crystal & gold veins
  for (let i = 0; i < SPACE_ASTEROIDS.length; i++) {
    const a = SPACE_ASTEROIDS[i]
    const dx = gx - a.cx
    const dy = gy - a.cy
    const dz = gz - a.cz
    const d = Math.hypot(dx, dy, dz)
    const jitter = (hash3(gx, gy, gz, 701 + i) - 0.5) * 0.85
    if (d + jitter <= a.r) {
      const h = hash3(gx, gy, gz, 907 + i)
      if (h < 0.14) return 'crystal'
      if (h < 0.25) return 'gold'
      return 'asteroid'
    }
  }

  return null
}

// ============================================================================
// Pure Voxel World Object Helpers
// ============================================================================
function getNaturalBaseVoxel(realm, gx, gy, gz) {
  if (realm === 'land' || realm === 'building') {
    return getLandNaturalVoxel(gx, gy, gz)
  }
  if (realm === 'sea') {
    return getSeaNaturalVoxel(gx, gy, gz)
  }
  if (realm === 'air') {
    return getAirIslandNaturalVoxel(gx, gy, gz)
  }
  if (realm === 'space') {
    return getSpaceNaturalVoxel(gx, gy, gz)
  }
  return null
}

function isExposedInBase(realm, gx, gy, gz) {
  const self = getNaturalBaseVoxel(realm, gx, gy, gz)
  if (!self) return false
  for (const [dx, dy, dz] of NEIGHBOR_DIRS) {
    const nb = getNaturalBaseVoxel(realm, gx + dx, gy + dy, gz + dz)
    if (!nb || TRANSPARENT_TYPES.has(nb)) {
      return true
    }
  }
  return false
}

function setVoxelRaw(world, gx, gy, gz, type, isOverhang = false) {
  const key = voxelKey(gx, gy, gz)
  const voxel = { gx, gy, gz, type, overhang: isOverhang }
  world.voxels.set(key, voxel)

  const ck = colKey(gx, gz)
  let colSet = world.columns.get(ck)
  if (!colSet) {
    colSet = new Set()
    world.columns.set(ck, colSet)
  }
  colSet.add(key)
}

function removeVoxelRaw(world, gx, gy, gz) {
  const key = voxelKey(gx, gy, gz)
  const existing = world.voxels.get(key)
  if (!existing) return null
  world.voxels.delete(key)

  const ck = colKey(gx, gz)
  const colSet = world.columns.get(ck)
  if (colSet) {
    colSet.delete(key)
    if (colSet.size === 0) world.columns.delete(ck)
  }
  return existing
}

function recomputeColumnTop(world, gx, gz) {
  const ck = colKey(gx, gz)
  if (world.realm === 'space') {
    world.columnTops.delete(ck)
    return -999
  }
  const colSet = world.columns.get(ck)
  if (!colSet || colSet.size === 0) {
    world.columnTops.delete(ck)
    return 0
  }

  let bestGy = -Infinity
  let hasWater = false
  for (const key of colSet) {
    const v = world.voxels.get(key)
    if (!v) continue
    if (v.type === 'water') {
      hasWater = true
      continue
    }
    if (v.type === 'cloud') continue
    if (v.overhang) continue
    if (v.gy > bestGy) bestGy = v.gy
  }

  if (bestGy === -Infinity) {
    world.columnTops.delete(ck)
    return hasWater ? 0 : 0
  }
  const topY = (bestGy + 0.5) * VOXEL_SIZE
  world.columnTops.set(ck, topY)
  return topY
}

function addClassicTree(world, gx, baseGy, gz, tall = false) {
  const trunkH = tall ? 4 : 3
  for (let dy = 1; dy <= trunkH; dy++) {
    setVoxelRaw(world, gx, baseGy + dy, gz, 'wood', false)
  }
  // Classic blocky 3x3x2 Minecraft leaves crown + top cross cap
  const crownBase = baseGy + trunkH
  for (let dy = 0; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0 && dy === 0) continue // trunk core
        const isOverhang = !(dx === 0 && dz === 0)
        setVoxelRaw(world, gx + dx, crownBase + dy, gz + dz, 'leaves', isOverhang)
      }
    }
  }
  // Top leaf tuft
  const topCap = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
  for (const [dx, dz] of topCap) {
    setVoxelRaw(world, gx + dx, crownBase + 2, gz + dz, 'leaves', !(dx === 0 && dz === 0))
  }
}

function addPalmTree(world, gx, baseGy, gz, leanX = 1) {
  setVoxelRaw(world, gx, baseGy + 1, gz, 'wood', false)
  setVoxelRaw(world, gx, baseGy + 2, gz, 'wood', false)
  setVoxelRaw(world, gx + leanX, baseGy + 3, gz, 'wood', true)
  setVoxelRaw(world, gx + leanX, baseGy + 4, gz, 'wood', true)
  const topX = gx + leanX
  const topY = baseGy + 5
  setVoxelRaw(world, topX, topY, gz, 'leaves', true)
  const fronds = [
    [1, 0, 0], [2, -1, 0],
    [-1, 0, 0], [-2, -1, 0],
    [0, 0, 1], [0, -1, 2],
    [0, 0, -1], [0, -1, -2],
  ]
  for (const [dx, dy, dz] of fronds) {
    setVoxelRaw(world, topX + dx, topY + dy, gz + dz, 'leaves', true)
  }
}

function addVoxelCloud(world, cx, cy, cz, rx = 2, rz = 2) {
  for (let dx = -rx; dx <= rx; dx++) {
    for (let dz = -rz; dz <= rz; dz++) {
      if (Math.abs(dx) === rx && Math.abs(dz) === rz) continue
      setVoxelRaw(world, cx + dx, cy, cz + dz, 'cloud', true)
      if (Math.abs(dx) <= rx - 1 && Math.abs(dz) <= rz - 1) {
        setVoxelRaw(world, cx + dx, cy + 1, cz + dz, 'cloud', true)
      }
    }
  }
}

function addSeaLighthouse(world, cx, baseGy, cz) {
  // Classic red-and-white voxel lighthouse (every block breakable!)
  for (let dy = 1; dy <= 7; dy++) {
    const isRed = dy % 2 === 1
    const blockType = isRed ? 'brick' : 'cloud'
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        // Hollow corner taper on upper levels
        if (dy >= 4 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue
        setVoxelRaw(world, cx + dx, baseGy + dy, cz + dz, blockType, false)
      }
    }
  }
  // Glowing glass & gold lantern gallery
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const isCenter = dx === 0 && dz === 0
      setVoxelRaw(world, cx + dx, baseGy + 8, cz + dz, isCenter ? 'gold' : 'glass', false)
    }
  }
  // Red brick cap
  setVoxelRaw(world, cx, baseGy + 9, cz, 'brick', false)
  setVoxelRaw(world, cx + 1, baseGy + 9, cz, 'brick', false)
  setVoxelRaw(world, cx - 1, baseGy + 9, cz, 'brick', false)
  setVoxelRaw(world, cx, baseGy + 9, cz + 1, 'brick', false)
  setVoxelRaw(world, cx, baseGy + 9, cz - 1, 'brick', false)
  setVoxelRaw(world, cx, baseGy + 10, cz, 'crystal', false)
}

// ============================================================================
// Public World Generator & Live Mutation API
// ============================================================================
export function createVoxelWorld(realm = 'land') {
  const normRealm = realm === 'building' ? 'land' : ['land', 'sea', 'air', 'space'].includes(realm) ? realm : 'land'
  const world = {
    realm: normRealm,
    voxelSize: VOXEL_SIZE,
    voxels: new Map(), // "gx,gy,gz" -> { gx, gy, gz, type, overhang }
    columns: new Map(), // "gx,gz" -> Set<"gx,gy,gz">
    columnTops: new Map(), // "gx,gz" -> topWorldY
    diffs: new Map(), // "gx,gy,gz" -> null (broken) | type (placed)
    version: 0,
  }

  if (normRealm === 'land') {
    // 1. Populate exposed terrain shell (surface + exposed terrace cliff walls + surrounding water)
    for (let gx = -28; gx <= 28; gx++) {
      for (let gz = -28; gz <= 28; gz++) {
        const spec = getLandColumnSpec(gx, gz)
        if (!spec) continue
        if (spec.isWater) {
          setVoxelRaw(world, gx, 0, gz, 'water', false)
          continue
        }
        // Always include top surface block
        setVoxelRaw(world, gx, spec.surfaceGy, gz, spec.topType, false)

        // Include exposed side walls where neighboring column is lower
        let minNeighbor = spec.surfaceGy
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nSpec = getLandColumnSpec(gx + dx, gz + dz)
          const nTop = !nSpec || nSpec.isWater ? 0 : nSpec.surfaceGy
          if (nTop < minNeighbor) minNeighbor = nTop
        }
        for (let gy = Math.max(0, minNeighbor); gy < spec.surfaceGy; gy++) {
          const type = getLandNaturalVoxel(gx, gy, gz)
          if (type) setVoxelRaw(world, gx, gy, gz, type, false)
        }
      }
    }

    // 2. Dozens of classic Minecraft voxel trees scattered across grass hills & meadows
    const treePositions = []
    for (let gx = -21; gx <= 21; gx += 3) {
      for (let gz = -21; gz <= 21; gz += 3) {
        const jx = gx + (hash2(gx, gz, 11) > 0.5 ? 1 : 0)
        const jz = gz + (hash2(gx, gz, 23) > 0.5 ? 1 : 0)
        const dist = Math.hypot(jx, jz)
        if (dist < 8.5 || dist > 20.8) continue
        // Keep road loop & starter lane clear
        if (dist >= 14.2 && dist <= 19.3) continue
        if (Math.abs(jx) <= 4 && jz >= -2 && jz <= 20) continue
        // Keep starter town building spots clear (cottage ~(-12,7), castle ~(13,-8))
        if (Math.hypot(jx + 12, jz - 7) < 4.5) continue
        if (Math.hypot(jx - 13, jz + 8) < 4.8) continue

        const spec = getLandColumnSpec(jx, jz)
        if (!spec || spec.isWater || spec.topType !== 'grass') continue
        if (hash2(jx, jz, 73) < 0.36) continue

        // Ensure spacing between trees
        if (treePositions.some(([tx, tz]) => Math.hypot(tx - jx, tz - jz) < 4.2)) continue
        treePositions.push([jx, jz])
        addClassicTree(world, jx, spec.surfaceGy, jz, hash2(jx, jz, 91) > 0.55)
      }
    }

    // 3. Exposed gold & crystal boulders on scenic hills to reward exploration & mining!
    const goldBoulders = [
      [10, 10], [-10, -10], [11, -11], [-12, 11],
      [20, -4], [-20, 5], [5, -20], [-6, 20],
    ]
    for (const [bx, bz] of goldBoulders) {
      const spec = getLandColumnSpec(bx, bz)
      if (!spec || spec.isWater || spec.topType === 'road') continue
      setVoxelRaw(world, bx, spec.surfaceGy + 1, bz, 'gold', false)
      setVoxelRaw(world, bx + 1, spec.surfaceGy + 1, bz, 'stone', false)
    }

    // 4. High decorative breakable voxel clouds
    const cloudSpots = [
      [-18, 17, -16], [16, 18, -14], [-15, 16, 18], [18, 17, 15],
      [0, 19, -22], [0, 18, 22], [-22, 17, 0], [22, 18, 0],
    ]
    for (const [cx, cy, cz] of cloudSpots) {
      addVoxelCloud(world, cx, cy, cz, 2, 1)
    }
  } else if (normRealm === 'sea') {
    for (let gx = -26; gx <= 26; gx++) {
      for (let gz = -26; gz <= 26; gz++) {
        const spec = getSeaColumnSpec(gx, gz)
        if (!spec) continue
        if (spec.isWater) {
          setVoxelRaw(world, gx, 0, gz, 'water', false)
          continue
        }
        setVoxelRaw(world, gx, spec.surfaceGy, gz, spec.topType, false)
        let minNeighbor = spec.surfaceGy
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nSpec = getSeaColumnSpec(gx + dx, gz + dz)
          const nTop = !nSpec || nSpec.isWater ? 0 : nSpec.surfaceGy
          if (nTop < minNeighbor) minNeighbor = nTop
        }
        for (let gy = Math.max(0, minNeighbor); gy < spec.surfaceGy; gy++) {
          const type = getSeaNaturalVoxel(gx, gy, gz)
          if (type) setVoxelRaw(world, gx, gy, gz, type, false)
        }
      }
    }

    // Palm trees, lighthouse & buried treasure on tropical islands
    for (const isl of SEA_ISLANDS) {
      if (isl.lighthouse) {
        const centerSpec = getSeaColumnSpec(isl.cx, isl.cz)
        addSeaLighthouse(world, isl.cx, centerSpec.surfaceGy, isl.cz)
        const p1 = getSeaColumnSpec(isl.cx + 3, isl.cz + 2)
        if (p1 && !p1.isWater) addPalmTree(world, isl.cx + 3, p1.surfaceGy, isl.cz + 2, 1)
      } else if (isl.treasure) {
        const cSpec = getSeaColumnSpec(isl.cx, isl.cz)
        setVoxelRaw(world, isl.cx, cSpec.surfaceGy + 1, isl.cz, 'gold', false)
        setVoxelRaw(world, isl.cx + 1, cSpec.surfaceGy + 1, isl.cz, 'gold', false)
        setVoxelRaw(world, isl.cx, cSpec.surfaceGy + 1, isl.cz + 1, 'crystal', false)
        const pSpec = getSeaColumnSpec(isl.cx - 2, isl.cz)
        if (pSpec && !pSpec.isWater) addPalmTree(world, isl.cx - 2, pSpec.surfaceGy, isl.cz, -1)
      } else {
        const p1 = getSeaColumnSpec(isl.cx + 2, isl.cz + 1)
        const p2 = getSeaColumnSpec(isl.cx - 2, isl.cz - 2)
        if (p1 && !p1.isWater) addPalmTree(world, isl.cx + 2, p1.surfaceGy, isl.cz + 1, 1)
        if (p2 && !p2.isWater) addPalmTree(world, isl.cx - 2, p2.surfaceGy, isl.cz - 2, -1)
      }
    }

    // Scenic sky clouds over the ocean
    const seaClouds = [
      [-18, 16, 20], [18, 17, 18], [20, 16, -16], [-18, 18, -18], [0, 17, 24],
    ]
    for (const [cx, cy, cz] of seaClouds) {
      addVoxelCloud(world, cx, cy, cz, 2, 2)
    }
  } else if (normRealm === 'air') {
    // Floating voxel sky islands (shell only, subsurface lazily exposed!)
    for (const isl of AIR_ISLANDS) {
      const rCeil = Math.ceil(isl.r)
      for (let gx = isl.cx - rCeil; gx <= isl.cx + rCeil; gx++) {
        for (let gz = isl.cz - rCeil; gz <= isl.cz + rCeil; gz++) {
          for (let gy = Math.max(1, isl.cy - isl.depth - 2); gy <= isl.cy + 2; gy++) {
            const type = getAirIslandNaturalVoxel(gx, gy, gz)
            if (type && isExposedInBase('air', gx, gy, gz)) {
              setVoxelRaw(world, gx, gy, gz, type, false)
            }
          }
        }
      }
      // Trees & crystals atop every sky island!
      const topY = isl.cy + 1
      addClassicTree(world, isl.cx, topY, isl.cz, false)
      setVoxelRaw(world, isl.cx + 2, isl.cy + 1, isl.cz + 1, 'gold', false)
    }

    // Chunky breakable white cloud formations throughout the sky
    const airClouds = [
      [-8, 14, 18, 2, 2], [9, 16, 12, 3, 2], [-18, 18, 4, 2, 2],
      [18, 19, -4, 3, 2], [0, 17, -9, 2, 2], [-10, 20, -18, 3, 2],
      [12, 15, -20, 2, 2], [-20, 12, -16, 2, 1], [21, 14, 18, 2, 2],
      [-5, 19, 24, 3, 2], [6, 21, 5, 2, 1], [-12, 15, -4, 2, 2],
    ]
    for (const [cx, cy, cz, rx, rz] of airClouds) {
      addVoxelCloud(world, cx, cy, cz, rx, rz)
    }

    // Sparkling continuous voxel ocean sheet far below so looking down feels vibrant & blocky
    for (let gx = -22; gx <= 22; gx++) {
      for (let gz = -22; gz <= 22; gz++) {
        setVoxelRaw(world, gx, 0, gz, 'water', false)
      }
    }
  } else if (normRealm === 'space') {
    // Exposed shells of chunky voxel asteroids, moon, and ringed planet
    const regions = [
      ...SPACE_ASTEROIDS.map((a) => ({ cx: a.cx, cy: a.cy, cz: a.cz, rx: 4, ry: 4, rz: 4 })),
      { cx: SPACE_MOON.cx, cy: SPACE_MOON.cy, cz: SPACE_MOON.cz, rx: 5, ry: 5, rz: 5 },
      { cx: SPACE_PLANET.cx, cy: SPACE_PLANET.cy, cz: SPACE_PLANET.cz, rx: 9, ry: 6, rz: 9 },
    ]
    for (const reg of regions) {
      for (let gx = reg.cx - reg.rx; gx <= reg.cx + reg.rx; gx++) {
        for (let gy = Math.max(1, reg.cy - reg.ry); gy <= Math.min(WORLD_MAX_Y, reg.cy + reg.ry); gy++) {
          for (let gz = reg.cz - reg.rz; gz <= reg.cz + reg.rz; gz++) {
            const type = getSpaceNaturalVoxel(gx, gy, gz)
            if (type && isExposedInBase('space', gx, gy, gz)) {
              setVoxelRaw(world, gx, gy, gz, type, false)
            }
          }
        }
      }
    }
  }

  // Build initial column top-height cache
  for (const ck of world.columns.keys()) {
    const [gx, gz] = ck.split(',').map(Number)
    recomputeColumnTop(world, gx, gz)
  }

  return world
}

export function resetVoxelWorld(realm = 'land') {
  return createVoxelWorld(realm)
}

export function getVoxel(world, gx, gy, gz) {
  if (!world) return null
  return world.voxels.get(voxelKey(gx, gy, gz)) || null
}

/**
 * Breaks a voxel block at grid coords (gx, gy, gz).
 * Refuses bedrock, lazily exposes subsurface layers underneath/around,
 * and updates live column height cache.
 */
export function breakVoxel(world, gx, gy, gz) {
  if (!world) return { ok: false, reason: 'no-world' }
  const ix = Math.round(gx)
  const iy = Math.round(gy)
  const iz = Math.round(gz)
  const key = voxelKey(ix, iy, iz)
  const existing = world.voxels.get(key)
  if (!existing) {
    return { ok: false, reason: 'empty' }
  }
  if (existing.type === 'bedrock') {
    return { ok: false, reason: 'bedrock' }
  }

  removeVoxelRaw(world, ix, iy, iz)
  world.diffs.set(key, null)

  const dirtyTypes = new Set([existing.type])
  const exposedNeighbors = []

  // Lazily materialize solid subsurface neighbors around the broken block!
  for (const [dx, dy, dz] of NEIGHBOR_DIRS) {
    const nx = ix + dx
    const ny = iy + dy
    const nz = iz + dz
    if (ny < WORLD_MIN_Y || ny > WORLD_MAX_Y) continue
    const nKey = voxelKey(nx, ny, nz)
    if (world.voxels.has(nKey) || world.diffs.has(nKey)) continue

    const natType = getNaturalBaseVoxel(world.realm, nx, ny, nz)
    if (natType) {
      setVoxelRaw(world, nx, ny, nz, natType, false)
      dirtyTypes.add(natType)
      exposedNeighbors.push({ gx: nx, gy: ny, gz: nz, type: natType })
      recomputeColumnTop(world, nx, nz)
    }
  }

  recomputeColumnTop(world, ix, iz)
  world.version += 1

  return {
    ok: true,
    gx: ix,
    gy: iy,
    gz: iz,
    type: existing.type,
    isGold: existing.type === 'gold',
    exposedNeighbors,
    dirtyTypes: Array.from(dirtyTypes),
  }
}

/**
 * Places a voxel block at grid coords (gx, gy, gz) within bounds.
 */
export function placeVoxel(world, gx, gy, gz, type = 'grass') {
  if (!world) return { ok: false, reason: 'no-world' }
  const ix = Math.round(gx)
  const iy = Math.round(gy)
  const iz = Math.round(gz)
  if (
    ix < WORLD_MIN_G || ix > WORLD_MAX_G ||
    iz < WORLD_MIN_G || iz > WORLD_MAX_G ||
    iy < 1 || iy > WORLD_MAX_Y
  ) {
    return { ok: false, reason: 'out-of-bounds' }
  }
  const cleanType = VOXEL_TYPE_SET.has(type) ? type : 'grass'
  if (cleanType === 'bedrock') {
    return { ok: false, reason: 'invalid-type' }
  }

  const key = voxelKey(ix, iy, iz)
  const prev = world.voxels.get(key)
  const dirtyTypes = new Set([cleanType])
  if (prev) {
    dirtyTypes.add(prev.type)
    removeVoxelRaw(world, ix, iy, iz)
  }

  setVoxelRaw(world, ix, iy, iz, cleanType, false)
  world.diffs.set(key, cleanType)
  recomputeColumnTop(world, ix, iz)
  world.version += 1

  return {
    ok: true,
    gx: ix,
    gy: iy,
    gz: iz,
    type: cleanType,
    dirtyTypes: Array.from(dirtyTypes),
  }
}

/**
 * Exact live top Y of the highest solid non-water voxel column at (worldX, worldZ).
 * Returns -999 in space, 0 over water/empty columns, and (topGy + 0.5) * VOXEL_SIZE otherwise.
 */
export function getSurfaceHeight(world, worldX, worldZ) {
  if (!world) return 0
  if (world.realm === 'space') return -999
  const gx = worldToGrid(worldX)
  const gz = worldToGrid(worldZ)
  const topY = world.columnTops.get(colKey(gx, gz))
  return topY !== undefined ? topY : 0
}

/**
 * Exports compact plain-object diffs map for localStorage persistence.
 */
export function exportDiffs(world) {
  if (!world || !world.diffs) return {}
  const out = {}
  for (const [key, val] of world.diffs.entries()) {
    out[key] = val === null ? null : val
  }
  return out
}

/**
 * Replays saved diffs cleanly onto a freshly generated voxel world.
 * Applies breaks first (deepest/top-down safe via iterative pass) then placements.
 */
export function applyDiffs(world, diffs) {
  if (!world || !diffs || typeof diffs !== 'object') return world
  const breaks = []
  const places = []

  for (const [key, val] of Object.entries(diffs)) {
    const coords = parseVoxelKey(key)
    if (!coords) continue
    if (val === null) {
      breaks.push(coords)
    } else if (VOXEL_TYPE_SET.has(val) && val !== 'bedrock') {
      places.push([...coords, val])
    }
  }

  // Sort breaks top-down so breaking surface exposes subsurface before deeper breaks run
  breaks.sort((a, b) => b[1] - a[1])
  for (let pass = 0; pass < 16 && breaks.length > 0; pass++) {
    const remaining = []
    for (const [gx, gy, gz] of breaks) {
      const res = breakVoxel(world, gx, gy, gz)
      if (!res.ok && res.reason === 'empty') {
        remaining.push([gx, gy, gz])
      }
    }
    if (remaining.length === breaks.length) break
    breaks.length = 0
    breaks.push(...remaining)
  }

  for (const [gx, gy, gz, type] of places) {
    placeVoxel(world, gx, gy, gz, type)
  }

  return world
}

/**
 * Summarizes voxel counts by type (useful for HUD diagnostics & verification tests).
 */
export function countVoxelsByType(world) {
  const counts = {}
  if (!world) return counts
  for (const v of world.voxels.values()) {
    counts[v.type] = (counts[v.type] || 0) + 1
  }
  return counts
}
