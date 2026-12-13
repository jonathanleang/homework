/**
 * EditCraft 3D — 16×16 Minecraft-Style Block Texture Catalog, AI Texture Compiler,
 * Textured Crayon Grain Generator, Data-URL Swatch Renderer & Smart Local AI Fallback.
 *
 * Pure JS at module load (zero top-level DOM or Three.js imports) so it imports
 * cleanly in Node (`scripts/verify-editcraft.mjs`) and lazily builds HTMLCanvas /
 * THREE.CanvasTexture instances when called in the browser.
 */
import {
  COLORS,
  NAMES as COLOR_NAMES,
  clampColorIndex,
  hexToRgb,
  rgbToHex,
  darkenHex,
  lightenHex,
} from '../editdash/palette.js'

export const TEXTURE_SIZE = 16
export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const INDEX_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'

export const TEXTURE_CATEGORIES = [
  'Natural',
  'Building',
  'Ores & Gems',
  'Tech & Vehicles',
]

export const QUICK_PRESET_IDS = [
  'red_brick',
  'oak_plank',
  'oak_log',
  'cobble',
  'stone_brick',
  'grass',
  'birch_plank',
  'roof_tile',
  'gold_block',
  'diamond_ore',
  'emerald',
  'metal_plate',
  'carbon',
  'space_hull',
  'checker',
]

export const QUICK_TEXTURE_PROMPTS = [
  { label: '🐉 Dragon Scales', prompt: 'emerald dragon scales' },
  { label: '🌋 Lava Cracks', prompt: 'lava magma cracks' },
  { label: '🌌 Galaxy Nebula', prompt: 'galaxy nebula' },
  { label: '🎋 Bamboo', prompt: 'bamboo' },
  { label: '🧀 Swiss Cheese', prompt: 'cheese' },
  { label: '🌈 Rainbow Checker', prompt: 'rainbow checker' },
  { label: '🍉 Watermelon', prompt: 'watermelon' },
  { label: '⚡ Cyber Circuit', prompt: 'neon cyber circuit' },
]

// ============================================================================
// Deterministic Pixel Hash & Color Helpers
// ============================================================================
export function pxHash(x, y, seed = 1) {
  let n =
    Math.imul(x + 17, 374761393) +
    Math.imul(y + 31, 668265263) +
    Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

export function strHash(str) {
  const s = String(str || '')
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function isValidHexColor(value) {
  return typeof value === 'string' && HEX_COLOR_RE.test(value.trim())
}

export function normalizeHexColor(value) {
  if (typeof value !== 'string') return null
  const clean = value.trim().toLowerCase()
  if (HEX_COLOR_RE.test(clean)) return clean
  if (/^#[0-9a-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`
  }
  return null
}

export function sanitizeTextureId(raw) {
  if (typeof raw !== 'string') return ''
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]/g, '')
    .slice(0, 48)
  if (!clean || clean === 'none' || clean === 'plain' || clean === 'crayon') return ''
  return clean
}

function makeEmptyGrid(fill = '#94a3b8') {
  const c = normalizeHexColor(fill) || '#94a3b8'
  return Array.from({ length: TEXTURE_SIZE }, () => Array(TEXTURE_SIZE).fill(c))
}

function setPx(grid, x, y, hex) {
  if (x >= 0 && x < TEXTURE_SIZE && y >= 0 && y < TEXTURE_SIZE) {
    grid[y][x] = hex
  }
}

function fillRectGrid(grid, x, y, w, h, hex) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      setPx(grid, x + dx, y + dy, hex)
    }
  }
}

function fillNoiseGrid(palette, seed) {
  const grid = makeEmptyGrid(palette[0])
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const idx = Math.floor(pxHash(x, y, seed) * palette.length) % palette.length
      grid[y][x] = palette[idx]
    }
  }
  return grid
}

// ============================================================================
// Unified 16×16 Palette + Rows Compiler
// ============================================================================

/**
 * Compacts any 16×16 `#rrggbb` grid into canonical `{ palette, rows }`
 * (palette of <= 36 lowercase `#rrggbb` colors + 16 strings of 16 base-36 chars).
 */
export function gridToPaletteRows(grid) {
  if (!Array.isArray(grid) || grid.length !== TEXTURE_SIZE) return null
  const palette = []
  const colorToIdx = new Map()
  const indexGrid = Array.from({ length: TEXTURE_SIZE }, () => Array(TEXTURE_SIZE).fill(0))

  for (let y = 0; y < TEXTURE_SIZE; y++) {
    const row = grid[y]
    if (!Array.isArray(row) || row.length !== TEXTURE_SIZE) return null
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const hex = normalizeHexColor(row[x])
      if (!hex) return null
      let idx = colorToIdx.get(hex)
      if (idx === undefined) {
        if (palette.length < INDEX_ALPHABET.length) {
          idx = palette.length
          palette.push(hex)
          colorToIdx.set(hex, idx)
        } else {
          // Quantize to closest existing palette color if > 36 distinct colors
          const rgb = hexToRgb(hex)
          let bestIdx = 0
          let bestDist = Infinity
          for (let i = 0; i < palette.length; i++) {
            const p = hexToRgb(palette[i])
            const d = (rgb.r - p.r) ** 2 + (rgb.g - p.g) ** 2 + (rgb.b - p.b) ** 2
            if (d < bestDist) {
              bestDist = d
              bestIdx = i
            }
          }
          idx = bestIdx
        }
      }
      indexGrid[y][x] = idx
    }
  }

  const rows = indexGrid.map((r) => r.map((i) => INDEX_ALPHABET[i]).join(''))
  return { palette, rows }
}

/**
 * Compiles `{ palette, rows }` (or `(palette, rows)`) into a validated 16×16
 * 2D array of lowercase `#rrggbb` hex strings. Returns `null` if malformed.
 */
