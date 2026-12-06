/**
 * EditCraft 3D — 14 Primitive 3D Shapes + Erase Tool, Normalization,
 * Transform Helpers, Realm Suggestion, Lazy Three.js Geometry Builders (with
 * crisp normalized 0..1 per-unit UVs on all 14 shapes), and Hotbar SVG Icons.
 *
 * Pure JS (no top-level DOM or Three.js imports) so it runs in Node verification
 * scripts and in the browser.
 */
import { COLORS, clampColorIndex, darkenHex, lightenHex } from '../editdash/palette.js'
import { sanitizeTextureId } from './blockTextures.js'

export const GRID_MIN_X = -7
export const GRID_MAX_X = 7
export const GRID_MIN_Y = 0
export const GRID_MAX_Y = 14
export const GRID_MIN_Z = -7
export const GRID_MAX_Z = 7
export const MAX_BLOCKS = 400

export const SHAPE_LIST = [
  { id: 'box', label: 'Block', short: 'Block', key: '1', category: 'structure', defaultColor: 1 },
  { id: 'wedge', label: 'Ramp', short: 'Ramp', key: '2', category: 'structure', defaultColor: 1 },
  { id: 'slab', label: 'Slab', short: 'Slab', key: '3', category: 'structure', defaultColor: 8 },
  { id: 'cylinder', label: 'Pillar', short: 'Pillar', key: '4', category: 'structure', defaultColor: 14 },
  { id: 'sphere', label: 'Dome', short: 'Dome', key: '5', category: 'structure', defaultColor: 4 },
  { id: 'cone', label: 'Cone', short: 'Cone', key: '6', category: 'structure', defaultColor: 1 },
  { id: 'pyramid', label: 'Roof', short: 'Roof', key: '7', category: 'structure', defaultColor: 1 },
  { id: 'glass', label: 'Glass', short: 'Glass', key: '8', category: 'structure', defaultColor: 6 },
  { id: 'wheel', label: 'Wheel', short: 'Wheel', key: '9', category: 'land', defaultColor: 5 },
  { id: 'wing', label: 'Wing', short: 'Wing', key: '0', category: 'air', defaultColor: 4 },
  { id: 'propeller', label: 'Propeller', short: 'Prop', key: '-', category: 'air', defaultColor: 14 },
  { id: 'thruster', label: 'Thruster', short: 'Jet', key: '=', category: 'space', defaultColor: 9 },
  { id: 'seat', label: 'Pilot Seat', short: 'Seat', key: 'T', category: 'cockpit', defaultColor: 12 },
  { id: 'float', label: 'Float Hull', short: 'Float', key: 'F', category: 'sea', defaultColor: 2 },
]

export const ERASE_TOOL = {
  id: 'erase',
  label: 'Break',
  short: 'Break',
  key: 'X',
  category: 'tool',
  defaultColor: 0,
}

export const HOTBAR_ITEMS = [...SHAPE_LIST, ERASE_TOOL]

export const SHAPE_IDS = new Set(SHAPE_LIST.map((s) => s.id))
export const SHAPE_BY_ID = Object.fromEntries(SHAPE_LIST.map((s) => [s.id, s]))

export function clampCoord(v, min, max) {
  const n = Math.round(Number(v) || 0)
  return Math.max(min, Math.min(max, n))
}

export function blockKey(x, y, z) {
  return `${x},${y},${z}`
}

export function normalizeColor(c) {
  const idx = clampColorIndex(c)
  return idx === 0 ? 1 : idx
}

export function normalizeRot(rot) {
  const r = Math.round(Number(rot) || 0)
  return ((r % 4) + 4) % 4
}

export function normalizeBlock(raw) {
  if (!raw || typeof raw !== 'object') return null
  const shape = SHAPE_IDS.has(raw.shape) ? raw.shape : 'box'
  const texture = sanitizeTextureId(raw.texture ?? raw.t ?? '')
  return {
    x: clampCoord(raw.x, GRID_MIN_X, GRID_MAX_X),
    y: clampCoord(raw.y, GRID_MIN_Y, GRID_MAX_Y),
    z: clampCoord(raw.z, GRID_MIN_Z, GRID_MAX_Z),
    shape,
    color: normalizeColor(raw.color ?? SHAPE_BY_ID[shape]?.defaultColor ?? 1),
    rot: normalizeRot(raw.rot ?? 0),
    texture,
  }
}

