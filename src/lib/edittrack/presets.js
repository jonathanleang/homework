/**
 * 6 premade 12x12 top-down pixel cars and 5 premade 24x16 race tracks with
 * programmatically generated & Node-verified winning replayInputs.
 */

export const CAR_SIZE = 12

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
      .padEnd(CAR_SIZE, '.')
      .slice(0, CAR_SIZE)
      .split('')
      .map((ch) => LEGEND[ch] ?? 0)
  )
}

export function cloneGrid(grid) {
  return grid.map((row) => [...row])
}

export function createEmptyGrid() {
  return Array.from({ length: CAR_SIZE }, () => Array(CAR_SIZE).fill(0))
}

/**
 * All 6 top-down cars face RIGHT (+X) so angle=0 points east.
 */
export const PRESET_CARS = [
  {
    id: 'red-racer',
    name: 'Red Racer',
    grid: gridFromRows([
      '..KK....KK..',
      '.KKKKKKKKKK.',
      '.KRRRRRRRRK.',
      '.KRWWCCRRRK.',
      '.KRRWCCRRYY.',
      '.KRRWWWRRYY.',
      '.KRRWWWRRYY.',
      '.KRRWCCRRYY.',
      '.KRWWCCRRRK.',
      '.KRRRRRRRRK.',
      '.KKKKKKKKKK.',
      '..KK....KK..',
    ]),
  },
  {
    id: 'editchick-kart',
    name: 'EditChick Kart',
    grid: gridFromRows([
      '..KK....KK..',
      '.KKBB..BBKK.',
      '.KBBBBBBBBK.',
      '.KBYYYYYBBK.',
      '.KBYRYYWOBK.',
      '.KBYYYYYOOK.',
      '.KBYYYYYOOK.',
      '.KBYRYYWOBK.',
      '.KBYYYYYBBK.',
      '.KBBBBBBBBK.',
      '.KKBB..BBKK.',
      '..KK....KK..',
    ]),
  },
  {
    id: 'cyber-buggy',
    name: 'Cyber Buggy',
    grid: gridFromRows([
      '.KKK....KKK.',
      '.KMKCCCCKMK.',
      '.KMPPPPPPMK.',
      '.KPCWWWWCPK.',
      '.KPCCWWCCCK.',
      '.KPPCCCCCCC.',
      '.KPPCCCCCCC.',
      '.KPCCWWCCCK.',
      '.KPCWWWWCPK.',
      '.KMPPPPPPMK.',
      '.KMKCCCCKMK.',
      '.KKK....KKK.',
    ]),
  },
  {
    id: 'taxi-cab',
    name: 'Taxi Cab',
    grid: gridFromRows([
      '..KK....KK..',
      '.KKKKKKKKKK.',
      '.KYYYYYYYYK.',
      '.KYCCWWCCYK.',
      '.KYCKWKYCYW.',
      '.KYCWKWCYYW.',
      '.KYCWKWCYYW.',
      '.KYCKWKYCYW.',
      '.KYCCWWCCYK.',
      '.KYYYYYYYYK.',
      '.KKKKKKKKKK.',
      '..KK....KK..',
    ]),
  },
  {
    id: 'police-cruiser',
    name: 'Police Cruiser',
    grid: gridFromRows([
      '..KK....KK..',
      '.KKKKKKKKKK.',
      '.KKKWWWWKKK.',
      '.KKWCCWRWKK.',
      '.KKWCWRRWKW.',
      '.KKWCCWWCKW.',
      '.KKWCCWWCKW.',
      '.KKWCWBBWKW.',
      '.KKWCCWBWKK.',
      '.KKKWWWWKKK.',
      '.KKKKKKKKKK.',
      '..KK....KK..',
    ]),
  },
  {
    id: 'pixel-f1',
    name: 'Pixel F1',
    grid: gridFromRows([
      '.KKK....KK..',
      '.KKK....KK..',
      '.KLL....LLK.',
      '.KLLLLLLLLK.',
      '..KLWKKLLWK.',
      '..KLLWWLLLLL',
      '..KLLWWLLLLL',
      '..KLWKKLLWK.',
      '.KLLLLLLLLK.',
      '.KLL....LLK.',
      '.KKK....KK..',
      '.KKK....KK..',
    ]),
  },
]

// Helper to paint an ASCII 24x16 track map into sparse tiles array
// Legend:
//  '.' = grass
//  '#' = road
//  'm' = mud
//  'F' = finish
//  '1' = cp1, '2' = cp2, '3' = cp3
//  '>' = boost right(0), 'v' = boost down(1), '<' = boost left(2), '^' = boost up(3)
//  'R','B','G','Y','C','M','O','P','I','N','L','W','A','K' = colored wall
const WALL_CODES = {
  R: 1, B: 2, G: 3, Y: 4, K: 5, C: 6, M: 7, A: 8, O: 9, P: 10, I: 11, N: 12, L: 13, W: 14,
}

