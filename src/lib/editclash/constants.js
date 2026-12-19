export const GRID_SIZE = 16
export const INNER_MIN = 1
export const INNER_MAX = 14
export const TICK_RATE = 30
export const DT = 1 / TICK_RATE
export const MAX_BATTLE_TICKS = 30 * 180

export const DEFENSE_TYPES = new Set(['cannon', 'archer_tower', 'wizard_tower', 'air_rocket'])

export const BUILDING_DEFS = {
  town_hall: {
    id: 'town_hall',
    name: 'Town Hall',
    emoji: '🏰',
    w: 2,
    h: 2,
    hp: 1350,
    category: 'core',
    desc: 'Heart of your village! Protect it to deny the 2nd star.',
  },
  cannon: {
    id: 'cannon',
    name: 'Cannon',
    emoji: '💣',
    w: 1,
    h: 1,
    hp: 360,
    category: 'defense',
    range: 4.6,
    damage: 36,
    splash: 0.95,
    attackTicks: 36,
    targets: 'ground',
    desc: 'Rotating ground cannon with splash shells.',
  },
  archer_tower: {
    id: 'archer_tower',
    name: 'Archer Tower',
    emoji: '🦉',
    w: 1,
    h: 1,
    hp: 420,
    category: 'defense',
    range: 5.6,
    damage: 22,
    splash: 0,
    attackTicks: 20,
    targets: 'both',
    desc: 'Perched owl shoots swift arrows at ground & air.',
  },
  wizard_tower: {
    id: 'wizard_tower',
    name: 'Zap Tower',
    emoji: '🔮',
    w: 1,
    h: 1,
    hp: 400,
    category: 'defense',
    range: 3.9,
    damage: 34,
    splash: 1.25,
    attackTicks: 45,
    targets: 'both',
    desc: 'Spinning crystal zaps groups of ground & air foes.',
  },
  air_rocket: {
    id: 'air_rocket',
    name: 'Air Rockets',
    emoji: '🚀',
    w: 1,
    h: 1,
    hp: 340,
    category: 'defense',
    range: 6.4,
    damage: 30,
    splash: 0.4,
    attackTicks: 15,
    targets: 'air',
    desc: 'Rapid twin rockets that only target flying troops.',
  },
  gold_mine: {
    id: 'gold_mine',
    name: 'Gold Mine',
    emoji: '⛏️',
    w: 1,
    h: 1,
    hp: 280,
    category: 'resource',
    desc: 'Digs shiny gold coins for your village.',
  },
  star_vault: {
    id: 'star_vault',
    name: 'Star Vault',
    emoji: '🌟',
    w: 1,
    h: 1,
    hp: 340,
    category: 'resource',
    desc: 'Stores your hard-earned stars safely.',
  },
  wall: {
    id: 'wall',
    name: 'Wall',
    emoji: '🧱',
    w: 1,
    h: 1,
    hp: 240,
    category: 'wall',
    desc: 'Auto-connecting stone wall segments.',
  },
  spring_pad: {
    id: 'spring_pad',
    name: 'Spring Pad',
    emoji: '🌀',
    w: 1,
    h: 1,
    hp: 100,
    category: 'trap',
    damage: 130,
    radius: 0.65,
    rearmTicks: 150,
    desc: 'Hidden trap that flings ground troops spinning sky-high!',
  },
  confetti_bomb: {
    id: 'confetti_bomb',
    name: 'Confetti Bomb',
    emoji: '🎉',
    w: 1,
    h: 1,
    hp: 100,
    category: 'trap',
    damage: 120,
    radius: 1.75,
    desc: 'Hidden trap that bursts in a damaging confetti blast.',
  },
  tree: {
    id: 'tree',
    name: 'Oak Tree',
    emoji: '🌳',
    w: 1,
    h: 1,
    hp: 1,
    category: 'decor',
    desc: 'Cheerful pixel oak tree decoration.',
  },
  flag: {
    id: 'flag',
    name: 'Banner Flag',
    emoji: '🚩',
    w: 1,
    h: 1,
    hp: 1,
    category: 'decor',
    desc: 'Waving village banner decoration.',
  },
}

