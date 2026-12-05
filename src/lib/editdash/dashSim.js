/**
 * Pure, deterministic Geometry Dash-style physics & replay engine for EditDash.
 * Zero DOM/Canvas dependencies — runs identically in Node and browser.
 */
import { getColor, darkenHex } from './palette.js'

export const DT = 0.02 // 50 Hz fixed timestep
export const GRID_ROWS = 12
export const DEFAULT_START_COL = 1.0
export const STEP_UP_TOLERANCE = 0.25
export const JUMP_BUFFER_TICKS = 4
export const COYOTE_TICKS = 3

// 1..9 EditBird-style physics tables (index 5 = default)
export const SPEED_TABLE = [0, 6.2, 7.0, 7.8, 8.6, 9.5, 10.5, 11.6, 12.8, 14.2]
export const GRAVITY_TABLE = [0, 34, 38, 43, 47, 52, 58, 64, 71, 79]
export const JUMP_TABLE = [0, 12.6, 13.4, 14.2, 15.0, 15.8, 16.7, 17.6, 18.6, 19.6]

export const PAD_BOOST = 1.38
export const ORB_BOOST = 1.05

// Ship / Jetpack physics constants (gentle, responsive feel for kids)
export const SHIP_GRAVITY = 24.0
export const SHIP_THRUST = 26.0
export const SHIP_MAX_VY = 9.5

export const TILE_TYPES = [
  'block',
  'spike',
  'spike_down',
  'pad',
  'orb',
  'star',
  'goal',
  'ship',
  'cube',
  'grav_up',
  'grav_down',
]

export const PORTAL_TYPES = ['ship', 'cube', 'grav_up', 'grav_down']

export function clampSetting(val, fallback = 5) {
  const n = Math.round(Number(val))
  if (!Number.isFinite(n)) return fallback
  return Math.max(1, Math.min(9, n))
}

export function normalizeStage(stage) {
  const s = stage || {}
  const settings = {
    speed: clampSetting(s.settings?.speed, 5),
    gravity: clampSetting(s.settings?.gravity, 5),
    jump: clampSetting(s.settings?.jump, 5),
  }
  const tiles = Array.isArray(s.tiles)
    ? s.tiles
      .filter((t) => Array.isArray(t) && t.length >= 3 && TILE_TYPES.includes(t[2]))
      .map((t) => [Math.floor(t[0]), Math.floor(t[1]), t[2], t[3] ?? 1])
    : []

  // Determine goal column from explicit goal tile or goalCol/length
  let goalCol = Number(s.goalCol) || 0
  for (const t of tiles) {
    if (t[2] === 'goal') {
      goalCol = Math.max(goalCol, t[0])
    }
  }
  const length = Math.max(30, Math.min(200, Math.floor(Number(s.length) || Math.max(goalCol + 6, 60))))
  if (!goalCol || goalCol < 8) goalCol = length - 4

  return {
    id: s.id || 'custom',
    name: s.name || 'My Stage',
    author: s.author || 'Builder',
    difficulty: s.difficulty || 'Easy',
    theme: s.theme || 'sunny',
    length,
    settings,
    tiles,
    goalCol,
    replayTicks: s.replayTicks || null,
  }
}

/**
 * Compresses sorted integer tick indices into [[startTick, runLength], ...] RLE pairs.
 */
export function compressReplayTicks(ticks) {
  if (!Array.isArray(ticks) || ticks.length === 0) return []
  // If already RLE pairs, normalize
  if (Array.isArray(ticks[0])) {
    return ticks.map((p) => [Math.floor(p[0]), Math.max(1, Math.floor(p[1]))])
  }
  const sorted = [...new Set(ticks.map((t) => Math.floor(t)).filter((t) => t >= 0))].sort((a, b) => a - b)
  if (!sorted.length) return []
  const rle = []
  let start = sorted[0]
  let len = 1
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === start + len) {
      len++
    } else {
      rle.push([start, len])
      start = sorted[i]
      len = 1
    }
  }
  rle.push([start, len])
  return rle
}

