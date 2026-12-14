/**
 * EditSurf 3D — Pure JS Track Streamer (Endless + My Course).
 * Spawns trains, ramp trains, oncoming trains, low/high barriers, coin lines,
 * jump-arc coins, roof coin trails, sky jetpack lines & power-ups ahead of the runner.
 */
import {
  SEGMENT_LENGTH,
  TRAIN_LENGTH,
  TRAIN_HEIGHT,
  MOVING_TRAIN_SPEED,
  JETPACK_HEIGHT,
} from './constants.js'
import { normalizeCourse, generateEndlessSegment, makeRng } from './course.js'

const START_CLEAR_S = 26

export function createTrack({ mode = 'endless', course = null, seed = 1 } = {}) {
  const normCourse = mode === 'course' ? normalizeCourse(course) : null
  const rng = makeRng(seed >>> 0)
  let nextId = 1
  let nextSegIdx = 0
  let spawnedUntil = START_CLEAR_S
  let prevSegment = null
  let endlessJetpackUntil = -1
  const skySegIndices = new Set()

  const spawnSkyCoins = (segIdx) => {
    if (skySegIndices.has(segIdx)) return
    skySegIndices.add(segIdx)
    const startS = START_CLEAR_S + segIdx * SEGMENT_LENGTH
    const skyLane = Math.floor(rng() * 3)
    for (let k = 0; k < 5; k++) {
      addCoin(track, skyLane, startS + 2 + k * 2.0, JETPACK_HEIGHT + Math.sin(k * 0.8) * 0.35, () => nextId++)
    }
  }

  const track = {
    mode,
    course: normCourse,
    obstacles: [],
    coins: [],
    powerups: [],
    finishS: normCourse ? START_CLEAR_S + normCourse.segments.length * SEGMENT_LENGTH + 5 : null,
    warnings: [],

    ensureAhead(dist, runnerJetpackActive = false) {
      while (spawnedUntil < dist + 210) {
        let seg
        if (normCourse) {
          if (nextSegIdx >= normCourse.segments.length) break
          seg = normCourse.segments[nextSegIdx]
          nextSegIdx += 1
        } else {
          const difficulty = Math.min(1, dist / 900)
          seg = generateEndlessSegment(rng, prevSegment, difficulty)
        }
        if (seg.powerup === 'jetpack') endlessJetpackUntil = Math.max(endlessJetpackUntil, spawnedUntil + 75)
        const segIdx = Math.round((spawnedUntil - START_CLEAR_S) / SEGMENT_LENGTH)
        const withSky = runnerJetpackActive || spawnedUntil < endlessJetpackUntil
        spawnSegment(track, seg, spawnedUntil, rng, () => nextId++)
        if (withSky) spawnSkyCoins(segIdx)
        prevSegment = seg
        spawnedUntil += SEGMENT_LENGTH
      }
      if (runnerJetpackActive) {
        // Segments inside the 210m look-ahead buffer may already exist when a jetpack is grabbed;
        // make sure the flight path ahead still has sky coins to collect.
        const firstSeg = Math.max(0, Math.floor(dist / SEGMENT_LENGTH))
        const lastSeg = Math.floor((dist + 85) / SEGMENT_LENGTH)
        for (let i = firstSeg; i <= lastSeg; i++) {
          if (normCourse && i >= normCourse.segments.length) break
          spawnSkyCoins(i)
        }
      }
    },

    updateMoving(dt, dist) {
      for (const ob of track.obstacles) {
        if (ob.destroyed || ob.type !== 'moving_train') continue
        if (ob.s > dist - 30) ob.s -= MOVING_TRAIN_SPEED * dt
        if (!ob.warned && ob.s - dist < 42 && ob.s - dist > 4) {
          ob.warned = true
          track.warnings.push({ type: 'horn', lane: ob.lane, s: ob.s })
        }
      }
    },

    pruneBehind(dist) {
      for (let i = track.obstacles.length - 1; i >= 0; i--) {
        const ob = track.obstacles[i]
        if (ob.s < dist - 36 || ob.destroyed) {
          if (ob._mesh) {
            track.onReleaseObstacle?.(ob)
            ob._mesh = null
          }
          track.obstacles.splice(i, 1)
        }
      }
      for (let i = track.coins.length - 1; i >= 0; i--) {
        const c = track.coins[i]
        if (c.s < dist - 8 || (c.collected && !c._mesh)) {
          if (c._mesh) {
            track.onReleaseCoin?.(c)
            c._mesh = null
          }
          track.coins.splice(i, 1)
        }
      }
      for (let i = track.powerups.length - 1; i >= 0; i--) {
        const p = track.powerups[i]
        if (p.s < dist - 8 || (p.collected && !p._mesh)) {
          if (p._mesh) {
            track.onReleasePowerup?.(p)
            p._mesh = null
          }
          track.powerups.splice(i, 1)
        }
      }
    },

    getObstaclesInRange(minS, maxS) {
      return track.obstacles.filter((o) => !o.destroyed && o.s + (o.length || TRAIN_LENGTH) / 2 >= minS && o.s - (o.length || TRAIN_LENGTH) / 2 <= maxS)
    },
    getCoinsInRange(minS, maxS) {
      return track.coins.filter((c) => !c.collected && c.s >= minS && c.s <= maxS)
    },
    getPowerupsInRange(minS, maxS) {
      return track.powerups.filter((p) => !p.collected && p.s >= minS && p.s <= maxS)
    },
  }

  track.ensureAhead(0)
  return track
}