/**
 * Normalizes and deduplicates an array of blocks (last block at same x,y,z wins).
 */
export function normalizeBlocks(blocks) {
  if (!Array.isArray(blocks)) return []
  const map = new Map()
  for (const raw of blocks) {
    const b = normalizeBlock(raw)
    if (!b) continue
    map.set(blockKey(b.x, b.y, b.z), b)
    if (map.size >= MAX_BLOCKS) break
  }
  return Array.from(map.values())
}

/**
 * Rotates a single block clockwise around the Y axis by `steps` * 90 degrees.
 */
export function rotateBlockY(block, steps = 1) {
  const b = normalizeBlock(block)
  if (!b) return null
  const s = ((Math.round(steps) % 4) + 4) % 4
  let { x, z } = b
  for (let i = 0; i < s; i++) {
    const nx = -z
    const nz = x
    x = nx
    z = nz
  }
  return {
    ...b,
    x: clampCoord(x, GRID_MIN_X, GRID_MAX_X),
    z: clampCoord(z, GRID_MIN_Z, GRID_MAX_Z),
    rot: normalizeRot(b.rot + s),
  }
}

export function rotateBlocksY(blocks, steps = 1) {
  return normalizeBlocks((blocks || []).map((b) => rotateBlockY(b, steps)).filter(Boolean))
}

/**
 * Mirrors an array of blocks across the X = 0 plane.
 */
export function mirrorBlocksX(blocks) {
  const out = []
  for (const raw of blocks || []) {
    const b = normalizeBlock(raw)
    if (!b) continue
    const mirroredRot = b.rot === 1 ? 3 : b.rot === 3 ? 1 : b.rot
    out.push({
      ...b,
      x: clampCoord(-b.x, GRID_MIN_X, GRID_MAX_X),
      rot: mirroredRot,
    })
  }
  return normalizeBlocks(out)
}

/**
 * Measures bounding box and functional part counts of a block creation.
 */
export function measureBlocks(blocks) {
  const norm = normalizeBlocks(blocks)
  if (norm.length === 0) {
    return {
      count: 0,
      minX: 0, maxX: 0, minY: 0, maxY: 0, minZ: 0, maxZ: 0,
      width: 0, height: 0, length: 0,
      counts: {},
    }
  }
  let minX = Infinity, maxX = -Infinity
  let minY = Infinity, maxY = -Infinity
  let minZ = Infinity, maxZ = -Infinity
  const counts = {}
  for (const b of norm) {
    if (b.x < minX) minX = b.x
    if (b.x > maxX) maxX = b.x
    if (b.y < minY) minY = b.y
    if (b.y > maxY) maxY = b.y
    if (b.z < minZ) minZ = b.z
    if (b.z > maxZ) maxZ = b.z
    counts[b.shape] = (counts[b.shape] || 0) + 1
  }
  return {
    count: norm.length,
    minX, maxX, minY, maxY, minZ, maxZ,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    length: maxZ - minZ + 1,
    counts,
  }
}

/**
 * Suggests the best-fit realm ('building' | 'land' | 'sea' | 'air' | 'space')
 * based on the functional shapes in the creation.
 */
export function suggestRealm(blocks) {
  const info = measureBlocks(blocks)
  if (info.count === 0) return 'building'
  const wheels = info.counts.wheel || 0
  const floats = info.counts.float || 0
  const wings = info.counts.wing || 0
  const props = info.counts.propeller || 0
  const thrusters = info.counts.thruster || 0

  if (thrusters > 0 && wheels === 0 && floats === 0 && props === 0) {
    if (wings === 0 || info.height >= info.length || thrusters >= wings || thrusters >= 3) {
      return 'space'
    }
  }
  if (floats > 0 && floats >= wheels && floats > wings * 2) {
    return 'sea'
  }
  if (props > 0 || (wings > 0 && wheels === 0 && floats === 0)) {
    return 'air'
  }
  if (floats > 0 && floats >= wheels) {
    return 'sea'
  }
  if (wheels > 0) {
    return 'land'
  }
  if (thrusters > 0) {
    return 'space'
  }
  return 'building'
}

// ============================================================================
// Lazy Cached Three.js Geometry Builders + Crisp 0..1 Per-Unit UVs
// ============================================================================
const geoCacheByThree = new WeakMap()

