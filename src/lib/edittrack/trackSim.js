/**
 * Deterministic 50 Hz top-down micro-racer simulation engine for EditTrack.
 * Pure JS with zero DOM dependencies so Node verification and browser runtime
 * execute the exact same math bit-for-bit.
 */
import { clampColorIndex, getColor, darkenHex } from '../editdash/palette.js'

export const DT = 0.02 // 50 Hz fixed timestep
export const GRID_COLS = 24
export const GRID_ROWS = 16
export const CAR_RADIUS = 0.34
export const MAX_SIM_TICKS = 9000 // 180 seconds safety cap
export const SPARK_LIFETIME = 0.45

export const VALID_TILE_TYPES = new Set([
  'road',
  'grass',
  'mud',
  'wall',
  'boost',
  'cp1',
  'cp2',
  'cp3',
  'finish',
])

export const THEME_ORDER = ['meadow', 'canyon', 'candy', 'neon']

export const TRACK_THEMES = {
  meadow: {
    id: 'meadow',
    name: 'Sunny Meadow',
    grass: '#7ec850',
    grassAlt: '#71bc44',
    grassDecor: '#a6e26c',
    road: '#455a64',
    roadEdge: '#eceff1',
    roadLine: '#fdd835',
    curbA: '#e53935',
    curbB: '#ffffff',
    mud: '#795548',
    mudSpot: '#5d4037',
    bgOuter: '#4f9a2f',
  },
  canyon: {
    id: 'canyon',
    name: 'Desert Canyon',
    grass: '#e6a868',
    grassAlt: '#dc9b59',
    grassDecor: '#f5c78e',
    road: '#5d4d4a',
    roadEdge: '#ffe0b2',
    roadLine: '#ffca28',
    curbA: '#ff7043',
    curbB: '#fff3e0',
    mud: '#6d4c41',
    mudSpot: '#4e342e',
    bgOuter: '#b86b35',
  },
  candy: {
    id: 'candy',
    name: 'Candy Circuit',
    grass: '#f8a5d8',
    grassAlt: '#f292cc',
    grassDecor: '#ffd1ee',
    road: '#5c4b7d',
    roadEdge: '#ffffff',
    roadLine: '#fff59d',
    curbA: '#ff4081',
    curbB: '#ffffff',
    mud: '#8d5524',
    mudSpot: '#6d3f18',
    bgOuter: '#d81b60',
  },
  neon: {
    id: 'neon',
    name: 'Midnight Neon',
    grass: '#141236',
    grassAlt: '#1b1748',
    grassDecor: '#2d2670',
    road: '#26234d',
    roadEdge: '#00e5ff',
    roadLine: '#ff4081',
    curbA: '#00e5ff',
    curbB: '#f50057',
    mud: '#4a148c',
    mudSpot: '#7b1fa2',
    bgOuter: '#0b0920',
  },
}

export function getTrackTheme(themeId) {
  return TRACK_THEMES[themeId] || TRACK_THEMES.meadow
}

