/**
 * EditSurf 3D — 3-Lane Course Model, Live Fairness Validation, Premade Courses
 * and deterministic Endless segment generator.
 *
 * Coordinate / gameplay rules:
 * - Lane 0 = x -2.4 (Left), Lane 1 = x 0 (Center), Lane 2 = x +2.4 (Right).
 * - Ground-passable tiles: empty, coins, low_barrier (jump), high_barrier (roll), ramp (run up).
 * - 'train' is full-height from the ground, but runnable on its roof when entered from
 *   a 'ramp' or another 'train' roof in the previous segment (same or adjacent lane).
 * - 'moving_train' is an oncoming ground-level train: never a safe standing tile.
 */
import {
  SEGMENT_TYPE_IDS,
  FULL_HEIGHT_BLOCKERS,
  POWERUP_IDS,
  MIN_COURSE_SEGMENTS,
  MAX_COURSE_SEGMENTS,
  DEFAULT_COURSE_SEGMENTS,
  clampLane,
  clampTheme,
} from './constants.js'

export function normalizeSegment(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const rawLanes = Array.isArray(src.lanes) ? src.lanes : []
  const lanes = [0, 1, 2].map((i) => {
    const t = rawLanes[i]
    return SEGMENT_TYPE_IDS.has(t) ? t : 'empty'
  })
  const powerup = POWERUP_IDS.has(src.powerup) ? src.powerup : 'none'
  const coinHeight = ['low', 'arc', 'high'].includes(src.coinHeight) ? src.coinHeight : 'low'
  return {
    lanes,
    powerup,
    powerupLane: clampLane(src.powerupLane ?? 1),
    coinHeight,
  }
}

export function createEmptyCourse(segmentCount = DEFAULT_COURSE_SEGMENTS, theme = 'city') {
  const count = Math.max(MIN_COURSE_SEGMENTS, Math.min(MAX_COURSE_SEGMENTS, Math.round(segmentCount) || DEFAULT_COURSE_SEGMENTS))
  return {
    id: `course-${Date.now().toString(36)}`,
    name: 'My Course',
    theme: clampTheme(theme),
    author: 'Player',
    segments: Array.from({ length: count }, () => normalizeSegment(null)),
  }
}

export function cloneCourse(course) {
  return {
    id: course.id,
    name: course.name,
    theme: course.theme,
    author: course.author || 'Player',
    segments: course.segments.map((s) => ({
      lanes: [...s.lanes],
      powerup: s.powerup,
      powerupLane: s.powerupLane,
    })),
  }
}

export function normalizeCourse(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  let segments = Array.isArray(src.segments) ? src.segments.map(normalizeSegment) : []
  if (segments.length < MIN_COURSE_SEGMENTS) {
    const empty = normalizeSegment(null)
    while (segments.length < MIN_COURSE_SEGMENTS) segments.push({ ...empty, lanes: [...empty.lanes] })
  }
  if (segments.length > MAX_COURSE_SEGMENTS) {
    segments = segments.slice(0, MAX_COURSE_SEGMENTS)
  }
  return {
    id: String(src.id || `course-${Date.now().toString(36)}`),
    name: String(src.name || 'My Course').slice(0, 28),
    theme: clampTheme(src.theme),
    author: String(src.author || 'Player').slice(0, 18),
    segments,
  }
}

export function isGroundPassable(type) {
  return !FULL_HEIGHT_BLOCKERS.has(type)
}

/**
 * Validates every segment for:
 * 1. Segment count within [8, 16].
 * 2. At least one passable lane per segment (never all 3 lanes full-height blocked).
 * 3. Roof continuity: a 'train' roof tile is only standable if the previous segment
 *    offers a 'ramp' or 'train' roof within 1 lane.
 * 4. Lane-change reachability: from any reachable tile in segment i-1, the player
 *    can reach at least one safe tile in segment i by moving <= 1 lane (or staying
 *    on a continuous roof).
 */