export const BUILDING_LIST = Object.values(BUILDING_DEFS)
export const BUILDING_IDS = new Set(BUILDING_LIST.map((b) => b.id))

export const TROOP_DEFS = {
  brawler: {
    id: 'brawler',
    name: 'Brawler Chick',
    emoji: '🐥',
    short: 'Chick',
    hp: 200,
    damage: 34,
    attackTicks: 24,
    range: 0.72,
    speed: 1.85,
    flying: false,
    role: 'nearest',
    radius: 0.26,
    height: 0.95,
    desc: 'Peckish melee chick that bonks the nearest building.',
  },
  archer: {
    id: 'archer',
    name: 'Archer Owl',
    emoji: '🦉',
    short: 'Owl',
    hp: 105,
    damage: 25,
    attackTicks: 30,
    range: 3.5,
    speed: 1.55,
    flying: false,
    role: 'nearest',
    radius: 0.24,
    height: 1.05,
    desc: 'Ranged owl that looses arrows over walls.',
  },
  giant: {
    id: 'giant',
    name: 'Shield Giant',
    emoji: '🛡️',
    short: 'Giant',
    hp: 680,
    damage: 28,
    attackTicks: 33,
    range: 0.85,
    speed: 1.05,
    flying: false,
    role: 'defense',
    radius: 0.36,
    height: 1.55,
    desc: 'Huge HP tank that marches straight for enemy defenses.',
  },
  wallbreaker: {
    id: 'wallbreaker',
    name: 'Wall Breaker Bot',
    emoji: '🤖',
    short: 'Bot',
    hp: 95,
    damage: 260,
    splash: 60,
    splashRadius: 1.25,
    attackTicks: 1,
    range: 0.65,
    speed: 2.15,
    flying: false,
    role: 'wall',
    radius: 0.24,
    height: 0.85,
    desc: 'Zooms to the nearest wall and explodes in a shower of sparks.',
  },
  dragon: {
    id: 'dragon',
    name: 'Sky Dragon',
    emoji: '🐉',
    short: 'Dragon',
    hp: 460,
    damage: 44,
    splash: 22,
    splashRadius: 0.85,
    attackTicks: 33,
    range: 1.85,
    speed: 1.45,
    flying: true,
    role: 'nonwall',
    radius: 0.42,
    height: 1.75,
    desc: 'Flies over walls & cannons, breathing fiery sparks.',
  },
  healer: {
    id: 'healer',
    name: 'Healer Fairy',
    emoji: '🧚',
    short: 'Fairy',
    hp: 160,
    heal: 30,
    attackTicks: 24,
    range: 3.6,
    speed: 1.65,
    flying: true,
    role: 'healer',
    radius: 0.26,
    height: 1.55,
    desc: 'Flies to the most hurt ground buddy and heals them.',
  },
}

export const TROOP_LIST = Object.values(TROOP_DEFS)
export const TROOP_IDS = new Set(TROOP_LIST.map((t) => t.id))

export const SPELL_DEFS = {
  zap: {
    id: 'zap',
    name: 'Lightning Zap',
    emoji: '⚡',
    damage: 150,
    radius: 1.65,
    durationTicks: 18,
    desc: 'Call down crackling lightning bolts anywhere on the island.',
  },
  heal: {
    id: 'heal',
    name: 'Heal Ring',
    emoji: '💚',
    healPerSec: 26,
    radius: 2.25,
    durationTicks: 180,
    desc: 'Glowing green ring that mends allies standing inside.',
  },
}

export const SPELL_LIST = Object.values(SPELL_DEFS)
export const SPELL_IDS = new Set(SPELL_LIST.map((s) => s.id))

export const DEFAULT_ARMY = Object.freeze({
  brawler: 8,
  archer: 6,
  giant: 3,
  wallbreaker: 3,
  dragon: 2,
  healer: 2,
  zap: 3,
  heal: 2,
})

