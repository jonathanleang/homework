/**
 * EditBird 2-style scrolling backdrop renderer with 5 stage themes.
 * Ported from editbird2/scripts/scenery.gd: sky, drifting clouds, stepped pixel hills,
 * scrolling pixel cactus, and diagonal zigzag grass strip with top rim & soil line.
 */
import { CLOUD, CLOUD_SMALL, CACTUS, drawPixelArt, sizeOfPixelArt } from './pixelArt.js'

export const THEME_ORDER = ['sunny', 'sunset', 'candy', 'forest', 'neon']

export function getAvailableThemeOrder(unlockedRewards = []) {
  const list = [...THEME_ORDER]
  if (Array.isArray(unlockedRewards) && unlockedRewards.includes('galaxy_theme')) {
    list.push('galaxy')
  }
  return list
}

export const THEMES = {
  sunny: {
    id: 'sunny',
    name: 'Sunny',
    sky: '#8fdcf6',
    skyBottom: '#8fdcf6',
    hillFar: '#b9e7e0',
    hillNear: '#a6dccb',
    grassTop: '#4f9a2f',
    grass: '#8fd14f',
    grassStripe: '#b6e36a',
    soil: '#6fb33c',
    cloud: '#ffffff',
    cloudShade: '#d7eef8',
    cactusMain: '#3fa34d',
    cactusLight: '#7ccc6a',
    stars: false,
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    sky: '#ff8a65',
    skyBottom: '#ffd180',
    hillFar: '#df7888',
    hillNear: '#b55778',
    grassTop: '#5b3256',
    grass: '#87436b',
    grassStripe: '#ab5e86',
    soil: '#4a2545',
    cloud: '#fff3e0',
    cloudShade: '#ffccbc',
    cactusMain: '#4a2545',
    cactusLight: '#7e4a76',
    stars: false,
  },
  candy: {
    id: 'candy',
    name: 'Candy',
    sky: '#ffb8e0',
    skyBottom: '#ffe6f4',
    hillFar: '#f499ce',
    hillNear: '#e377ba',
    grassTop: '#c2185b',
    grass: '#f06292',
    grassStripe: '#f8bbd0',
    soil: '#ad1457',
    cloud: '#ffffff',
    cloudShade: '#f8bbd0',
    cactusMain: '#9c27b0',
    cactusLight: '#ce93d8',
    stars: false,
  },
  forest: {
    id: 'forest',
    name: 'Forest',
    sky: '#99e6b3',
    skyBottom: '#d8f8e1',
    hillFar: '#6bb8a8',
    hillNear: '#479481',
    grassTop: '#1f5c3e',
    grass: '#45a86e',
    grassStripe: '#71c992',
    soil: '#194a31',
    cloud: '#f4fff8',
    cloudShade: '#c6edd6',
    cactusMain: '#236b43',
    cactusLight: '#58b37c',
    stars: false,
  },
  neon: {
    id: 'neon',
    name: 'Neon',
    sky: '#100e2b',
    skyBottom: '#231854',
    hillFar: '#281e5c',
    hillNear: '#3b2880',
    grassTop: '#00e5ff',
    grass: '#1e1b4b',
    grassStripe: '#3730a3',
    soil: '#0c0a21',
    cloud: '#4338ca',
    cloudShade: '#312e81',
    cactusMain: '#00e5ff',
    cactusLight: '#f472b6',
    stars: true,
  },
  galaxy: {
    id: 'galaxy',
    name: 'Galaxy',
    sky: '#09031c',
    skyBottom: '#351264',
    hillFar: '#2a0f52',
    hillNear: '#4c1d95',
    grassTop: '#ff6ea8',
    grass: '#1e103d',
    grassStripe: '#5b21b6',
    soil: '#0b041c',
    cloud: '#7c3aed',
    cloudShade: '#4c1d95',
    cactusMain: '#f472b6',
    cactusLight: '#38bdf8',
    stars: true,
    nebula: true,
    rewardId: 'galaxy_theme',
  },
}

// Deterministic seeded clouds mirroring scenery.gd (seed = 7)
const CLOUDS = [
  { x: 0.11, y: 0.14, small: false, speed: 8.5 },
  { x: 0.34, y: 0.32, small: true, speed: 12.2 },
  { x: 0.56, y: 0.11, small: false, speed: 7.4 },
  { x: 0.78, y: 0.42, small: true, speed: 13.6 },
  { x: 0.22, y: 0.48, small: false, speed: 9.8 },
  { x: 0.89, y: 0.21, small: true, speed: 11.1 },
]

const NIGHT_STARS = [
  { x: 0.08, y: 0.12, p: 0.2 },
  { x: 0.19, y: 0.26, p: 1.4 },
  { x: 0.31, y: 0.09, p: 2.5 },
  { x: 0.44, y: 0.22, p: 0.8 },
  { x: 0.58, y: 0.16, p: 3.1 },
  { x: 0.67, y: 0.34, p: 1.9 },
  { x: 0.79, y: 0.11, p: 0.5 },
  { x: 0.91, y: 0.27, p: 2.2 },
  { x: 0.14, y: 0.41, p: 3.6 },
  { x: 0.51, y: 0.38, p: 1.1 },
  { x: 0.85, y: 0.44, p: 2.9 },
]

function fposmod(a, b) {
  return ((a % b) + b) % b
}

export function getTheme(themeId) {
  return THEMES[themeId] || THEMES.sunny
}