export function compileTextureRows(paletteOrDef, maybeRows) {
  let palette = paletteOrDef
  let rows = maybeRows
  if (
    paletteOrDef &&
    typeof paletteOrDef === 'object' &&
    !Array.isArray(paletteOrDef) &&
    maybeRows === undefined
  ) {
    palette = paletteOrDef.palette
    rows = paletteOrDef.rows || paletteOrDef.grid || paletteOrDef.pixels
  }

  if (!Array.isArray(rows) || rows.length !== TEXTURE_SIZE) return null

  const isArrayPalette = Array.isArray(palette)
  const isMapPalette =
    !isArrayPalette && palette && typeof palette === 'object'

  const normArrayPalette = isArrayPalette
    ? palette.map(normalizeHexColor)
    : null
  if (isArrayPalette && (normArrayPalette.length === 0 || normArrayPalette.some((c) => !c))) {
    return null
  }

  const normMapPalette = {}
  if (isMapPalette) {
    for (const [k, v] of Object.entries(palette)) {
      const hex = normalizeHexColor(v)
      if (!hex) return null
      normMapPalette[k] = hex
      normMapPalette[k.toLowerCase()] = hex
    }
  }

  const grid = Array.from({ length: TEXTURE_SIZE }, () => Array(TEXTURE_SIZE))

  for (let y = 0; y < TEXTURE_SIZE; y++) {
    const row = rows[y]
    if (typeof row === 'string') {
      const trimmed = row.trim()
      if (trimmed.length !== TEXTURE_SIZE) return null
      for (let x = 0; x < TEXTURE_SIZE; x++) {
        const ch = trimmed[x]
        let hex = null
        if (isArrayPalette) {
          const idx = INDEX_ALPHABET.indexOf(ch.toLowerCase())
          if (idx >= 0 && idx < normArrayPalette.length) {
            hex = normArrayPalette[idx]
          }
        } else if (isMapPalette) {
          hex = normMapPalette[ch] || normMapPalette[ch.toLowerCase()] || null
        }
        if (!hex) return null
        grid[y][x] = hex
      }
    } else if (Array.isArray(row) && row.length === TEXTURE_SIZE) {
      for (let x = 0; x < TEXTURE_SIZE; x++) {
        const cell = row[x]
        let hex = null
        if (typeof cell === 'number' && isArrayPalette) {
          const idx = Math.floor(cell)
          if (idx >= 0 && idx < normArrayPalette.length) hex = normArrayPalette[idx]
        } else if (typeof cell === 'string') {
          const direct = normalizeHexColor(cell)
          if (direct) {
            hex = direct
          } else if (isArrayPalette && cell.length === 1) {
            const idx = INDEX_ALPHABET.indexOf(cell.toLowerCase())
            if (idx >= 0 && idx < normArrayPalette.length) hex = normArrayPalette[idx]
          } else if (isMapPalette) {
            hex = normMapPalette[cell] || null
          }
        }
        if (!hex) return null
        grid[y][x] = hex
      }
    } else {
      return null
    }
  }

  return grid
}

export function gridToRgba(grid) {
  const rgba = new Uint8ClampedArray(TEXTURE_SIZE * TEXTURE_SIZE * 4)
  let ptr = 0
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const { r, g, b } = hexToRgb(grid[y][x])
      rgba[ptr++] = r
      rgba[ptr++] = g
      rgba[ptr++] = b
      rgba[ptr++] = 255
    }
  }
  return rgba
}

function dominantColorOfGrid(grid) {
  const counts = new Map()
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const c = grid[y][x]
      counts.set(c, (counts.get(c) || 0) + 1)
    }
  }
  let best = grid[0][0]
  let bestCount = -1
  for (const [hex, n] of counts.entries()) {
    if (n > bestCount) {
      best = hex
      bestCount = n
    }
  }
  return best
}

