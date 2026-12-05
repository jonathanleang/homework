/**
 * 8 base premade 12x12 pixel heroes (+ unlockable Rainbow Star reward hero)
 * and 9 premade horizontal stages with programmatically verified winning replayTicks.
 */

export const HERO_SIZE = 12

// Color legend matching Palette indices:
// .=0(empty) R=1(Red) B=2(Blue) G=3(Green) Y=4(Yellow) K=5(Black) C=6(Cyan)
// M=7(Magenta) A=8(Gray) O=9(Orange) P=10(Purple) I=11(Pink) N=12(Brown) L=13(Lime) W=14(White)
const LEGEND = {
  '.': 0,
  R: 1,
  B: 2,
  G: 3,
  Y: 4,
  K: 5,
  C: 6,
  M: 7,
  A: 8,
  O: 9,
  P: 10,
  I: 11,
  N: 12,
  L: 13,
  W: 14,
}

export function gridFromRows(rows) {
  return rows.map((row) =>
    row
      .padEnd(HERO_SIZE, '.')
      .slice(0, HERO_SIZE)
      .split('')
      .map((ch) => LEGEND[ch] ?? 0)
  )
}

export function cloneGrid(grid) {
  return grid.map((row) => [...row])
}

export function createEmptyGrid() {
  return Array.from({ length: HERO_SIZE }, () => Array(HERO_SIZE).fill(0))
}

export const PRESET_HEROES = [
  {
    id: 'editchick',
    name: 'EditChick',
    grid: gridFromRows([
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
    ]),
  },
  {
    id: 'dashcube',
    name: 'Dash Cube',
    grid: gridFromRows([
      'KKKKKKKKKKKK',
      'KCCCCCCCCCCK',
      'KCYYYYYYYYCK',
      'KCYKKYYKKYCK',
      'KCYKKYYKKYCK',
      'KCYYYYYYYYCK',
      'KCYYKKKKYYCK',
      'KCYKWWWWKYCK',
      'KCYYKKKKYYCK',
      'KCYYYYYYYYCK',
      'KCCCCCCCCCCK',
      'KKKKKKKKKKKK',
    ]),
  },
  {
    id: 'robobit',
    name: 'Robo-Bit',
    grid: gridFromRows([
      '.....RR.....',
      '.....AA.....',
      '.KKKKKKKKKK.',
      '.KAAAAAAAAK.',
      '.KAWWWWWWWK.',
      '.KAWCKKCKWK.',
      '.KAWCKKCKWK.',
      '.KAWWWWWWWK.',
      '.KAAAKKKAAK.',
      '.KAAAAAAAAK.',
      '..KK....KK..',
      '..CC....CC..',
    ]),
  },
  {
    id: 'spacecat',
    name: 'Space Cat',
    grid: gridFromRows([
      '.WW......WW.',
      '.WIW....WIW.',
      '.WWWWWWWWWW.',
      'WWWWWWWWWWWW',
      'WCCCCCCCCCCW',
      'WCCKKCCKKCCW',
      'WCCCCIICCCCW',
      'WCCCCCCCCCCW',
      '.WWWWWWWWWW.',
      '.WWBBBBBBWW.',
      '..WW....WW..',
      '..BB....BB..',
    ]),
  },
  {
    id: 'pixeldino',
    name: 'Pixel Dino',
    grid: gridFromRows([
      '...YY.......',
      '..GGGGGGG...',
      '.GGGGWWKGG..',
      'YGGGGWWKGGG.',
      '.GGGGGGGGGG.',
      'YGGGGGGGGGG.',
      '..GGLLLLGGG.',
      'YGGGLLLLGG..',
      '.GGGLLLLG...',
      '..GGGGGG....',
      '..GG..GG....',
      '..GGG.GGG...',
    ]),
  },
  {
    id: 'knightblock',
    name: 'Knight Block',
    grid: gridFromRows([
      '....RRRR....',
      '...RRRRRR...',
      '.KAAAAAAAAK.',
      '.KAYYYYYYAK.',
      '.KAAAAAAAAK.',
      '.KAKKKKKKAK.',
      '.KAKCWWCKAK.',
      '.KAKKKKKKAK.',
      '.KAAABBBAAK.',
      '.KAAABBBAAK.',
      '.KAAAAAAAAK.',
      '.KKKKKKKKKK.',
    ]),
  },
  {
    id: 'berryslime',
    name: 'Berry Slime',
    grid: gridFromRows([
      '....GGGG....',
      '.....GG.....',
      '..IIIIIIII..',
      '.IIWWIIIIII.',
      'IIWIIIIIIII.',
      'IIIIKIIIKIII',
      'IIIIKIIIKIII',
      'IIIMMMMMMIII',
      'IIIIMMMMIIII',
      'IIIIIIIIIIII',
      '.MMMMMMMMMM.',
      '..MMMMMMMM..',
    ]),
  },
  {
    id: 'ninjacube',
    name: 'Ninja Cube',
    grid: gridFromRows([
      'KKKKKKKKKKKK',
      'KKKKKKKKKKKK',
      'RRRRRRRRRRRR',
      'RRRRRRRRRRRR',
      'KKWWWWWWWWKK',
      'KKWKWWWWKWKK',
      'KKWWWWWWWWKK',
      'KKKKKKKKKKKK',
      'KKAAAAAAAKKK',
      'KKKKKKKKKKKK',
      'KKKKKKKKKKKK',
      'KKKKKKKKKKKK',
    ]),
  },
]

