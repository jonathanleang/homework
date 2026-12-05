/**
 * Shared Canvas 2D vertical tower renderer for EditClimb.
 * Reuses EditBird 2's pixel-art clouds, stars, flags, and 15-color crayon palette.
 */
import { getColor, darkenHex, lightenHex } from '../editdash/palette.js'
import { CLOUD, CLOUD_SMALL, STAR, FLAG, drawPixelArt, sizeOfPixelArt } from '../editdash/pixelArt.js'
import {
  GRID_COLS,
  DEBRIS_LIFETIME,
  getClimbTheme,
  getMovingPlatformCenterX,
} from './climbSim.js'

const CLOUDS = [
  { x: 0.12, y: 0.15, small: false, speed: 7.5 },
  { x: 0.65, y: 0.28, small: true, speed: 10.5 },
  { x: 0.35, y: 0.48, small: false, speed: 6.8 },
  { x: 0.82, y: 0.64, small: true, speed: 12.0 },
  { x: 0.18, y: 0.82, small: false, speed: 8.8 },
]

const BG_STARS = [
  { x: 0.09, y: 0.11, p: 0.3 },
  { x: 0.24, y: 0.23, p: 1.5 },
  { x: 0.41, y: 0.08, p: 2.4 },
  { x: 0.56, y: 0.31, p: 0.9 },
  { x: 0.72, y: 0.16, p: 3.1 },
  { x: 0.88, y: 0.28, p: 1.8 },
  { x: 0.16, y: 0.55, p: 2.9 },
  { x: 0.47, y: 0.62, p: 0.5 },
  { x: 0.79, y: 0.49, p: 3.7 },
  { x: 0.92, y: 0.75, p: 1.2 },
  { x: 0.31, y: 0.84, p: 2.1 },
]

function fposmod(a, b) {
  return ((a % b) + b) % b
}

export function computeClimbViewport(width, height) {
  // Portrait tower shaft centered cleanly inside widescreen or iPad container
  const shaftW = Math.min(width - 16, Math.max(330, Math.round(height * 0.78)))
  const tilePx = Math.max(22, Math.floor(shaftW / GRID_COLS))
  const boardW = tilePx * GRID_COLS
  const offsetX = Math.floor((width - boardW) * 0.5)
  const visibleRows = height / tilePx
  return { tilePx, boardW, offsetX, visibleRows }
}

/**
 * Draws scrolling EditBird 2 vertical sky, clouds, stars, and bottom grass ground.
 */