function drawHills(ctx, width, height, gy, px, color, steps, heightFrac, shift) {
  const top = gy - height * heightFrac
  const maxH = gy - top
  let x = -fposmod(shift, px)
  ctx.fillStyle = color
  const stepSpan = Math.max(40, width / steps)
  while (x < width + px) {
    const t = (x + shift) / stepSpan
    const h = (0.55 + 0.45 * Math.abs(Math.sin(t * Math.PI * 0.5))) * maxH
    const yy = Math.round((gy - h) / px) * px
    ctx.fillRect(x, yy, px + 0.5, gy - yy + 0.5)
    x += px
  }
}

/**
 * Renders the full EditBird 2-style backdrop onto a 2D canvas context.
 */
export function drawScenery(ctx, width, height, groundY, scrollPx = 0, timeSec = 0, themeId = 'sunny') {
  const theme = getTheme(themeId)
  const px = Math.max(3, Math.round(height / 145))

  // Sky
  if (theme.sky === theme.skyBottom) {
    ctx.fillStyle = theme.sky
    ctx.fillRect(0, 0, width, groundY + 1)
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, groundY)
    grad.addColorStop(0, theme.sky)
    grad.addColorStop(1, theme.skyBottom)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, groundY + 1)
  }

  // Twinkling pixel stars for Neon & Galaxy themes
  if (theme.stars) {
    if (theme.nebula) {
      // Cosmic nebula ribbons for unlocked Galaxy theme
      const nebColors = ['rgba(236, 72, 153, 0.16)', 'rgba(56, 189, 248, 0.15)', 'rgba(168, 85, 247, 0.18)']
      for (let i = 0; i < 3; i++) {
        const nx = fposmod(width * (0.2 + i * 0.34) - scrollPx * 0.04, width + 180) - 90
        const ny = groundY * (0.22 + i * 0.18)
        ctx.fillStyle = nebColors[i]
        ctx.beginPath()
        ctx.ellipse(nx, ny, width * 0.24, groundY * 0.14, (i - 1) * 0.25, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    const starColors = theme.nebula
      ? ['#ffffff', '#fde047', '#38bdf8', '#f472b6', '#c084fc']
      : ['#ffffff']
    for (let idx = 0; idx < NIGHT_STARS.length; idx++) {
      const s = NIGHT_STARS[idx]
      const alpha = 0.45 + 0.55 * Math.sin(timeSec * 3.0 + s.p)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.fillStyle = starColors[idx % starColors.length]
      const sx = fposmod(s.x * width - scrollPx * 0.05, width)
      const sy = Math.round((s.y * groundY) / px) * px
      ctx.fillRect(sx, sy, px, px)
      if (theme.nebula && idx % 3 === 0) {
        // Little pixel twinkle cross
        ctx.fillRect(sx - px, sy, px * 3, px * 0.5)
        ctx.fillRect(sx, sy - px, px * 0.5, px * 3)
      }
      ctx.restore()
    }
  }

  // Drifting pixel clouds
  const cloudPalette = { W: theme.cloud, B: theme.cloudShade }
  for (const c of CLOUDS) {
    const rows = c.small ? CLOUD_SMALL : CLOUD
    const size = sizeOfPixelArt(rows, px)
    const span = width + size.width * 2
    const cx = fposmod(c.x * span - timeSec * c.speed - scrollPx * 0.15, span) - size.width
    const cy = Math.round((c.y * groundY) / px) * px
    drawPixelArt(ctx, rows, cx, cy, px, cloudPalette)
  }

  // Two parallax layers of stepped pixel hills
  drawHills(ctx, width, height, groundY, px, theme.hillFar, 9.0, 0.13, scrollPx * 0.2)
  drawHills(ctx, width, height, groundY, px, theme.hillNear, 5.0, 0.19, scrollPx * 0.35)

  // Scrolling pixel cactus standing on the grass
  const cactusSize = sizeOfPixelArt(CACTUS, px)
  const cactusSpan = width + cactusSize.width * 5
  const cactusX = fposmod(width * 0.18 - scrollPx * 0.65, cactusSpan) - cactusSize.width
  drawPixelArt(
    ctx,
    CACTUS,
    cactusX,
    groundY - cactusSize.height + px,
    px,
    { G: theme.cactusMain, L: theme.cactusLight }
  )

  // Scrolling diagonal zigzag grass strip
  const grassH = Math.max(0, height - groundY)
  ctx.fillStyle = theme.grass
  ctx.fillRect(0, groundY, width, grassH)

  const stripe = px * 4
  const shift = fposmod(scrollPx, stripe * 2)
  ctx.fillStyle = theme.grassStripe
  let y = groundY + px * 2
  while (y < height) {
    const row = Math.floor((y - groundY) / px)
    const dir = Math.floor(row / 8) % 2 === 0 ? 1 : -1
    let x = -stripe * 2 - shift + (row % 8) * px * dir
    while (x < width + stripe) {
      ctx.fillRect(x, y, stripe, px + 0.35)
      x += stripe * 2
    }
    y += px
  }

  // Top dark grass rim and bottom soil border
  ctx.fillStyle = theme.grassTop
  ctx.fillRect(0, groundY, width, px * 2)
  ctx.fillStyle = theme.soil
  ctx.fillRect(0, Math.max(groundY + px * 2, height - px * 2), width, px * 2)
}