/**
 * Assigns crisp face-aligned planar UVs (`0..1` per unit, strictly `>= 0`)
 * to custom extruded / polygonal geometries (`wedge`, `seat`, `float`).
 */
function applyBoxPlanarUVs(THREE, inputGeo) {
  const geo = inputGeo.index ? inputGeo.toNonIndexed() : inputGeo
  geo.computeVertexNormals()
  const pos = geo.getAttribute('position')
  const uvs = new Float32Array(pos.count * 2)

  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i)
    const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1)
    const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2)

    const abx = bx - ax, aby = by - ay, abz = bz - az
    const acx = cx - ax, acy = cy - ay, acz = cz - az
    const nx = Math.abs(aby * acz - abz * acy)
    const ny = Math.abs(abz * acx - abx * acz)
    const nz = Math.abs(abx * acy - aby * acx)

    for (let k = 0; k < 3; k++) {
      const idx = i + k
      const vx = pos.getX(idx)
      const vy = pos.getY(idx)
      const vz = pos.getZ(idx)
      let u = 0
      let v = 0

      if (nx >= ny && nx >= nz) {
        // Left/Right side faces: Z horizontal, Y vertical
        u = 0.5 - vz
        v = vy + 0.5
      } else if (ny > nx && ny >= nz * 1.15) {
        // Horizontal top/bottom faces: X & Z
        u = vx + 0.5
        v = 0.5 - vz
      } else {
        // Front/Back & sloped ramp faces: X horizontal, Y vertical (keeps bricks/tiles level!)
        u = vx + 0.5
        v = vy + 0.5
      }

      uvs[idx * 2] = Math.max(0, Math.min(1, u))
      uvs[idx * 2 + 1] = Math.max(0, Math.min(1, v))
    }
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  return geo
}

function clampAndScaleUVs(THREE, geo, uScale = 1, vScale = 1) {
  const uv = geo.getAttribute('uv')
  if (!uv) return geo
  let minU = 0
  let minV = 0
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i)
    const v = uv.getY(i)
    if (u < minU) minU = u
    if (v < minV) minV = v
  }
  const shiftU = minU < 0 ? -minU : 0
  const shiftV = minV < 0 ? -minV : 0
  for (let i = 0; i < uv.count; i++) {
    const nu = Math.max(0, (uv.getX(i) + shiftU) * uScale)
    const nv = Math.max(0, (uv.getY(i) + shiftV) * vScale)
    uv.setXY(i, nu, nv)
  }
  uv.needsUpdate = true
  return geo
}

function scaleBoxSideV(geo, sideVScale = 0.5) {
  // BoxGeometry has 6 faces * 4 verts = 24 verts: [+x, -x, +y, -y, +z, -z]
  const uv = geo.getAttribute('uv')
  if (!uv || uv.count !== 24) return geo
  const sideFaces = [0, 1, 4, 5]
  for (const f of sideFaces) {
    const base = f * 4
    for (let k = 0; k < 4; k++) {
      uv.setY(base + k, Math.max(0, uv.getY(base + k) * sideVScale))
    }
  }
  uv.needsUpdate = true
  return geo
}

