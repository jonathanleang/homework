/**
 * EditSurf 3D — Pure JS Runner Physics, Ramp/Roof Height Transitions,
 * Obstacle Collision, Stumble + Owl Inspector Chaser & Power-Up Logic.
 *
 * Track convention:
 * - Runner stays near z = 0 and advances toward -Z.
 * - Track coordinate `s` increases forward; world z = state.distance - s.
 * - A train centered at `s` spans [s - L/2, s + L/2]; `frontS = s - L/2` is met first.
 */
import {
  LANE_X,
  LANE_WIDTH,
  TRAIN_HEIGHT,
  TRAIN_WIDTH,
  TRAIN_LENGTH,
  RAMP_LENGTH,
  MOVING_TRAIN_SPEED,
  LOW_BARRIER_HEIGHT,
  HIGH_BARRIER_BOTTOM,
  HIGH_BARRIER_TOP,
  PLAYER_HALF_WIDTH,
  PLAYER_STAND_HEIGHT,
  PLAYER_ROLL_HEIGHT,
  BASE_SPEED,
  MAX_SPEED,
  SPEED_RAMP_PER_SEC,
  GRAVITY,
  JUMP_VELOCITY,
  SNEAKER_JUMP_VELOCITY,
  COYOTE_TIME,
  JUMP_BUFFER_TIME,
  ROLL_DURATION,
  FAST_DROP_VELOCITY,
  JETPACK_HEIGHT,
  JETPACK_DURATION,
  MAGNET_DURATION,
  SNEAKERS_DURATION,
  MULTIPLIER_DURATION,
  HOVERBOARD_DURATION,
  MAGNET_RADIUS,
  clampLane,
} from './constants.js'

export function createRunnerState(overrides = {}) {
  return {
    status: 'running',
    distance: 0,
    speed: BASE_SPEED,
    score: 0,
    coins: 0,
    multiplier: 1,
    lane: 1,
    x: LANE_X[1],
    y: 0,
    vy: 0,
    onGround: true,
    groundType: 'ground',
    coyoteTimer: COYOTE_TIME,
    jumpBufferTimer: 0,
    rollTimer: 0,
    jetpackTimer: 0,
    magnetTimer: 0,
    sneakersTimer: 0,
    multiplierTimer: 0,
    boardTimer: 0,
    boardActive: false,
    boards: 1,
    stumbleTimer: 0,
    invincibleTimer: 0,
    chaserClose: 0,
    chaserCalmTimer: 0,
    animTime: 0,
    finishS: null,
    endReason: '',
    events: [],
    ...overrides,
  }
}

export function getPlayerHeight(state) {
  return state.rollTimer > 0 && state.onGround ? PLAYER_ROLL_HEIGHT : PLAYER_STAND_HEIGHT
}

/**
 * Computes the walkable surface height of an obstacle at track coordinate `s`.
 * Returns `null` if (s, lane) is not over a walkable ramp or train roof.
 */
export function getObstacleSurfaceAt(ob, s) {
  if (!ob || ob.destroyed) return null
  const len = ob.length || TRAIN_LENGTH
  const frontS = ob.s - len / 2
  const backS = ob.s + len / 2
  if (s < frontS || s > backS) return null

  if (ob.type === 'ramp') {
    const rampEnd = frontS + RAMP_LENGTH
    if (s <= rampEnd) {
      const t = Math.max(0, Math.min(1, (s - frontS) / RAMP_LENGTH))
      return { height: t * TRAIN_HEIGHT, kind: 'ramp', t }
    }
    return { height: TRAIN_HEIGHT, kind: 'roof', t: 1 }
  }
  if (ob.type === 'train') {
    return { height: TRAIN_HEIGHT, kind: 'roof', t: 1 }
  }
  return null
}

/**
 * Highest walkable surface across all obstacles near (s, x).
 */
export function sampleTrackSurface(obstacles, s, x) {
  let best = { height: 0, kind: 'ground', obstacle: null }
  for (const ob of obstacles) {
    if (ob.destroyed || ob.collected) continue
    const lx = LANE_X[ob.lane] ?? 0
    if (Math.abs(x - lx) > TRAIN_WIDTH / 2 + 0.15) continue
    const surf = getObstacleSurfaceAt(ob, s)
    if (surf && surf.height >= best.height) {
      best = { ...surf, obstacle: ob }
    }
  }
  return best
}

