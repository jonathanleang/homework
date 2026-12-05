/**
 * 6 premade 12x12 pixel climbers and 5 premade vertical towers with
 * programmatically generated & Node-verified 3-star winning replayInputs.
 */

export const HERO_SIZE = 12

// Color legend matching shared EditBird 2 palette (../editdash/palette.js):
// .=0 R=1 B=2 G=3 Y=4 K=5 C=6 M=7 A=8 O=9 P=10 I=11 N=12 L=13 W=14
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

export const PRESET_CLIMBERS = [
  {
    id: 'editchick-hopper',
    name: 'EditChick Hopper',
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
    id: 'ribbit-frog',
    name: 'Ribbit Frog',
    grid: gridFromRows([
      '..GG....GG..',
      '.GWWG..GWWG.',
      '.GWKG..GWKG.',
      '.GGGGGGGGGG.',
      'GGGGGGGGGGGG',
      'GGRGGGGGGGRG',
      'GGGLLLLLLGGG',
      '.GGLLLLLLGG.',
      '..GLLLLLLG..',
      '.GGG....GGG.',
      '.GG......GG.',
      'GGG......GGG',
    ]),
  },
  {
    id: 'rocket-bunny',
    name: 'Rocket Bunny',
    grid: gridFromRows([
      '..WW....WW..',
      '..WI....IW..',
      '..WI....IW..',
      '..WWWWWWWW..',
      '.WWKWWWWKWW.',
      '.WWWWIIWWWW.',
      '..WWWWWWWW..',
      '.RWWWWWWWWR.',
      '.RRCCCCCCRR.',
      '..CCCCCCCC..',
      '..RR....RR..',
      '..OO....OO..',
    ]),
  },
  {
    id: 'mint-slime',
    name: 'Mint Slime',
    grid: gridFromRows([
      '....CCCC....',
      '..CCCCCCCC..',
      '.CCWWCCCCCC.',
      'CCWCCCCCCCCC',
      'CCCLLCCLLCCC',
      'CCCKKCCKKCCC',
      'CCICCCCCCIIC',
      'CCLLLLLLLLCC',
      'CCLLLLLLLLCC',
      '.CCCCCCCCCC.',
      '..CLL..LLC..',
      '..CC....CC..',
    ]),
  },
  {
    id: 'astro-kid',
    name: 'Astro Kid',
    grid: gridFromRows([
      '..WWWWWWWW..',
      '.WWWWWWWWWW.',
      '.WWCCCCCCWW.',
      '.WCCWCCCCCC.',
      '.WWCCCCCCWW.',
      '..WWWWWWWW..',
      '.OBWWWWWWBO.',
      '.OOBBBBBBOO.',
      '..BBBBBBBB..',
      '..WW....WW..',
      '..OO....OO..',
      '.OOO....OOO.',
    ]),
  },
  {
    id: 'shadow-ninja',
    name: 'Shadow Ninja',
    grid: gridFromRows([
      '..KKKKKKKK..',
      '.KKKKKKKKKK.',
      'RRRRRRRRRRRR',
      'RRKKKKKKKKRR',
      '.KKWWWWWWKK.',
      '.KKWKWWKWKK.',
      '.KKKKKKKKKK.',
      '..KKRRRRKK..',
      '.KKKKKKKKKK.',
      '..KK....KK..',
      '..KK....KK..',
      '.KKK....KKK.',
    ]),
  },
]

function buildSunnySteps() {
  // Friendly wide crayon steps up to row 40 with 3 golden stars + spring boost
  const tiles = [
    [5, 2, 'platform', 3], [6, 2, 'platform', 3],
    [3, 5, 'platform', 4], [4, 5, 'platform', 4],
    [7, 8, 'platform', 2], [8, 8, 'platform', 2],
    [5, 11, 'platform', 9], [6, 11, 'platform', 9],
    [6, 12, 'star', 4],
    [2, 14, 'platform', 3], [3, 14, 'platform', 3],
    [5, 17, 'spring', 4],
    [8, 22, 'platform', 6], [9, 22, 'platform', 6],
    [8, 23, 'star', 4],
    [5, 25, 'platform', 1], [6, 25, 'platform', 1],
    [2, 28, 'platform', 4], [3, 28, 'platform', 4],
    [6, 31, 'platform', 3], [7, 31, 'platform', 3],
    [9, 34, 'platform', 10], [10, 34, 'platform', 10],
    [9, 35, 'star', 4],
    [5, 37, 'platform', 2], [6, 37, 'platform', 2],
    [6, 40, 'goal', 5],
  ]
  return {
    id: 'preset-sunny-steps',
    name: 'Sunny Steps',
    author: 'EditClimb',
    difficulty: 'Easy',
    theme: 'sunny',
    height: 44,
    goalRow: 40,
    settings: { gravity: 5, bounce: 5, speed: 5 },
    tiles,
    replayInputs: [[-1,4],[0,4],[1,2],[0,15],[-1,1],[0,19],[-1,13],[0,4],[1,1],[0,19],[1,28],[0,2],[-1,1],[0,6],[-1,8],[0,5],[1,2],[0,1],[-1,8],[0,3],[1,2],[0,8],[-1,21],[0,4],[1,2],[0,10],[1,19],[0,5],[-1,2],[0,11],[1,18],[-1,18],[0,3],[1,2],[0,19],[-1,21],[0,4],[1,2],[0,10],[1,26],[0,4],[-1,2],[0,5],[1,21],[0,4],[-1,2],[0,10],[-1,26],[0,4],[1,2],[0,19]],
  }
}

