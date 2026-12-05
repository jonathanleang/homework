/**
 * Exact 15-color EditBird 2 palette and swatch UI ordering.
 * Index 0 is the Eraser; indices 1..14 match EditBird 2's crayon colors.
 */

export const ERASER = 0
export const COUNT = 15

export const NAMES = [
  'Eraser',
  'Red',
  'Blue',
  'Green',
  'Yellow',
  'Black',
  'Cyan',
  'Magenta',
  'Gray',
  'Orange',
  'Purple',
  'Pink',
  'Brown',
  'Lime',
  'White',
]

export const COLORS = [
  '#ffffff', // 0 Eraser
  '#e53935', // 1 Red
  '#42a5f5', // 2 Blue
  '#66bb6a', // 3 Green
  '#fdd835', // 4 Yellow
  '#212121', // 5 Black
  '#00bcd4', // 6 Cyan
  '#e91e63', // 7 Magenta
  '#9e9e9e', // 8 Gray
  '#ff9800', // 9 Orange
  '#9c27b0', // 10 Purple
  '#ff6ea8', // 11 Pink
  '#8d6e63', // 12 Brown
  '#cddc39', // 13 Lime
  '#fafafa', // 14 White
]

/** Order of the swatches in the editor: eraser first, then crayons in EditBird 2 order. */
export const UI_ORDER = [0, 5, 1, 8, 9, 14, 4, 13, 11, 3, 12, 2, 6, 7, 10]

export function clampColorIndex(index) {
  const n = Math.floor(Number(index) || 0)
  return Math.max(0, Math.min(COUNT - 1, n))
}

export function getColor(index) {
  return COLORS[clampColorIndex(index)]
}

export function hexToRgb(hex) {
  const clean = String(hex).replace('#', '')
  const num = parseInt(clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean, 16)
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  }
}

export function rgbToHex(r, g, b) {
  const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

export function darkenHex(hex, amount = 0.45) {
  const { r, g, b } = hexToRgb(hex)
  const f = Math.max(0, Math.min(1, 1 - amount))
  return rgbToHex(r * f, g * f, b * f)
}

export function lightenHex(hex, amount = 0.25) {
  const { r, g, b } = hexToRgb(hex)
  const f = Math.max(0, Math.min(1, amount))
  return rgbToHex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f)
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex)
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}