export function clampSetting(v, fallback = 5, min = 1, max = 9) {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

/**
 * Normalizes steering input to quantized -1 (Left), 0 (Straight), +1 (Right).
 */
export function quantizeSteer(steer) {
  if (steer < 0) return -1
  if (steer > 0) return 1
  return 0
}

/**
 * Compresses an array of per-tick steer values (-1, 0, +1) into RLE pairs [[steer, count], ...].
 */
export function compressSteerInputs(inputs) {
  if (!Array.isArray(inputs) || inputs.length === 0) return []
  // Already RLE?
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

/**
 * Expands RLE [[steer, count], ...] or flat steer array into a flat Int8-like array of -1/0/+1.
 */
export function decompressSteerInputs(rle) {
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
 * Canonicalizes a track object for simulation, storage, and share codes.
 * Tiles are stored sparsely as [col, row, type, meta] (excluding default 'grass').
 */
export function normalizeTrack(raw) {
  const settings = {
    speed: clampSetting(raw?.settings?.speed, 5, 1, 9),
    grip: clampSetting(raw?.settings?.grip, 5, 1, 9),
    laps: clampSetting(raw?.settings?.laps, 2, 1, 3),
  }
  const startDir = ((Math.floor(Number(raw?.startDir ?? 0)) % 4) + 4) % 4
  const theme = TRACK_THEMES[raw?.theme] ? raw.theme : 'meadow'
  const cellMap = new Map()

  if (Array.isArray(raw?.tiles)) {
    for (const t of raw.tiles) {
      if (!Array.isArray(t) || t.length < 3) continue
      const col = Math.floor(Number(t[0]))
      const row = Math.floor(Number(t[1]))
      const type = String(t[2])
      if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) continue
      if (!VALID_TILE_TYPES.has(type) || type === 'grass') continue
      let meta = Math.floor(Number(t[3] ?? 0))
      if (type === 'wall') {
        meta = Math.max(1, clampColorIndex(meta || 1))
      } else if (type === 'boost' || type === 'finish') {
        meta = ((meta % 4) + 4) % 4
      } else {
        meta = 0
      }
      cellMap.set(`${col},${row}`, [col, row, type, meta])
    }
  }

  const tiles = Array.from(cellMap.values()).sort((a, b) => a[1] - b[1] || a[0] - b[0])

  return {
    id: String(raw?.id || `track-${Date.now().toString(36)}`),
    name: String(raw?.name || 'Custom Track').slice(0, 24),
    author: String(raw?.author || 'Racer').slice(0, 18),
    difficulty: ['Easy', 'Medium', 'Hard'].includes(raw?.difficulty) ? raw.difficulty : 'Medium',
    theme,
    startDir,
    settings,
    tiles,
    replayInputs: Array.isArray(raw?.replayInputs) ? compressSteerInputs(raw.replayInputs) : null,
  }
}

export function buildTrackGrid(track) {
  const grid = Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => ({ type: 'grass', meta: 0 }))
  )
  for (const [c, r, type, meta] of track.tiles) {
    if (r >= 0 && r < GRID_ROWS && c >= 0 && c < GRID_COLS) {
      grid[r][c] = { type, meta }
    }
  }
  return grid
}

export function computePhysicsParams(settings) {
  const spd = clampSetting(settings?.speed, 5, 1, 9)
  const grp = clampSetting(settings?.grip, 5, 1, 9)
  return {
    maxRoadSpeed: 4.5 + (spd - 1) * 0.52,
    accel: 9.8 + (spd - 1) * 0.85,
    turnRate: 2.35 + (grp - 1) * 0.23,
    lateralGrip: 4.2 + (grp - 1) * 1.15,
    boostMult: 1.44,
    grassMult: 0.56,
    mudMult: 0.34,
  }
}

function findSpawn(track, grid) {
  const finishes = []
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (grid[r][c].type === 'finish') {
        finishes.push({ c, r, meta: grid[r][c].meta })
      }
    }
  }
  if (finishes.length > 0) {
    let sx = 0
    let sy = 0
    for (const f of finishes) {
      sx += f.c + 0.5
      sy += f.r + 0.5
    }
    const dir = track.startDir ?? finishes[0].meta ?? 0
    return {
      x: sx / finishes.length,
      y: sy / finishes.length,
      angle: dir * (Math.PI / 2),
      hasFinish: true,
    }
  }
  return {
    x: 4.5,
    y: 12.5,
    angle: (track.startDir || 0) * (Math.PI / 2),
    hasFinish: false,
  }
}

export class TrackSim {
  constructor(rawTrack, options = {}) {
    this.track = normalizeTrack(rawTrack)
    this.grid = buildTrackGrid(this.track)
    this.params = computePhysicsParams(this.track.settings)
    this.recording = Boolean(options.recording)
    this.replayFlat = options.replayInputs ? decompressSteerInputs(options.replayInputs) : null
    this.recordedInputs = []

    // Determine ordered checkpoints present on track
    const present = new Set()
    for (const [, , type] of this.track.tiles) {
      if (type === 'cp1' || type === 'cp2' || type === 'cp3') present.add(type)
    }
    this.requiredCps = ['cp1', 'cp2', 'cp3'].filter((cp) => present.has(cp))

    const spawn = findSpawn(this.track, this.grid)
    this.spawn = spawn

    this.x = spawn.x
    this.y = spawn.y
    this.angle = spawn.angle
    this.vx = 0
    this.vy = 0
    this.speed = 0
    this.steer = 0
    this.boostTimer = 0
    this.boostSfxCooldown = 0
    this.wallSfxCooldown = 0

    this.tick = 0
    this.totalLaps = this.track.settings.laps
    this.lap = 1
    this.cpIndex = 0
    this.leftFinishZone = false
    this.lapStartTick = 0
    this.lapTimes = []
    this.bestLapTime = null
    this.finalTime = null
    this.status = 'playing' // 'playing' | 'won' | 'timeout'
    this.events = []
    this.skids = [] // Recent tire skid segments [{ x1, y1, x2, y2, alpha }]
    this.wallHitPos = null
  }