function buildCloudSprings() {
  const tiles = [
    [5, 2, 'platform', 14], [6, 2, 'platform', 14],
    [8, 5, 'spring', 4],
    [4, 11, 'platform', 6], [5, 11, 'platform', 6],
    [5, 12, 'star', 4],
    [2, 14, 'spring', 4],
    [7, 20, 'platform', 14], [8, 20, 'platform', 14],
    [9, 23, 'platform', 2],
    [5, 26, 'spring', 4],
    [5, 31, 'star', 4],
    [2, 33, 'platform', 14], [3, 33, 'platform', 14],
    [6, 36, 'platform', 6], [7, 36, 'platform', 6],
    [9, 39, 'spring', 4],
    [5, 45, 'platform', 14], [6, 45, 'platform', 14],
    [6, 46, 'star', 4],
    [6, 48, 'goal', 5],
  ]
  return {
    id: 'preset-cloud-springs',
    name: 'Cloud Springs',
    author: 'EditClimb',
    difficulty: 'Easy',
    theme: 'clouds',
    height: 52,
    goalRow: 48,
    settings: { gravity: 5, bounce: 5, speed: 5 },
    tiles,
    replayInputs: [[-1,4],[0,4],[1,2],[0,15],[-1,1],[0,19],[1,21],[0,4],[-1,2],[0,10],[-1,39],[0,4],[1,2],[0,6],[-1,34],[0,4],[1,1],[0,12],[-1,27],[0,3],[1,2],[0,16],[-1,21],[0,4],[1,2],[0,27],[1,26],[0,3],[-1,1],[0,7],[1,20],[0,3],[-1,2],[0,12],[-1,26],[0,4],[1,1],[0,1]],
  }
}

function buildCandyBounce() {
  const tiles = [
    [5, 2, 'platform', 11], [6, 2, 'platform', 11],
    [3, 5, 'crumbly', 12],
    [7, 8, 'platform', 7], [8, 8, 'platform', 7],
    [8, 9, 'star', 4],
    [5, 11, 'moving', 6],
    [2, 14, 'platform', 11], [3, 14, 'platform', 11],
    [3, 15, 'jetpack', 9],
    // Jetpack shoots hero cleanly up ~18 rows past a monster!
    [8, 22, 'monster', 1],
    [6, 29, 'platform', 10], [7, 29, 'platform', 10],
    [6, 30, 'star', 4],
    [3, 32, 'crumbly', 12],
    [6, 35, 'platform', 11], [7, 35, 'platform', 11],
    [9, 38, 'spring', 4],
    [5, 44, 'platform', 7], [6, 44, 'platform', 7],
    [2, 47, 'crumbly', 12],
    [5, 50, 'platform', 10], [6, 50, 'platform', 10],
    [6, 51, 'star', 4],
    [8, 53, 'platform', 11], [9, 53, 'platform', 11],
    [6, 56, 'goal', 5],
  ]
  return {
    id: 'preset-candy-bounce',
    name: 'Candy Bounce',
    author: 'EditClimb',
    difficulty: 'Medium',
    theme: 'candy',
    height: 60,
    goalRow: 56,
    settings: { gravity: 5, bounce: 5, speed: 6 },
    tiles,
    replayInputs: [[-1,4],[0,3],[1,2],[0,16],[-1,1],[0,19],[-1,12],[0,4],[1,2],[0,12],[-1,1],[0,6],[1,28],[-1,3],[0,9],[1,1],[0,33],[-1,22],[1,16],[0,3],[-1,2],[0,47],[1,20],[0,3],[-1,1],[0,19],[1,31],[0,3],[-1,2],[0,15],[1,22],[-1,3],[0,12],[1,20],[0,4],[-1,2],[0,12],[1,1],[0,12]],
  }
}