/**
 * Decompresses either RLE pairs [[start, len], ...] or a flat integer array into sorted tick indices.
 */
export function decompressReplayTicks(data) {
  if (!Array.isArray(data) || data.length === 0) return []
  if (typeof data[0] === 'number') {
    return [...new Set(data.map((t) => Math.floor(t)).filter((t) => t >= 0))].sort((a, b) => a - b)
  }
  const out = []
  for (const pair of data) {
    if (!Array.isArray(pair) || pair.length < 2) continue
    const start = Math.floor(pair[0])
    const len = Math.floor(pair[1])
    for (let i = 0; i < len; i++) {
      out.push(start + i)
    }
  }
  return out
}

function rectsOverlap(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2) {
  return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1
}

export class DashSim {
  constructor(stage, options = {}) {
    this.stage = normalizeStage(stage)
    this.startCol = options.startCol != null ? Math.max(0, Number(options.startCol)) : DEFAULT_START_COL
    this.recording = options.recording !== false
    this.replaySet = null
    if (options.replayTicks) {
      this.replaySet = new Set(decompressReplayTicks(options.replayTicks))
      this.recording = false
    }

    // Index tiles by column for fast O(1) range queries
    this.tilesByCol = new Map()
    this.totalStars = 0
    for (let i = 0; i < this.stage.tiles.length; i++) {
      const [col, row, type, colorIdx] = this.stage.tiles[i]
      if (type === 'star') this.totalStars++
      const entry = { col, row, type, colorIdx, key: `${col},${row},${type}` }
      if (!this.tilesByCol.has(col)) this.tilesByCol.set(col, [])
      this.tilesByCol.get(col).push(entry)
    }

    this.speed = SPEED_TABLE[this.stage.settings.speed]
    this.gravity = GRAVITY_TABLE[this.stage.settings.gravity]
    this.jumpVel = JUMP_TABLE[this.stage.settings.jump]

    this.reset()
  }

  reset(startCol = this.startCol) {
    this.startCol = startCol
    this.tick = 0
    this.x = startCol
    this.y = 0
    this.vx = this.speed
    this.vy = 0
    this.angle = 0 // degrees clockwise
    this.mode = 'cube' // 'cube' | 'ship'
    this.gravityDir = 1 // 1 = normal downward gravity, -1 = inverted ceiling gravity
    this.thrusting = false
    this.onGround = true
    this.coyoteTicks = COYOTE_TICKS
    this.jumpBufferTicks = 0
    this.prevJumpDown = false
    this.status = 'playing' // 'playing' | 'crashed' | 'won'
    this.crashReason = null
    this.stars = 0
    this.collectedStars = new Set()
    this.usedOrbs = new Set()
    this.usedPads = new Set()
    this.usedPortals = new Set()
    this.inputTicks = []
    this.events = []
    this.trail = []
  }

  /**
   * Returns true when the hero is in a safe position to auto-drop a Practice checkpoint.
   */
  isSafeForCheckpoint() {
    if (this.status !== 'playing') return false
    if (this.x < this.startCol + 2 || this.x > this.stage.goalCol - 3) return false
    if (this.mode === 'cube' && !this.onGround) return false
    if (this.mode === 'ship' && (this.y < 1.0 || this.y > GRID_ROWS - 2.0)) return false

    const minCol = Math.floor(this.x)
    const maxCol = Math.ceil(this.x + 2.2)
    for (let c = minCol; c <= maxCol; c++) {
      const list = this.tilesByCol.get(c)
      if (!list) continue
      for (let i = 0; i < list.length; i++) {
        const t = list[i]
        if (t.type === 'spike' || t.type === 'spike_down') {
          if (Math.abs(t.row - this.y) <= 1.2) return false
        } else if (t.type === 'block') {
          // Avoid dropping right into a front wall face
          if (t.col >= Math.floor(this.x + 0.5) && Math.abs(t.row - this.y) < 0.85) return false
        }
      }
    }
    return true
  }