export function requestJump(state) {
  if (state.status !== 'running') return
  state.jumpBufferTimer = JUMP_BUFFER_TIME
}

export function requestRoll(state) {
  if (state.status !== 'running') return
  if (state.jetpackTimer > 0) {
    state.y = Math.max(1.2, state.y - 1.1)
    return
  }
  if (!state.onGround && state.y > 0.15) {
    state.vy = Math.min(state.vy, FAST_DROP_VELOCITY)
    state.rollTimer = ROLL_DURATION
    state.events.push({ type: 'fastdrop' })
    return
  }
  state.rollTimer = ROLL_DURATION
  state.events.push({ type: 'roll' })
}

export function switchLane(state, dir) {
  if (state.status !== 'running') return false
  const next = clampLane(state.lane + Math.sign(dir))
  if (next === state.lane) return false
  state.lane = next
  state.events.push({ type: 'lane', lane: next })
  return true
}

export function activateHoverboard(state) {
  if (state.status !== 'running') return false
  if (state.boardActive || state.boardTimer > 0) return false
  if (state.boards <= 0) {
    state.events.push({ type: 'no_board' })
    return false
  }
  state.boards -= 1
  state.boardActive = true
  state.boardTimer = HOVERBOARD_DURATION
  state.events.push({ type: 'board_on' })
  return true
}

function consumeBoardShield(state, reason) {
  state.boardActive = false
  state.boardTimer = 0
  state.invincibleTimer = 1.5
  state.stumbleTimer = 0
  state.events.push({ type: 'board_save', reason })
}

/**
 * Triggers a stumble: first stumble summons the Owl Inspector close behind;
 * a second stumble while he is close ends the run (unless saved by hoverboard).
 */
export function triggerStumble(state, reason = 'stumble') {
  if (state.invincibleTimer > 0 || state.jetpackTimer > 0 || state.status !== 'running') return 'ignored'
  if (state.boardActive || state.boardTimer > 0) {
    consumeBoardShield(state, reason)
    return 'board_save'
  }
  if (state.chaserClose < 1) {
    state.chaserClose = 1
    state.chaserCalmTimer = 7.5
    state.stumbleTimer = 0.85
    state.invincibleTimer = 1.5
    state.speed = Math.max(BASE_SPEED * 0.7, state.speed * 0.58)
    state.rollTimer = 0
    state.events.push({ type: 'stumble', reason, chaserClose: 1 })
    return 'stumble'
  }
  state.status = 'gameover'
  state.endReason = 'caught'
  state.events.push({ type: 'caught', reason })
  return 'caught'
}

export function triggerHeadOnCrash(state, reason = 'train_front') {
  if (state.invincibleTimer > 0 || state.jetpackTimer > 0 || state.status !== 'running') return 'ignored'
  if (state.boardActive || state.boardTimer > 0) {
    consumeBoardShield(state, reason)
    return 'board_save'
  }
  state.status = 'gameover'
  state.endReason = 'crash'
  state.events.push({ type: 'crash', reason })
  return 'crash'
}

function updateTimers(state, dt) {
  state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - dt)
  state.invincibleTimer = Math.max(0, state.invincibleTimer - dt)
  state.stumbleTimer = Math.max(0, state.stumbleTimer - dt)
  if (state.rollTimer > 0) state.rollTimer = Math.max(0, state.rollTimer - dt)

  if (state.jetpackTimer > 0) state.jetpackTimer = Math.max(0, state.jetpackTimer - dt)
  if (state.magnetTimer > 0) state.magnetTimer = Math.max(0, state.magnetTimer - dt)
  if (state.sneakersTimer > 0) state.sneakersTimer = Math.max(0, state.sneakersTimer - dt)
  if (state.multiplierTimer > 0) state.multiplierTimer = Math.max(0, state.multiplierTimer - dt)
  if (state.boardTimer > 0) {
    state.boardTimer = Math.max(0, state.boardTimer - dt)
    if (state.boardTimer === 0) state.boardActive = false
  }
  state.multiplier = state.multiplierTimer > 0 ? 2 : 1

  if (state.chaserClose > 0) {
    state.chaserCalmTimer = Math.max(0, state.chaserCalmTimer - dt)
    if (state.chaserCalmTimer === 0) {
      state.chaserClose = Math.max(0, state.chaserClose - dt * 0.25)
    }
  }
}