export const RAINBOW_STAR_HERO = {
  id: 'rainbowstar',
  name: 'Rainbow Star',
  rewardId: 'rainbow_hero',
  grid: gridFromRows([
    '.....RR.....',
    '....ROOR....',
    '....OYYO....',
    '.RROYYYYORR.',
    'ROYYKYYKYYOR',
    '.GGYKYYKYGG.',
    '..CCYYYYCC..',
    '..BBWWWWBB..',
    '.PPPMMMMPPP.',
    '.PPM....MPP.',
    '.PP......PP.',
    '............',
  ]),
}

export function getAvailablePresetHeroes(unlockedRewards = []) {
  const list = [...PRESET_HEROES]
  if (Array.isArray(unlockedRewards) && unlockedRewards.includes('rainbow_hero')) {
    list.push(RAINBOW_STAR_HERO)
  }
  return list
}

// Stage builder helpers to keep stage definitions concise & readable
function addBlocks(tiles, colStart, colEnd, rowStart, rowEnd, colorIdx) {
  for (let c = colStart; c <= colEnd; c++) {
    for (let r = rowStart; r <= rowEnd; r++) {
      tiles.push([c, r, 'block', colorIdx])
    }
  }
}

function addSpikes(tiles, cols, row, colorIdx = 1, type = 'spike') {
  for (const c of cols) {
    tiles.push([c, row, type, colorIdx])
  }
}

function addPipe(tiles, col, height) {
  // EditBird 2 green pipe column with lime highlight on left side
  for (let r = 0; r < height; r++) {
    tiles.push([col, r, 'block', 13])
    tiles.push([col + 1, r, 'block', 3])
  }
}

function buildSunnyHop() {
  const tiles = []
  addSpikes(tiles, [10], 0, 1)
  addBlocks(tiles, 16, 18, 0, 0, 4)
  tiles.push([17, 2, 'star', 4])
  addSpikes(tiles, [23, 24], 0, 1)
  addBlocks(tiles, 29, 31, 0, 0, 2)
  addBlocks(tiles, 33, 35, 0, 1, 9)
  tiles.push([34, 3, 'star', 4])
  addSpikes(tiles, [40], 0, 1)
  addBlocks(tiles, 44, 46, 0, 0, 3)
  tiles.push([45, 2, 'star', 4])
  tiles.push([51, 0, 'goal', 5])
  return {
    id: 'preset-sunny-hop',
    name: 'Sunny Hop',
    author: 'EditDash',
    difficulty: 'Easy',
    theme: 'sunny',
    length: 56,
    goalCol: 51,
    settings: { speed: 4, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[46, 1], [78, 1], [121, 1], [151, 1], [177, 1], [221, 1], [260, 1]],
  }
}

function buildCrayonSteps() {
  const tiles = []
  addSpikes(tiles, [9], 0, 1)
  // Rainbow crayon stairs up & down
  addBlocks(tiles, 14, 15, 0, 0, 1)
  addBlocks(tiles, 17, 18, 0, 1, 9)
  addBlocks(tiles, 20, 22, 0, 2, 4)
  tiles.push([21, 4, 'star', 4])
  addSpikes(tiles, [23, 24], 0, 1)
  addBlocks(tiles, 26, 28, 0, 1, 3)
  addBlocks(tiles, 31, 33, 0, 0, 2)
  addSpikes(tiles, [36, 37], 0, 7)
  addBlocks(tiles, 41, 43, 0, 0, 6)
  tiles.push([42, 2, 'star', 4])
  addBlocks(tiles, 45, 47, 0, 1, 10)
  addSpikes(tiles, [51, 52], 0, 1)
  tiles.push([55, 2, 'star', 4])
  tiles.push([59, 0, 'goal', 5])
  return {
    id: 'preset-crayon-steps',
    name: 'Crayon Steps',
    author: 'EditDash',
    difficulty: 'Easy',
    theme: 'forest',
    length: 64,
    goalCol: 59,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[30, 1], [60, 1], [87, 1], [113, 1], [164, 1], [197, 1], [223, 1], [257, 1]],
  }
}