function tilesFromAscii(rows, startDir = 0) {
  const tiles = []
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]
      if (ch === '.' || ch === ' ') continue
      if (ch === '#') tiles.push([c, r, 'road', 0])
      else if (ch === 'm') tiles.push([c, r, 'mud', 0])
      else if (ch === 'F') tiles.push([c, r, 'finish', startDir])
      else if (ch === '1') tiles.push([c, r, 'cp1', 0])
      else if (ch === '2') tiles.push([c, r, 'cp2', 0])
      else if (ch === '3') tiles.push([c, r, 'cp3', 0])
      else if (ch === '>') tiles.push([c, r, 'boost', 0])
      else if (ch === 'v') tiles.push([c, r, 'boost', 1])
      else if (ch === '<') tiles.push([c, r, 'boost', 2])
      else if (ch === '^') tiles.push([c, r, 'boost', 3])
      else if (WALL_CODES[ch]) tiles.push([c, r, 'wall', WALL_CODES[ch]])
    }
  }
  return tiles
}

function buildSunnyOval() {
  const rows = [
    'RRRRRRRRRRRRRRRRRRRRRRRR',
    'R......................R',
    'R..#########2########..R',
    'R.#####>####2#####>###.R',
    'R.####..YYYYYYYY..####.R',
    'R.###..Y........Y..###.R',
    'R.###..Y.GGGGGG.Y..###.R',
    'R.111..Y.G....G.Y..333.R',
    'R.111..Y.G....G.Y..333.R',
    'R.###..Y.GGGGGG.Y..###.R',
    'R.###..Y........Y..###.R',
    'R.####..BBBBBBBB..####.R',
    'R.####<###F#####<#####.R',
    'R..#######F##########..R',
    'R......................R',
    'RRRRRRRRRRRRRRRRRRRRRRRR',
  ]
  return {
    id: 'preset-sunny-oval',
    name: 'Sunny Oval',
    author: 'EditTrack',
    difficulty: 'Easy',
    theme: 'meadow',
    startDir: 2, // Start going West -> North(CP1) -> East(CP2) -> South(CP3) -> Finish
    settings: { speed: 5, grip: 6, laps: 2 },
    tiles: tilesFromAscii(rows, 2),
    replayInputs: [[0,50],[1,22],[0,1],[1,1],[0,5],[1,1],[0,5],[1,1],[0,38],[1,19],[0,4],[1,1],[0,17],[1,1],[0,13],[1,1],[0,43],[-1,1],[0,13],[-1,1],[0,5],[1,35],[-1,7],[0,7],[-1,1],[0,8],[-1,1],[0,3],[1,17],[0,6],[1,1],[0,22],[1,1],[0,14],[1,1],[0,54],[1,31],[-1,4],[0,7],[-1,1],[0,14],[-1,1],[0,6],[-1,1],[1,19],[0,5],[1,1],[0,18],[1,1],[0,12],[1,1],[0,34],[-1,1],[0,17],[-1,1],[0,8],[-1,1],[1,41],[-1,15],[0,2],[-1,1],[0,5],[-1,1],[0,4],[-1,1],[1,22],[0,13],[1,1],[0,19],[1,1],[0,10],[1,1],[0,9]],
  }
}