function createWedgeGeometry(THREE) {
  // Triangular prism ramp: full height (y = 0.49) at back (z = -0.49),
  // sloping smoothly down to bottom front edge (z = +0.49, y = -0.49).
  const h = 0.49
  const positions = new Float32Array([
    // Sloped ramp face (+Y/+Z normal)
    -h, -h,  h,   h, -h,  h,   h,  h, -h,
    -h, -h,  h,   h,  h, -h,  -h,  h, -h,
    // Back vertical face (-Z)
     h, -h, -h,  -h, -h, -h,  -h,  h, -h,
     h, -h, -h,  -h,  h, -h,   h,  h, -h,
    // Bottom horizontal face (-Y)
    -h, -h, -h,   h, -h, -h,   h, -h,  h,
    -h, -h, -h,   h, -h,  h,  -h, -h,  h,
    // Left triangular wall (-X)
    -h, -h, -h,  -h, -h,  h,  -h,  h, -h,
    // Right triangular wall (+X)
     h, -h,  h,   h, -h, -h,   h,  h, -h,
  ])
  const uvs = new Float32Array([
    // Sloped face (full 0..1 square so roof tiles & planks align crisply)
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    // Back face
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    // Bottom face
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
    // Left triangle
    0, 0,  1, 0,  0, 1,
    // Right triangle
    0, 0,  1, 0,  1, 1,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return geo
}

function createPyramidGeometry(THREE) {
  // 4-sided hipped pyramid roof with crisp unpinched planar UVs on all 4 faces + base
  const h = 0.49
  const positions = new Float32Array([
    // Front (+Z)
    -h, -h,  h,   h, -h,  h,   0,  h,  0,
    // Right (+X)
     h, -h,  h,   h, -h, -h,   0,  h,  0,
    // Back (-Z)
     h, -h, -h,  -h, -h, -h,   0,  h,  0,
    // Left (-X)
    -h, -h, -h,  -h, -h,  h,   0,  h,  0,
    // Bottom (-Y)
    -h, -h, -h,   h, -h, -h,   h, -h,  h,
    -h, -h, -h,   h, -h,  h,  -h, -h,  h,
  ])
  const uvs = new Float32Array([
    0, 0,  1, 0,  0.5, 1,
    0, 0,  1, 0,  0.5, 1,
    0, 0,  1, 0,  0.5, 1,
    0, 0,  1, 0,  0.5, 1,
    0, 0,  1, 0,  1, 1,
    0, 0,  1, 1,  0, 1,
  ])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.computeVertexNormals()
  return geo
}

function createWingGeometry(THREE) {
  // Flat aerodynamic wing panel slightly tapered along Z
  const geo = new THREE.BoxGeometry(1.0, 0.22, 0.92)
  geo.translate(0, -0.04, 0)
  return scaleBoxSideV(geo, 0.25)
}

function createFloatGeometry(THREE) {
  // Wide buoyant beveled pontoon hull block
  const shape = new THREE.Shape()
  shape.moveTo(-0.42, -0.48)
  shape.lineTo(0.42, -0.48)
  shape.lineTo(0.5, -0.1)
  shape.lineTo(0.5, 0.36)
  shape.lineTo(0.36, 0.48)
  shape.lineTo(-0.36, 0.48)
  shape.lineTo(-0.5, 0.36)
  shape.lineTo(-0.5, -0.1)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.96,
    bevelEnabled: false,
  })
  geo.translate(0, 0, -0.48)
  return applyBoxPlanarUVs(THREE, geo)
}

function createSeatGeometry(THREE) {
  // L-shaped cockpit seat (base cushion + backrest at -Z)
  const shape = new THREE.Shape()
  shape.moveTo(-0.42, -0.5)
  shape.lineTo(0.42, -0.5)
  shape.lineTo(0.42, -0.16)
  shape.lineTo(-0.14, -0.16)
  shape.lineTo(-0.14, 0.44)
  shape.lineTo(-0.42, 0.44)
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.84,
    bevelEnabled: false,
  })
  geo.translate(0, 0, -0.42)
  geo.rotateY(-Math.PI / 2)
  return applyBoxPlanarUVs(THREE, geo)
}

function createThrusterGeometry(THREE) {
  // Flared rocket thruster bell oriented along -Z (nozzle faces backward)
  const geo = new THREE.CylinderGeometry(0.28, 0.46, 0.88, 12)
  geo.rotateX(Math.PI / 2)
  return clampAndScaleUVs(THREE, geo, 2, 1)
}

/**
 * Returns a cached Three.js BufferGeometry for `shapeId` with crisp normalized UVs.
 */