function buildBounceMeadow() {
  const tiles = []
  addSpikes(tiles, [9], 0, 1)
  // First bounce pad over a spike pit onto elevated meadow platform
  tiles.push([14, 0, 'pad', 4])
  addSpikes(tiles, [16, 17, 18], 0, 1)
  addBlocks(tiles, 19, 23, 2, 2, 3)
  tiles.push([21, 3, 'star', 4])
  addSpikes(tiles, [27, 28], 0, 1)
  // Second bounce pad chaining to a high island
  tiles.push([32, 0, 'pad', 4])
  addBlocks(tiles, 36, 40, 3, 3, 13)
  tiles.push([38, 4, 'star', 4])
  addSpikes(tiles, [44, 45], 0, 1)
  addBlocks(tiles, 49, 51, 0, 0, 9)
  tiles.push([52, 0, 'pad', 4])
  addSpikes(tiles, [54, 55, 56], 0, 1)
  addBlocks(tiles, 57, 61, 2, 2, 2)
  tiles.push([59, 3, 'star', 4])
  tiles.push([67, 0, 'goal', 5])
  return {
    id: 'preset-bounce-meadow',
    name: 'Bounce Meadow',
    author: 'EditDash',
    difficulty: 'Medium',
    theme: 'sunny',
    length: 72,
    goalCol: 67,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[36, 1], [122, 1], [212, 1], [270, 1]],
  }
}

function buildSunsetRings() {
  const tiles = []
  addSpikes(tiles, [9, 10], 0, 1)
  // Mid-air orb hop over wide spike bed
  addSpikes(tiles, [16, 17, 18, 19, 20], 0, 1)
  tiles.push([17, 2, 'orb', 4])
  tiles.push([20, 4, 'star', 4])
  addBlocks(tiles, 25, 27, 0, 0, 9)
  addBlocks(tiles, 29, 31, 0, 1, 7)
  // Orb after platform
  addSpikes(tiles, [33, 34, 35, 36, 37], 0, 1)
  tiles.push([35, 3, 'orb', 6])
  addBlocks(tiles, 39, 43, 3, 3, 10)
  tiles.push([41, 5, 'star', 4])
  addSpikes(tiles, [47, 48], 0, 1)
  // Double orb finale
  addSpikes(tiles, [53, 54, 55, 56, 57, 58, 59], 0, 1)
  tiles.push([54, 2, 'orb', 4])
  tiles.push([58, 3, 'orb', 6])
  tiles.push([60, 5, 'star', 4])
  addBlocks(tiles, 63, 66, 2, 2, 9)
  tiles.push([71, 0, 'goal', 5])
  return {
    id: 'preset-sunset-rings',
    name: 'Sunset Rings',
    author: 'EditDash',
    difficulty: 'Medium',
    theme: 'sunset',
    length: 76,
    goalCol: 71,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[36, 1], [73, 1], [89, 1], [136, 1], [164, 1], [184, 1], [227, 1], [268, 1], [284, 1]],
  }
}

function buildCandyCastle() {
  const tiles = []
  addSpikes(tiles, [9], 0, 7)
  // Candy wall with safe ceiling tunnel
  addBlocks(tiles, 14, 21, 4, 5, 11)
  addSpikes(tiles, [16], 0, 7)
  tiles.push([18, 2, 'star', 4])
  // Castle parapet climb
  tiles.push([24, 0, 'pad', 4])
  addBlocks(tiles, 28, 33, 3, 3, 10)
  addSpikes(tiles, [30], 4, 7)
  addBlocks(tiles, 36, 39, 2, 2, 11)
  tiles.push([38, 4, 'star', 4])
  // Ceiling spike arch with plenty of clearance
  addBlocks(tiles, 44, 51, 4, 4, 10)
  addSpikes(tiles, [46, 49], 3, 7, 'spike_down')
  addSpikes(tiles, [47], 0, 7)
  // Orb vault over moat
  addSpikes(tiles, [55, 56, 57, 58, 59], 0, 7)
  tiles.push([56, 2, 'orb', 4])
  addBlocks(tiles, 62, 66, 2, 2, 11)
  tiles.push([64, 4, 'star', 4])
  addSpikes(tiles, [70], 0, 7)
  tiles.push([75, 0, 'goal', 5])
  return {
    id: 'preset-candy-castle',
    name: 'Candy Castle',
    author: 'EditDash',
    difficulty: 'Medium',
    theme: 'candy',
    length: 80,
    goalCol: 75,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[36, 1], [73, 1], [147, 1], [192, 1], [236, 1], [278, 1], [294, 1], [335, 1]],
  }
}