  /**
   * Captures a Practice Mode checkpoint snapshot of the current simulation state.
   */
  createCheckpoint() {
    return {
      x: this.x,
      y: this.y,
      vy: this.vy,
      angle: this.angle,
      mode: this.mode,
      gravityDir: this.gravityDir,
      onGround: this.onGround,
      stars: this.stars,
      collectedStars: [...this.collectedStars],
      usedOrbs: [...this.usedOrbs],
      usedPads: [...this.usedPads],
      usedPortals: [...this.usedPortals],
      tick: this.tick,
    }
  }

  /**
   * Restores a Practice Mode checkpoint cleanly so play resumes from that spot.
   */
  restoreCheckpoint(cp) {
    if (!cp) {
      this.reset(this.startCol)
      return
    }
    this.x = cp.x
    this.y = cp.y
    this.vx = this.speed
    this.vy = cp.onGround ? 0 : Math.max(-3.0, Math.min(3.0, (cp.vy || 0) * 0.35))
    this.angle = cp.mode === 'cube' && cp.onGround ? Math.round((cp.angle || 0) / 90) * 90 : (cp.angle || 0)
    this.mode = cp.mode === 'ship' ? 'ship' : 'cube'
    this.gravityDir = cp.gravityDir === -1 ? -1 : 1
    this.thrusting = false
    this.onGround = Boolean(cp.onGround)
    this.coyoteTicks = this.onGround ? COYOTE_TICKS : 0
    this.jumpBufferTicks = 0
    this.prevJumpDown = false
    this.status = 'playing'
    this.crashReason = null
    this.stars = Number(cp.stars) || 0
    this.collectedStars = new Set(cp.collectedStars || [])
    this.usedOrbs = new Set(cp.usedOrbs || [])
    this.usedPads = new Set(cp.usedPads || [])
    this.usedPortals = new Set(cp.usedPortals || [])
    this.tick = Number(cp.tick) || this.tick
    this.events = []
    this.trail = []
  }

  get progress() {
    const span = Math.max(1, this.stage.goalCol - this.startCol)
    return Math.max(0, Math.min(1, (this.x - this.startCol) / span))
  }

  getReplayRle() {
    return compressReplayTicks(this.inputTicks)
  }