// ============================================================================
// 24 Handcrafted 16×16 Minecraft Texture Presets
// ============================================================================
function buildPresetSpecs() {
  const specs = []

  const register = (id, name, category, defaultColor, builderFn) => {
    const grid = builderFn()
    const packed = gridToPaletteRows(grid)
    specs.push({
      id,
      name,
      category,
      defaultColor,
      palette: packed.palette,
      rows: packed.rows,
      primaryColor: dominantColorOfGrid(grid),
    })
  }

  // -------------------- NATURAL (8) --------------------
  register('grass', 'Grass Turf', 'Natural', 3, () => {
    const g = fillNoiseGrid(['#22c55e', '#16a34a', '#4ade80', '#15803d'], 21)
    fillRectGrid(g, 2, 3, 2, 1, '#86efac')
    fillRectGrid(g, 10, 5, 2, 1, '#86efac')
    fillRectGrid(g, 5, 11, 2, 1, '#86efac')
    fillRectGrid(g, 12, 13, 2, 1, '#86efac')
    fillRectGrid(g, 7, 2, 1, 2, '#14532d')
    fillRectGrid(g, 13, 9, 1, 2, '#14532d')
    return g
  })

  register('dirt', 'Rich Dirt', 'Natural', 12, () => {
    const g = fillNoiseGrid(['#7c4a24', '#8b542b', '#6d3f1d', '#965d32', '#5f3518'], 11)
    fillRectGrid(g, 3, 4, 2, 1, '#a89f91')
    fillRectGrid(g, 11, 10, 2, 1, '#a89f91')
    fillRectGrid(g, 6, 13, 2, 1, '#cbd5e1')
    return g
  })

  register('cobble', 'Cobblestone', 'Natural', 8, () => {
    const g = fillNoiseGrid(['#64748b', '#7e8ca0', '#94a3b8'], 33)
    // Irregular fitted cobble stones + dark mortar seams
    const stones = [
      [0, 0, 5, 4], [5, 0, 6, 5], [11, 0, 5, 4],
      [0, 4, 4, 5], [4, 5, 5, 4], [9, 4, 7, 5],
      [0, 9, 6, 4], [6, 9, 5, 4], [11, 9, 5, 4],
      [0, 13, 5, 3], [5, 13, 6, 3], [11, 13, 5, 3],
    ]
    for (let i = 0; i < stones.length; i++) {
      const [sx, sy, sw, sh] = stones[i]
      const body = i % 2 === 0 ? '#94a3b8' : '#7e8ca0'
      fillRectGrid(g, sx, sy, sw, sh, '#475569')
      fillRectGrid(g, sx + 1, sy + 1, Math.max(1, sw - 1), Math.max(1, sh - 1), body)
      setPx(g, sx + 1, sy + 1, '#cbd5e1')
    }
    return g
  })

  register('stone_brick', 'Stone Brick', 'Natural', 8, () => {
    const g = makeEmptyGrid('#475569')
    for (let course = 0; course < 2; course++) {
      const y = course * 8
      const off = course === 0 ? 0 : 8
      for (let b = -1; b < 2; b++) {
        const x = b * 16 + off
        fillRectGrid(g, x + 1, y + 1, 14, 6, '#7e8ca0')
        fillRectGrid(g, x + 1, y + 1, 14, 1, '#cbd5e1')
        fillRectGrid(g, x + 1, y + 1, 1, 6, '#cbd5e1')
        fillRectGrid(g, x + 1, y + 6, 14, 1, '#64748b')
        for (let py = y + 2; py < y + 6; py++) {
          for (let px = x + 2; px < x + 14; px++) {
            if (pxHash(px, py, 37) > 0.66) setPx(g, px, py, '#94a3b8')
          }
        }
      }
    }
    // Subtle weathered crack
    setPx(g, 5, 3, '#475569')
    setPx(g, 6, 4, '#475569')
    setPx(g, 12, 11, '#475569')
    return g
  })

  register('oak_log', 'Oak Log', 'Natural', 12, () => {
    const g = makeEmptyGrid('#6f4624')
    for (let x = 0; x < 16; x++) {
      const stripe = x % 4 === 0 ? '#4c2f17' : x % 4 === 2 ? '#855830' : '#6f4624'
      for (let y = 0; y < 16; y++) {
        const v = pxHash(x, y, 61)
        g[y][x] = v > 0.8 ? '#3e2511' : v < 0.2 ? '#9a683c' : stripe
      }
    }
    return g
  })

  register('oak_plank', 'Oak Plank', 'Natural', 12, () => {
    const g = makeEmptyGrid('#b78343')
    const tones = ['#c89656', '#b78343', '#d6a667', '#a67336']
    for (let row = 0; row < 4; row++) {
      const y0 = row * 4
      for (let y = y0; y < y0 + 3; y++) {
        for (let x = 0; x < 16; x++) {
          g[y][x] = tones[Math.floor(pxHash(x, y, 65 + row) * tones.length)]
        }
      }
      // Dark plank seam + vertical staggered joint
      fillRectGrid(g, 0, y0 + 3, 16, 1, '#7c4e21')
      const jointX = (row * 7 + 4) % 16
      fillRectGrid(g, jointX, y0, 1, 4, '#7c4e21')
      fillRectGrid(g, 0, y0, 16, 1, '#deb378')
      setPx(g, jointX, y0, '#7c4e21')
    }
    return g
  })

  register('leaves', 'Oak Leaves', 'Natural', 3, () => {
    const g = fillNoiseGrid(['#15803d', '#16a34a', '#22c55e', '#14532d', '#4ade80'], 71)
    for (let i = 0; i < 16; i++) {
      const lx = Math.floor(pxHash(i, 1, 72) * 15)
      const ly = Math.floor(pxHash(i, 2, 73) * 15)
      fillRectGrid(g, lx, ly, 2, 1, i % 2 === 0 ? '#052e16' : '#86efac')
    }
    return g
  })

  register('sand', 'Beach Sand', 'Natural', 4, () => {
    const g = fillNoiseGrid(['#f5d782', '#edd071', '#fae29c', '#e3c05f'], 51)
    fillRectGrid(g, 3, 3, 3, 1, '#fef08a')
    fillRectGrid(g, 10, 8, 4, 1, '#d4aa4c')
    fillRectGrid(g, 2, 13, 4, 1, '#d4aa4c')
    return g
  })

  // -------------------- BUILDING (6) --------------------
  register('red_brick', 'Red Brick', 'Building', 1, () => {
    const g = makeEmptyGrid('#e2e8f0')
    const reds = ['#dc2626', '#b91c1c', '#ef4444', '#c2410c']
    for (let row = 0; row < 4; row++) {
      const y = row * 4
      const off = row % 2 === 0 ? 0 : 4
      for (let b = -1; b < 3; b++) {
        const x = b * 8 + off
        const col = reds[Math.floor(pxHash(b + 5, row, 91) * reds.length)]
        fillRectGrid(g, x + 1, y + 1, 7, 3, col)
        fillRectGrid(g, x + 1, y + 1, 7, 1, '#fca5a5')
      }
    }
    return g
  })

  register('birch_plank', 'Birch Plank', 'Building', 14, () => {
    const g = makeEmptyGrid('#f5e6c8')
    const tones = ['#f5e6c8', '#ead4ab', '#faf0dc', '#e2c796']
    for (let row = 0; row < 4; row++) {
      const y0 = row * 4
      for (let y = y0; y < y0 + 3; y++) {
        for (let x = 0; x < 16; x++) {
          g[y][x] = tones[Math.floor(pxHash(x, y, 105 + row) * tones.length)]
        }
      }
      fillRectGrid(g, 0, y0 + 3, 16, 1, '#c49e68')
      const jointX = (row * 6 + 3) % 16
      fillRectGrid(g, jointX, y0, 1, 4, '#c49e68')
    }
    return g
  })

  register('roof_tile', 'Roof Tile', 'Building', 1, () => {
    const g = makeEmptyGrid('#991b1b')
    for (let row = 0; row < 4; row++) {
      const y0 = row * 4
      const off = row % 2 === 0 ? 0 : 2
      fillRectGrid(g, 0, y0, 16, 1, '#f87171')
      fillRectGrid(g, 0, y0 + 1, 16, 2, '#dc2626')
      fillRectGrid(g, 0, y0 + 3, 16, 1, '#7f1d1d')
      for (let x = off; x < 16; x += 4) {
        fillRectGrid(g, x, y0 + 1, 1, 3, '#7f1d1d')
        setPx(g, (x + 2) % 16, y0 + 2, '#b91c1c')
      }
    }
    return g
  })

  register('snow', 'Crisp Snow', 'Building', 14, () => {
    const g = fillNoiseGrid(['#ffffff', '#f8fafc', '#f0f9ff', '#e0f2fe'], 112)
    fillRectGrid(g, 2, 4, 2, 1, '#bae6fd')
    fillRectGrid(g, 11, 9, 2, 1, '#bae6fd')
    fillRectGrid(g, 5, 13, 3, 1, '#dbeafe')
    return g
  })

  register('ice', 'Packed Ice', 'Building', 6, () => {
    const g = fillNoiseGrid(['#38bdf8', '#7dd3fc', '#0ea5e9', '#bae6fd'], 118)
    // Crisp diagonal frost shine streaks
    for (let i = 0; i < 16; i++) {
      setPx(g, i, (i + 2) % 16, '#e0f2fe')
      setPx(g, i, (i + 3) % 16, '#ffffff')
      if (i % 3 === 0) setPx(g, (15 - i), i, '#0284c7')
    }
    fillRectGrid(g, 0, 0, 16, 1, '#bae6fd')
    fillRectGrid(g, 0, 0, 1, 16, '#bae6fd')
    return g
  })

  register('obsidian', 'Obsidian', 'Building', 10, () => {
    const g = fillNoiseGrid(['#0f0720', '#1e1035', '#2e1065', '#170d2b'], 124)
    const shards = [[2, 3], [11, 2], [6, 7], [13, 10], [3, 12], [9, 14]]
    for (const [sx, sy] of shards) {
      fillRectGrid(g, sx, sy, 2, 2, '#4c1d95')
      setPx(g, sx, sy, '#7c3aed')
    }
    return g
  })

  // -------------------- ORES & GEMS (4) --------------------
  register('gold_block', 'Gold Block', 'Ores & Gems', 4, () => {
    const g = makeEmptyGrid('#eab308')
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const diag = (x + y) % 7
        g[y][x] = diag === 0 ? '#fef08a' : diag === 1 ? '#fde047' : diag === 4 ? '#ca8a04' : '#facc15'
      }
    }
    // Shiny metallic bevel frame
    fillRectGrid(g, 0, 0, 16, 1, '#fef9c3')
    fillRectGrid(g, 0, 0, 1, 16, '#fef9c3')
    fillRectGrid(g, 0, 15, 16, 1, '#b45309')
    fillRectGrid(g, 15, 0, 1, 16, '#b45309')
    fillRectGrid(g, 2, 2, 12, 1, '#fef08a')
    fillRectGrid(g, 2, 13, 12, 1, '#ca8a04')
    return g
  })

  register('diamond_ore', 'Diamond Ore', 'Ores & Gems', 6, () => {
    const g = fillNoiseGrid(['#64748b', '#7e8ca0', '#94a3b8', '#475569'], 135)
    const gems = [
      [2, 2, 3, 2], [10, 3, 3, 3], [5, 7, 3, 3],
      [11, 10, 3, 2], [2, 12, 3, 2], [8, 13, 2, 2],
    ]
    for (const [gx, gy, gw, gh] of gems) {
      fillRectGrid(g, gx, gy, gw, gh, '#0891b2')
      fillRectGrid(g, gx, gy, Math.max(1, gw - 1), Math.max(1, gh - 1), '#22d3ee')
      setPx(g, gx, gy, '#ecfeff')
    }
    return g
  })

  register('emerald', 'Emerald Block', 'Ores & Gems', 3, () => {
    const g = makeEmptyGrid('#10b981')
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const ring = Math.min(x, y, 15 - x, 15 - y)
        g[y][x] =
          ring === 0 ? '#047857'
            : ring === 1 ? '#6ee7b7'
              : ring === 2 ? '#10b981'
                : ring === 4 ? '#059669'
                  : ring >= 6 ? '#34d399'
                    : '#10b981'
      }
    }
    fillRectGrid(g, 3, 3, 3, 1, '#ecfdf5')
    fillRectGrid(g, 3, 3, 1, 3, '#ecfdf5')
    return g
  })

  register('magma', 'Magma Rock', 'Ores & Gems', 9, () => {
    const g = fillNoiseGrid(['#450a0a', '#7f1d1d', '#3b0712'], 142)
    // Glowing lava cracks
    const cracks = [
      [1, 2, 5, 2], [5, 3, 4, 2], [9, 2, 5, 2],
      [2, 8, 6, 2], [7, 9, 5, 2], [11, 7, 4, 2],
      [3, 13, 5, 2], [9, 13, 5, 2],
    ]
    for (const [cx, cy, cw, ch] of cracks) {
      fillRectGrid(g, cx, cy, cw, ch, '#ea580c')
      fillRectGrid(g, cx + 1, cy, Math.max(1, cw - 2), 1, '#facc15')
      setPx(g, cx + 1, cy, '#fef9c3')
    }
    return g
  })

  // -------------------- TECH & VEHICLES (6) --------------------
  register('metal_plate', 'Metal Plate', 'Tech & Vehicles', 8, () => {
    const g = makeEmptyGrid('#94a3b8')
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const d = (x + y) % 6
        g[y][x] = d === 0 ? '#cbd5e1' : d === 3 ? '#64748b' : '#94a3b8'
      }
    }
    fillRectGrid(g, 0, 0, 16, 1, '#e2e8f0')
    fillRectGrid(g, 0, 0, 1, 16, '#e2e8f0')
    fillRectGrid(g, 0, 15, 16, 1, '#475569')
    fillRectGrid(g, 15, 0, 1, 16, '#475569')
    // 4 industrial corner rivets
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
      setPx(g, rx, ry, '#334155')
      setPx(g, rx, ry - 1, '#f8fafc')
    }
    return g
  })

  register('carbon', 'Carbon Fiber', 'Tech & Vehicles', 5, () => {
    const g = makeEmptyGrid('#1e293b')
    const weave = ['#0f172a', '#1e293b', '#334155', '#475569']
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const idx = (Math.floor(x / 2) + y) % 4
        g[y][x] = weave[idx]
      }
    }
    return g
  })

  register('checker', 'Checker Flag', 'Tech & Vehicles', 14, () => {
    const g = makeEmptyGrid('#f8fafc')
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const dark = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0
        if (dark) {
          g[y][x] = pxHash(x, y, 161) > 0.65 ? '#334155' : '#0f172a'
        } else {
          g[y][x] = pxHash(x, y, 162) > 0.65 ? '#e2e8f0' : '#ffffff'
        }
      }
    }
    return g
  })

  register('space_hull', 'Space Hull', 'Tech & Vehicles', 14, () => {
    const g = fillNoiseGrid(['#f8fafc', '#ffffff', '#f1f5f9'], 171)
    // Ceramic shuttle panel seams
    fillRectGrid(g, 0, 0, 16, 1, '#cbd5e1')
    fillRectGrid(g, 0, 8, 16, 1, '#cbd5e1')
    fillRectGrid(g, 0, 0, 1, 16, '#cbd5e1')
    fillRectGrid(g, 8, 0, 1, 8, '#cbd5e1')
    fillRectGrid(g, 12, 8, 1, 8, '#cbd5e1')
    // Tech accent lights & rivets
    fillRectGrid(g, 2, 2, 3, 1, '#38bdf8')
    fillRectGrid(g, 10, 10, 3, 1, '#f97316')
    setPx(g, 6, 6, '#64748b')
    setPx(g, 14, 6, '#64748b')
    return g
  })

  register('circuit', 'Tech Circuit', 'Tech & Vehicles', 6, () => {
    const g = fillNoiseGrid(['#0f172a', '#042f2e', '#111827'], 181)
    // Crisp glowing cyan & gold circuit traces
    fillRectGrid(g, 2, 3, 10, 1, '#06b6d4')
    fillRectGrid(g, 11, 3, 1, 7, '#06b6d4')
    fillRectGrid(g, 4, 8, 7, 1, '#22d3ee')
    fillRectGrid(g, 4, 8, 1, 6, '#22d3ee')
    fillRectGrid(g, 7, 13, 7, 1, '#4ade80')
    fillRectGrid(g, 1, 11, 2, 1, '#4ade80')
    // Gold microchip & solder pads
    fillRectGrid(g, 6, 5, 4, 2, '#eab308')
    for (const [nx, ny] of [[2, 3], [11, 9], [4, 13], [13, 13]]) {
      fillRectGrid(g, nx, ny, 2, 2, '#facc15')
    }
    return g
  })

  register('wool', 'Soft Wool', 'Tech & Vehicles', 14, () => {
    const g = makeEmptyGrid('#f8fafc')
    const yarn = ['#ffffff', '#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1']
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const stitch = ((x % 4 === 0 ? 2 : 0) + (y % 4 === 2 ? 2 : 0) + Math.floor(pxHash(x, y, 191) * 2)) % yarn.length
        g[y][x] = yarn[stitch]
      }
    }
    return g
  })

  return specs
}