export function buildShapeGeometry(THREE, shapeId) {
  if (!THREE) return null
  let cache = geoCacheByThree.get(THREE)
  if (!cache) {
    cache = new Map()
    geoCacheByThree.set(THREE, cache)
  }
  const key = SHAPE_IDS.has(shapeId) ? shapeId : 'box'
  if (cache.has(key)) return cache.get(key)

  let geo
  switch (key) {
    case 'box':
      geo = new THREE.BoxGeometry(0.98, 0.98, 0.98)
      break
    case 'wedge':
      geo = createWedgeGeometry(THREE)
      break
    case 'slab': {
      geo = new THREE.BoxGeometry(0.98, 0.48, 0.98)
      geo.translate(0, -0.25, 0)
      scaleBoxSideV(geo, 0.5)
      break
    }
    case 'cylinder':
      geo = clampAndScaleUVs(
        THREE,
        new THREE.CylinderGeometry(0.47, 0.47, 0.98, 12),
        2,
        1
      )
      break
    case 'sphere':
      geo = clampAndScaleUVs(
        THREE,
        new THREE.SphereGeometry(0.49, 14, 10),
        2,
        1
      )
      break
    case 'cone':
      geo = clampAndScaleUVs(
        THREE,
        new THREE.ConeGeometry(0.48, 0.98, 12),
        2,
        1
      )
      break
    case 'pyramid':
      geo = createPyramidGeometry(THREE)
      break
    case 'glass':
      geo = new THREE.BoxGeometry(0.96, 0.96, 0.96)
      break
    case 'wheel': {
      geo = clampAndScaleUVs(
        THREE,
        new THREE.CylinderGeometry(0.47, 0.47, 0.56, 14),
        2,
        1
      )
      geo.rotateZ(Math.PI / 2)
      break
    }
    case 'wing':
      geo = createWingGeometry(THREE)
      break
    case 'propeller': {
      geo = clampAndScaleUVs(
        THREE,
        new THREE.CylinderGeometry(0.2, 0.24, 0.44, 10),
        1,
        1
      )
      geo.rotateX(Math.PI / 2)
      break
    }
    case 'thruster':
      geo = createThrusterGeometry(THREE)
      break
    case 'seat':
      geo = createSeatGeometry(THREE)
      break
    case 'float':
      geo = createFloatGeometry(THREE)
      break
    default:
      geo = new THREE.BoxGeometry(0.98, 0.98, 0.98)
  }

  cache.set(key, geo)
  return geo
}