function buildSkyMovers() {
  const tiles = [
    [5, 2, 'platform', 2], [6, 2, 'platform', 2],
    [6, 5, 'moving', 6],
    [3, 8, 'platform', 14], [4, 8, 'platform', 14],
    [8, 11, 'platform', 2], [9, 11, 'platform', 2],
    [9, 12, 'star', 4],
    [2, 13, 'monster', 1],
    [6, 14, 'moving', 6],
    [3, 17, 'spring', 4],
    [7, 23, 'platform', 14], [8, 23, 'platform', 14],
    [5, 26, 'moving', 6],
    [2, 29, 'platform', 6], [3, 29, 'platform', 6],
    [2, 30, 'star', 4],
    [9, 31, 'monster', 10],
    [6, 32, 'crumbly', 12],
    [8, 35, 'spring', 4],
    [4, 41, 'platform', 14], [5, 41, 'platform', 14],
    [7, 44, 'moving', 6],
    [9, 47, 'platform', 2], [10, 47, 'platform', 2],
    [5, 50, 'platform', 14], [6, 50, 'platform', 14],
    [5, 51, 'star', 4],
    [2, 53, 'spring', 4],
    [6, 59, 'platform', 6], [7, 59, 'platform', 6],
    [6, 62, 'goal', 5],
  ]
  return {
    id: 'preset-sky-movers',
    name: 'Sky Movers',
    author: 'EditClimb',
    difficulty: 'Medium',
    theme: 'clouds',
    height: 66,
    goalRow: 62,
    settings: { gravity: 5, bounce: 5, speed: 6 },
    tiles,
    replayInputs: [[-1,4],[0,3],[1,2],[0,16],[-1,1],[0,19],[1,15],[0,4],[-1,2],[0,16],[-1,26],[0,2],[1,2],[0,7],[1,31],[0,3],[-1,2],[0,1],[1,2],[-1,23],[0,3],[1,1],[0,8],[-1,11],[0,2],[1,2],[0,22],[1,15],[0,3],[-1,2],[0,31],[-1,21],[0,3],[1,2],[0,11],[1,25],[0,2],[-1,2],[0,8],[1,14],[0,2],[-1,1],[0,20],[1,4],[0,3],[-1,2],[0,10],[1,1],[0,31],[1,1],[0,36],[-1,26],[0,3],[1,2],[0,6],[-1,20],[0,3],[1,2],[0,12],[1,25],[0,2],[-1,2],[0,3]],
  }
}

function buildStarlightPeak() {
  const tiles = [
    [5, 2, 'platform', 6], [6, 2, 'platform', 6],
    [2, 5, 'crumbly', 12],
    [6, 8, 'platform', 7], [7, 8, 'platform', 7],
    [9, 11, 'spring', 4],
    [2, 13, 'monster', 1],
    [5, 17, 'platform', 6], [6, 17, 'platform', 6],
    [5, 18, 'star', 4],
    [2, 20, 'crumbly', 12],
    [6, 23, 'moving', 6],
    [9, 26, 'platform', 10], [10, 26, 'platform', 10],
    [9, 27, 'jetpack', 9],
    [4, 34, 'monster', 1],
    [5, 41, 'platform', 6], [6, 41, 'platform', 6],
    [6, 42, 'star', 4],
    [9, 44, 'crumbly', 12],
    [5, 47, 'moving', 6],
    [2, 50, 'spring', 4],
    [9, 53, 'monster', 7],
    [6, 56, 'platform', 7], [7, 56, 'platform', 7],
    [3, 59, 'crumbly', 12],
    [6, 62, 'platform', 6], [7, 62, 'platform', 6],
    [7, 63, 'star', 4],
    [9, 65, 'spring', 4],
    [5, 71, 'platform', 4], [6, 71, 'platform', 4],
    [6, 74, 'goal', 5],
  ]
  return {
    id: 'preset-starlight-peak',
    name: 'Starlight Peak',
    author: 'EditClimb',
    difficulty: 'Hard',
    theme: 'space',
    height: 78,
    goalRow: 74,
    settings: { gravity: 5, bounce: 5, speed: 6 },
    tiles,
    replayInputs: [[-1,4],[0,3],[1,2],[0,16],[-1,1],[0,19],[-1,18],[0,4],[1,1],[0,14],[1,26],[0,3],[-1,2],[0,6],[1,20],[0,2],[-1,2],[0,13],[-1,43],[0,3],[1,2],[0,3],[1,31],[0,4],[-1,2],[1,13],[0,3],[-1,27],[0,4],[1,9],[0,3],[-1,2],[0,6],[-1,6],[0,4],[1,2],[0,5],[-1,20],[0,3],[1,1],[0,15],[1,8],[0,2],[-1,1],[0,40],[1,21],[-1,4],[0,5],[1,1],[0,6],[1,19],[0,4],[-1,2],[0,12],[-1,24],[0,4],[1,2],[0,2]],
  }
}

export const PRESET_TOWERS = [
  buildSunnySteps(),
  buildCloudSprings(),
  buildCandyBounce(),
  buildSkyMovers(),
  buildStarlightPeak(),
]

export function createBlankTower(author = 'Climber') {
  const tiles = []
  for (let row = 2; row <= 38; row += 3) {
    const col = row % 6 === 2 ? 5 : 3
    tiles.push([col, row, 'platform', 3])
    tiles.push([col + 1, row, 'platform', 3])
  }
  tiles.push([6, 12, 'star', 4])
  tiles.push([4, 24, 'star', 4])
  tiles.push([6, 36, 'star', 4])
  tiles.push([6, 40, 'goal', 5])
  return {
    id: `draft-${Date.now().toString(36)}`,
    name: 'My Tower',
    author,
    difficulty: 'Easy',
    theme: 'sunny',
    height: 44,
    goalRow: 40,
    settings: { gravity: 5, bounce: 5, speed: 5 },
    tiles,
    replayInputs: null,
  }
}