export const TEXTURE_PRESETS = buildPresetSpecs()
export const TEXTURE_PRESET_BY_ID = Object.fromEntries(
  TEXTURE_PRESETS.map((p) => [p.id, p])
)
export const TEXTURE_PRESET_IDS = new Set(TEXTURE_PRESETS.map((p) => p.id))

/**
 * Renders any built-in preset ID through `compileTextureRows` into
 * `{ id, name, category, palette, rows, grid, rgba }`.
 */
export function renderPresetGrid(id) {
  const preset = TEXTURE_PRESET_BY_ID[id]
  if (!preset) return null
  const grid = compileTextureRows(preset)
  if (!grid) return null
  return {
    id: preset.id,
    name: preset.name,
    category: preset.category,
    palette: preset.palette,
    rows: preset.rows,
    grid,
    rgba: gridToRgba(grid),
  }
}

// ============================================================================
// 14 Textured Crayon Colors (color: 1..14)
// ============================================================================
const crayonDefCache = new Map()

/**
 * Builds a tactile 16×16 Minecraft subtle pixel-grain & beveled block texture
 * for any EditBird 2 crayon color (`1..14`).
 */
export function buildCrayonTextureDef(colorIdx = 1) {
  const idx = clampColorIndex(colorIdx) || 1
  if (crayonDefCache.has(idx)) return crayonDefCache.get(idx)

  const base = normalizeHexColor(COLORS[idx] || '#42a5f5')
  // Special handling for very dark (Black = 5) and very light (White = 14) crayons
  const hi = idx === 14 ? '#ffffff' : idx === 5 ? lightenHex(base, 0.2) : lightenHex(base, 0.2)
  const light = idx === 14 ? '#f8fafc' : lightenHex(base, 0.1)
  const mid = base
  const shade = idx === 5 ? '#171717' : darkenHex(base, 0.09)
  const deep = idx === 5 ? '#0a0a0a' : darkenHex(base, 0.2)

  const grain = [mid, mid, light, shade]
  const grid = makeEmptyGrid(mid)

  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      if (x === 0 || y === 0) {
        grid[y][x] = x === 15 || y === 15 ? mid : hi
      } else if (x === 15 || y === 15) {
        grid[y][x] = deep
      } else {
        const h = pxHash(x, y, 300 + idx * 17)
        grid[y][x] = grain[Math.floor(h * grain.length) % grain.length]
      }
    }
  }
  // Subtle Minecraft-style pixel accents inside face
  fillRectGrid(grid, 3, 3, 2, 1, hi)
  fillRectGrid(grid, 10, 11, 2, 1, deep)

  const packed = gridToPaletteRows(grid)
  const def = {
    id: `crayon:${idx}`,
    key: '',
    name: `${COLOR_NAMES[idx] || 'Color'} Block`,
    category: 'Crayon',
    defaultColor: idx,
    primaryColor: base,
    palette: packed.palette,
    rows: packed.rows,
    isCrayon: true,
  }
  crayonDefCache.set(idx, def)
  return def
}