function addCoin(track, lane, s, y, idFn) {
  track.coins.push({ id: `c${idFn()}`, lane, s, y, collected: false, magnetized: false })
}

function spawnSegment(track, seg, startS, rng, idFn) {
  const midS = startS + SEGMENT_LENGTH / 2

  for (let lane = 0; lane < 3; lane++) {
    const type = seg.lanes[lane]
    if (type === 'train') {
      track.obstacles.push({ id: `o${idFn()}`, type: 'train', lane, s: midS, length: TRAIN_LENGTH })
      // Roof coin trail
      for (let k = -1; k <= 2; k++) {
        addCoin(track, lane, midS + k * 1.9 - 0.9, TRAIN_HEIGHT + 0.85, idFn)
      }
    } else if (type === 'ramp') {
      track.obstacles.push({ id: `o${idFn()}`, type: 'ramp', lane, s: midS, length: TRAIN_LENGTH })
      // Coins leading up the ramp and onto the roof
      for (let k = 0; k < 4; k++) {
        const t = (k + 1) / 4
        addCoin(track, lane, midS - TRAIN_LENGTH / 2 + t * 4.4, t * TRAIN_HEIGHT + 0.85, idFn)
      }
      addCoin(track, lane, midS + 1.6, TRAIN_HEIGHT + 0.85, idFn)
    } else if (type === 'moving_train') {
      track.obstacles.push({
        id: `o${idFn()}`,
        type: 'moving_train',
        lane,
        s: midS + 16,
        length: TRAIN_LENGTH,
        warned: false,
      })
    } else if (type === 'low_barrier') {
      track.obstacles.push({ id: `o${idFn()}`, type: 'low_barrier', lane, s: midS, length: 0.5 })
      // Jump arc over barrier
      for (let k = -2; k <= 2; k++) {
        const y = 0.95 + Math.cos((k / 2.4) * Math.PI * 0.5) * 1.15
        addCoin(track, lane, midS + k * 1.15, y, idFn)
      }
    } else if (type === 'high_barrier') {
      track.obstacles.push({ id: `o${idFn()}`, type: 'high_barrier', lane, s: midS, length: 0.5 })
      addCoin(track, lane, midS - 1.8, 0.6, idFn)
      addCoin(track, lane, midS, 0.55, idFn)
      addCoin(track, lane, midS + 1.8, 0.6, idFn)
    } else if (type === 'coins') {
      for (let k = 0; k < 6; k++) {
        const t = k / 5
        const y = seg.coinHeight === 'high'
          ? 2.2 + Math.sin(t * Math.PI) * 0.8
          : seg.coinHeight === 'arc'
            ? 0.95 + Math.sin(t * Math.PI) * 1.25
            : 0.95
        addCoin(track, lane, startS + 1.8 + k * 1.55, y, idFn)
      }
    } else if (type === 'empty' && rng() < 0.3) {
      addCoin(track, lane, midS, 0.95, idFn)
      addCoin(track, lane, midS + 1.5, 0.95, idFn)
    }
  }

  if (seg.powerup && seg.powerup !== 'none') {
    track.powerups.push({
      id: `p${idFn()}`,
      kind: seg.powerup,
      lane: seg.powerupLane ?? 1,
      s: startS + 3.2,
      y: 1.15,
      collected: false,
    })
  }
}
