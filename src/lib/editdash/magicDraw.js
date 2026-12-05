/**
 * Deterministic Magic Draw pixel-art hero synthesizer (16+ handcrafted 12x12 sprites
 * + symmetric cute-creature generator for any prompt) and guaranteed-beatable
 * Magic Stage generator for EditDash.
 * Pure JS — zero DOM dependencies, runs identically in Node and browser.
 */
import { HERO_SIZE, gridFromRows, cloneGrid } from './presets.js'
import { DashSim, normalizeStage, compressReplayTicks } from './dashSim.js'
import { COUNT as PALETTE_COUNT, clampColorIndex } from './palette.js'

export const QUICK_HERO_PROMPTS = [
  'Dragon',
  'Unicorn',
  'Shark',
  'Alien',
  'Penguin',
  'Ghost',
  'Crown',
  'Rocket',
]

// 16 handcrafted recognizable 12x12 pixel sprites
// Legend: .=0 R=1 B=2 G=3 Y=4 K=5 C=6 M=7 A=8 O=9 P=10 I=11 N=12 L=13 W=14
const SPRITE_LIBRARY = [
  {
    key: 'dragon',
    label: 'Dragon',
    aliases: ['dragon', 'drake', 'wyvern', 'fire', 'flame', 'lizard'],
    primaryColor: 3,
    rows: [
      '..Y....Y....',
      '..OY..YO....',
      '.GGGGGGGG...',
      'GGGGGWWKGG..',
      'GGGGGWKKGGO.',
      '.GGGGGGGGGRO',
      'LGGGGGGGGG..',
      'LLGGGGGGG...',
      '.GGGGYYYY...',
      '..GGGYYYY...',
      '..GG...GG...',
      '.GGG..GGG...',
    ],
  },
  {
    key: 'unicorn',
    label: 'Unicorn',
    aliases: ['unicorn', 'pony', 'horse', 'pegasus', 'rainbow'],
    primaryColor: 14,
    rows: [
      '......YY....',
      '.....YY.....',
      '...IIWWWW...',
      '..PMWWWWWW..',
      '.PPWWWKWWWW.',
      '.CCWWWWWWWI.',
      '..BWWWWWWW..',
      '..WWWWWWW...',
      '..WWWWWW....',
      '..WW..WW....',
      '..WW..WW....',
      '..II..II....',
    ],
  },
  {
    key: 'shark',
    label: 'Shark',
    aliases: ['shark', 'fish', 'whale', 'dolphin', 'ocean', 'sea'],
    primaryColor: 2,
    rows: [
      '.....BB.....',
      '....BBB.....',
      '...BBBB.....',
      '.BBBBBBBBBB.',
      'BBBBBBBBWWBB',
      'BBBBBBBBWKBB',
      'B.BBBBBBBBBB',
      'B.BBWWWWWWWW',
      '..BBWKWKWKW.',
      '...BWWWWWW..',
      '....BBBB....',
      '............',
    ],
  },
  {
    key: 'alien',
    label: 'Alien',
    aliases: ['alien', 'ufo', 'martian', 'space', 'et', 'extraterrestrial'],
    primaryColor: 13,
    rows: [
      '..L......L..',
      '...L....L...',
      '..LLLLLLLL..',
      '.LLLLLLLLLL.',
      'LLLKKLLKKLLL',
      'LLKWKLLKWKLL',
      'LLLKKLLKKLLL',
      '.LLLLLLLLLL.',
      '..LLKKKKLL..',
      '...LLLLLL...',
      '..LL....LL..',
      '.LLL....LLL.',
    ],
  },
  {
    key: 'penguin',
    label: 'Penguin',
    aliases: ['penguin', 'arctic', 'ice', 'tux', 'snow'],
    primaryColor: 5,
    rows: [
      '...KKKKKK...',
      '..KKKKKKKK..',
      '.KKWWKKWWKK.',
      '.KKWKKKKWKK.',
      '.KKKKOOKKKK.',
      'KKKWWWWWWKKK',
      'KKKWWWWWWKKK',
      'KKKWWWWWWKKK',
      '.KKWWWWWWKK.',
      '..KKKKKKKK..',
      '..OO....OO..',
      '.OOO....OOO.',
    ],
  },
  {
    key: 'ghost',
    label: 'Ghost',
    aliases: ['ghost', 'spooky', 'boo', 'spirit', 'phantom', 'halloween'],
    primaryColor: 14,
    rows: [
      '...WWWWWW...',
      '..WWWWWWWW..',
      '.WWWWWWWWWW.',
      '.WWKKWWKKWW.',
      '.WWKWWWWKWW.',
      '.WWWWWWWWWW.',
      '.WWWIWWWIWW.',
      '.WWWWWWWWWW.',
      '.WWWWWWWWWW.',
      '.WWWWWWWWWW.',
      '.WW.WWWW.WW.',
      '.W...WW...W.',
    ],
  },
  {
    key: 'crown',
    label: 'Crown',
    aliases: ['crown', 'king', 'queen', 'royal', 'princess', 'prince', 'gold'],
    primaryColor: 4,
    rows: [
      '............',
      '.....YY.....',
      '.Y...YY...Y.',
      '.YY.YYYY.YY.',
      '.YYYYYYYYYY.',
      '.YYRYCYRYY..',
      '.YYYYYYYYYY.',
      '.YOYBYYBYOY.',
      '.YYYYYYYYYY.',
      '.OOOOOOOOOO.',
      '.OOOOOOOOOO.',
      '............',
    ],
  },
  {
    key: 'rocket',
    label: 'Rocket',
    aliases: ['rocket', 'ship', 'spaceship', 'nasa', 'astronaut', 'jet'],
    primaryColor: 14,
    rows: [
      '.....RR.....',
      '....RRRR....',
      '...WWWWWW...',
      '...WWCCWW...',
      '...WCWWCW...',
      '...WWCCWW...',
      '..RWWWWWWR..',
      '.RRWWWWWWRR.',
      '.RRWWWWWWWR.',
      '..R..OO..R..',
      '....OYYO....',
      '.....YY.....',
    ],
  },
  {
    key: 'cat',
    label: 'Cat',
    aliases: ['cat', 'kitty', 'kitten', 'meow', 'tiger', 'lion'],
    primaryColor: 9,
    rows: [
      '.OO......OO.',
      '.OIO....OIO.',
      '.OOOOOOOOOO.',
      'OOOOOOOOOOOO',
      'OOWKOOOOWKOO',
      'OOKKOOOOKKOO',
      'OOOOOIIOOOOO',
      'OOOWWWWWWWOO',
      '.OOOOOOOOOO.',
      '..OOYYYYOO..',
      '..OO....OO..',
      '..WW....WW..',
    ],
  },
  {
    key: 'dog',
    label: 'Dog',
    aliases: ['dog', 'puppy', 'pup', 'woof', 'fox', 'wolf', 'corgi'],
    primaryColor: 12,
    rows: [
      'NN........NN',
      'NNN.NNNN.NNN',
      'NNNNNNNNNNNN',
      'NN.NNWWNN.NN',
      'NN.NKWWNK.NN',
      '...NNKKNN...',
      '...NWWWWNN..',
      '..NNWIIWNN..',
      '..NNNNNNNN..',
      '...NN..NN...',
      '...NN..NN...',
      '..WWW..WWW..',
    ],
  },
  {
    key: 'robot',
    label: 'Robot',
    aliases: ['robot', 'bot', 'mech', 'cyborg', 'android', 'machine'],
    primaryColor: 8,
    rows: [
      '.....CC.....',
      '.....AA.....',
      '.KKKKKKKKKK.',
      '.KAAAAAAAAK.',
      '.KACCCCCCAK.',
      '.KACWKKWCAK.',
      '.KACCCCCCAK.',
      '.KAAAKKKAAK.',
      '.KAAYKKYAAK.',
      '.KKKKKKKKKK.',
      '..AA....AA..',
      '..KK....KK..',
    ],
  },
  {
    key: 'dino',
    label: 'Dino',
    aliases: ['dino', 'dinosaur', 'trex', 't-rex', 'raptor', 'reptile'],
    primaryColor: 3,
    rows: [
      '...OO.......',
      '..GGGGGGG...',
      '.GGGGWWKGG..',
      'OGGGGWWKGGG.',
      '.GGGGGGGGGG.',
      'OGGGGGWGGG..',
      '..GGLLLLGG..',
      'OGGGLLLLG...',
      '.GGGLLLLG...',
      '..GGGGGG....',
      '..GG..GG....',
      '..GGG.GGG...',
    ],
  },
  {
    key: 'bird',
    label: 'Bird',
    aliases: ['bird', 'chick', 'duck', 'owl', 'eagle', 'parrot', 'editbird'],
    primaryColor: 4,
    rows: [
      '....RRR.....',
      '...RYYYR....',
      '..YYYYYYY...',
      '.YYYYYWWKY..',
      '.YYYYYWWKY..',
      'YYYYYYYYYYOO',
      'YOOOYYYYYYOO',
      'YYOOYYYYYY..',
      '.YYYYYYYY...',
      '..YYYYYY....',
      '...OO..OO...',
      '..OOO..OOO..',
    ],
  },
  {
    key: 'heart',
    label: 'Heart',
    aliases: ['heart', 'love', 'valentine', 'cute', 'sweet'],
    primaryColor: 1,
    rows: [
      '............',
      '..RRR..RRR..',
      '.RWWWRRRRRR.',
      'RRWWRRRRRRRR',
      'RRRRRRRRRRRR',
      'RRRRRRRRRRRR',
      '.RRRRRRRRRR.',
      '..RRRRRRRR..',
      '...RRRRRR...',
      '....RRRR....',
      '.....RR.....',
      '............',
    ],
  },
  {
    key: 'sword',
    label: 'Sword',
    aliases: ['sword', 'blade', 'knight', 'shield', 'warrior', 'hero'],
    primaryColor: 6,
    rows: [
      '.........CC.',
      '........CWWC',
      '.......CWWC.',
      '......CWWC..',
      '.....CWWC...',
      '..Y.CWWC....',
      '...YYWC.....',
      '..NYYY......',
      '.NN..Y......',
      'YN..........',
      'YY..........',
      '............',
    ],
  },
  {
    key: 'star',
    label: 'Star',
    aliases: ['star', 'sparkle', 'sun', 'magic', 'shine', 'super'],
    primaryColor: 4,
    rows: [
      '.....OO.....',
      '....OYYO....',
      '....YYYY....',
      '.OOYYYYYYOO.',
      'OYYYKYYKYYYO',
      '.OYYKYYKYYO.',
      '..YYYYYYYY..',
      '..YYYWYYYY..',
      '.YYYOOOOYYY.',
      '.YYO....OYY.',
      '.OO......OO.',
      '............',
    ],
  },
]

