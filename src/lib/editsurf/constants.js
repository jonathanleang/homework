/**
 * EditSurf 3D — Shared constants, 3-lane geometry, obstacle/power-up catalogs & 4 themes.
 * Pure JS (no DOM / Three.js imports) for Node verification and browser runtime.
 */

export const LANE_X = [-2.4, 0, 2.4]
export const LANE_WIDTH = 2.4
export const SEGMENT_LENGTH = 12
export const MIN_COURSE_SEGMENTS = 4
export const MAX_COURSE_SEGMENTS = 16
export const DEFAULT_COURSE_SEGMENTS = 12

// Shapes accepted by the live EditSurf backend (internal 'wedge' maps to wire 'ramp').
export const SURF_SHAPES = [
  { id: 'box', label: 'Block' },
  { id: 'slab', label: 'Slab' },
  { id: 'wedge', label: 'Ramp' },
  { id: 'cylinder', label: 'Pillar' },
  { id: 'cone', label: 'Cone' },
  { id: 'sphere', label: 'Dome' },
]
export const SURF_SHAPE_IDS = new Set(SURF_SHAPES.map((s) => s.id))
export const MAX_RUNNER_BLOCKS = 48
export const MAX_BOARD_BLOCKS = 32

export const TRAIN_HEIGHT = 2.4
export const TRAIN_WIDTH = 2.05
export const TRAIN_LENGTH = 9.6
export const RAMP_LENGTH = 3.6
export const MOVING_TRAIN_SPEED = 7.5

export const LOW_BARRIER_HEIGHT = 0.85
export const HIGH_BARRIER_BOTTOM = 1.05
export const HIGH_BARRIER_TOP = 2.35

export const PLAYER_HALF_WIDTH = 0.44
export const PLAYER_STAND_HEIGHT = 1.65
export const PLAYER_ROLL_HEIGHT = 0.78

export const BASE_SPEED = 11.5
export const MAX_SPEED = 22
export const SPEED_RAMP_PER_SEC = 0.085
export const GRAVITY = 30
export const JUMP_VELOCITY = 10.6
export const SNEAKER_JUMP_VELOCITY = 14.6
export const COYOTE_TIME = 0.12
export const JUMP_BUFFER_TIME = 0.14
export const ROLL_DURATION = 0.58
export const FAST_DROP_VELOCITY = -19

export const JETPACK_HEIGHT = 6.4
export const JETPACK_DURATION = 7.5
export const MAGNET_DURATION = 9
export const SNEAKERS_DURATION = 9
export const MULTIPLIER_DURATION = 12
export const HOVERBOARD_DURATION = 12
export const MAGNET_RADIUS = 4.6

export const SEGMENT_TYPES = [
  { id: 'empty', label: 'Empty', short: 'Empty', emoji: '⬜', color: '#e2e8f0' },
  { id: 'coins', label: 'Coins', short: 'Coins', emoji: '🪙', color: '#fde047' },
  { id: 'low_barrier', label: 'Low Barrier', short: 'Low', emoji: '🚧', color: '#fb923c' },
  { id: 'high_barrier', label: 'High Barrier', short: 'High', emoji: '🚪', color: '#f472b6' },
  { id: 'train', label: 'Train', short: 'Train', emoji: '🚆', color: '#64748b' },
  { id: 'ramp', label: 'Ramp Train', short: 'Ramp', emoji: '🛝', color: '#38bdf8' },
  { id: 'moving_train', label: 'Moving Train', short: 'Oncoming', emoji: '🚄', color: '#ef4444' },
]

export const SEGMENT_TYPE_IDS = new Set(SEGMENT_TYPES.map((s) => s.id))
export const SEGMENT_BY_ID = Object.fromEntries(SEGMENT_TYPES.map((s) => [s.id, s]))

// Full-height solid blockers cannot be jumped or rolled through from ground level.
export const FULL_HEIGHT_BLOCKERS = new Set(['train', 'moving_train'])

export const POWERUP_TYPES = [
  { id: 'none', label: 'None', emoji: '—' },
  { id: 'jetpack', label: 'Jetpack', emoji: '🚀', color: '#f97316' },
  { id: 'magnet', label: 'Coin Magnet', emoji: '🧲', color: '#ec4899' },
  { id: 'sneakers', label: 'Super Sneakers', emoji: '👟', color: '#22c55e' },
  { id: 'multiplier', label: '2x Multiplier', emoji: '✖️2', color: '#8b5cf6' },
  { id: 'board', label: 'Hoverboard', emoji: '🛹', color: '#06b6d4' },
]

export const POWERUP_IDS = new Set(POWERUP_TYPES.map((p) => p.id))
export const POWERUP_BY_ID = Object.fromEntries(POWERUP_TYPES.map((p) => [p.id, p]))

export const THEME_LIST = [
  {
    id: 'city',
    name: 'Subway City',
    emoji: '🏙️',
    sky: 0x7dd3fc,
    fog: 0xbae6fd,
    ground: 0x4ade80,
    trackBed: 0x7b8794,
    rail: 0xeef2f6,
    sleeper: 0x8b5a2b,
    sidewalk: 0xe5e7eb,
    trainPrimary: 2,
    trainAccent: 4,
    trainTexture: '',
    scenery: 'city',
    coinHex: '#ffd52e',
    description: 'Zoom past blocky skyscrapers & subway cars!',
  },
  {
    id: 'candy',
    name: 'Candy Express',
    emoji: '🍬',
    sky: 0xfbcfe8,
    fog: 0xfce7f3,
    ground: 0xfbcfe8,
    trackBed: 0xf9a8d4,
    rail: 0xffffff,
    sleeper: 0xe8b88a,
    sidewalk: 0xfff1f7,
    trainPrimary: 11,
    trainAccent: 14,
    trainTexture: '',
    scenery: 'candy',
    coinHex: '#ffd52e',
    description: 'Sweet gumdrops, lollipops & frosting trains!',
  },
  {
    id: 'dino',
    name: 'Dino Jungle',
    emoji: '🦖',
    sky: 0x7dd3fc,
    fog: 0xbae6fd,
    ground: 0x43b548,
    trackBed: 0xa16207,
    rail: 0xf8fafc,
    sleeper: 0x7c4a1e,
    sidewalk: 0x86efac,
    trainPrimary: 3,
    trainAccent: 9,
    trainTexture: '',
    scenery: 'dino',
    coinHex: '#ffd52e',
    description: 'Dash through ferns, volcanoes & dino footprints!',
  },
  {
    id: 'space',
    name: 'Space Station',
    emoji: '🚀',
    sky: 0x1e1b4b,
    fog: 0x312e81,
    ground: 0x14193b,
    trackBed: 0x1e2550,
    rail: 0x22d3ee,
    sleeper: 0x4f46e5,
    sidewalk: 0x1a2048,
    trainPrimary: 14,
    trainAccent: 10,
    trainTexture: '',
    scenery: 'space',
    coinHex: '#ffd52e',
    description: 'Surf cosmic rails under nebulas & alien planets!',
  },
]

export const THEME_IDS = new Set(THEME_LIST.map((t) => t.id))
export const THEME_BY_ID = Object.fromEntries(THEME_LIST.map((t) => [t.id, t]))

export function clampLane(lane) {
  const n = Math.round(Number(lane))
  if (!Number.isFinite(n)) return 1
  return Math.max(0, Math.min(2, n))
}

export function clampTheme(theme) {
  return THEME_IDS.has(theme) ? theme : 'city'
}