export const THEMES = [
  {
    id: 'sunny',
    name: 'Sunny Kingdom',
    emoji: '🏰',
    sky: 0x7dd3fc,
    fog: 0xbae6fd,
    lawn: 0x4ade80,
    lawnAlt: 0x43d977,
    border: 0xfef08a,
    borderGrass: 0x86efac,
    dirt: 0xd6a667,
    cliff: 0xb78343,
    stone: 0x94a3b8,
    wall: 0xcbd5e1,
    roof: 0xe53935,
    accent: 0x42a5f5,
    water: 0x38bdf8,
    hemiSky: 0xe0f2fe,
    hemiGround: 0xb8c4d4,
    sun: 0xfffbeb,
    fill: 0xbae6fd,
  },
  {
    id: 'candy',
    name: 'Candy Castle',
    emoji: '🍭',
    sky: 0xfbcfe8,
    fog: 0xfdf2f8,
    lawn: 0xf9a8d4,
    lawnAlt: 0xf472b6,
    border: 0xffffff,
    borderGrass: 0xfbcfe8,
    dirt: 0xfef3c7,
    cliff: 0xf9a8d4,
    stone: 0xf8fafc,
    wall: 0xffffff,
    roof: 0xe91e63,
    accent: 0x00bcd4,
    water: 0x67e8f9,
    hemiSky: 0xfff1f7,
    hemiGround: 0xfbcfe8,
    sun: 0xfffbeb,
    fill: 0xe0f2fe,
  },
  {
    id: 'dino',
    name: 'Dino Fort',
    emoji: '🦖',
    sky: 0x7dd3fc,
    fog: 0xbbf7d0,
    lawn: 0x43b548,
    lawnAlt: 0x22c55e,
    border: 0xfacc15,
    borderGrass: 0x86efac,
    dirt: 0xa16207,
    cliff: 0x854d0e,
    stone: 0x78716c,
    wall: 0xa8a29e,
    roof: 0xff9800,
    accent: 0x66bb6a,
    water: 0x14b8a6,
    hemiSky: 0xe0f2fe,
    hemiGround: 0x86efac,
    sun: 0xfffbeb,
    fill: 0xbae6fd,
  },
  {
    id: 'space',
    name: 'Space Base',
    emoji: '🚀',
    sky: 0x14193b,
    fog: 0x1e1b4b,
    lawn: 0x6366f1,
    lawnAlt: 0x818cf8,
    border: 0x22d3ee,
    borderGrass: 0x4f46e5,
    dirt: 0x475569,
    cliff: 0x312e81,
    stone: 0xcbd5e1,
    wall: 0xe2e8f0,
    roof: 0x9c27b0,
    accent: 0x22d3ee,
    water: 0x38bdf8,
    hemiSky: 0xc4b5fd,
    hemiGround: 0x312e81,
    sun: 0xe0e7ff,
    fill: 0x67e8f9,
  },
]

export const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t]))
export const THEME_IDS = new Set(THEMES.map((t) => t.id))

export function clampTheme(id) {
  return THEME_IDS.has(id) ? id : 'sunny'
}

export const CASTLE_COLORS = [1, 2, 3, 4, 7, 9, 10, 11, 14]
export const TROOP_COLORS = [1, 2, 3, 4, 6, 9, 10, 11, 13]

export function isDeploymentCell(gx, gz) {
  return (
    Number.isInteger(gx) &&
    Number.isInteger(gz) &&
    gx >= 0 &&
    gz >= 0 &&
    gx < GRID_SIZE &&
    gz < GRID_SIZE &&
    (gx === 0 || gz === 0 || gx === GRID_SIZE - 1 || gz === GRID_SIZE - 1)
  )
}

export function isBuildableCell(gx, gz) {
  return Number.isInteger(gx) && Number.isInteger(gz) && gx >= INNER_MIN && gz >= INNER_MIN && gx <= INNER_MAX && gz <= INNER_MAX
}

export function cellToWorld(gx, gz) {
  return { x: gx - (GRID_SIZE - 1) / 2, z: gz - (GRID_SIZE - 1) / 2 }
}

export function worldToCell(x, z) {
  return {
    gx: Math.round(x + (GRID_SIZE - 1) / 2),
    gz: Math.round(z + (GRID_SIZE - 1) / 2),
  }
}