export function drawClimbScenery(ctx, width, height, cameraY, tilePx, timeSec, themeId, maxHeight = 60) {
  const theme = getClimbTheme(themeId)
  const px = Math.max(3, Math.round(height / 150))

  // Vertical sky gradient shifting richer as you climb higher
  const grad = ctx.createLinearGradient(0, 0, 0, height)
  grad.addColorStop(0, theme.skyTop)
  grad.addColorStop(0.55, theme.skyMid)
  grad.addColorStop(1, theme.skyBottom)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, width, height)

  // Twinkling stars (always in space/clouds, or at high altitude!)
  const altRatio = Math.min(1, cameraY / Math.max(20, maxHeight * 0.75))
  if (theme.stars || altRatio > 0.45) {
    const starVis = theme.stars ? 1.0 : (altRatio - 0.45) / 0.55
    for (const s of BG_STARS) {
      const alpha = starVis * (0.4 + 0.6 * Math.sin(timeSec * 3.1 + s.p))
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`
      const sx = Math.round((s.x * width) / px) * px
      const sy = fposmod(s.y * height + cameraY * tilePx * 0.14, height)
      ctx.fillRect(sx, sy, px, px)
    }
  }

  // Vertical parallax drifting EditBird 2 pixel clouds
  const cloudPalette = { W: theme.cloud, B: theme.cloudShade }
  for (const c of CLOUDS) {
    const rows = c.small ? CLOUD_SMALL : CLOUD
    const sz = sizeOfPixelArt(rows, px)
    const spanX = width + sz.width * 2
    const cx = fposmod(c.x * spanX + timeSec * c.speed, spanX) - sz.width
    const spanY = height + sz.height * 2
    const cy = fposmod(c.y * spanY + cameraY * tilePx * 0.25, spanY) - sz.height
    drawPixelArt(ctx, rows, cx, cy, px, cloudPalette)
  }

  // Bottom EditBird grass floor when near row 0
  const floorScreenY = height - (0 - cameraY) * tilePx - tilePx * 0.55
  if (floorScreenY < height + 40) {
    ctx.fillStyle = theme.grass
    ctx.fillRect(0, floorScreenY, width, height - floorScreenY + 40)
    ctx.fillStyle = theme.grassTop
    ctx.fillRect(0, floorScreenY, width, px * 2)
    // Diagonal grass stripes
    ctx.fillStyle = theme.grassStripe
    const stripe = px * 4
    for (let x = -stripe; x < width + stripe; x += stripe * 2) {
      ctx.fillRect(x, floorScreenY + px * 2, stripe, px * 2)
    }
  }
}

/**
 * Draws a 12x12 pixel climber centered horizontally at cx, with feet at footY.
 */
export function drawClimber(ctx, grid, cx, footY, size, options = {}) {
  const { facing = 1, squash = 0, alpha = 1.0, jetpacking = false, timeSec = 0 } = options
  if (!Array.isArray(grid) || !grid.length || alpha <= 0) return
  const n = grid.length
  const cell = size / n
  const sx = facing * (1 + squash * 0.18)
  const sy = 1 - squash * 0.16

  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(cx, footY)
  ctx.scale(sx, sy)

  // Jetpack flames underneath feet
  if (jetpacking) {
    const flick = 0.8 + 0.35 * Math.sin(timeSec * 45)
    ctx.fillStyle = '#ff9800'
    ctx.beginPath()
    ctx.moveTo(-size * 0.28, -size * 0.06)
    ctx.lineTo(0, size * (0.58 * flick))
    ctx.lineTo(size * 0.28, -size * 0.06)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#fdd835'
    ctx.beginPath()
    ctx.moveTo(-size * 0.15, -size * 0.06)
    ctx.lineTo(0, size * (0.36 * flick))
    ctx.lineTo(size * 0.15, -size * 0.06)
    ctx.closePath()
    ctx.fill()
  }

  const half = size * 0.5
  for (let r = 0; r < n; r++) {
    const row = grid[r]
    for (let c = 0; c < n; c++) {
      const idx = row[c]
      if (!idx) continue
      const hex = getColor(idx)
      const x = -half + c * cell
      const y = -size + r * cell
      ctx.fillStyle = darkenHex(hex, 0.34)
      ctx.fillRect(x, y, cell + 0.35, cell + 0.35)
      ctx.fillStyle = hex
      const pad = Math.max(0.45, cell * 0.09)
      ctx.fillRect(x + pad, y + pad, Math.max(0.8, cell - pad * 2 + 0.25), Math.max(0.8, cell - pad * 2 + 0.25))
    }
  }
  ctx.restore()
}

function drawPlatformBar(ctx, cx, topY, tilePx, colorIdx, kind = 'platform') {
  const w = tilePx * 1.44
  const h = Math.max(10, Math.round(tilePx * 0.42))
  const x = cx - w * 0.5
  const hex = getColor(colorIdx || 3)
  const dark = darkenHex(hex, 0.38)
  const light = lightenHex(hex, 0.32)

  ctx.save()
  // Crisp EditBird white outer rim
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(x - 2, topY - 2, w + 4, h + 4, 7)
  ctx.fill()

  ctx.fillStyle = dark
  ctx.beginPath()
  ctx.roundRect(x, topY, w, h, 5)
  ctx.fill()

  ctx.fillStyle = hex
  ctx.beginPath()
  ctx.roundRect(x + 2, topY + 2, w - 4, h - 5, 4)
  ctx.fill()

  ctx.fillStyle = light
  ctx.fillRect(x + 4, topY + 2, w - 8, Math.max(2, h * 0.22))

  if (kind === 'crumbly') {
    // Zigzag crack lines
    ctx.strokeStyle = '#3e2723'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx - w * 0.18, topY + 2)
    ctx.lineTo(cx - w * 0.08, topY + h * 0.55)
    ctx.lineTo(cx - w * 0.16, topY + h - 2)
    ctx.moveTo(cx + w * 0.14, topY + 2)
    ctx.lineTo(cx + w * 0.22, topY + h * 0.6)
    ctx.lineTo(cx + w * 0.12, topY + h - 2)
    ctx.stroke()
  } else if (kind === 'moving') {
    // Left/Right glide arrows
    ctx.fillStyle = '#ffffff'
    ctx.font = `700 ${Math.max(9, Math.floor(h * 0.8))}px "Pixelify Sans", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('◄ ►', cx, topY + h * 0.52)
  } else if (kind === 'spring') {
    // Coiled spring pad sitting on top
    const sw = tilePx * 0.68
    const sh = tilePx * 0.36
    ctx.strokeStyle = '#cfd8dc'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(cx - sw * 0.3, topY)
    ctx.lineTo(cx + sw * 0.3, topY - sh * 0.4)
    ctx.lineTo(cx - sw * 0.3, topY - sh * 0.78)
    ctx.stroke()
    ctx.fillStyle = '#e53935'
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(cx - sw * 0.5, topY - sh - 3, sw, Math.max(6, sh * 0.45), 4)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}

function drawJetpackPickup(ctx, cx, cy, tilePx, timeSec) {
  const bob = Math.sin(timeSec * 5 + cx * 0.05) * tilePx * 0.1
  const y = cy + bob
  const w = tilePx * 0.56
  const h = tilePx * 0.68
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.roundRect(cx - w * 0.5 - 2, y - h * 0.5 - 2, w + 4, h + 4, 6)
  ctx.fill()
  // Twin rocket canisters
  ctx.fillStyle = '#e53935'
  ctx.fillRect(cx - w * 0.46, y - h * 0.38, w * 0.38, h * 0.76)
  ctx.fillRect(cx + w * 0.08, y - h * 0.38, w * 0.38, h * 0.76)
  // Cyan caps & yellow belt
  ctx.fillStyle = '#00e5ff'
  ctx.fillRect(cx - w * 0.46, y - h * 0.46, w * 0.38, h * 0.18)
  ctx.fillRect(cx + w * 0.08, y - h * 0.46, w * 0.38, h * 0.18)
  ctx.fillStyle = '#fdd835'
  ctx.fillRect(cx - w * 0.46, y - h * 0.05, w * 0.92, h * 0.18)
  ctx.restore()
}

function drawSpikyMonster(ctx, cx, cy, tilePx, colorIdx, timeSec) {
  const r = tilePx * 0.42
  const hex = getColor(colorIdx || 1)
  const dark = darkenHex(hex, 0.38)
  const bob = Math.sin(timeSec * 6 + cx * 0.1) * tilePx * 0.06
  const y = cy + bob
  ctx.save()
  // Outer spikes
  ctx.fillStyle = '#ffffff'
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8 + timeSec * 1.4
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * r * 1.32, y + Math.sin(a) * r * 1.32)
    ctx.lineTo(cx + Math.cos(a + 0.35) * r * 0.72, y + Math.sin(a + 0.35) * r * 0.72)
    ctx.lineTo(cx + Math.cos(a - 0.35) * r * 0.72, y + Math.sin(a - 0.35) * r * 0.72)
    ctx.closePath()
    ctx.fill()
  }
  // Body
  ctx.beginPath()
  ctx.arc(cx, y, r, 0, Math.PI * 2)
  ctx.fillStyle = dark
  ctx.fill()
  ctx.beginPath()
  ctx.arc(cx, y, r * 0.84, 0, Math.PI * 2)
  ctx.fillStyle = hex
  ctx.fill()
  // Grumpy pixel eyes
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(cx - r * 0.44, y - r * 0.24, r * 0.32, r * 0.32)
  ctx.fillRect(cx + r * 0.12, y - r * 0.24, r * 0.32, r * 0.32)
  ctx.fillStyle = '#212121'
  ctx.fillRect(cx - r * 0.32, y - r * 0.16, r * 0.16, r * 0.18)
  ctx.fillRect(cx + r * 0.2, y - r * 0.16, r * 0.16, r * 0.18)
  ctx.restore()
}