function buildEditBirdTribute() {
  const tiles = []
  // Classic EditBird green pipe pillars to hop across!
  addPipe(tiles, 10, 1)
  addSpikes(tiles, [13, 14], 0, 1)
  addPipe(tiles, 15, 2)
  tiles.push([16, 3, 'star', 4])
  addSpikes(tiles, [18, 19], 0, 1)
  addPipe(tiles, 21, 1)
  // Upper/lower pipe gate (like EditBird 2!)
  addPipe(tiles, 27, 2)
  addBlocks(tiles, 27, 28, 6, 8, 3)
  tiles.push([32, 0, 'pad', 4])
  addPipe(tiles, 36, 3)
  tiles.push([37, 4, 'star', 4])
  addSpikes(tiles, [39, 40, 41], 0, 1)
  addPipe(tiles, 43, 2)
  // Orb hop between pipes
  addSpikes(tiles, [46, 47, 48, 49, 50], 0, 1)
  tiles.push([48, 3, 'orb', 4])
  addPipe(tiles, 52, 3)
  addSpikes(tiles, [55, 56], 0, 1)
  addPipe(tiles, 58, 2)
  tiles.push([59, 3, 'star', 4])
  addPipe(tiles, 64, 1)
  addSpikes(tiles, [69, 70], 0, 1)
  addPipe(tiles, 74, 1)
  tiles.push([79, 0, 'goal', 5])
  return {
    id: 'preset-editbird-tribute',
    name: 'EditBird Tribute',
    author: 'EditDash',
    difficulty: 'Medium',
    theme: 'sunny',
    length: 84,
    goalCol: 79,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[31, 1], [57, 1], [85, 1], [122, 1], [196, 1], [233, 1], [243, 1], [278, 1], [316, 1], [346, 1], [376, 1]],
  }
}

function buildNeonDash() {
  const tiles = []
  addSpikes(tiles, [10, 11], 0, 7)
  addBlocks(tiles, 15, 17, 0, 0, 6)
  addSpikes(tiles, [19, 20, 21], 0, 7)
  addBlocks(tiles, 22, 25, 1, 1, 10)
  tiles.push([24, 3, 'star', 4])
  tiles.push([28, 0, 'pad', 4])
  addSpikes(tiles, [30, 31, 32, 33], 0, 7)
  addBlocks(tiles, 34, 38, 3, 3, 6)
  addSpikes(tiles, [36], 4, 7)
  // Neon ceiling tunnel
  addBlocks(tiles, 43, 50, 4, 4, 10)
  addSpikes(tiles, [46], 3, 7, 'spike_down')
  addSpikes(tiles, [47], 0, 7)
  // Double orb sprint
  addSpikes(tiles, [54, 55, 56, 57, 58, 59, 60], 0, 7)
  tiles.push([55, 2, 'orb', 6])
  tiles.push([59, 3, 'orb', 4])
  tiles.push([60, 5, 'star', 4])
  addBlocks(tiles, 64, 68, 2, 2, 6)
  tiles.push([71, 0, 'pad', 4])
  addSpikes(tiles, [73, 74, 75, 76], 0, 7)
  addBlocks(tiles, 77, 81, 3, 3, 10)
  tiles.push([79, 5, 'star', 4])
  tiles.push([87, 0, 'goal', 5])
  return {
    id: 'preset-neon-dash',
    name: 'Neon Dash',
    author: 'EditDash',
    difficulty: 'Hard',
    theme: 'neon',
    length: 92,
    goalCol: 87,
    settings: { speed: 6, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[37, 1], [82, 1], [161, 1], [213, 1], [247, 1], [260, 1], [374, 1]],
  }
}