// ============================================================================
// Custom / Community AI Texture Normalizer & Resolver
// ============================================================================

/**
 * Validates and normalizes a custom/community AI texture object:
 * `{ key, id, name, prompt, author, palette, rows, likes, liked, uses }`.
 * Enforces strict `#rrggbb` hex colors, 16×16 grid, and >= 2 distinct colors.
 */
export function normalizeCustomTexture(raw) {
  if (!raw || typeof raw !== 'object') return null
  const inner = raw.texture && typeof raw.texture === 'object' ? { ...raw, ...raw.texture } : raw
  const grid = compileTextureRows(inner)
  if (!grid) return null

  const packed = gridToPaletteRows(grid)
  if (!packed || packed.palette.length < 2) return null

  const rawIdStr = String(inner.id ?? inner.texture_id ?? inner.key ?? '').trim()
  const rawKeyStr = String(inner.key ?? '').trim()
  const source = inner.source === 'local' || rawKeyStr.startsWith('local:') || rawIdStr.startsWith('local:')
    ? 'local'
    : 'ai'

  let key = sanitizeTextureId(rawKeyStr)
  if (!key || (!key.startsWith('ai:') && !key.startsWith('local:'))) {
    const baseSlug = sanitizeTextureId(rawIdStr.replace(/^(ai|local):/i, ''))
    if (baseSlug) {
      key = `${source}:${baseSlug}`.slice(0, 48)
    } else {
      const h = strHash(JSON.stringify(packed.rows)).toString(36).slice(0, 8)
      key = `${source}:tex_${h}`
    }
  }

  const cleanId = rawIdStr
    ? rawIdStr.replace(/^(ai|local):/i, '').slice(0, 48) || key
    : key.replace(/^(ai|local):/i, '')

  const prompt = String(inner.prompt || inner.description || inner.name || 'Custom Texture')
    .trim()
    .slice(0, 120)
  const name = String(inner.name || inner.title || prompt || 'AI Texture')
    .trim()
    .slice(0, 28)

  return {
    key,
    id: cleanId,
    name: name || 'AI Texture',
    prompt,
    author: String(inner.author || inner.author_name || 'Builder').trim().slice(0, 18) || 'Builder',
    palette: packed.palette,
    rows: packed.rows,
    likes: Math.max(0, Number(inner.likes ?? inner.likes_count ?? inner.like_count ?? 0) || 0),
    liked: Boolean(inner.liked ?? inner.liked_by_me ?? false),
    uses: Math.max(0, Number(inner.uses ?? inner.use_count ?? inner.uses_count ?? 0) || 0),
    primaryColor: dominantColorOfGrid(grid),
    source,
    createdAt: inner.created_at
      ? Date.parse(inner.created_at) || Date.now()
      : Number(inner.createdAt) || Date.now(),
  }
}

/**
 * Resolves a block's `{ texture, color }` into a concrete `texDef` ready to render.
 */
export function resolveTextureDef(textureKey, colorIdx = 1, customTextures = null) {
  const clean = sanitizeTextureId(textureKey)
  if (clean) {
    if (TEXTURE_PRESET_BY_ID[clean]) {
      return TEXTURE_PRESET_BY_ID[clean]
    }
    if (customTextures) {
      const entry =
        customTextures instanceof Map ? customTextures.get(clean) : customTextures[clean]
      if (entry && entry.palette && entry.rows) {
        return entry
      }
    }
  }
  return buildCrayonTextureDef(colorIdx)
}

// ============================================================================
// Hue-Preserving Luminance Tint Baker (for neutral structural presets)
// ============================================================================
export const TINTABLE_TEXTURE_IDS = new Set([
  'wool',
  'metal_plate',
  'space_hull',
  'checker',
  'cobble',
  'stone_brick',
  'snow',
])