function drawSummitBanner(ctx, offsetX, boardW, screenY, tilePx) {
  const sq = Math.max(8, Math.round(tilePx * 0.32))
  const cols = Math.ceil(boardW / sq)
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(offsetX - 3, screenY - sq - 3, boardW + 6, sq * 2 + 6)
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#212121' : '#ffffff'
      const w = Math.min(sq, offsetX + boardW - (offsetX + c * sq))
      ctx.fillRect(offsetX + c * sq, screenY - sq + r * sq, w, sq)
    }
  }
  const fpx = Math.max(2, tilePx / 10)
  drawPixelArt(ctx, FLAG, offsetX + boardW * 0.5 - FLAG[0].length * fpx * 0.5, screenY - sq - FLAG.length * fpx, fpx)
  ctx.restore()
}

/**
 * Renders the full playable / replaying / explore EditClimb vertical scene.
 */
export function renderClimbWorld(ctx, {
  width,
  height,
  sim,
  ghostSim = null,
  heroGrid,
  debris = [],
  timeSec = 0,
}) {
  const vp = computeClimbViewport(width, height)
  const { tilePx, boardW, offsetX } = vp
  const baseBottomY = height - tilePx * 0.55

  const worldToScreenY = (wy) => baseBottomY - (wy - sim.cameraY) * tilePx
  const worldToScreenX = (wx) => offsetX + wx * tilePx

  // 1. Vertical scrolling EditBird 2 scenery
  drawClimbScenery(ctx, width, height, sim.cameraY, tilePx, timeSec, sim.tower.theme, sim.tower.height)

  // Subtle tower shaft edges so wrap-around bounds are crystal clear
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)'
  ctx.fillRect(0, 0, offsetX, height)
  ctx.fillRect(offsetX + boardW, 0, width - (offsetX + boardW), height)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  ctx.fillRect(offsetX - 2, 0, 2, height)
  ctx.fillRect(offsetX + boardW, 0, 2, height)

  // 2. Summit finish line banner
  const goalScreenY = worldToScreenY(sim.tower.goalRow)
  if (goalScreenY > -80 && goalScreenY < height + 80) {
    drawSummitBanner(ctx, offsetX, boardW, goalScreenY, tilePx)
  }

  // 3. Platforms
  for (let i = 0; i < sim.platforms.length; i++) {
    const p = sim.platforms[i]
    if (p.type === 'crumbly' && sim.brokenIds.has(p.id)) continue
    const topY = worldToScreenY(p.row + 0.42)
    if (topY < -tilePx * 2 || topY > height + tilePx * 2) continue
    const cx = p.type === 'moving'
      ? worldToScreenX(getMovingPlatformCenterX(p.col, p.row, sim.tick))
      : worldToScreenX(p.col + 0.5)
    drawPlatformBar(ctx, cx, topY, tilePx, p.colorIdx, p.type)
  }

  // 4. Pickups (stars & jetpacks)
  for (let i = 0; i < sim.pickups.length; i++) {
    const pk = sim.pickups[i]
    if (sim.collectedIds.has(pk.id)) continue
    const sy = worldToScreenY(pk.row + 0.5)
    if (sy < -tilePx * 2 || sy > height + tilePx * 2) continue
    const sx = worldToScreenX(pk.col + 0.5)
    if (pk.type === 'star') {
      const bob = Math.sin(timeSec * 5 + pk.col) * tilePx * 0.09
      const spx = Math.max(2, tilePx / 10.5)
      const sw = STAR[0].length * spx
      const sh = STAR.length * spx
      drawPixelArt(ctx, STAR, sx - sw * 0.5, sy - sh * 0.5 + bob, spx)
    } else if (pk.type === 'jetpack') {
      drawJetpackPickup(ctx, sx, sy, tilePx, timeSec)
    }
  }

  // 5. Spiky monsters
  for (let i = 0; i < sim.monsters.length; i++) {
    const m = sim.monsters[i]
    const sy = worldToScreenY(m.row + 0.5)
    if (sy < -tilePx * 2 || sy > height + tilePx * 2) continue
    drawSpikyMonster(ctx, worldToScreenX(m.col + 0.5), sy, tilePx, m.colorIdx, timeSec)
  }

  const heroSize = tilePx * 1.05

  // 6. Ghost climber (40% alpha)
  if (ghostSim && ghostSim.status !== 'crashed') {
    const gy = worldToScreenY(ghostSim.y)
    if (gy > -tilePx * 2 && gy < height + tilePx * 2) {
      drawClimber(ctx, heroGrid, worldToScreenX(ghostSim.x), gy, heroSize, {
        facing: ghostSim.facing,
        squash: ghostSim.squash,
        alpha: 0.4,
        jetpacking: ghostSim.jetpackTimer > 0,
        timeSec,
      })
    }
  }

  // 7. Player climber (hidden once crashed so debris explosion pops!)
  if (sim.status !== 'crashed') {
    drawClimber(ctx, heroGrid, worldToScreenX(sim.x), worldToScreenY(sim.y), heroSize, {
      facing: sim.facing,
      squash: sim.squash,
      alpha: 1.0,
      jetpacking: sim.jetpackTimer > 0,
      timeSec,
    })
  }

  // 8. Crash debris & crumble shards
  for (let i = 0; i < debris.length; i++) {
    const d = debris[i]
    const t = Math.min(1, d.age / DEBRIS_LIFETIME)
    const alpha = 1 - t * t
    if (alpha <= 0) continue
    const sx = worldToScreenX(d.x)
    const sy = worldToScreenY(d.y)
    const sz = d.size * tilePx
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(sx, sy)
    ctx.rotate(d.rot)
    ctx.fillStyle = d.edge
    ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz)
    ctx.fillStyle = d.color
    ctx.fillRect(-sz * 0.36, -sz * 0.36, sz * 0.72, sz * 0.72)
    ctx.restore()
  }

  return vp
}