function buildBoostHairpin() {
  const rows = [
    'BBBBBBBBBBBBBBBBBBBBBBBB',
    'B......................B',
    'B..#######1##########..B',
    'B.###F####1>##########.B',
    'B.###F###.OOOOOO.#####.B',
    'B.####....O....O..####.B',
    'B.####.OO.O....O..v###.B',
    'B.3333.O..O....O..2222.B',
    'B.3333.O..O..#####<<<#.B',
    'B.####.O..O..#######<#mB',
    'B.####.O.....####.OOOO.B',
    'B.####.OOOOO.####......B',
    'B.####<##########..YY..B',
    'B..#############.......B',
    'B......................B',
    'BBBBBBBBBBBBBBBBBBBBBBBB',
  ]
  return {
    id: 'preset-boost-hairpin',
    name: 'Boost Hairpin',
    author: 'EditTrack',
    difficulty: 'Easy',
    theme: 'meadow',
    startDir: 0, // East along top straight -> South -> West hook -> North back to finish
    settings: { speed: 5, grip: 6, laps: 2 },
    tiles: tilesFromAscii(rows, 0),
    replayInputs: [[0,39],[-1,1],[0,91],[1,1],[0,7],[1,1],[0,3],[1,22],[0,1],[1,1],[0,3],[1,1],[0,3],[1,1],[0,2],[1,15],[0,8],[1,1],[0,7],[-1,20],[1,24],[0,5],[1,1],[0,18],[1,1],[0,12],[1,1],[0,6],[1,13],[0,1],[1,1],[0,7],[1,1],[0,8],[1,1],[0,4],[1,2],[0,11],[1,1],[0,12],[1,1],[0,6],[1,20],[0,3],[1,1],[0,17],[1,1],[0,14],[1,1],[0,20],[-1,1],[0,17],[-1,1],[0,7],[-1,1],[1,26],[0,1],[1,1],[0,2],[1,1],[0,1],[1,13],[0,1],[1,1],[0,12],[1,1],[0,3],[-1,20],[1,24],[0,12],[1,1],[0,16],[1,1],[0,10],[1,1],[0,2],[1,13],[0,4],[1,1],[0,8],[1,1],[0,6],[1,1],[0,1],[1,1],[0,1],[1,1],[0,16],[1,1],[0,10],[1,1],[0,3],[1,15]],
  }
}

function buildCanyonSwitch() {
  const rows = [
    'OOOOOOOOOOOOOOOOOOOOOOOO',
    'O......................O',
    'O..#########2########..O',
    'O.###>######2######>##.O',
    'O.####..NNNNNNNN..####.O',
    'O.###m..N......N..v###.O',
    'O.####..N..######.3333.O',
    'O.1111..N..#####m.3333.O',
    'O.1111..N..####..#####.O',
    'O.####..NNNN###..####m.O',
    'O.####.....####..#####.O',
    'O.####.YY..####<<#####.O',
    'O.###F########<######..O',
    'O..##F###########......O',
    'O......................O',
    'OOOOOOOOOOOOOOOOOOOOOOOO',
  ]
  return {
    id: 'preset-canyon-switch',
    name: 'Canyon Switch',
    author: 'EditTrack',
    difficulty: 'Medium',
    theme: 'canyon',
    startDir: 3, // North(CP1) -> East(CP2) -> South(CP3) -> West to Finish
    settings: { speed: 5, grip: 6, laps: 2 },
    tiles: tilesFromAscii(rows, 3),
    replayInputs: [[-1,5],[0,23],[-1,1],[0,10],[-1,1],[0,3],[1,3],[0,2],[1,1],[0,14],[1,1],[0,9],[1,1],[0,3],[1,21],[0,1],[1,1],[0,14],[1,1],[0,16],[1,1],[0,8],[1,1],[0,6],[-1,1],[0,29],[-1,1],[0,14],[-1,1],[0,7],[1,31],[-1,1],[0,5],[-1,1],[0,9],[1,12],[0,6],[1,1],[0,10],[1,1],[0,7],[1,1],[0,51],[1,8],[0,2],[1,10],[0,2],[1,1],[0,6],[1,1],[0,6],[1,1],[0,2],[1,1],[0,1],[1,1],[0,17],[1,1],[0,10],[1,1],[0,4],[1,20],[0,8],[1,1],[0,18],[1,1],[0,11],[1,1],[0,33],[-1,1],[0,17],[-1,1],[0,8],[-1,1],[0,1],[1,32],[-1,1],[0,5],[-1,1],[0,9],[1,12],[0,7],[1,1],[0,11],[1,1],[0,6],[1,1],[0,51],[1,5]],
  }
}

function buildCandyLoop() {
  const rows = [
    'PPPPPPPPPPPPPPPPPPPPPPPP',
    'P......................P',
    'P..#######2##########..P',
    'P.#####>##2####>######.P',
    'P.####..IIIIIIII..####.P',
    'P.####..I......I..v###.P',
    'P.####..I.CCCC.I..####.P',
    'P.1111..I.C..C.I..3333.P',
    'P.1111..I.CCCC.I..3333.P',
    'P.####m.I......I..####.P',
    'P.####..II..IIII..####.P',
    'P.#####....m.....#####.P',
    'P.####<###F#####<#####.P',
    'P..#######F##########..P',
    'P......................P',
    'PPPPPPPPPPPPPPPPPPPPPPPP',
  ]
  return {
    id: 'preset-candy-loop',
    name: 'Candy Loop',
    author: 'EditTrack',
    difficulty: 'Medium',
    theme: 'candy',
    startDir: 2, // West -> North(CP1) -> East(CP2) -> South(CP3) -> Finish
    settings: { speed: 6, grip: 6, laps: 2 },
    tiles: tilesFromAscii(rows, 2),
    replayInputs: [[0,37],[1,1],[0,6],[1,33],[-1,5],[0,1],[-1,1],[0,12],[-1,1],[0,6],[-1,1],[0,1],[1,18],[0,3],[1,1],[0,8],[1,1],[0,7],[1,1],[0,41],[-1,1],[0,14],[-1,1],[0,4],[-1,1],[1,41],[0,1],[-1,14],[0,1],[-1,1],[0,5],[-1,1],[0,5],[-1,1],[0,2],[1,21],[0,7],[1,1],[0,17],[1,1],[0,12],[1,1],[0,41],[-1,1],[0,4],[1,30],[-1,2],[0,7],[-1,1],[0,12],[-1,1],[0,4],[1,16],[0,2],[1,1],[0,8],[1,1],[0,9],[1,1],[0,62],[-1,1],[1,37],[-1,10],[0,3],[-1,1],[0,6],[-1,1],[0,5],[-1,1],[0,1],[1,19],[0,4],[1,1],[0,17],[1,1],[0,14],[1,1],[0,6],[1,1],[0,5]],
  }
}