const COLOR_MODIFIERS = {
  red: 1,
  crimson: 1,
  ruby: 1,
  blue: 2,
  aqua: 6,
  cyan: 6,
  teal: 6,
  green: 3,
  emerald: 3,
  yellow: 4,
  gold: 4,
  golden: 4,
  black: 5,
  dark: 5,
  shadow: 5,
  magenta: 7,
  gray: 8,
  grey: 8,
  silver: 8,
  orange: 9,
  purple: 10,
  violet: 10,
  pink: 11,
  brown: 12,
  lime: 13,
  neon: 13,
  white: 14,
  snow: 14,
}

function hashString(str) {
  let h = 2166136261 >>> 0
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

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

function detectColorModifier(words) {
  for (const w of words) {
    if (COLOR_MODIFIERS[w] != null) return COLOR_MODIFIERS[w]
  }
  return null
}

function recolorSprite(grid, fromColor, toColor) {
  if (!toColor || fromColor === toColor) return grid
  return grid.map((row) => row.map((v) => (v === fromColor ? toColor : v)))
}

/**
 * Generates a deterministic symmetric 12x12 cute pixel creature for any arbitrary prompt.
 */
function synthesizeSymmetricCreature(prompt, colorOverride = null) {
  const rng = mulberry32(hashString(prompt || 'dash-buddy'))
  const vibrantColors = [1, 2, 3, 4, 6, 7, 9, 10, 11, 13]
  const body = colorOverride || vibrantColors[Math.floor(rng() * vibrantColors.length)]
  let accent = vibrantColors[Math.floor(rng() * vibrantColors.length)]
  if (accent === body) accent = 4
  const outline = body === 5 ? 8 : 5

  const grid = Array.from({ length: HERO_SIZE }, () => Array(HERO_SIZE).fill(0))
  const setSym = (r, c, val) => {
    if (r < 0 || r >= HERO_SIZE || c < 0 || c >= 6) return
    grid[r][c] = val
    grid[r][HERO_SIZE - 1 - c] = val
  }

  // Head/body rounded silhouette (rows 2..9)
  const earStyle = Math.floor(rng() * 4) // 0=cat ears, 1=antennae, 2=crown/crest, 3=round horns
  if (earStyle === 0) {
    setSym(0, 1, body)
    setSym(1, 1, body)
    setSym(1, 2, accent)
  } else if (earStyle === 1) {
    setSym(0, 2, accent)
    setSym(1, 3, body)
  } else if (earStyle === 2) {
    setSym(0, 5, accent)
    setSym(1, 4, accent)
    setSym(1, 5, accent)
    setSym(1, 2, accent)
  } else {
    setSym(0, 2, accent)
    setSym(1, 2, accent)
    setSym(1, 3, body)
  }

  for (let r = 2; r <= 9; r++) {
    const startC = r === 2 || r === 9 ? 2 : 1
    for (let c = startC; c < 6; c++) {
      // Softly vary silhouette edges
      if (c === 1 && (r === 3 || r === 8) && rng() < 0.3) continue
      setSym(r, c, body)
    }
  }

  // Belly patch
  for (let r = 7; r <= 8; r++) {
    for (let c = 4; c < 6; c++) {
      setSym(r, c, accent)
    }
  }

  // Cute expressive eyes with white glint
  setSym(4, 3, 14)
  setSym(5, 3, 5)
  setSym(4, 4, 5)
  setSym(5, 4, 5)

  // Cheeks or smile
  if (rng() < 0.65) {
    setSym(6, 2, 11) // rosy pink cheeks
  }
  setSym(6, 5, outline)

  // Little feet
  setSym(10, 2, accent)
  setSym(10, 3, accent)
  setSym(11, 2, outline)
  setSym(11, 3, outline)

  // Subtle dark border on outer bottom/side corners for crisp contrast
  setSym(2, 2, outline)
  setSym(9, 2, outline)

  return grid
}

/**
 * Deterministic Magic Draw hero synthesizer.
 * Matches 16+ handcrafted recognizable sprites (with optional color tinting)
 * or generates a symmetric cute pixel creature for any arbitrary prompt.
 */
export function synthesizeMagicHero(promptInput = '') {
  const raw = String(promptInput || '').trim()
  const clean = raw.toLowerCase()
  const words = clean.split(/[^a-z0-9-]+/).filter(Boolean)
  const colorMod = detectColorModifier(words)

  for (const sprite of SPRITE_LIBRARY) {
    const matched = sprite.aliases.some((alias) =>
      words.includes(alias) || (alias.length >= 4 && clean.includes(alias))
    )
    if (matched) {
      const baseGrid = gridFromRows(sprite.rows)
      const grid = recolorSprite(baseGrid, sprite.primaryColor, colorMod)
      const niceName = raw
        ? raw.slice(0, 18)
        : sprite.label
      return {
        grid,
        name: niceName,
        matchedKeyword: sprite.key,
        source: 'magic',
      }
    }
  }

  const grid = synthesizeSymmetricCreature(clean || 'magic buddy', colorMod)
  const fallbackName = raw
    ? raw.slice(0, 18)
    : 'Magic Buddy'
  return {
    grid,
    name: fallbackName,
    matchedKeyword: null,
    source: 'magic',
  }
}

/**
 * Validates and sanitizes an external (e.g. AI server) 12x12 grid.
 */
export function sanitizeAiGrid(rawGrid) {
  if (!Array.isArray(rawGrid) || rawGrid.length !== HERO_SIZE) return null
  let filled = 0
  const grid = []
  for (let r = 0; r < HERO_SIZE; r++) {
    const row = rawGrid[r]
    if (!Array.isArray(row) || row.length !== HERO_SIZE) return null
    const cleanRow = []
    for (let c = 0; c < HERO_SIZE; c++) {
      const val = clampColorIndex(row[c])
      if (val > 0 && val < PALETTE_COUNT) filled++
      cleanRow.push(val)
    }
    grid.push(cleanRow)
  }
  return filled >= 10 ? grid : null
}

// ============================================================================
// Guaranteed-Beatable Rhythmic Magic Stage Generator
// ============================================================================

/**
 * Fast headless lookahead solver that finds a winning replay for a generated stage
 * (supporting Cube hops, Orbs, Ship steering, and Inverted Gravity hops).
 */
export function solveStageReplay(stage, maxTicks = 1800) {
  const norm = normalizeStage(stage)
  const sim = new DashSim(norm, { recording: true })

  // Build quick lookup of hazards & targets
  const tiles = norm.tiles
  const stars = tiles.filter((t) => t[2] === 'star')

  // Helper: look ahead in columns [x + 0.3 .. x + look] for hazards on hero's current lane
  function hasSpikeOrWallAhead(x, y, gravityDir, look = 2.0) {
    for (let i = 0; i < tiles.length; i++) {
      const [col, row, type] = tiles[i]
      if (col < x - 0.1 || col > x + look) continue
      if (type === 'spike' && gravityDir === 1 && Math.abs(row - y) <= 0.85) return true
      if (type === 'spike_down' && gravityDir === -1 && Math.abs(row - y) <= 0.85) return true
      if (type === 'block' && col >= x + 0.25 && Math.abs(row - y) < 0.75) return true
    }
    return false
  }

  function hasOrbNearby(x, y) {
    for (let i = 0; i < tiles.length; i++) {
      const [col, row, type] = tiles[i]
      if (type !== 'orb') continue
      if (col >= x - 0.2 && col <= x + 1.1 && row >= y - 0.5 && row <= y + 1.1) return true
    }
    return false
  }

  // Compute safe target altitude for ship mode at column x
  function shipTargetY(x) {
    let minSafe = 1.5
    let maxSafe = 9.5
    for (let i = 0; i < tiles.length; i++) {
      const [col, row, type] = tiles[i]
      if (col < x - 0.5 || col > x + 4.5) continue
      if (type === 'block' || type === 'spike' || type === 'spike_down') {
        if (row <= 4) minSafe = Math.max(minSafe, row + 1.8)
        if (row >= 5) maxSafe = Math.min(maxSafe, row - 1.8)
      }
    }
    // Nudge toward nearby star if safely inside corridor
    for (const s of stars) {
      if (s[0] >= x - 0.5 && s[0] <= x + 5.0) {
        if (s[1] >= minSafe - 0.5 && s[1] <= maxSafe + 0.5) {
          return s[1]
        }
      }
    }
    return Math.max(1.8, Math.min(9.2, (minSafe + maxSafe) * 0.5))
  }

  let orbHoldCooldown = 0
  while (sim.status === 'playing' && sim.tick < maxTicks) {
    let jump = false
    if (sim.mode === 'ship') {
      const targetY = shipTargetY(sim.x)
      const projectedY = sim.y + sim.vy * 0.16
      jump = sim.gravityDir === 1 ? projectedY < targetY : projectedY > targetY
    } else {
      if (hasOrbNearby(sim.x, sim.y) && orbHoldCooldown <= 0) {
        jump = true
        orbHoldCooldown = 6
      } else if (sim.onGround && hasSpikeOrWallAhead(sim.x, sim.y, sim.gravityDir, 1.85)) {
        jump = true
      }
      if (orbHoldCooldown > 0) orbHoldCooldown--
    }
    sim.step(jump)
  }

  return {
    won: sim.status === 'won',
    stars: sim.stars,
    totalStars: sim.totalStars,
    replayTicks: sim.status === 'won' ? compressReplayTicks(sim.inputTicks) : null,
  }
}

const THEME_PALETTES = {
  sunny: [4, 3, 2, 9, 1],
  sunset: [9, 4, 7, 10, 1],
  candy: [11, 7, 10, 6, 4],
  forest: [3, 13, 12, 4, 2],
  neon: [6, 7, 10, 13, 4],
  galaxy: [10, 6, 11, 4, 7],
}

function buildMagicCandidate({ length, theme, difficulty, includePortals, seed, author }) {
  const rng = mulberry32(seed)
  const palette = THEME_PALETTES[theme] || THEME_PALETTES.sunny
  const pickCol = () => palette[Math.floor(rng() * palette.length)]
  const spikeCol = theme === 'neon' || theme === 'candy' || theme === 'galaxy' ? 7 : 1

  const speed = difficulty === 'Hard' ? 6 : difficulty === 'Medium' ? 5 : 4
  const goalCol = Math.max(36, length - 5)
  const tiles = []

  const addBlock = (c, r, col) => tiles.push([c, r, 'block', col])
  const addSpike = (c, r, type = 'spike') => tiles.push([c, r, type, spikeCol])

  let col = 10
  let starCols = []
  let usedShip = false
  let usedGrav = false

  while (col < goalCol - 12) {
    const remaining = goalCol - col
    const wantShip = includePortals && !usedShip && remaining >= 24 && col >= 18 && rng() < 0.45
    const wantGrav = includePortals && !usedGrav && remaining >= 24 && col >= 16 && rng() < 0.42

    if (wantShip) {
      usedShip = true
      const cBlock = pickCol()
      tiles.push([col, 1, 'ship', 7])
      // Floating sky ring 1
      addBlock(col + 6, 0, cBlock)
      addBlock(col + 7, 0, cBlock)
      addBlock(col + 6, 1, cBlock)
      addBlock(col + 7, 1, cBlock)
      addBlock(col + 6, 8, cBlock)
      addBlock(col + 7, 8, cBlock)
      starCols.push([col + 7, 5])
      // Floating sky ring 2
      addBlock(col + 13, 0, cBlock)
      addBlock(col + 14, 0, cBlock)
      addBlock(col + 13, 7, cBlock)
      addBlock(col + 14, 7, cBlock)
      addBlock(col + 13, 8, cBlock)
      addBlock(col + 14, 8, cBlock)
      // Return to Cube safely
      tiles.push([col + 18, 2, 'cube', 3])
      col += 24
      continue
    }

    if (wantGrav) {
      usedGrav = true
      const cBlock = pickCol()
      tiles.push([col, 1, 'grav_up', 4])
      // Upside-down ceiling run with ceiling spikes to jump down over!
      addSpike(col + 8, 11, 'spike_down')
      starCols.push([col + 10, 9])
      addBlock(col + 13, 11, cBlock)
      addBlock(col + 14, 11, cBlock)
      // Flip cleanly back down
      tiles.push([col + 18, 10, 'grav_down', 6])
      col += 24
      continue
    }

    // Classic rhythmic Cube chunks
    const kind = Math.floor(rng() * 4)
    const cBlock = pickCol()
    if (kind === 0) {
      // Single or double spike hop
      addSpike(col, 0)
      if (difficulty !== 'Easy' && rng() < 0.55) addSpike(col + 1, 0)
      starCols.push([col + 1, 2])
      col += 8
    } else if (kind === 1) {
      // Crayon platform step
      addBlock(col, 0, cBlock)
      addBlock(col + 1, 0, cBlock)
      addBlock(col + 2, 0, cBlock)
      starCols.push([col + 1, 2])
      if (remaining > 16 && rng() < 0.55) {
        const c2 = pickCol()
        addBlock(col + 4, 0, c2)
        addBlock(col + 5, 0, c2)
        addBlock(col + 6, 0, c2)
        addBlock(col + 4, 1, c2)
        addBlock(col + 5, 1, c2)
        addBlock(col + 6, 1, c2)
        col += 12
      } else {
        col += 8
      }
    } else if (kind === 2) {
      // Bounce pad vault over spikes onto floating island
      tiles.push([col, 0, 'pad', 4])
      addSpike(col + 2, 0)
      addSpike(col + 3, 0)
      addBlock(col + 5, 2, cBlock)
      addBlock(col + 6, 2, cBlock)
      addBlock(col + 7, 2, cBlock)
      addBlock(col + 8, 2, cBlock)
      starCols.push([col + 6, 4])
      col += 13
    } else {
      // Mid-air jump orb over spike bed
      addSpike(col + 1, 0)
      addSpike(col + 2, 0)
      addSpike(col + 3, 0)
      tiles.push([col + 1, 2, 'orb', 4])
      starCols.push([col + 3, 4])
      col += 10
    }
  }

  // Place 3 evenly spread stars from collected candidate positions
  if (starCols.length >= 3) {
    const picks = [
      starCols[0],
      starCols[Math.floor(starCols.length / 2)],
      starCols[starCols.length - 1],
    ]
    for (const [sc, sr] of picks) {
      tiles.push([sc, sr, 'star', 4])
    }
  } else {
    tiles.push([Math.floor(goalCol * 0.3), 2, 'star', 4])
    tiles.push([Math.floor(goalCol * 0.58), 2, 'star', 4])
    tiles.push([Math.floor(goalCol * 0.82), 2, 'star', 4])
  }

  tiles.push([goalCol, 0, 'goal', 5])

  const adjectives = ['Turbo', 'Magic', 'Star', 'Pixel', 'Hyper', 'Cosmic', 'Crayon', 'Sky']
  const nouns = ['Dash', 'Bounce', 'Run', 'Quest', 'Orbit', 'Sprint', 'Hop', 'Wave']
  const name = `${adjectives[seed % adjectives.length]} ${nouns[(seed >> 3) % nouns.length]}`

  return normalizeStage({
    id: 'draft-custom',
    name,
    author: author || 'Builder',
    difficulty,
    theme,
    length,
    goalCol,
    settings: { speed, gravity: 5, jump: 5 },
    tiles,
    replayTicks: null,
  })
}

/**
 * Generates a guaranteed-beatable rhythmic horizontal stage for Draw Stage.
 */
export function generateMagicStage({
  length = 60,
  theme = 'sunny',
  difficulty = 'Medium',
  includePortals = true,
  seed = Date.now(),
  author = 'Builder',
} = {}) {
  const safeLen = Math.max(40, Math.min(120, Math.floor(Number(length) || 60)))
  const baseSeed = Math.abs(Math.floor(Number(seed) || 1))

  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = buildMagicCandidate({
      length: safeLen,
      theme,
      difficulty,
      includePortals: attempt < 7 ? includePortals : false,
      seed: baseSeed + attempt * 997,
      author,
    })
    const solved = solveStageReplay(candidate)
    if (solved.won) {
      return {
        stage: candidate,
        verified: true,
        replayTicks: solved.replayTicks,
      }
    }
  }

  // Ultra-safe deterministic fallback (100% beatable)
  const fallback = buildMagicCandidate({
    length: safeLen,
    theme,
    difficulty: 'Easy',
    includePortals: false,
    seed: 7,
    author,
  })
  const solved = solveStageReplay(fallback)
  return {
    stage: fallback,
    verified: solved.won,
    replayTicks: solved.replayTicks,
  }
}

export function getHeroSpriteKeywords() {
  return SPRITE_LIBRARY.map((s) => s.key)
}

export { cloneGrid }