/**
 * Renders the vertically scrollable Draw Tower editor canvas.
 */
export function renderTowerEditor(ctx, {
  width,
  height,
  tower,
  scrollRow = 0,
  hoverCell = null,
  timeSec = 0,
}) {
  const vp = computeClimbViewport(width, height)
  const { tilePx, boardW, offsetX, visibleRows } = vp
  const baseBottomY = height - tilePx * 0.5

  const worldToScreenY = (wy) => baseBottomY - (wy - scrollRow) * tilePx
  const worldToScreenX = (wx) => offsetX + wx * tilePx

  drawClimbScenery(ctx, width, height, scrollRow, tilePx, timeSec, tower.theme, tower.height)

  ctx.fillStyle = 'rgba(15, 23, 42, 0.22)'
  ctx.fillRect(0, 0, offsetX, height)
  ctx.fillRect(offsetX + boardW, 0, width - (offsetX + boardW), height)

  // Grid lines for visible rows
  const minRow = Math.max(0, Math.floor(scrollRow) - 1)
  const maxRow = Math.min(tower.height, Math.ceil(scrollRow + visibleRows) + 2)

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)'
  ctx.lineWidth = 1
  for (let c = 0; c <= GRID_COLS; c++) {
    const x = offsetX + c * tilePx + 0.5
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let r = minRow; r <= maxRow; r++) {
    const y = worldToScreenY(r) + 0.5
    ctx.beginPath()
    ctx.moveTo(offsetX, y)
    ctx.lineTo(offsetX + boardW, y)
    ctx.stroke()
    if (r % 5 === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.font = '700 11px "Pixelify Sans", sans-serif'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillText(`R${r}`, offsetX - 6, y - tilePx * 0.5)
    }
  }

  // Summit line
  const goalScreenY = worldToScreenY(tower.goalRow)
  if (goalScreenY > -80 && goalScreenY < height + 80) {
    drawSummitBanner(ctx, offsetX, boardW, goalScreenY, tilePx)
  }

  // Draw all visible tower tiles
  for (let i = 0; i < tower.tiles.length; i++) {
    const [col, row, type, colorIdx] = tower.tiles[i]
    if (row < minRow - 1 || row > maxRow + 1) continue
    const sx = worldToScreenX(col + 0.5)
    if (type === 'platform' || type === 'crumbly' || type === 'moving' || type === 'spring') {
      drawPlatformBar(ctx, sx, worldToScreenY(row + 0.42), tilePx, colorIdx, type)
    } else if (type === 'star') {
      const spx = Math.max(2, tilePx / 10.5)
      const sw = STAR[0].length * spx
      const sh = STAR.length * spx
      drawPixelArt(ctx, STAR, sx - sw * 0.5, worldToScreenY(row + 0.5) - sh * 0.5, spx)
    } else if (type === 'jetpack') {
      drawJetpackPickup(ctx, sx, worldToScreenY(row + 0.5), tilePx, timeSec)
    } else if (type === 'monster') {
      drawSpikyMonster(ctx, sx, worldToScreenY(row + 0.5), tilePx, colorIdx, timeSec)
    }
  }

  if (hoverCell && hoverCell.col >= 0 && hoverCell.col < GRID_COLS && hoverCell.row >= 1 && hoverCell.row < tower.height) {
    ctx.strokeStyle = '#fdd835'
    ctx.lineWidth = 3
    ctx.strokeRect(
      offsetX + hoverCell.col * tilePx + 1.5,
      worldToScreenY(hoverCell.row + 1) + 1.5,
      tilePx - 3,
      tilePx - 3
    )
  }

  return { tilePx, boardW, offsetX, baseBottomY, visibleRows }
}
