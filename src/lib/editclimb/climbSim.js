/**
 * Deterministic 50 Hz vertical tower climber simulation engine for EditClimb.
 * Pure JS with zero DOM dependencies so Node verification and browser runtime
 * execute the exact same math bit-for-bit.
 */
import { clampColorIndex, getColor, darkenHex } from '../editdash/palette.js'

export const DT = 0.02 // 50 Hz fixed timestep
export const GRID_COLS = 12
export const MIN_HEIGHT = 40
export const MAX_HEIGHT = 90
export const MAX_SIM_TICKS = 6000 // 120 seconds safety cap
export const DEBRIS_LIFETIME = 0.9

export const VALID_TILE_TYPES = new Set([
  'platform',
  'crumbly',
  'moving',
  'spring',
  'jetpack',
  'monster',
  'star',
  'goal',
])

export const THEME_ORDER = ['sunny', 'clouds', 'candy', 'space']

export const CLIMB_THEMES = {
  sunny: {
    id: 'sunny',
    name: 'Sunny Sky',
    skyBottom: '#8fdcf6',
    skyMid: '#5ec7f2',
    skyTop: '#2a9df4',
    cloud: '#ffffff',
    cloudShade: '#d7eef8',
    hillFar: '#b9e7e0',
    hillNear: '#a6dccb',
    grassTop: '#4f9a2f',
    grass: '#8fd14f',
    grassStripe: '#b6e36a',
    stars: false,
  },
  clouds: {
    id: 'clouds',
    name: 'Cloud Kingdom',
    skyBottom: '#b3e5fc',
    skyMid: '#90caf9',
    skyTop: '#5c6bc0',
    cloud: '#ffffff',
    cloudShade: '#e1f5fe',
    hillFar: '#d1c4e9',
    hillNear: '#b39ddb',
    grassTop: '#5c6bc0',
    grass: '#9fa8da',
    grassStripe: '#c5cae9',
    stars: true,
  },
  candy: {
    id: 'candy',
    name: 'Candy Tower',
    skyBottom: '#ffe0f0',
    skyMid: '#ffb8e0',
    skyTop: '#ce93d8',
    cloud: '#ffffff',
    cloudShade: '#f8bbd0',
    hillFar: '#f499ce',
    hillNear: '#e377ba',
    grassTop: '#c2185b',
    grass: '#f06292',
    grassStripe: '#f8bbd0',
    stars: false,
  },
  space: {
    id: 'space',
    name: 'Starlight Space',
    skyBottom: '#1c1646',
    skyMid: '#120d31',
    skyTop: '#07051a',
    cloud: '#3b2e85',
    cloudShade: '#261d5c',
    hillFar: '#281e5c',
    hillNear: '#3b2880',
    grassTop: '#00e5ff',
    grass: '#1e1b4b',
    grassStripe: '#3730a3',
    stars: true,
  },
}

export function getClimbTheme(themeId) {
  return CLIMB_THEMES[themeId] || CLIMB_THEMES.sunny
}