function buildSkyShip() {
  const tiles = []
  // Cube warm-up: hop over sunny spike & crayon step into Ship portal
  addSpikes(tiles, [9], 0, 1)
  addBlocks(tiles, 14, 16, 0, 0, 4)
  // Enter Ship / Jetpack mode!
  tiles.push([20, 1, 'ship', 7])

  // Floating sky ring #1 (upper arch + floor pillar) with Star #1 centered
  addBlocks(tiles, 28, 30, 0, 2, 2)
  addBlocks(tiles, 28, 30, 8, 9, 2)
  tiles.push([29, 5, 'star', 4])

  // Floating sky ring #2 (higher gate)
  addBlocks(tiles, 38, 40, 0, 3, 6)
  addBlocks(tiles, 38, 40, 9, 10, 6)

  // Floating sky ring #3 (dip low under cloud island) with Star #2
  addBlocks(tiles, 48, 51, 6, 8, 4)
  addSpikes(tiles, [49, 50], 0, 1)
  tiles.push([50, 3, 'star', 4])

  // Floating sky ring #4 (soar high past green pillars) with Star #3
  addBlocks(tiles, 59, 61, 0, 4, 3)
  addBlocks(tiles, 59, 61, 10, 11, 3)
  tiles.push([60, 7, 'star', 4])

  // Switch cleanly back to Cube mode for a celebratory finish!
  tiles.push([68, 2, 'cube', 3])
  addSpikes(tiles, [74], 0, 1)
  tiles.push([78, 0, 'pad', 4])
  tiles.push([84, 0, 'goal', 5])

  return {
    id: 'preset-sky-ship',
    name: 'Sky Ship',
    author: 'EditDash',
    difficulty: 'Medium',
    theme: 'sunny',
    length: 90,
    goalCol: 84,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[30, 1], [57, 1], [95, 29], [152, 17], [183, 8], [200, 8], [232, 24], [267, 29], [372, 1]],
  }
}

function buildUpsideDown() {
  const tiles = []
  // Neon Cube start
  addSpikes(tiles, [9], 0, 7)
  addBlocks(tiles, 13, 15, 0, 0, 6)

  // Flip gravity UP onto the safe neon ceiling (y = 11)!
  tiles.push([19, 1, 'grav_up', 4])

  // Upside-down ceiling sprint: jump DOWN over ceiling spikes!
  addSpikes(tiles, [27], 11, 7, 'spike_down')
  tiles.push([29, 9, 'star', 4])
  addBlocks(tiles, 33, 35, 11, 11, 10)
  addSpikes(tiles, [39], 11, 7, 'spike_down')

  // Flip gravity DOWN back to normal floor
  tiles.push([44, 10, 'grav_down', 6])

  // Normal-gravity neon orb hop capturing Star #2
  addSpikes(tiles, [51, 52, 53, 54], 0, 7)
  tiles.push([52, 2, 'orb', 6])
  tiles.push([55, 4, 'star', 4])

  // Ship portal finale!
  tiles.push([60, 1, 'ship', 7])
  addBlocks(tiles, 68, 70, 0, 3, 10)
  addBlocks(tiles, 68, 70, 9, 10, 10)
  tiles.push([69, 6, 'star', 4])
  addBlocks(tiles, 77, 79, 5, 7, 6)
  addSpikes(tiles, [78], 0, 7)
  tiles.push([87, 0, 'goal', 5])

  return {
    id: 'preset-upside-down',
    name: 'Upside Down',
    author: 'EditDash',
    difficulty: 'Hard',
    theme: 'neon',
    length: 94,
    goalCol: 87,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles,
    replayTicks: [[33, 1], [54, 1], [128, 1], [158, 1], [188, 1], [253, 1], [266, 1], [306, 34], [368, 1], [385, 25], [422, 14], [450, 3]],
  }
}

export const PRESET_STAGES = [
  buildSunnyHop(),
  buildCrayonSteps(),
  buildBounceMeadow(),
  buildSunsetRings(),
  buildCandyCastle(),
  buildEditBirdTribute(),
  buildNeonDash(),
  buildSkyShip(),
  buildUpsideDown(),
]

export function createBlankStage(author = 'Builder') {
  return {
    id: 'draft-custom',
    name: 'My Dash Stage',
    author,
    difficulty: 'Easy',
    theme: 'sunny',
    length: 60,
    goalCol: 55,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles: [
      [12, 0, 'spike', 1],
      [18, 0, 'block', 4],
      [19, 0, 'block', 4],
      [20, 0, 'block', 4],
      [19, 2, 'star', 4],
      [26, 0, 'pad', 4],
      [30, 2, 'block', 3],
      [31, 2, 'block', 3],
      [32, 2, 'block', 3],
      [31, 4, 'star', 4],
      [55, 0, 'goal', 5],
    ],
    replayTicks: null,
  }
}