  getTileAt(col, row) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
      return { type: 'wall', meta: 5 }
    }
    return this.grid[row][col]
  }

  getReplayRle() {
    return compressSteerInputs(this.recordedInputs)
  }

  getProgressPct() {
    if (this.status === 'won') return 100
    const segsPerLap = this.requiredCps.length + 1
    const completedSegs = (this.lap - 1) * segsPerLap + this.cpIndex
    return Math.min(99, Math.round((completedSegs / (this.totalLaps * segsPerLap)) * 100))
  }

  step(steerInput = 0) {
    this.events = []
    this.wallHitPos = null
    if (this.status !== 'playing') return this.events

    let steer = quantizeSteer(steerInput)
    if (this.replayFlat !== null) {
      steer = this.tick < this.replayFlat.length ? this.replayFlat[this.tick] : 0
    }
    if (this.recording) {
      this.recordedInputs.push(steer)
    }

    this.steer = steer
    this.tick++

    if (this.boostTimer > 0) this.boostTimer = Math.max(0, this.boostTimer - DT)
    if (this.boostSfxCooldown > 0) this.boostSfxCooldown--
    if (this.wallSfxCooldown > 0) this.wallSfxCooldown--

    const curCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(this.x)))
    const curRow = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(this.y)))
    const tile = this.grid[curRow][curCol]

    // Boost pad trigger
    if (tile.type === 'boost') {
      const wasBoost = this.boostTimer > 0.25
      this.boostTimer = 0.55
      const boostDirAngle = tile.meta * (Math.PI / 2)
      // Give a clean forward surge along car heading + slight boost-pad nudge
      const fx = Math.cos(this.angle)
      const fy = Math.sin(this.angle)
      const bx = Math.cos(boostDirAngle)
      const by = Math.sin(boostDirAngle)
      const align = fx * bx + fy * by
      const surge = this.params.maxRoadSpeed * this.params.boostMult
      if (align >= -0.2) {
        this.vx = fx * surge * 0.85 + bx * surge * 0.15
        this.vy = fy * surge * 0.85 + by * surge * 0.15
      } else {
        this.vx = fx * surge
        this.vy = fy * surge
      }
      if (!wasBoost && this.boostSfxCooldown === 0) {
        this.boostSfxCooldown = 12
        this.events.push('boost')
      }
    }

    // Surface properties
    let surfaceMult = 1.0
    let accel = this.params.accel
    if (tile.type === 'grass') {
      surfaceMult = this.params.grassMult
      accel *= 0.72
    } else if (tile.type === 'mud') {
      surfaceMult = this.params.mudMult
      accel *= 0.55
    }

    const activeBoostMult = this.boostTimer > 0 ? this.params.boostMult : 1.0
    const targetSpeed = this.params.maxRoadSpeed * surfaceMult * activeBoostMult

    // Steering angular update (slightly sharper at speed, still steerable from standstill)
    const speedFactor = 0.55 + 0.45 * Math.min(1, Math.hypot(this.vx, this.vy) / 2.2)
    this.angle += steer * this.params.turnRate * speedFactor * DT

    const fx = Math.cos(this.angle)
    const fy = Math.sin(this.angle)
    const rx = -fy
    const ry = fx

    // Decompose velocity into forward & lateral components for crisp arcade drift
    let forwardVel = this.vx * fx + this.vy * fy
    let lateralVel = this.vx * rx + this.vy * ry

    // Auto-accelerate toward targetSpeed
    if (forwardVel < targetSpeed) {
      forwardVel = Math.min(targetSpeed, forwardVel + accel * DT)
    } else {
      forwardVel = Math.max(targetSpeed, forwardVel - accel * 0.65 * DT)
    }

    // Lateral grip damps sideways slide
    const gripDecay = Math.exp(-this.params.lateralGrip * DT)
    lateralVel *= gripDecay

    this.vx = fx * forwardVel + rx * lateralVel
    this.vy = fy * forwardVel + ry * lateralVel

    const prevX = this.x
    const prevY = this.y
    this.x += this.vx * DT
    this.y += this.vy * DT

    // Wall & boundary collision resolution
    let hitWall = false
    const minX = CAR_RADIUS
    const maxX = GRID_COLS - CAR_RADIUS
    const minY = CAR_RADIUS
    const maxY = GRID_ROWS - CAR_RADIUS

    if (this.x < minX) {
      this.x = minX
      if (this.vx < 0) this.vx = -this.vx * 0.35
      hitWall = true
    } else if (this.x > maxX) {
      this.x = maxX
      if (this.vx > 0) this.vx = -this.vx * 0.35
      hitWall = true
    }
    if (this.y < minY) {
      this.y = minY
      if (this.vy < 0) this.vy = -this.vy * 0.35
      hitWall = true
    } else if (this.y > maxY) {
      this.y = maxY
      if (this.vy > 0) this.vy = -this.vy * 0.35
      hitWall = true
    }

    // Resolve against surrounding solid 'wall' tiles
    const cMin = Math.max(0, Math.floor(this.x - CAR_RADIUS - 0.1))
    const cMax = Math.min(GRID_COLS - 1, Math.floor(this.x + CAR_RADIUS + 0.1))
    const rMin = Math.max(0, Math.floor(this.y - CAR_RADIUS - 0.1))
    const rMax = Math.min(GRID_ROWS - 1, Math.floor(this.y + CAR_RADIUS + 0.1))

    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        if (this.grid[r][c].type !== 'wall') continue
        const closestX = Math.max(c, Math.min(this.x, c + 1))
        const closestY = Math.max(r, Math.min(this.y, r + 1))
        const dx = this.x - closestX
        const dy = this.y - closestY
        const distSq = dx * dx + dy * dy
        if (distSq < CAR_RADIUS * CAR_RADIUS) {
          hitWall = true
          let nx = 0
          let ny = 0
          let pen = 0
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq)
            nx = dx / dist
            ny = dy / dist
            pen = CAR_RADIUS - dist
          } else {
            // Inside tile center fallback
            const left = this.x - c
            const right = c + 1 - this.x
            const top = this.y - r
            const bottom = r + 1 - this.y
            const m = Math.min(left, right, top, bottom)
            if (m === left) { nx = -1; pen = left + CAR_RADIUS }
            else if (m === right) { nx = 1; pen = right + CAR_RADIUS }
            else if (m === top) { ny = -1; pen = top + CAR_RADIUS }
            else { ny = 1; pen = bottom + CAR_RADIUS }
          }
          this.x += nx * pen
          this.y += ny * pen
          const vn = this.vx * nx + this.vy * ny
          if (vn < 0) {
            this.vx -= 1.38 * vn * nx
            this.vy -= 1.38 * vn * ny
          }
          this.vx *= 0.78
          this.vy *= 0.78
          this.wallHitPos = { x: closestX, y: closestY, colorIdx: this.grid[r][c].meta }
        }
      }
    }

    if (hitWall) {
      if (this.wallSfxCooldown === 0) {
        this.wallSfxCooldown = 10
        this.events.push('wall')
      }
    }

    this.speed = Math.hypot(this.vx, this.vy)

    // Record tire skid marks when drifting or turning hard on road/mud
    if ((Math.abs(lateralVel) > 1.05 || (steer !== 0 && this.speed > 3.2)) && this.tick % 2 === 0) {
      const rearOff = -0.24
      const axleHalf = 0.18
      const pxL = prevX + fx * rearOff + rx * axleHalf
      const pyL = prevY + fy * rearOff + ry * axleHalf
      const cxL = this.x + fx * rearOff + rx * axleHalf
      const cyL = this.y + fy * rearOff + ry * axleHalf
      const pxR = prevX + fx * rearOff - rx * axleHalf
      const pyR = prevY + fy * rearOff - ry * axleHalf
      const cxR = this.x + fx * rearOff - rx * axleHalf
      const cyR = this.y + fy * rearOff - ry * axleHalf
      this.skids.push({ x1: pxL, y1: pyL, x2: cxL, y2: cyL, dark: tile.type === 'mud' })
      this.skids.push({ x1: pxR, y1: pyR, x2: cxR, y2: cyR, dark: tile.type === 'mud' })
      if (this.skids.length > 140) {
        this.skids.splice(0, this.skids.length - 140)
      }
    }

    // Checkpoints & finish detection (check current tile and tight 0.45 neighborhood)
    const nowCol = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(this.x)))
    const nowRow = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(this.y)))
    const nowTile = this.grid[nowRow][nowCol]

    if (nowTile.type !== 'finish') {
      const distFromSpawn = Math.hypot(this.x - this.spawn.x, this.y - this.spawn.y)
      if (distFromSpawn > 2.0) this.leftFinishZone = true
    }

    // Check ordered checkpoint hit
    if (this.cpIndex < this.requiredCps.length) {
      const want = this.requiredCps[this.cpIndex]
      if (this._isTouchingType(want, 0.36)) {
        this.cpIndex++
        this.events.push('checkpoint')
      }
    }

    // Check finish line crossing
    const allCpsDone = this.cpIndex >= this.requiredCps.length
    const minLapTicks = this.requiredCps.length > 0 ? 25 : 60
    if (
      allCpsDone &&
      this.leftFinishZone &&
      this.tick - this.lapStartTick >= minLapTicks &&
      this._isTouchingType('finish', 0.32)
    ) {
      const lapTime = Number(((this.tick - this.lapStartTick) * DT).toFixed(2))
      this.lapTimes.push(lapTime)
      if (this.bestLapTime === null || lapTime < this.bestLapTime) {
        this.bestLapTime = lapTime
      }
      this.lapStartTick = this.tick
      this.cpIndex = 0
      this.leftFinishZone = false

      if (this.lap >= this.totalLaps) {
        this.status = 'won'
        this.finalTime = Number((this.tick * DT).toFixed(2))
        this.events.push('win')
      } else {
        this.lap++
        this.events.push('lap')
      }
    }

    if (this.status === 'playing' && this.tick >= MAX_SIM_TICKS) {
      this.status = 'timeout'
    }

    return this.events
  }

  _isTouchingType(type, pad = 0.35) {
    const cMin = Math.max(0, Math.floor(this.x - pad))
    const cMax = Math.min(GRID_COLS - 1, Math.floor(this.x + pad))
    const rMin = Math.max(0, Math.floor(this.y - pad))
    const rMax = Math.min(GRID_ROWS - 1, Math.floor(this.y + pad))
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        if (this.grid[r][c].type === type) return true
      }
    }
    return false
  }
}