export function clampSetting(v, fallback = 5, min = 1, max = 9) {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

export function quantizeSteer(steer) {
  if (steer < 0) return -1
  if (steer > 0) return 1
  return 0
}

/**
 * Compresses per-tick steer inputs (-1, 0, +1) into RLE pairs [[steer, count], ...].
 */
export function compressClimbInputs(inputs) {
  if (!Array.isArray(inputs) || inputs.length === 0) return []
  if (Array.isArray(inputs[0])) {
    const out = []
    for (const pair of inputs) {
      if (!Array.isArray(pair) || pair.length < 2) continue
      const s = quantizeSteer(pair[0])
      const c = Math.max(0, Math.floor(Number(pair[1]) || 0))
      if (c <= 0) continue
      if (out.length && out[out.length - 1][0] === s) {
        out[out.length - 1][1] += c
      } else {
        out.push([s, c])
      }
    }
    return out
  }
  const out = []
  let cur = quantizeSteer(inputs[0])
  let count = 1
  for (let i = 1; i < inputs.length; i++) {
    const s = quantizeSteer(inputs[i])
    if (s === cur) {
      count++
    } else {
      out.push([cur, count])
      cur = s
      count = 1
    }
  }
  out.push([cur, count])
  return out
}

export function decompressClimbInputs(rle) {
  if (!Array.isArray(rle) || rle.length === 0) return []
  if (!Array.isArray(rle[0])) {
    return rle.map((v) => quantizeSteer(v))
  }
  const out = []
  for (const pair of rle) {
    if (!Array.isArray(pair) || pair.length < 2) continue
    const s = quantizeSteer(pair[0])
    const c = Math.max(0, Math.floor(Number(pair[1]) || 0))
    for (let i = 0; i < c; i++) out.push(s)
  }
  return out
}

/**
 * Canonicalizes a tower object for simulation, storage, and share codes.
 * Tiles are [col, row, type, colorIdx].
 */
export function normalizeTower(raw) {
  const height = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(Number(raw?.height) || 50)))
  const settings = {
    gravity: clampSetting(raw?.settings?.gravity, 5, 1, 9),
    bounce: clampSetting(raw?.settings?.bounce, 5, 1, 9),
    speed: clampSetting(raw?.settings?.speed, 5, 1, 9),
  }
  const theme = CLIMB_THEMES[raw?.theme] ? raw.theme : 'sunny'
  const cellMap = new Map()
  let explicitGoalRow = null

  if (Array.isArray(raw?.tiles)) {
    for (const t of raw.tiles) {
      if (!Array.isArray(t) || t.length < 3) continue
      const col = Math.floor(Number(t[0]))
      const row = Math.floor(Number(t[1]))
      const type = String(t[2])
      if (col < 0 || col >= GRID_COLS || row < 1 || row >= height) continue
      if (!VALID_TILE_TYPES.has(type)) continue
      const defaultCol =
        type === 'crumbly' ? 12
          : type === 'moving' ? 6
            : type === 'spring' ? 4
              : type === 'jetpack' ? 9
                : type === 'monster' ? 1
                  : type === 'star' ? 4
                    : type === 'goal' ? 5
                      : 3
      const colorIdx = Math.max(1, clampColorIndex(t[3] ?? defaultCol))
      if (type === 'goal') {
        explicitGoalRow = explicitGoalRow === null ? row : Math.min(explicitGoalRow, row)
      }
      cellMap.set(`${col},${row}`, [col, row, type, colorIdx])
    }
  }

  const goalRow = Math.max(
    12,
    Math.min(height - 2, Math.round(Number(raw?.goalRow) || explicitGoalRow || height - 4))
  )

  const tiles = Array.from(cellMap.values()).sort((a, b) => a[1] - b[1] || a[0] - b[0])

  return {
    id: String(raw?.id || `tower-${Date.now().toString(36)}`),
    name: String(raw?.name || 'Custom Tower').slice(0, 24),
    author: String(raw?.author || 'Climber').slice(0, 18),
    difficulty: ['Easy', 'Medium', 'Hard'].includes(raw?.difficulty) ? raw.difficulty : 'Medium',
    theme,
    height,
    goalRow,
    settings,
    tiles,
    replayInputs: Array.isArray(raw?.replayInputs) ? compressClimbInputs(raw.replayInputs) : null,
  }
}

export function computeClimbPhysics(settings) {
  const g = clampSetting(settings?.gravity, 5, 1, 9)
  const b = clampSetting(settings?.bounce, 5, 1, 9)
  const s = clampSetting(settings?.speed, 5, 1, 9)
  return {
    gravity: 16.0 + (g - 1) * 2.1, // at 5: 24.4 tiles/s^2
    bounceVel: 10.4 + (b - 1) * 0.72, // at 5: 13.28 tiles/s -> apex ~3.61 tiles!
    springMult: 1.62, // apex ~9.5 tiles!
    jetpackVel: 14.8,
    jetpackDuration: 1.35,
    moveSpeed: 5.4 + (s - 1) * 0.56, // at 5: 7.64 tiles/s
  }
}

/**
 * Deterministic horizontal center of a moving platform at given tick.
 */
export function getMovingPlatformCenterX(baseCol, row, tick) {
  const baseX = baseCol + 0.5
  const phase = tick * DT * 1.45 + row * 0.9
  const amp = 2.15
  const raw = baseX + Math.sin(phase) * amp
  return Math.max(1.0, Math.min(GRID_COLS - 1.0, raw))
}

/**
 * Shortest signed horizontal distance on the wrapped [0, 12) cylinder.
 */
export function wrappedDeltaX(a, b) {
  let d = a - b
  if (d > GRID_COLS * 0.5) d -= GRID_COLS
  if (d < -GRID_COLS * 0.5) d += GRID_COLS
  return d
}