  /**
   * Advances simulation by 1 fixed tick (DT = 0.02s).
   * If configured with replayTicks, ignores jumpDown arg and uses recorded input.
   */
  step(jumpDownInput = false) {
    this.events = []
    if (this.status !== 'playing') return this.events

    const jumpDown = this.replaySet ? this.replaySet.has(this.tick) : Boolean(jumpDownInput)
    if (this.recording && jumpDown) {
      this.inputTicks.push(this.tick)
    }

    const freshPress = jumpDown && !this.prevJumpDown
    this.prevJumpDown = jumpDown

    const prevY = this.y

    if (this.mode === 'ship') {
      // Ship / Jetpack physics: hold to smoothly thrust upward (or opposite gravityDir), release to glide
      this.thrusting = jumpDown
      this.jumpBufferTicks = 0
      this.coyoteTicks = 0
      const gScale = this.gravity / GRAVITY_TABLE[5]
      const accel = (jumpDown ? SHIP_THRUST : -SHIP_GRAVITY) * gScale * this.gravityDir
      this.vx = this.speed
      this.x += this.vx * DT
      this.vy = Math.max(-SHIP_MAX_VY, Math.min(SHIP_MAX_VY, this.vy + accel * DT))
      this.y += this.vy * DT

      // Safe floor (0) and ceiling (GRID_ROWS - 1 = 11) bounds
      this.onGround = false
      if (this.y <= 0) {
        this.y = 0
        if (this.vy < 0) this.vy = 0
        if (this.gravityDir === 1) this.onGround = true
      }
      if (this.y >= GRID_ROWS - 1) {
        this.y = GRID_ROWS - 1
        if (this.vy > 0) this.vy = 0
        if (this.gravityDir === -1) this.onGround = true
      }
    } else {
      // Cube physics (supports normal gravityDir = +1 and inverted gravityDir = -1)
      this.thrusting = false
      if (freshPress) {
        this.jumpBufferTicks = JUMP_BUFFER_TICKS
      }

      if (this.onGround) {
        this.coyoteTicks = COYOTE_TICKS
      } else if (this.coyoteTicks > 0) {
        this.coyoteTicks--
      }

      // Jump trigger: buffered press or holding jump on ground
      if ((this.jumpBufferTicks > 0 || (jumpDown && this.onGround)) && (this.onGround || this.coyoteTicks > 0)) {
        this.vy = this.jumpVel * this.gravityDir
        this.onGround = false
        this.coyoteTicks = 0
        this.jumpBufferTicks = 0
        this.events.push({ type: 'jump', x: this.x, y: this.y })
      }

      if (this.jumpBufferTicks > 0) {
        this.jumpBufferTicks--
      }

      // Integrate motion
      this.vx = this.speed
      this.x += this.vx * DT
      this.vy -= this.gravity * this.gravityDir * DT
      this.y += this.vy * DT

      // Floor & safe ceiling bounds (y = 0 .. GRID_ROWS - 1)
      if (this.gravityDir === 1) {
        if (this.y <= 0) {
          this.y = 0
          this.vy = 0
          this.onGround = true
        } else {
          this.onGround = false
        }

        if (this.y > GRID_ROWS - 1) {
          this.y = GRID_ROWS - 1
          if (this.vy > 0) this.vy = 0
        }
      } else {
        if (this.y >= GRID_ROWS - 1) {
          this.y = GRID_ROWS - 1
          this.vy = 0
          this.onGround = true
        } else {
          this.onGround = false
        }

        if (this.y < 0) {
          this.y = 0
          if (this.vy < 0) this.vy = 0
        }
      }
    }

    // Gather nearby tiles
    const minCol = Math.floor(this.x) - 1
    const maxCol = Math.ceil(this.x + 1) + 1
    const nearby = []
    for (let c = minCol; c <= maxCol; c++) {
      const list = this.tilesByCol.get(c)
      if (list) {
        for (let i = 0; i < list.length; i++) nearby.push(list[i])
      }
    }

    // 1. Solid blocks — 3-pass fair resolution (symmetric for inverted gravity & ship glide)
    const blocks = nearby.filter((t) => t.type === 'block')
    const bx1 = this.x + 0.08
    const bx2 = this.x + 0.92

    if (this.mode === 'ship') {
      // Ship can safely glide along block tops and undersides; front wall still crashes
      let landedTop = null
      for (const b of blocks) {
        if (bx1 < b.col + 1 && bx2 > b.col) {
          const top = b.row + 1
          if (this.vy <= 0 && prevY >= top - STEP_UP_TOLERANCE && this.y <= top && this.y + 1 > b.row) {
            if (landedTop === null || top > landedTop) landedTop = top
          }
        }
      }
      if (landedTop !== null) {
        this.y = landedTop
        if (this.vy < 0) this.vy = 0
        if (this.gravityDir === 1) this.onGround = true
      }

      let bumpedUnder = null
      for (const b of blocks) {
        if (bx1 < b.col + 1 && bx2 > b.col) {
          const under = b.row - 1
          if (this.vy >= 0 && prevY <= under + STEP_UP_TOLERANCE && this.y >= under && this.y < b.row + 1) {
            if (bumpedUnder === null || under < bumpedUnder) bumpedUnder = under
          }
        }
      }
      if (bumpedUnder !== null) {
        this.y = bumpedUnder
        if (this.vy > 0) this.vy = 0
        if (this.gravityDir === -1) this.onGround = true
      }
    } else if (this.gravityDir === 1) {
      // Pass 1: landing on top with generous STEP_UP_TOLERANCE
      let landedY = null
      for (const b of blocks) {
        if (bx1 < b.col + 1 && bx2 > b.col) {
          const top = b.row + 1
          if (this.vy <= 0 && prevY >= top - STEP_UP_TOLERANCE && this.y <= top && this.y + 1 > b.row) {
            if (landedY === null || top > landedY) {
              landedY = top
            }
          }
        }
      }
      if (landedY !== null) {
        this.y = landedY
        this.vy = 0
        this.onGround = true
      }

      // Pass 2: ceiling underside bump (zero upward vy cleanly)
      for (const b of blocks) {
        if (bx1 < b.col + 1 && bx2 > b.col) {
          if (this.vy > 0 && prevY + 1 <= b.row + 0.28 && this.y + 1 > b.row && this.y < b.row) {
            this.y = b.row - 1
            this.vy = 0
          }
        }
      }
    } else {
      // Inverted Cube (gravityDir === -1): symmetric landing on block undersides + top head bump
      let landedY = null
      for (const b of blocks) {
        if (bx1 < b.col + 1 && bx2 > b.col) {
          const under = b.row - 1
          if (this.vy >= 0 && prevY <= under + STEP_UP_TOLERANCE && this.y >= under && this.y < b.row + 1) {
            if (landedY === null || under < landedY) {
              landedY = under
            }
          }
        }
      }
      if (landedY !== null) {
        this.y = landedY
        this.vy = 0
        this.onGround = true
      }

      // Pass 2: bumping top of a block when jumping downward
      for (const b of blocks) {
        if (bx1 < b.col + 1 && bx2 > b.col) {
          if (this.vy < 0 && prevY >= b.row + 1 - 0.28 && this.y < b.row + 1 && this.y + 1 > b.row) {
            this.y = b.row + 1
            this.vy = 0
          }
        }
      }
    }

    // Pass 3: genuine side/front wall collision
    for (const b of blocks) {
      if (rectsOverlap(bx1, this.y + 0.08, bx2, this.y + 0.92, b.col, b.row, b.col + 1, b.row + 1)) {
        this.status = 'crashed'
        this.crashReason = 'wall'
        this.events.push({ type: 'crash', reason: 'wall', x: this.x, y: this.y })
        break
      }
    }

    // 2. Interactive tiles (portals, pads, orbs, stars) & spikes if still alive
    if (this.status === 'playing') {
      // Portals (Ship, Cube, Gravity Up, Gravity Down)
      for (const t of nearby) {
        if (t.type !== 'ship' && t.type !== 'cube' && t.type !== 'grav_up' && t.type !== 'grav_down') continue
        if (this.usedPortals.has(t.key)) continue
        if (rectsOverlap(this.x, this.y, this.x + 1, this.y + 1, t.col + 0.05, t.row - 0.45, t.col + 0.95, t.row + 1.45)) {
          this.usedPortals.add(t.key)
          if (t.type === 'ship') {
            this.mode = 'ship'
            this.vy = Math.max(-4.5, Math.min(4.5, this.vy * 0.45))
            this.onGround = false
            this.coyoteTicks = 0
          } else if (t.type === 'cube') {
            this.mode = 'cube'
            this.thrusting = false
          } else if (t.type === 'grav_up') {
            if (this.gravityDir !== -1) {
              this.gravityDir = -1
              this.onGround = false
              this.coyoteTicks = 0
              this.vy = Math.max(this.vy, 3.0)
            }
          } else if (t.type === 'grav_down') {
            if (this.gravityDir !== 1) {
              this.gravityDir = 1
              this.onGround = false
              this.coyoteTicks = 0
              this.vy = Math.min(this.vy, -3.0)
            }
          }
          this.events.push({ type: 'portal', portal: t.type, x: t.col + 0.5, y: t.row + 0.5 })
        }
      }

      // Bounce pads
      for (const t of nearby) {
        if (t.type !== 'pad') continue
        if (rectsOverlap(this.x + 0.06, this.y, this.x + 0.94, this.y + 0.9, t.col + 0.08, t.row, t.col + 0.92, t.row + 0.45)) {
          if (!this.usedPads.has(t.key)) {
            this.usedPads.add(t.key)
            this.vy = (this.mode === 'ship' ? SHIP_MAX_VY : this.jumpVel * PAD_BOOST) * this.gravityDir
            this.onGround = false
            this.coyoteTicks = 0
            this.jumpBufferTicks = 0
            this.events.push({ type: 'pad', x: t.col + 0.5, y: t.row + 0.3 })
          }
        }
      }

      // Jump orbs (launch once per orb when overlapped while jump input is active/buffered)
      for (const t of nearby) {
        if (t.type !== 'orb') continue
        if (this.usedOrbs.has(t.key)) continue
        if (rectsOverlap(this.x, this.y, this.x + 1, this.y + 1, t.col - 0.18, t.row - 0.18, t.col + 1.18, t.row + 1.18)) {
          if (jumpDown || this.jumpBufferTicks > 0) {
            this.usedOrbs.add(t.key)
            this.vy = (this.mode === 'ship' ? SHIP_MAX_VY * 0.9 : this.jumpVel * ORB_BOOST) * this.gravityDir
            this.onGround = false
            this.coyoteTicks = 0
            this.jumpBufferTicks = 0
            this.events.push({ type: 'orb', x: t.col + 0.5, y: t.row + 0.5 })
          }
        }
      }

      // Collectible stars
      for (const t of nearby) {
        if (t.type !== 'star') continue
        if (this.collectedStars.has(t.key)) continue
        if (rectsOverlap(this.x, this.y, this.x + 1, this.y + 1, t.col + 0.05, t.row + 0.05, t.col + 0.95, t.row + 0.95)) {
          this.collectedStars.add(t.key)
          this.stars++
          this.events.push({ type: 'star', x: t.col + 0.5, y: t.row + 0.5, stars: this.stars })
        }
      }

      // Forgiving spike hitboxes
      const hx1 = this.x + 0.12
      const hy1 = this.y + 0.08
      const hx2 = this.x + 0.88
      const hy2 = this.y + 0.92
      for (const t of nearby) {
        if (t.type === 'spike') {
          if (rectsOverlap(hx1, hy1, hx2, hy2, t.col + 0.24, t.row + 0.05, t.col + 0.76, t.row + 0.68)) {
            this.status = 'crashed'
            this.crashReason = 'spike'
            this.events.push({ type: 'crash', reason: 'spike', x: this.x, y: this.y })
            break
          }
        } else if (t.type === 'spike_down') {
          if (rectsOverlap(hx1, hy1, hx2, hy2, t.col + 0.24, t.row + 0.32, t.col + 0.76, t.row + 0.95)) {
            this.status = 'crashed'
            this.crashReason = 'spike_down'
            this.events.push({ type: 'crash', reason: 'spike_down', x: this.x, y: this.y })
            break
          }
        }
      }
    }

    // 3. Goal check
    if (this.status === 'playing' && this.x >= this.stage.goalCol) {
      this.status = 'won'
      this.events.push({ type: 'win', x: this.x, y: this.y, stars: this.stars })
    }

    // 4. Rotation (Ship smooth pitch tilt OR Cube airborne spin / 90-deg landing snap)
    if (this.status === 'playing') {
      if (this.mode === 'ship') {
        const targetAngle = Math.max(-32, Math.min(32, -this.vy * 3.4))
        this.angle += (targetAngle - this.angle) * 0.28
      } else if (!this.onGround) {
        this.angle += 580 * DT * this.gravityDir
      } else {
        const target = Math.round(this.angle / 90) * 90
        const diff = target - this.angle
        if (Math.abs(diff) < 2) {
          this.angle = target
        } else {
          this.angle += diff * 0.42
        }
      }

      // Trail breadcrumb (compact ring buffer)
      if (this.tick % 2 === 0) {
        this.trail.push({ x: this.x + 0.5, y: this.y + 0.5, mode: this.mode, gravityDir: this.gravityDir })
        if (this.trail.length > 14) this.trail.shift()
      }
    }

    this.tick++
    return this.events
  }
}