function buildNeonPrix() {
  const rows = [
    'CCCCCCCCCCCCCCCCCCCCCCCC',
    'C......................C',
    'C..######>###2#######..C',
    'C.###########2########.C',
    'C.####.MMMMMM.MMM.####.C',
    'C.####.M..........v###.C',
    'C.1111.M.######...3333.C',
    'C.1111.M.#######..3333.C',
    'C.####.M.####m###.####.C',
    'C.####...####.###.####.C',
    'C.#####..####.###.####.C',
    'C.####m..###...#######.C',
    'C.####<##F####<#######.C',
    'C..######F##########...C',
    'C......................C',
    'CCCCCCCCCCCCCCCCCCCCCCCC',
  ]
  return {
    id: 'preset-neon-prix',
    name: 'Neon Prix',
    author: 'EditTrack',
    difficulty: 'Hard',
    theme: 'neon',
    startDir: 2, // West -> North(CP1) -> East(CP2) -> South(CP3) -> Finish
    settings: { speed: 6, grip: 7, laps: 3 },
    tiles: tilesFromAscii(rows, 2),
    replayInputs: [[0,21],[1,1],[0,12],[1,1],[0,3],[1,25],[0,1],[1,1],[0,1],[1,1],[0,2],[1,1],[-1,4],[0,5],[-1,1],[0,10],[-1,1],[0,6],[1,17],[0,6],[1,1],[0,21],[1,1],[0,8],[1,1],[0,38],[1,22],[0,2],[1,1],[0,2],[1,1],[-1,2],[0,19],[-1,1],[0,8],[-1,1],[1,19],[0,8],[1,1],[0,24],[1,1],[0,11],[1,1],[0,37],[-1,1],[0,5],[1,32],[-1,7],[0,8],[-1,1],[0,8],[-1,1],[0,1],[1,17],[0,2],[1,1],[0,20],[1,1],[0,12],[1,1],[0,39],[1,22],[0,2],[1,1],[0,3],[1,1],[-1,1],[0,4],[-1,1],[0,17],[-1,1],[0,7],[1,18],[0,8],[1,1],[0,22],[1,1],[0,7],[1,1],[0,32],[-1,1],[0,1],[1,33],[-1,8],[0,9],[-1,1],[0,6],[-1,1],[1,17],[0,1],[1,1],[0,20],[1,1],[0,12],[1,1],[0,40],[1,22],[0,2],[1,1],[0,3],[1,1],[0,1],[-1,1],[0,9],[-1,1],[0,14],[-1,1],[0,5],[1,18],[0,3],[1,1],[0,23],[1,1],[0,15],[1,1],[0,15]],
  }
}

export const PRESET_TRACKS = [
  buildSunnyOval(),
  buildBoostHairpin(),
  buildCanyonSwitch(),
  buildCandyLoop(),
  buildNeonPrix(),
]

export function createBlankTrack(author = 'Racer') {
  const rows = [
    '........................',
    '........................',
    '....################....',
    '...##################...',
    '...###............###...',
    '...###............###...',
    '...111............333...',
    '...111............333...',
    '...###............###...',
    '...###............###...',
    '...###............###...',
    '...###............###...',
    '...########F#########...',
    '....#######F########....',
    '........................',
    '........................',
  ]
  return {
    id: `draft-${Date.now().toString(36)}`,
    name: 'My Circuit',
    author,
    difficulty: 'Easy',
    theme: 'meadow',
    startDir: 2,
    settings: { speed: 5, grip: 6, laps: 2 },
    tiles: tilesFromAscii(rows, 2),
    replayInputs: null,
  }
}