export function validateCourse(course) {
  const errors = []
  const segments = Array.isArray(course?.segments) ? course.segments : []

  if (segments.length < MIN_COURSE_SEGMENTS || segments.length > MAX_COURSE_SEGMENTS) {
    errors.push({
      segmentIndex: -1,
      code: 'segment_count',
      message: `Course needs ${MIN_COURSE_SEGMENTS}–${MAX_COURSE_SEGMENTS} segments (has ${segments.length}).`,
    })
  }

  if (segments.length === 0) {
    return { valid: false, errors, reachable: [] }
  }

  // reachable[i][lane] = 'ground' | 'roof' | 'air' | null
  const reachable = []
  let jetpackUntil = -1

  for (let i = 0; i < segments.length; i++) {
    const seg = normalizeSegment(segments[i])
    const prevSeg = i > 0 ? normalizeSegment(segments[i - 1]) : null
    const prev = i > 0 ? reachable[i - 1] : ['ground', 'ground', 'ground']
    const cur = [null, null, null]

    if (seg.powerup === 'jetpack') {
      jetpackUntil = Math.max(jetpackUntil, i + 6)
    }
    const flying = i <= jetpackUntil

    const nearPrev = (lane, state) => {
      for (let p = Math.max(0, lane - 1); p <= Math.min(2, lane + 1); p++) {
        if (prev[p] === state || prev[p] === 'air') return true
      }
      return false
    }

    for (let lane = 0; lane < 3; lane++) {
      const type = seg.lanes[lane]
      if (flying) {
        cur[lane] = type === 'moving_train' || type === 'train' ? 'air' : 'ground'
        continue
      }
      if (type === 'moving_train') {
        continue
      }
      if (type === 'train') {
        const fromRoof = nearPrev(lane, 'roof')
        const fromRamp =
          (lane > 0 && prevSeg?.lanes[lane - 1] === 'ramp' && prev[lane - 1]) ||
          prevSeg?.lanes[lane] === 'ramp' && prev[lane] ||
          (lane < 2 && prevSeg?.lanes[lane + 1] === 'ramp' && prev[lane + 1])
        if (fromRoof || fromRamp) cur[lane] = 'roof'
        continue
      }
      if (type === 'ramp') {
        if (nearPrev(lane, 'ground') || nearPrev(lane, 'roof')) cur[lane] = 'roof'
        continue
      }
      // Ground tiles (empty, coins, low_barrier, high_barrier): step <=1 lane from ground or drop from roof.
      if (nearPrev(lane, 'ground') || nearPrev(lane, 'roof')) {
        cur[lane] = 'ground'
      }
    }

    const hasNonTrainLane = seg.lanes.some((t) => t !== 'train' && t !== 'moving_train')
    const hasAny = cur.some(Boolean)
    if (!hasNonTrainLane) {
      errors.push({
        segmentIndex: i,
        code: 'all_lanes_blocked',
        message: `Segment ${i + 1}: All 3 lanes are trains! Leave at least 1 non-train passable lane (coins, barrier, empty, or ramp).`,
      })
    } else if (!hasAny) {
      errors.push({
        segmentIndex: i,
        code: 'unreachable',
        message: `Segment ${i + 1}: No reachable safe lane from the previous segment — leave a gap within 1 lane!`,
      })
    }

    reachable.push(cur)
  }

  return { valid: errors.length === 0, errors, reachable }
}

function seg(lanes, powerup = 'none', powerupLane = 1) {
  return normalizeSegment({ lanes, powerup, powerupLane })
}