function srgbChannelToLinear(v) {
  const c = Math.max(0, Math.min(1, v / 255))
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function linearChannelToSrgb(v) {
  const c = Math.max(0, Math.min(1, v))
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
  return Math.max(0, Math.min(255, Math.round(s * 255)))
}

function hexToLinearRgb(hex) {
  const { r, g, b } = hexToRgb(hex)
  return [srgbChannelToLinear(r), srgbChannelToLinear(g), srgbChannelToLinear(b)]
}

function linearLuminance([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const tintedDefCache = new Map()

/**
 * Bakes a crayon/hex color directly into a neutral preset's 16×16 pixel grid by
 * scaling the target linear RGB by each pixel's relative luminance. The resulting
 * texture carries the final color (so materials must use pure white `0xffffff`).
 * Fixed-color presets (red_brick, oak_plank, grass, gold_block, etc.) return unchanged.
 */
export function buildTintedTextureDef(texDef, targetHex) {
  if (!texDef || !TINTABLE_TEXTURE_IDS.has(texDef.id)) return texDef
  const cleanHex = normalizeHexColor(targetHex)
  if (!cleanHex) return texDef
  const cacheKey = `${texDef.id}|${cleanHex}`
  if (tintedDefCache.has(cacheKey)) return tintedDefCache.get(cacheKey)

  const grid = compileTextureRows(texDef)
  if (!grid) return texDef

  const targetLin = hexToLinearRgb(cleanHex)
  const baseLin = hexToLinearRgb(texDef.primaryColor || '#f8fafc')
  const baseLuma = Math.max(0.08, linearLuminance(baseLin))

  const outGrid = grid.map((row) =>
    row.map((hex) => {
      const lin = hexToLinearRgb(hex)
      const luma = linearLuminance(lin)
      if (texDef.id === 'checker') {
        if (luma > 0.45) return luma > 0.85 ? '#ffffff' : '#e2e8f0'
        const scale = 0.82 + Math.min(1, luma / 0.08) * 0.12
        return rgbToHex(
          linearChannelToSrgb(targetLin[0] * scale),
          linearChannelToSrgb(targetLin[1] * scale),
          linearChannelToSrgb(targetLin[2] * scale)
        )
      }
      const ratio = Math.max(0.36, Math.min(1.24, luma / baseLuma))
      return rgbToHex(
        linearChannelToSrgb(targetLin[0] * ratio),
        linearChannelToSrgb(targetLin[1] * ratio),
        linearChannelToSrgb(targetLin[2] * ratio)
      )
    })
  )

  const packed = gridToPaletteRows(outGrid)
  const tinted = {
    ...texDef,
    id: `${texDef.id}|${cleanHex}`,
    name: `${texDef.name} (${cleanHex})`,
    primaryColor: cleanHex,
    palette: packed.palette,
    rows: packed.rows,
    tintedFrom: texDef.id,
  }
  tintedDefCache.set(cacheKey, tinted)
  return tinted
}

export function getTextureLabel(textureKey, colorIdx = 1, customTextures = null) {
  const clean = sanitizeTextureId(textureKey)
  if (clean) {
    if (TEXTURE_PRESET_BY_ID[clean]) return TEXTURE_PRESET_BY_ID[clean].name
    const entry = customTextures
      ? (customTextures instanceof Map ? customTextures.get(clean) : customTextures[clean])
      : null
    if (entry?.name) return `✨ ${entry.name}`
  }
  return `${COLOR_NAMES[clampColorIndex(colorIdx) || 1] || 'Red'} Crayon`
}

// ============================================================================
// Browser Preview Data URLs & Three.js CanvasTexture Factory
// ============================================================================
const previewUrlCache = new Map()
let sharedPreviewCanvas = null

function texCacheKey(texDef) {
  if (!texDef) return 'empty'
  if (texDef.id && (TEXTURE_PRESET_BY_ID[texDef.id] || String(texDef.id).startsWith('crayon:'))) {
    return `builtin:${texDef.id}`
  }
  return `${texDef.key || texDef.id || 'custom'}:${(texDef.rows || []).join('')}`
}

/**
 * Generates a tiny 16×16 data URL for crisp `image-rendering: pixelated` UI swatches.
 * Uses `<canvas>` PNG in browsers and crisp SVG data URL when called in Node.
 */
export function makeTexturePreviewDataUrl(texDef) {
  const resolved = texDef && texDef.rows ? texDef : buildCrayonTextureDef(1)
  const cKey = texCacheKey(resolved)
  if (previewUrlCache.has(cKey)) return previewUrlCache.get(cKey)

  const grid = compileTextureRows(resolved) || compileTextureRows(buildCrayonTextureDef(1))
  let url = ''

  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    if (!sharedPreviewCanvas) {
      sharedPreviewCanvas = document.createElement('canvas')
      sharedPreviewCanvas.width = TEXTURE_SIZE
      sharedPreviewCanvas.height = TEXTURE_SIZE
    }
    const ctx = sharedPreviewCanvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingEnabled = false
      for (let y = 0; y < TEXTURE_SIZE; y++) {
        for (let x = 0; x < TEXTURE_SIZE; x++) {
          ctx.fillStyle = grid[y][x]
          ctx.fillRect(x, y, 1, 1)
        }
      }
      url = sharedPreviewCanvas.toDataURL('image/png')
    }
  }

  if (!url) {
    // Pure Node fallback: compact 16x16 SVG data URL
    const rects = []
    for (let y = 0; y < TEXTURE_SIZE; y++) {
      let x = 0
      while (x < TEXTURE_SIZE) {
        const col = grid[y][x]
        let w = 1
        while (x + w < TEXTURE_SIZE && grid[y][x + w] === col) w++
        rects.push(`<rect x="${x}" y="${y}" width="${w}" height="1" fill="${col}"/>`)
        x += w
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects.join('')}</svg>`
    url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }

  if (previewUrlCache.size > 400) previewUrlCache.clear()
  previewUrlCache.set(cKey, url)
  return url
}

/**
 * Creates a crisp 16×16 NearestFilter `THREE.CanvasTexture` (or `THREE.DataTexture`
 * if `document` is absent in headless Node tests).
 */
export function createThreeBlockTexture(THREE, texDef) {
  if (!THREE) return null
  const resolved = texDef && texDef.rows ? texDef : buildCrayonTextureDef(1)
  const grid = compileTextureRows(resolved) || compileTextureRows(buildCrayonTextureDef(1))

  let tex
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas')
    canvas.width = TEXTURE_SIZE
    canvas.height = TEXTURE_SIZE
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false
    for (let y = 0; y < TEXTURE_SIZE; y++) {
      for (let x = 0; x < TEXTURE_SIZE; x++) {
        ctx.fillStyle = grid[y][x]
        ctx.fillRect(x, y, 1, 1)
      }
    }
    tex = new THREE.CanvasTexture(canvas)
  } else {
    const rgba = gridToRgba(grid)
    tex = new THREE.DataTexture(rgba, TEXTURE_SIZE, TEXTURE_SIZE, THREE.RGBAFormat)
  }

  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  if (THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace
  }
  tex.needsUpdate = true
  return tex
}

// ============================================================================
// Smart Local AI Texture Fallback (`generateLocalAiTexture`)
// ============================================================================
const PROMPT_COLOR_WORDS = [
  { re: /\b(red|crimson|ruby|scarlet|cherry|strawberry)\b/i, hex: '#dc2626' },
  { re: /\b(blue|sapphire|ocean|cobalt|navy|azure)\b/i, hex: '#2563eb' },
  { re: /\b(green|emerald|jade|forest|jungle|moss)\b/i, hex: '#16a34a' },
  { re: /\b(gold|golden|yellow|amber|honey|sun)\b/i, hex: '#eab308' },
  { re: /\b(purple|violet|amethyst|royal|plum)\b/i, hex: '#7c3aed' },
  { re: /\b(pink|rose|bubblegum|cotton candy|sakura)\b/i, hex: '#ec4899' },
  { re: /\b(orange|tangerine|copper|rust|sunset)\b/i, hex: '#f97316' },
  { re: /\b(cyan|aqua|teal|turquoise|frost)\b/i, hex: '#06b6d4' },
  { re: /\b(lime|slime|acid|chartreuse)\b/i, hex: '#84cc16' },
  { re: /\b(black|shadow|dark|midnight|onyx|charcoal)\b/i, hex: '#1e293b' },
  { re: /\b(white|pearl|ivory|cloud|milk)\b/i, hex: '#f8fafc' },
  { re: /\b(brown|chocolate|cocoa|coffee|walnut)\b/i, hex: '#78350f' },
  { re: /\b(silver|gray|grey|steel|chrome|iron)\b/i, hex: '#94a3b8' },
]

const SEEDED_FALLBACK_BASES = [
  ['#2563eb', '#38bdf8'],
  ['#7c3aed', '#f472b6'],
  ['#059669', '#a3e635'],
  ['#dc2626', '#facc15'],
  ['#ea580c', '#fde047'],
  ['#0891b2', '#a78bfa'],
]

function extractPromptColors(lower, seed) {
  const hits = []
  for (const item of PROMPT_COLOR_WORDS) {
    if (item.re.test(lower)) hits.push(item.hex)
  }
  if (hits.length >= 2) return [hits[0], hits[1]]
  if (hits.length === 1) {
    const primary = hits[0]
    const secondary = primary === '#f8fafc' ? '#38bdf8' : lightenHex(primary, 0.38)
    return [primary, secondary]
  }
  return SEEDED_FALLBACK_BASES[seed % SEEDED_FALLBACK_BASES.length]
}

function titleCasePrompt(prompt) {
  const clean = String(prompt || '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 26)
  if (!clean) return 'Magic Pixel Block'
  return clean
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ')
    .slice(0, 26)
}

/**
 * Deterministic 16×16 Minecraft pixel-art generator for offline / fallback AI textures.
 */
export function generateLocalAiTexture(prompt, author = 'Builder') {
  const cleanPrompt = String(prompt || 'magic crystal').trim().slice(0, 100) || 'magic crystal'
  const lower = cleanPrompt.toLowerCase()
  const seed = strHash(lower)
  const [colA, colB] = extractPromptColors(lower, seed)
  let grid

  if (/\b(rainbow)\b/.test(lower) && /\b(check|checker|plaid|tile)\b/.test(lower)) {
    const rainbow = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#8b5cf6']
    grid = makeEmptyGrid('#0f172a')
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const cx = Math.floor(x / 4)
        const cy = Math.floor(y / 4)
        if ((cx + cy) % 2 === 0) {
          const base = rainbow[(cx + cy * 2) % rainbow.length]
          grid[y][x] = (x % 4 === 0 || y % 4 === 0) ? lightenHex(base, 0.25) : base
        } else {
          grid[y][x] = pxHash(x, y, seed) > 0.6 ? '#1e293b' : '#0f172a'
        }
      }
    }
  } else if (/\b(rainbow|pride|prism)\b/.test(lower)) {
    const bands = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899']
    grid = makeEmptyGrid(bands[0])
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const bIdx = Math.floor(((x + y) % 16) / 2)
        const c = bands[bIdx % bands.length]
        grid[y][x] = pxHash(x, y, seed) > 0.72 ? lightenHex(c, 0.22) : c
      }
    }
  } else if (/\b(dragon|scale|scales|serpent|reptile)\b/.test(lower)) {
    const base = PROMPT_COLOR_WORDS.some((w) => w.re.test(lower)) ? colA : '#10b981'
    const dark = darkenHex(base, 0.42)
    const mid = darkenHex(base, 0.14)
    const bright = lightenHex(base, 0.28)
    const rim = lightenHex(base, 0.5)
    grid = makeEmptyGrid(mid)
    for (let y = 0; y < 16; y++) {
      const row = Math.floor(y / 4)
      const ly = y % 4
      const off = row % 2 === 0 ? 0 : 2
      for (let x = 0; x < 16; x++) {
        const lx = (x + off) % 4
        if (ly === 3 || (ly === 2 && (lx === 0 || lx === 3))) {
          grid[y][x] = dark
        } else if (ly === 0 && (lx === 1 || lx === 2)) {
          grid[y][x] = rim
        } else if (ly === 1 && (lx === 1 || lx === 2)) {
          grid[y][x] = bright
        } else {
          grid[y][x] = base
        }
      }
    }
  } else if (/\b(lava|magma|fire|molten|volcano|inferno)\b/.test(lower)) {
    grid = fillNoiseGrid(['#3b0712', '#450a0a', '#7f1d1d'], seed)
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const wave = Math.sin((x + (seed % 7)) * 0.65) + Math.cos((y + (seed % 5)) * 0.65)
        if (wave > 0.85) grid[y][x] = '#fef08a'
        else if (wave > 0.45) grid[y][x] = '#facc15'
        else if (wave > 0.05) grid[y][x] = '#f97316'
        else if (wave > -0.25) grid[y][x] = '#dc2626'
      }
    }
  } else if (/\b(emerald)\b/.test(lower)) {
    grid = compileTextureRows(TEXTURE_PRESET_BY_ID.emerald)
  } else if (/\b(ice|crystal|diamond|frost|glacier|gem)\b/.test(lower)) {
    const base = PROMPT_COLOR_WORDS.some((w) => w.re.test(lower)) ? colA : '#06b6d4'
    const deep = darkenHex(base, 0.3)
    const light = lightenHex(base, 0.35)
    const shine = '#ffffff'
    grid = fillNoiseGrid([base, deep, light], seed)
    for (let i = 0; i < 16; i++) {
      setPx(grid, i, i, light)
      setPx(grid, (i + 1) % 16, i, shine)
      setPx(grid, 15 - i, i, deep)
    }
    fillRectGrid(grid, 0, 0, 16, 1, light)
    fillRectGrid(grid, 0, 0, 1, 16, light)
  } else if (/\b(cheese|cheddar|swiss)\b/.test(lower)) {
    grid = fillNoiseGrid(['#facc15', '#fde047', '#eab308'], seed)
    const holes = [[2, 2, 3, 3], [10, 3, 3, 2], [6, 8, 4, 3], [1, 12, 3, 2], [12, 12, 3, 3]]
    for (const [hx, hy, hw, hh] of holes) {
      fillRectGrid(grid, hx, hy, hw, hh, '#ca8a04')
      fillRectGrid(grid, hx, hy, Math.max(1, hw - 1), Math.max(1, hh - 1), '#a16207')
    }
  } else if (/\b(bamboo|sugar ?cane|reed)\b/.test(lower)) {
    grid = makeEmptyGrid('#22c55e')
    for (let x = 0; x < 16; x++) {
      const col = x % 4 === 0 ? '#14532d' : x % 4 === 1 ? '#86efac' : x % 4 === 2 ? '#22c55e' : '#16a34a'
      for (let y = 0; y < 16; y++) grid[y][x] = col
    }
    for (const ny of [4, 11]) {
      fillRectGrid(grid, 0, ny, 16, 1, '#dcfce7')
      fillRectGrid(grid, 0, ny + 1, 16, 1, '#15803d')
    }
  } else if (/\b(watermelon|melon)\b/.test(lower)) {
    grid = makeEmptyGrid('#ef4444')
    // Rind along bottom + crisp ruby flesh with black seeds!
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 16; x++) {
        grid[y][x] = pxHash(x, y, seed) > 0.55 ? '#f43f5e' : '#ef4444'
      }
    }
    for (const [sx, sy] of [[3, 3], [9, 2], [13, 5], [5, 7], [11, 8], [2, 9]]) {
      fillRectGrid(grid, sx, sy, 1, 2, '#1e293b')
    }
    fillRectGrid(grid, 0, 12, 16, 1, '#bbf7d0')
    fillRectGrid(grid, 0, 13, 16, 1, '#4ade80')
    for (let x = 0; x < 16; x++) {
      const rind = x % 4 < 2 ? '#15803d' : '#22c55e'
      setPx(grid, x, 14, rind)
      setPx(grid, x, 15, rind)
    }
  } else if (/\b(galaxy|nebula|star|space|cosmic|cosmos)\b/.test(lower)) {
    grid = fillNoiseGrid(['#090418', '#1e1b4b', '#312e81', '#170d2e'], seed)
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const swirl = Math.sin((x - y) * 0.45) + Math.cos((x + y) * 0.32)
        if (swirl > 1.05) grid[y][x] = '#ec4899'
        else if (swirl > 0.55) grid[y][x] = '#9333ea'
        else if (swirl > 0.2) grid[y][x] = '#4338ca'
      }
    }
    for (const [sx, sy, sc] of [[2, 2, '#ffffff'], [12, 3, '#fef08a'], [7, 6, '#38bdf8'], [3, 11, '#ffffff'], [13, 12, '#fef08a'], [9, 14, '#ffffff']]) {
      setPx(grid, sx, sy, sc)
    }
  } else if (/\b(circuit|neon|tech|cyber|matrix|robot)\b/.test(lower)) {
    const trace = PROMPT_COLOR_WORDS.some((w) => w.re.test(lower)) ? colA : '#22d3ee'
    const node = lightenHex(trace, 0.45)
    grid = fillNoiseGrid(['#0f172a', '#111827', '#1e293b'], seed)
    fillRectGrid(grid, 1, 2, 11, 1, trace)
    fillRectGrid(grid, 11, 2, 1, 8, trace)
    fillRectGrid(grid, 4, 7, 7, 1, colB)
    fillRectGrid(grid, 4, 7, 1, 7, colB)
    fillRectGrid(grid, 7, 13, 8, 1, trace)
    for (const [nx, ny] of [[1, 2], [11, 9], [4, 13], [13, 13], [7, 5]]) {
      fillRectGrid(grid, nx, ny, 2, 2, node)
    }
  } else if (/\b(brick|stone|masonry|wall|castle)\b/.test(lower)) {
    const base = PROMPT_COLOR_WORDS.some((w) => w.re.test(lower)) ? colA : '#b45309'
    const mortar = lightenHex(base, 0.65)
    const shade = darkenHex(base, 0.22)
    const hi = lightenHex(base, 0.24)
    grid = makeEmptyGrid(mortar)
    for (let row = 0; row < 4; row++) {
      const y = row * 4
      const off = row % 2 === 0 ? 0 : 4
      for (let b = -1; b < 3; b++) {
        const x = b * 8 + off
        fillRectGrid(grid, x + 1, y + 1, 7, 3, (b + row) % 2 === 0 ? base : shade)
        fillRectGrid(grid, x + 1, y + 1, 7, 1, hi)
      }
    }
  } else if (/\b(camo|camouflage|army|jungle)\b/.test(lower)) {
    const base = PROMPT_COLOR_WORDS.some((w) => w.re.test(lower)) ? colA : '#166534'
    const camo = [
      base,
      darkenHex(base, 0.38),
      lightenHex(base, 0.28),
      '#713f12',
    ]
    grid = makeEmptyGrid(camo[0])
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const bx = Math.floor(x / 3)
        const by = Math.floor(y / 3)
        const idx = Math.floor(pxHash(bx, by, seed) * camo.length) % camo.length
        grid[y][x] = camo[idx]
      }
    }
  } else if (/\b(check|checker|chess|plaid)\b/.test(lower)) {
    const colorHits = PROMPT_COLOR_WORDS.filter((w) => w.re.test(lower))
    const a = colorHits.length >= 1 ? colorHits[0].hex : '#0f172a'
    const b = colorHits.length >= 2 ? colorHits[1].hex : '#f8fafc'
    grid = makeEmptyGrid(a)
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const even = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0
        const c = even ? a : b
        grid[y][x] = pxHash(x, y, seed) > 0.7 ? lightenHex(c, 0.15) : c
      }
    }
  } else if (/\b(wood|bark|plank|timber|oak|pine)\b/.test(lower)) {
    const base = PROMPT_COLOR_WORDS.some((w) => w.re.test(lower)) ? colA : '#92400e'
    const seam = darkenHex(base, 0.35)
    const hi = lightenHex(base, 0.22)
    const mid = lightenHex(base, 0.08)
    grid = makeEmptyGrid(base)
    for (let row = 0; row < 4; row++) {
      const y0 = row * 4
      for (let y = y0; y < y0 + 3; y++) {
        for (let x = 0; x < 16; x++) {
          grid[y][x] = pxHash(x, y, seed + row) > 0.5 ? mid : base
        }
      }
      fillRectGrid(grid, 0, y0, 16, 1, hi)
      fillRectGrid(grid, 0, y0 + 3, 16, 1, seam)
      fillRectGrid(grid, (row * 5 + 3) % 16, y0, 1, 4, seam)
    }
  } else {
    // Seeded Minecraft chiseled / mosaic / crystal ore pattern using extracted colors
    const deep = darkenHex(colA, 0.3)
    const light = lightenHex(colA, 0.25)
    const accentHi = lightenHex(colB, 0.25)
    const style = seed % 3
    grid = fillNoiseGrid([colA, deep, light], seed)

    if (style === 0) {
      // Chiseled rune block with glowing accent core
      fillRectGrid(grid, 0, 0, 16, 1, light)
      fillRectGrid(grid, 0, 0, 1, 16, light)
      fillRectGrid(grid, 0, 15, 16, 1, deep)
      fillRectGrid(grid, 15, 0, 1, 16, deep)
      fillRectGrid(grid, 3, 3, 10, 10, deep)
      fillRectGrid(grid, 4, 4, 8, 8, colB)
      fillRectGrid(grid, 6, 6, 4, 4, accentHi)
    } else if (style === 1) {
      // Sparkling ore nuggets
      for (const [ox, oy] of [[2, 2], [10, 3], [5, 7], [11, 11], [3, 12]]) {
        fillRectGrid(grid, ox, oy, 3, 2, colB)
        setPx(grid, ox, oy, accentHi)
      }
    } else {
      // Diagonal pixel mosaic stripes
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const m = (x + y + (seed % 4)) % 6
          if (m === 0) grid[y][x] = colB
          else if (m === 1) grid[y][x] = accentHi
        }
      }
    }
  }

  const packed = gridToPaletteRows(grid)
  const slug = cleanPrompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'pixel'
  const hashTag = seed.toString(36).slice(0, 5)
  const key = `local:${slug}_${hashTag}`.slice(0, 48)

  return normalizeCustomTexture({
    key,
    id: key,
    name: titleCasePrompt(cleanPrompt),
    prompt: cleanPrompt,
    author,
    palette: packed.palette,
    rows: packed.rows,
    likes: 0,
    liked: false,
    uses: 1,
    source: 'local',
  })
}