// ============================================================================
// Crisp Minecraft-style Isometric Hotbar SVG Icons
// ============================================================================
export function buildShapeIconSvg(shapeId, colorIndex = 1, textureDef = null) {
  const texColor =
    textureDef && !textureDef.isCrayon && textureDef.primaryColor
      ? textureDef.primaryColor
      : null
  const base = texColor || COLORS[clampColorIndex(colorIndex)] || '#42a5f5'
  const accent =
    textureDef && Array.isArray(textureDef.palette) && textureDef.palette.length > 1
      ? textureDef.palette[1]
      : lightenHex(base, 0.22)
  const top = lightenHex(base, 0.28)
  const left = base
  const right = darkenHex(base, 0.28)
  const stroke = '#1e293b'
  const pixelSpeck =
    texColor
      ? `<rect x="19" y="13" width="4" height="3" fill="${accent}" opacity="0.85"/><rect x="13" y="24" width="4" height="4" fill="${accent}" opacity="0.75"/>`
      : ''

  switch (shapeId) {
    case 'box':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <polygon points="24,6 42,15 24,24 6,15" fill="${top}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="6,15 24,24 24,42 6,33" fill="${left}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="42,15 24,24 24,42 42,33" fill="${right}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        ${pixelSpeck}
      </svg>`
    case 'wedge':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <polygon points="8,36 24,10 42,36" fill="${top}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="8,36 24,42 42,36 24,10" fill="${left}" opacity="0.35"/>
        <polygon points="8,36 24,42 24,10" fill="${left}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="24,10 42,36 24,42" fill="${right}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`
    case 'slab':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <polygon points="24,18 42,26 24,34 6,26" fill="${top}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="6,26 24,34 24,42 6,34" fill="${left}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="42,26 24,34 24,42 42,34" fill="${right}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`
    case 'cylinder':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <path d="M11 14 v22 a13 6 0 0 0 26 0 v-22 z" fill="${left}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M24 20 v22 a13 6 0 0 0 13 -6 v-22 a13 6 0 0 1 -13 6 z" fill="${right}" opacity="0.6"/>
        <ellipse cx="24" cy="14" rx="13" ry="6" fill="${top}" stroke="${stroke}" stroke-width="2.2"/>
      </svg>`
    case 'sphere':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <circle cx="24" cy="24" r="16" fill="${left}" stroke="${stroke}" stroke-width="2.4"/>
        <path d="M24 8 a16 16 0 0 1 0 32 a11 16 0 0 0 0 -32 z" fill="${right}" opacity="0.45"/>
        <ellipse cx="18" cy="17" rx="5.5" ry="3.5" transform="rotate(-25 18 17)" fill="${top}" opacity="0.9"/>
      </svg>`
    case 'cone':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <path d="M24 7 L39 36 A15 6 0 0 1 9 36 Z" fill="${left}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M24 7 L39 36 A15 6 0 0 1 24 42 Z" fill="${right}" opacity="0.55"/>
        <path d="M24 7 L15 36" stroke="${top}" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>
      </svg>`
    case 'pyramid':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <polygon points="24,6 7,34 24,42" fill="${top}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="24,6 41,34 24,42" fill="${right}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
      </svg>`
    case 'glass':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <polygon points="24,7 41,16 24,25 7,16" fill="#bae6fd" fill-opacity="0.72" stroke="#0284c7" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="7,16 24,25 24,41 7,32" fill="${top}" fill-opacity="0.48" stroke="#0284c7" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="41,16 24,25 24,41 41,32" fill="${left}" fill-opacity="0.55" stroke="#0284c7" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="12" y1="22" x2="19" y2="33" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="17" y1="24" x2="21" y2="30" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
      </svg>`
    case 'wheel':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <circle cx="24" cy="24" r="17" fill="#1e293b" stroke="#0f172a" stroke-width="2.5"/>
        <circle cx="24" cy="24" r="10" fill="#cbd5e1" stroke="#334155" stroke-width="2"/>
        <circle cx="24" cy="24" r="4" fill="${top}" stroke="#334155" stroke-width="1.6"/>
        <line x1="24" y1="14" x2="24" y2="34" stroke="#475569" stroke-width="2"/>
        <line x1="14" y1="24" x2="34" y2="24" stroke="#475569" stroke-width="2"/>
      </svg>`
    case 'wing':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <polygon points="5,31 21,15 43,19 29,35" fill="${top}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="5,31 29,35 29,40 5,36" fill="${right}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="16" y1="23" x2="34" y2="26" stroke="#ffffff" stroke-width="2" opacity="0.7"/>
      </svg>`
    case 'propeller':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <ellipse cx="24" cy="12" rx="4.5" ry="9" fill="${top}" stroke="${stroke}" stroke-width="2"/>
        <ellipse cx="34" cy="30" rx="4.5" ry="9" transform="rotate(120 34 30)" fill="${left}" stroke="${stroke}" stroke-width="2"/>
        <ellipse cx="14" cy="30" rx="4.5" ry="9" transform="rotate(240 14 30)" fill="${right}" stroke="${stroke}" stroke-width="2"/>
        <circle cx="24" cy="24" r="6" fill="#facc15" stroke="${stroke}" stroke-width="2.2"/>
      </svg>`
    case 'thruster':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <polygon points="16,32 32,32 24,45" fill="#f97316"/>
        <polygon points="19,32 29,32 24,41" fill="#fde047"/>
        <polygon points="15,10 33,10 37,32 11,32" fill="${left}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <rect x="14" y="8" width="20" height="6" rx="2" fill="#475569" stroke="${stroke}" stroke-width="2"/>
      </svg>`
    case 'seat':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <rect x="11" y="9" width="11" height="24" rx="3" fill="${top}" stroke="${stroke}" stroke-width="2.2"/>
        <rect x="11" y="27" width="26" height="11" rx="3" fill="${left}" stroke="${stroke}" stroke-width="2.2"/>
        <circle cx="29" cy="18" r="6" fill="#fde047" stroke="${stroke}" stroke-width="2"/>
        <polygon points="34,18 39,20 34,22" fill="#f97316"/>
      </svg>`
    case 'float':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <path d="M5 24 L13 15 L35 15 L43 24 L37 35 L11 35 Z" fill="${left}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <polygon points="13,15 35,15 39,22 9,22" fill="${top}" stroke="${stroke}" stroke-width="2"/>
        <path d="M6 39 Q14 35 22 39 T38 39 T44 39" fill="none" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>
      </svg>`
    case 'erase':
      return `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
        <line x1="12" y1="38" x2="31" y2="19" stroke="#92400e" stroke-width="5" stroke-linecap="round"/>
        <path d="M18 10 Q32 8 39 24 L32 26 Q28 17 17 17 Z" fill="#38bdf8" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>
        <circle cx="13" cy="14" r="3" fill="#f43f5e"/>
      </svg>`
    default:
      return buildShapeIconSvg('box', colorIndex, textureDef)
  }
}