export function getCoinWorldX(coin) {
  if (!coin) return 0
  if (coin.magnetized && Number.isFinite(coin.x)) return coin.x
  return LANE_X[coin.lane] ?? 0
}

function collectNearby(state, track, dt) {
  const px = state.x
  const py = state.y + 0.8
  const ps = state.distance

  for (const coin of track.getCoinsInRange(ps - MAGNET_RADIUS, ps + MAGNET_RADIUS + 2)) {
    if (coin.collected) continue
    if (state.magnetTimer > 0 && !coin.magnetized) {
      const ds = coin.s - ps
      const dx = (LANE_X[coin.lane] ?? 0) - px
      const dy = (coin.y ?? 0.9) - py
      if (Math.hypot(ds, dx, dy) < MAGNET_RADIUS) {
        coin.magnetized = true
        coin.x = LANE_X[coin.lane] ?? 0
      }
    }
    if (coin.magnetized) {
      // Once magnetized, coins fly all the way into the runner even if the timer expires mid-pull.
      // Aim slightly ahead of the runner so exponential smoothing doesn't trail outside the pickup window.
      const pull = Math.min(1, dt * 12)
      const targetS = ps + Math.max(0.45, state.speed * dt * 1.5)
      coin.s += (targetS - coin.s) * pull
      coin.x = getCoinWorldX(coin) + (px - getCoinWorldX(coin)) * pull
      coin.y = (coin.y ?? 0.9) + (py - (coin.y ?? 0.9)) * pull
      coin.laneF = coin.x / LANE_WIDTH
    }
    const coinX = getCoinWorldX(coin)
    const ds = Math.abs(coin.s - ps)
    const dx = Math.abs(coinX - px)
    const dy = Math.abs((coin.y ?? 0.9) - py)
    if (ds < (coin.magnetized ? 1.15 : 0.95) && dx < 0.95 && dy < 1.15) {
      coin.collected = true
      state.coins += 1
      state.score += 10 * state.multiplier
      state.events.push({ type: 'coin', coins: state.coins })
    }
  }

  for (const pu of track.getPowerupsInRange(ps - 2, ps + 3)) {
    if (pu.collected) continue
    const ds = Math.abs(pu.s - ps)
    const dx = Math.abs((LANE_X[pu.lane] ?? 0) - px)
    const dy = Math.abs((pu.y ?? 1.1) - py)
    if (ds < 1.0 && dx < 1.05 && dy < 1.45) {
      pu.collected = true
      applyPowerup(state, pu.kind)
    }
  }
}

export function applyPowerup(state, kind) {
  switch (kind) {
    case 'jetpack':
      state.jetpackTimer = JETPACK_DURATION
      state.vy = 0
      state.rollTimer = 0
      state.events.push({ type: 'powerup', kind })
      break
    case 'magnet':
      state.magnetTimer = MAGNET_DURATION
      state.events.push({ type: 'powerup', kind })
      break
    case 'sneakers':
      state.sneakersTimer = SNEAKERS_DURATION
      state.events.push({ type: 'powerup', kind })
      break
    case 'multiplier':
      state.multiplierTimer = MULTIPLIER_DURATION
      state.multiplier = 2
      state.events.push({ type: 'powerup', kind })
      break
    case 'board':
      state.boards += 1
      if (!state.boardActive && state.boardTimer <= 0) {
        state.boards -= 1
        state.boardActive = true
        state.boardTimer = HOVERBOARD_DURATION
      }
      state.events.push({ type: 'powerup', kind })
      break
    default:
      break
  }
}