/**
 * Headless deterministic replay verifier — runs a DashSim with the given replayTicks
 * and returns the final outcome.
 */
export function verifyReplay(stage, replayTicks, maxTicks = 2500) {
  const sim = new DashSim(stage, { replayTicks })
  while (sim.status === 'playing' && sim.tick < maxTicks) {
    sim.step()
  }
  return {
    won: sim.status === 'won',
    crashed: sim.status === 'crashed',
    status: sim.status,
    crashReason: sim.crashReason,
    finalTick: sim.tick,
    x: Number(sim.x.toFixed(4)),
    y: Number(sim.y.toFixed(4)),
    stars: sim.stars,
    totalStars: sim.totalStars,
    progress: sim.progress,
  }
}

// ============================================================================
// Crash pixel debris explosion (mirrored from editbird2/scripts/debris.gd)
// ============================================================================

export const DEBRIS_LIFETIME = 0.72
const DEBRIS_GRAVITY = 26.0
const DEBRIS_FORCE = 8.5
const DEBRIS_RADIUS = 1.6
const DEBRIS_UPWARDS = 0.35
const DEBRIS_SPIN = 7.5

function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Explodes every filled pixel of a 12x12 hero grid outward in tile-space coordinates.
 */
export function createCrashDebris(heroGrid, worldX, worldY, angleDeg, vx, vy, seed = 42) {
  const pieces = []
  if (!Array.isArray(heroGrid) || heroGrid.length === 0) return pieces
  const rng = mulberry32(seed)
  const n = heroGrid.length
  const cell = 1 / n
  const cx = worldX + 0.5
  const cy = worldY + 0.5
  const originX = cx
  const originY = cy - DEBRIS_UPWARDS
  const rad = (angleDeg * Math.PI) / 180
  const cos = Math.cos(-rad)
  const sin = Math.sin(-rad)

  for (let r = 0; r < n; r++) {
    const row = heroGrid[r]
    if (!row) continue
    for (let c = 0; c < n; c++) {
      const colorIdx = row[c]
      if (!colorIdx) continue
      // Local offset around cube center (row 0 = top -> +y)
      const lx = (c + 0.5) * cell - 0.5
      const ly = 0.5 - (r + 0.5) * cell
      const px = cx + lx * cos - ly * sin
      const py = cy + lx * sin + ly * cos

      const ox = px - originX
      const oy = py - originY
      const d = Math.hypot(ox, oy)
      const dx = d > 0.001 ? ox / d : 0
      const dy = d > 0.001 ? oy / d : 1
      const speed = DEBRIS_FORCE * Math.max(0.25, 1 - d / DEBRIS_RADIUS)
      const hex = getColor(colorIdx)

      pieces.push({
        x: px,
        y: py,
        vx: vx * 0.45 + dx * speed + (rng() * 2 - 1) * 2.4,
        vy: vy * 0.35 + dy * speed + rng() * 3.5,
        rot: rad,
        spin: (rng() * 2 - 1) * DEBRIS_SPIN,
        color: hex,
        edge: darkenHex(hex, 0.45),
        size: cell,
        age: 0,
      })
    }
  }
  return pieces
}

export function stepDebris(pieces, dt) {
  const next = []
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]
    p.age += dt
    if (p.age >= DEBRIS_LIFETIME) continue
    p.vy -= DEBRIS_GRAVITY * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.rot += p.spin * dt
    next.push(p)
  }
  return next
}
