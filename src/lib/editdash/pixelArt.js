/**
 * Pixel-art bitmap sprites ported from EditBird 2 (clouds, cactus, tap hand,
 * arrow, crayon, eraser) plus EditDash star & finish flag sprites.
 */
import { ERASER as PALETTE_ERASER, getColor, luminance } from './palette.js'

export const CLOUD = [
  '......WWWW......',
  '....WWWWWWWW....',
  '..WWWWWWWWWWWW..',
  '.WWWWWWWWWWWWWWW',
  'WWWWWWWWWWWWWWWW',
  '.BBBBBBBBBBBBBB.',
]

export const CLOUD_SMALL = [
  '..WWWW..',
  '.WWWWWW.',
  'WWWWWWWW',
  '.BBBBBB.',
]

export const CACTUS = [
  '...GG...',
  '..GLGG..',
  '..GLGG.G',
  'G.GLGG.G',
  'G.GLGGGG',
  'GGGLGG..',
  '..GLGG..',
  '..GLGG..',
  '..GGGG..',
]

export const HAND = [
  '....KK......',
  '...KWWK.....',
  '...KWWK.....',
  '...KWWKKK...',
  '...KWWKWWKK.',
  '.KKKWWKWWKWK',
  'KWWKWWWWWWWK',
  'KWWWWWWWWWWK',
  '.KWWWWWWWWWK',
  '..KWWWWWWWK.',
  '...KWWWWWK..',
  '....KKKKK...',
]

export const ARROW_UP = [
  '...RR...',
  '..RRRR..',
  '.RRRRRR.',
  'RRRRRRRR',
  '..RRRR..',
  '..RRRR..',
  '..RRRR..',
]

export const ERASER_ART = [
  '.........SSS......',
  '........SLLLS.....',
  '.......SLLLLLS....',
  '......SLLLLLLLS...',
  '.....SLLLLLLLLLT..',
  '....GWLLLLLLLLLLT.',
  '...GWWWLLLLLLLLSST',
  '..GWWWWWLLLLLLSSST',
  '.GWWWWWWWLLLLSSSST',
  'GgWWWWWWWWLLSSSST.',
  'GggWWWWWWWWSSSST..',
  'GgggWWWWWWggSST...',
  '.GgggWWWWggggT....',
  '..GgggWWggggG.....',
  '...GgggggggG......',
  '....GgggggG.......',
  '.....GgggG........',
  '......GGG.........',
]

export const CRAYON_ART = [
  '........XX....',
  '.......XXXX...',
  '......XXXXXX..',
  '.....XXXXXXXX.',
  '....XXXXXXXXXX',
  '...XXXXXXXXXXX',
  '..XXXXXXXXXXX.',
  '.XXXXXXXXXXX..',
  'WXXXXXXXXXX...',
  'WWXXXXXXXX....',
  'WWWXXXXXX.....',
  'XWWWXXXX......',
  'XXWWWXX.......',
  'XXXWWW........',
]

export const STAR = [
  '....OO....',
  '....YY....',
  '...YYYY...',
  'OOYYYYYYOO',
  '.OYYWWYYO.',
  '..YYYYYY..',
  '..YYOOYY..',
  '.YYO..OYY.',
  '.OO....OO.',
]

export const FLAG = [
  '.KKWWWWKK.',
  '.KKWWKKWW.',
  '.KKWWKKWW.',
  '.KKKKWWKK.',
  '.KKKKWWKK.',
  '.KK.......',
  '.KK.......',
  '.KK.......',
  '.KK.......',
  'KKKK......',
]

// Convenience aliases matching prompt names
export const ERASER = ERASER_ART
export const CRAYON = CRAYON_ART

export const DEFAULT_COLORS = {
  W: '#ffffff',
  B: '#d7eef8',
  G: '#3fa34d',
  L: '#7ccc6a',
  K: '#263238',
  R: '#e53935',
  C: '#ef9a9a',
  Y: '#fdd835',
  O: '#f57f17',
}

export function sizeOfPixelArt(rows, px) {
  return {
    width: (rows[0]?.length || 0) * px,
    height: rows.length * px,
  }
}

export function drawPixelArt(ctx, rows, x, y, px, extraColors = {}, alpha = 1.0) {
  if (!rows || !rows.length || alpha <= 0) return
  const prevAlpha = ctx.globalAlpha
  ctx.globalAlpha = prevAlpha * alpha
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    for (let c = 0; c < row.length; c++) {
      const ch = row[c]
      const col = extraColors[ch] ?? DEFAULT_COLORS[ch]
      if (!col) continue
      ctx.fillStyle = col
      ctx.fillRect(x + c * px, y + r * px, px + 0.35, px + 0.35)
    }
  }
  ctx.globalAlpha = prevAlpha
}

/**
 * Generates crisp inline SVG markup for a pixel-art crayon or eraser swatch
 * matching EditBird 2's CrayonButton.
 */
export function buildCrayonSvg(colorIndex) {
  const isEraser = colorIndex === PALETTE_ERASER
  const rows = isEraser ? ERASER_ART : CRAYON_ART
  const cols = rows[0].length
  const h = rows.length
  let extra
  if (isEraser) {
    extra = {
      L: '#9ed5fc',
      S: '#6aaaea',
      T: '#5595d8',
      W: '#fdfdfd',
      g: '#dcdddc',
      G: '#b4b6b6',
    }
  } else {
    const hex = getColor(colorIndex)
    const band = luminance(hex) > 0.9 ? '#c8c8c8' : '#fdfdfd'
    extra = { X: hex, W: band }
  }

  let rects = ''
  for (let r = 0; r < h; r++) {
    const row = rows[r]
    for (let c = 0; c < cols; c++) {
      const col = extra[row[c]]
      if (col) {
        rects += `<rect x="${c}" y="${r}" width="1.05" height="1.05" fill="${col}"/>`
      }
    }
  }
  return `<svg viewBox="0 0 ${cols} ${h}" shape-rendering="crispEdges" width="100%" height="100%" aria-hidden="true">${rects}</svg>`
}