function checkObstacleCollisions(state, track, prevS, prevX) {
  if (state.jetpackTimer > 0) return
  const s = state.distance
  const playerH = getPlayerHeight(state)
  const obstacles = track.getObstaclesInRange(s - 14, s + 6)

  for (const ob of obstacles) {
    if (ob.destroyed || ob.passed) continue
    const len = ob.length || TRAIN_LENGTH
    const frontS = ob.s - len / 2
    const backS = ob.s + len / 2
    const lx = LANE_X[ob.lane] ?? 0
    const halfW = ob.type === 'low_barrier' || ob.type === 'high_barrier' ? 1.02 : TRAIN_WIDTH / 2
    const latOverlap = Math.abs(state.x - lx) < halfW + PLAYER_HALF_WIDTH * 0.72
    if (!latOverlap) continue

    if (ob.type === 'low_barrier') {
      if (Math.abs(s - ob.s) < 0.42 + PLAYER_HALF_WIDTH * 0.4 && state.y < LOW_BARRIER_HEIGHT - 0.1) {
        const res = triggerStumble(state, 'low_barrier')
        if (res === 'board_save') ob.destroyed = true
        else if (res === 'stumble') state.y = Math.max(state.y, LOW_BARRIER_HEIGHT * 0.4)
      }
      continue
    }

    if (ob.type === 'high_barrier') {
      if (
        Math.abs(s - ob.s) < 0.42 + PLAYER_HALF_WIDTH * 0.4 &&
        state.y < HIGH_BARRIER_TOP - 0.08 &&
        state.y + playerH > HIGH_BARRIER_BOTTOM + 0.06
      ) {
        const res = triggerStumble(state, 'high_barrier')
        if (res === 'board_save') ob.destroyed = true
      }
      continue
    }

    if (ob.type === 'ramp') {
      const surf = getObstacleSurfaceAt(ob, s)
      if (surf && s > frontS + 0.25 && s < backS - 0.2 && state.y < surf.height - 0.42) {
        // Hit the elevated side/body of a ramp train while off-roof.
        const res = triggerStumble(state, 'ramp_side')
        if (res === 'board_save') ob.destroyed = true
        else state.x = prevX
      }
      continue
    }

    if (ob.type === 'train' || ob.type === 'moving_train') {
      // Head-on front hit: crossing the front plane below roof clearance.
      const frontHitPlane = frontS - PLAYER_HALF_WIDTH * 0.35
      if (prevS < frontHitPlane && s >= frontHitPlane && state.y < TRAIN_HEIGHT - 0.35) {
        // Moving trains also sweep backward into the runner.
        const res = triggerHeadOnCrash(state, ob.type === 'moving_train' ? 'moving_train' : 'train_front')
        if (res === 'board_save') {
          ob.destroyed = true
        } else {
          return
        }
      } else if (s > frontS + 0.15 && s < backS - 0.15 && state.y < TRAIN_HEIGHT - 0.35) {
        // Side-scrape while switching lanes into the side of a train.
        if (Math.abs(state.x - prevX) > 0.001 || ob.type === 'moving_train') {
          const res = triggerStumble(state, 'train_side')
          if (res === 'board_save') {
            ob.destroyed = true
          } else if (res === 'stumble') {
            // Push back out to the nearest open side of the train.
            const side = prevX <= lx ? -1 : 1
            state.x = lx + side * (halfW + PLAYER_HALF_WIDTH * 0.8)
          }
        }
      }
    }
  }
}

/**
 * Steps the runner simulation by `dt` seconds.
 * `track` must implement getObstaclesInRange, getCoinsInRange, getPowerupsInRange.
 * Returns `state.events` accumulated during this step (and clears them).
 */