export class ClimbSim {
  constructor(rawTower, options = {}) {
    this.tower = normalizeTower(rawTower)
    this.params = computeClimbPhysics(this.tower.settings)
    this.recording = Boolean(options.recording)
    this.replayFlat = options.replayInputs ? decompressClimbInputs(options.replayInputs) : null
    this.recordedInputs = []

    this.platforms = []
    this.pickups = []
    this.monsters = []
    this.totalStars = 0

    for (let i = 0; i < this.tower.tiles.length; i++) {
      const [col, row, type, colorIdx] = this.tower.tiles[i]
      const item = { id: i, col, row, type, colorIdx }
      if (type === 'platform' || type === 'crumbly' || type === 'moving' || type === 'spring') {
        this.platforms.push(item)
      } else if (type === 'star' || type === 'jetpack') {
        this.pickups.push(item)
        if (type === 'star') this.totalStars++
      } else if (type === 'monster') {
        this.monsters.push(item)
      }
    }

    this.x = 6.0
    this.y = 0.55
    this.vx = 0
    this.vy = this.params.bounceVel
    this.facing = 1 // 1 right, -1 left
    this.squash = 0 // visual bounce squash timer
    this.jetpackTimer = 0
    this.cameraY = 0
    this.maxY = 0.55

    this.tick = 0
    this.status = 'playing' // 'playing' | 'crashed' | 'won'
    this.crashReason = null
    this.stars = 0
    this.collectedIds = new Set()
    this.brokenIds = new Set()
    this.crumbledEvents = [] // { x, y, colorIdx }
    this.events = []
  }

  getReplayRle() {
    return compressClimbInputs(this.recordedInputs)
  }

  getProgressPct() {
    if (this.status === 'won') return 100
    return Math.max(0, Math.min(99, Math.round((this.maxY / Math.max(1, this.tower.goalRow)) * 100)))
  }

  step(steerInput = 0) {
    this.events = []
    this.crumbledEvents = []
    if (this.status !== 'playing') return this.events

    let steer = quantizeSteer(steerInput)
    if (this.replayFlat !== null) {
      steer = this.tick < this.replayFlat.length ? this.replayFlat[this.tick] : 0
    }
    if (this.recording) {
      this.recordedInputs.push(steer)
    }

    this.tick++

    if (this.squash > 0) this.squash = Math.max(0, this.squash - DT * 5)

    // Horizontal responsive steering with crisp damping
    if (steer !== 0) {
      this.facing = steer
      const targetVx = steer * this.params.moveSpeed
      this.vx += (targetVx - this.vx) * Math.min(1, DT * 20)
    } else {
      this.vx *= Math.exp(-12 * DT)
      if (Math.abs(this.vx) < 0.05) this.vx = 0
    }

    this.x += this.vx * DT
    while (this.x < 0) this.x += GRID_COLS
    while (this.x >= GRID_COLS) this.x -= GRID_COLS

    const prevY = this.y

    if (this.jetpackTimer > 0) {
      this.jetpackTimer = Math.max(0, this.jetpackTimer - DT)
      this.vy = this.params.jetpackVel
    } else {
      this.vy -= this.params.gravity * DT
      if (this.vy < -22) this.vy = -22
    }

    this.y += this.vy * DT

    // One-way platform landing while falling (vy <= 0)
    if (this.vy <= 0 && this.jetpackTimer <= 0) {
      let landed = null
      let bestTop = -Infinity
      const heroHalfW = 0.36
      const platHalfW = 0.72

      for (let i = 0; i < this.platforms.length; i++) {
        const p = this.platforms[i]
        if (p.type === 'crumbly' && this.brokenIds.has(p.id)) continue
        const platTop = p.row + 0.42
        // Did feet cross platTop downward this step?
        if (prevY >= platTop - 0.14 && this.y <= platTop + 0.06) {
          const cx = p.type === 'moving'
            ? getMovingPlatformCenterX(p.col, p.row, this.tick)
            : p.col + 0.5
          const dx = Math.abs(wrappedDeltaX(this.x, cx))
          if (dx <= platHalfW + heroHalfW && platTop > bestTop) {
            bestTop = platTop
            landed = { plat: p, cx, platTop }
          }
        }
      }

      if (landed) {
        this.y = landed.platTop
        this.squash = 1.0
        if (landed.plat.type === 'spring') {
          this.vy = this.params.bounceVel * this.params.springMult
          this.events.push('spring')
        } else if (landed.plat.type === 'crumbly') {
          this.vy = this.params.bounceVel
          this.brokenIds.add(landed.plat.id)
          this.crumbledEvents.push({ x: landed.cx, y: landed.platTop, colorIdx: landed.plat.colorIdx })
          this.events.push('crumble')
        } else {
          this.vy = this.params.bounceVel
          this.events.push('bounce')
        }
      }
    }

    // Bottom start floor (safe only until camera scrolls upward)
    if (this.y <= 0.0) {
      if (this.cameraY <= 0.35 && this.tick < 400) {
        this.y = 0.0
        this.vy = this.params.bounceVel
        this.squash = 1.0
        this.events.push('bounce')
      } else {
        this.status = 'crashed'
        this.crashReason = 'fall'
        this.events.push('crash')
        return this.events
      }
    }

    // Update max height & scrolling vertical camera
    if (this.y > this.maxY) this.maxY = this.y
    const desiredCam = Math.max(0, this.y - 4.8)
    if (desiredCam > this.cameraY) this.cameraY = desiredCam

    // Collect stars & jetpacks
    const heroCenterY = this.y + 0.45
    for (let i = 0; i < this.pickups.length; i++) {
      const pk = this.pickups[i]
      if (this.collectedIds.has(pk.id)) continue
      const dx = wrappedDeltaX(this.x, pk.col + 0.5)
      const dy = heroCenterY - (pk.row + 0.5)
      if (dx * dx + dy * dy <= 0.82 * 0.82) {
        this.collectedIds.add(pk.id)
        if (pk.type === 'star') {
          this.stars++
          this.events.push('star')
        } else if (pk.type === 'jetpack') {
          this.jetpackTimer = this.params.jetpackDuration
          this.vy = this.params.jetpackVel
          this.events.push('jetpack')
        }
      }
    }

    // Spiky monster hazard check (immune while jetpacking!)
    if (this.jetpackTimer <= 0) {
      for (let i = 0; i < this.monsters.length; i++) {
        const m = this.monsters[i]
        const dx = wrappedDeltaX(this.x, m.col + 0.5)
        const dy = heroCenterY - (m.row + 0.5)
        if (dx * dx + dy * dy <= 0.56 * 0.56) {
          this.status = 'crashed'
          this.crashReason = 'monster'
          this.events.push('crash')
          return this.events
        }
      }
    }

    // Summit win check
    if (this.y >= this.tower.goalRow) {
      this.status = 'won'
      this.events.push('win')
      return this.events
    }

    // Fall below camera view -> crash
    if (this.cameraY > 0.35 && this.y < this.cameraY - 0.8) {
      this.status = 'crashed'
      this.crashReason = 'fall'
      this.events.push('crash')
      return this.events
    }

    // Timeout safety
    if (this.tick >= MAX_SIM_TICKS) {
      this.status = 'crashed'
      this.crashReason = 'timeout'
      this.events.push('crash')
    }

    return this.events
  }
}