/**
 * Deterministically runs a full replay to completion and returns summary metrics.
 */
export function verifyReplay(track, replayInputs, maxTicks = MAX_SIM_TICKS) {
  const sim = new TrackSim(track, { replayInputs })
  while (sim.status === 'playing' && sim.tick < maxTicks) {
    sim.step(0)
  }
  return {
    won: sim.status === 'won',
    status: sim.status,
    finalTick: sim.tick,
    finalTime: Number((sim.tick * DT).toFixed(2)),
    lap: sim.lap,
    lapTimes: [...sim.lapTimes],
    bestLapTime: sim.bestLapTime,
    x: Number(sim.x.toFixed(3)),
    y: Number(sim.y.toFixed(3)),
  }
}

/**
 * Spawns pixel spark debris when scraping or bouncing off a crayon wall.
 */
export function createWallSparks(x, y, colorIdx = 4, count = 10) {
  const pieces = []
  const hex = getColor(colorIdx || 4)
  const edge = darkenHex(hex, 0.35)
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5
    const spd = 2.0 + Math.random() * 4.2
    pieces.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      size: 0.1 + Math.random() * 0.1,
      color: i % 2 === 0 ? '#fdd835' : hex,
      edge: i % 2 === 0 ? '#ff9800' : edge,
      age: 0,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 14,
    })
  }
  return pieces
}

export function stepSparks(sparks, dt = DT) {
  const alive = []
  for (let i = 0; i < sparks.length; i++) {
    const p = sparks[i]
    p.age += dt
    if (p.age >= SPARK_LIFETIME) continue
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vx *= 0.92
    p.vy *= 0.92
    p.rot += p.vrot * dt
    alive.push(p)
  }
  return alive
}