export const PRESET_COURSES = [
  {
    id: 'course-city-sprint',
    name: 'City Sprint',
    theme: 'city',
    author: 'EditSurf',
    segments: [
      seg(['coins', 'coins', 'coins']),
      seg(['empty', 'low_barrier', 'empty']),
      seg(['train', 'coins', 'empty']),
      seg(['empty', 'high_barrier', 'coins'], 'magnet', 2),
      seg(['coins', 'train', 'low_barrier']),
      seg(['ramp', 'empty', 'train']),
      seg(['train', 'coins', 'coins']),
      seg(['high_barrier', 'coins', 'empty'], 'sneakers', 1),
      seg(['empty', 'moving_train', 'coins']),
      seg(['low_barrier', 'empty', 'train']),
      seg(['coins', 'high_barrier', 'coins'], 'multiplier', 1),
      seg(['coins', 'coins', 'coins']),
    ],
  },
  {
    id: 'course-roof-hopper',
    name: 'Roof Hopper',
    theme: 'city',
    author: 'EditSurf',
    segments: [
      seg(['coins', 'coins', 'empty']),
      seg(['ramp', 'empty', 'coins']),
      seg(['train', 'coins', 'empty']),
      seg(['train', 'low_barrier', 'empty']),
      seg(['empty', 'empty', 'ramp'], 'magnet', 2),
      seg(['coins', 'empty', 'train']),
      seg(['empty', 'ramp', 'train']),
      seg(['coins', 'train', 'train'], 'sneakers', 0),
      seg(['low_barrier', 'train', 'empty']),
      seg(['ramp', 'empty', 'high_barrier']),
      seg(['train', 'coins', 'low_barrier'], 'multiplier', 1),
      seg(['train', 'train', 'coins']),
      seg(['empty', 'empty', 'ramp']),
      seg(['coins', 'coins', 'coins']),
    ],
  },
  {
    id: 'course-jetpack-skyway',
    name: 'Jetpack Skyway',
    theme: 'space',
    author: 'EditSurf',
    segments: [
      seg(['coins', 'coins', 'coins']),
      seg(['empty', 'jetpack_pad', 'empty'].map((t) => (t === 'jetpack_pad' ? 'coins' : t)), 'jetpack', 1),
      seg(['train', 'coins', 'train']),
      seg(['moving_train', 'empty', 'moving_train']),
      seg(['train', 'coins', 'train'], 'magnet', 1),
      seg(['moving_train', 'coins', 'train']),
      seg(['train', 'train', 'empty'], 'jetpack', 2),
      seg(['train', 'empty', 'moving_train']),
      seg(['empty', 'train', 'train'], 'multiplier', 0),
      seg(['ramp', 'empty', 'moving_train']),
      seg(['train', 'coins', 'empty']),
      seg(['coins', 'coins', 'coins']),
    ],
  },
  {
    id: 'course-candy-rush',
    name: 'Candy Rush',
    theme: 'candy',
    author: 'EditSurf',
    segments: [
      seg(['coins', 'coins', 'coins']),
      seg(['low_barrier', 'coins', 'high_barrier']),
      seg(['empty', 'ramp', 'train']),
      seg(['coins', 'train', 'train'], 'board', 0),
      seg(['high_barrier', 'empty', 'low_barrier']),
      seg(['train', 'coins', 'ramp'], 'magnet', 1),
      seg(['train', 'high_barrier', 'train']),
      seg(['moving_train', 'coins', 'empty']),
      seg(['low_barrier', 'low_barrier', 'coins'], 'sneakers', 2),
      seg(['empty', 'train', 'high_barrier']),
      seg(['coins', 'ramp', 'empty'], 'multiplier', 1),
      seg(['coins', 'coins', 'coins']),
    ],
  },
].map((c) => normalizeCourse(c))

/**
 * Deterministic seeded PRNG (mulberry32) for endless segment generation.
 */
export function makeRng(seed = 1) {
  let a = seed >>> 0
  return function next() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Generates a fair endless segment given the previous segment.
 */
export function generateEndlessSegment(rng, prevSegment = null, difficulty = 0) {
  const out = normalizeSegment(null)
  const d = Math.max(0, Math.min(1, difficulty))
  const openLane = Math.floor(rng() * 3)

  for (let lane = 0; lane < 3; lane++) {
    if (lane === openLane) {
      out.lanes[lane] = rng() < 0.55 ? 'coins' : 'empty'
      continue
    }
    const roll = rng()
    if (roll < 0.28 - d * 0.1) out.lanes[lane] = 'empty'
    else if (roll < 0.45) out.lanes[lane] = 'coins'
    else if (roll < 0.62) out.lanes[lane] = 'low_barrier'
    else if (roll < 0.76) out.lanes[lane] = 'high_barrier'
    else if (roll < 0.87) out.lanes[lane] = 'ramp'
    else if (roll < 0.94) out.lanes[lane] = 'train'
    else out.lanes[lane] = 'moving_train'
  }

  // Roof continuity: if previous segment had a ramp/train in a lane, sometimes continue the train roof.
  if (prevSegment) {
    for (let lane = 0; lane < 3; lane++) {
      const pt = prevSegment.lanes[lane]
      if ((pt === 'ramp' || pt === 'train') && lane !== openLane && rng() < 0.45) {
        out.lanes[lane] = 'train'
      }
    }
  }

  const powerRoll = rng()
  if (powerRoll < 0.07) {
    const pool = ['jetpack', 'magnet', 'sneakers', 'multiplier', 'board']
    out.powerup = pool[Math.floor(rng() * pool.length)]
    out.powerupLane = openLane
  }
  return out
}