export function verifyReplay(tower, replayInputs, maxTicks = MAX_SIM_TICKS) {
  const sim = new ClimbSim(tower, { replayInputs })
  while (sim.status === 'playing' && sim.tick < maxTicks) {
    sim.step(0)
  }
  return {
    won: sim.status === 'won',
    crashed: sim.status === 'crashed',
    status: sim.status,
    crashReason: sim.crashReason,
    finalTick: sim.tick,
    finalTime: Number((sim.tick * DT).toFixed(2)),
    stars: sim.stars,
    totalStars: sim.totalStars,
    maxY: Number(sim.maxY.toFixed(2)),
    x: Number(sim.x.toFixed(3)),
    y: Number(sim.y.toFixed(3)),
  }
}

/**
 * Pixel debris explosion when crashing into a monster or falling.
 */
export function createCrashDebris(heroGrid, worldX, worldY) {
  const pieces = []
  if (!Array.isArray(heroGrid)) return pieces
  const n = heroGrid.length
  const filled = []
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const idx = heroGrid[r]?.[c] || 0
      if (idx > 0) filled.push({ r, c, idx })
    }
  }
  const stride = Math.max(1, Math.floor(filled.length / 26))
  for (let i = 0; i < filled.length; i += stride) {
    const p = filled[i]
    const hex = getColor(p.idx)
    const ang = Math.random() * Math.PI * 2
    const spd = 2.4 + Math.random() * 6.5
    pieces.push({
      x: worldX + (p.c / n - 0.5) * 0.85,
      y: worldY + 0.45 + (0.5 - p.r / n) * 0.85,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd + 4.5,
      size: 0.14 + Math.random() * 0.12,
      color: hex,
      edge: darkenHex(hex, 0.38),
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 14,
      age: 0,
    })
  }
  return pieces
}

export function createCrumbleShards(x, y, colorIdx = 12) {
  const pieces = []
  const hex = getColor(colorIdx || 12)
  const edge = darkenHex(hex, 0.4)
  for (let i = 0; i < 8; i++) {
    pieces.push({
      x: x + (Math.random() - 0.5) * 1.1,
      y,
      vx: (Math.random() - 0.5) * 3.0,
      vy: -1.0 - Math.random() * 2.5,
      size: 0.16 + Math.random() * 0.1,
      color: hex,
      edge,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 10,
      age: 0,
    })
  }
  return pieces
}

export function stepDebris(pieces, dt = DT) {
  const alive = []
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]
    p.age += dt
    if (p.age >= DEBRIS_LIFETIME) continue
    p.vy -= 20 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.rot += p.vrot * dt
    alive.push(p)
  }
  return alive
}