export function stepRunner(state, input, dt, track) {
  state.events = []
  if (state.status !== 'running') return state.events
  const step = Math.max(0, Math.min(0.05, dt || 0.016))
  state.animTime += step

  updateTimers(state, step)

  // Target forward speed (ramps up slowly over time, slows briefly while stumbling).
  const targetSpeed = Math.min(MAX_SPEED, BASE_SPEED + state.distance * 0.004 + state.animTime * SPEED_RAMP_PER_SEC * 0.35)
  const speedGoal = state.stumbleTimer > 0 ? targetSpeed * 0.62 : targetSpeed
  state.speed += (speedGoal - state.speed) * Math.min(1, step * 3.2)

  // Smooth lateral lane switching + lean.
  const targetX = LANE_X[state.lane]
  const prevX = state.x
  const laneLerp = 1 - Math.exp(-step * 13.5)
  state.x += (targetX - state.x) * laneLerp
  if (Math.abs(state.x - targetX) < 0.005) state.x = targetX

  const prevS = state.distance
  if (state.stumbleTimer <= 0) {
    state.distance += state.speed * step
  } else {
    state.distance += state.speed * 0.35 * step
  }
  state.score += state.speed * step * 1.2 * state.multiplier

  // Moving oncoming trains advance toward +Z (decreasing s relative to world).
  if (track.updateMoving) track.updateMoving(step, state.distance)

  // Jetpack flight overrides gravity & ground.
  if (state.jetpackTimer > 0) {
    const targetY = JETPACK_HEIGHT + Math.sin(state.animTime * 3.2) * 0.18
    state.y += (targetY - state.y) * Math.min(1, step * 4.2)
    state.vy = 0
    state.onGround = false
    state.groundType = 'air'
    state.coyoteTimer = 0
  } else {
    // Jump buffering + coyote time.
    if (input?.jump) state.jumpBufferTimer = JUMP_BUFFER_TIME
    if (input?.roll) requestRoll(state)

    if (state.onGround) state.coyoteTimer = COYOTE_TIME
    else state.coyoteTimer = Math.max(0, state.coyoteTimer - step)

    if (state.jumpBufferTimer > 0 && (state.onGround || state.coyoteTimer > 0)) {
      state.vy = state.sneakersTimer > 0 ? SNEAKER_JUMP_VELOCITY : JUMP_VELOCITY
      state.onGround = false
      state.coyoteTimer = 0
      state.jumpBufferTimer = 0
      state.rollTimer = 0
      state.events.push({ type: 'jump', sneakers: state.sneakersTimer > 0 })
    }

    // Ramp surface following while grounded.
    const surf = sampleTrackSurface(track.getObstaclesInRange(state.distance - 12, state.distance + 2), state.distance, state.x)

    if (state.onGround && surf.kind === 'ramp' && state.y <= surf.height + 0.45) {
      state.y = surf.height
      state.vy = 0
      state.groundType = 'ramp'
    } else {
      state.vy -= GRAVITY * step
      state.y += state.vy * step

      // Landing check on roofs or ground.
      const landSurf = sampleTrackSurface(track.getObstaclesInRange(state.distance - 12, state.distance + 2), state.distance, state.x)
      if (state.vy <= 0 && state.y <= landSurf.height + 0.02) {
        if (!state.onGround && landSurf.height > 0.2) {
          state.events.push({ type: 'land_roof', height: landSurf.height })
        }
        state.y = landSurf.height
        state.vy = 0
        state.onGround = true
        state.groundType = landSurf.kind
      } else if (state.y > landSurf.height + 0.08) {
        if (state.onGround && state.vy <= 0) {
          // Walked off a roof edge or ramp crest: grant coyote time.
          state.coyoteTimer = COYOTE_TIME
        }
        state.onGround = false
        state.groundType = 'air'
      }
    }
  }

  checkObstacleCollisions(state, track, prevS, prevX)
  if (state.status === 'running') {
    collectNearby(state, track, step)
  }

  // Custom course finish gate check.
  const finishTarget = state.finishS ?? track?.finishS ?? null
  if (state.status === 'running' && finishTarget != null && state.distance >= finishTarget) {
    state.status = 'finished'
    state.endReason = 'finish'
    state.events.push({ type: 'finish' })
  }

  const out = state.events
  state.events = []
  return out
}

/**
 * Destroys obstacles within `radius` of `centerS` (used by hoverboard shield explosion).
 * Returns the list of destroyed obstacles.
 */
export function explodeNearbyObstacles(track, centerS, radius = 13) {
  const destroyed = []
  for (const ob of track.getObstaclesInRange(centerS - radius, centerS + radius)) {
    if (!ob.destroyed && !ob.passed) {
      ob.destroyed = true
      destroyed.push(ob)
    }
  }
  return destroyed
}

export { TRAIN_HEIGHT, TRAIN_LENGTH, RAMP_LENGTH, MOVING_TRAIN_SPEED }
