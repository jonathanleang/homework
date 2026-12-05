/**
 * Shared Canvas 2D world renderer for EditDash (used by Title, Play, Replay,
 * Explore live feed, and Draw Stage editor so zero rendering logic is duplicated).
 */
import { getColor, darkenHex, lightenHex } from './palette.js'
import { drawScenery } from './scenery.js'
import { STAR, FLAG, HAND, drawPixelArt } from './pixelArt.js'
import { DEBRIS_LIFETIME, GRID_ROWS } from './dashSim.js'

/**
 * Draws a 12x12 pixel hero centered at (cx, cy) with side length `size` and clockwise angleDeg.
 */
export function drawHero(ctx, grid, cx, cy, size, angleDeg = 0, alpha = 1.0) {
  if (!Array.isArray(grid) || !grid.length || alpha <= 0) return
  const n = grid.length
  const cell = size / n
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(cx, cy)
  if (angleDeg) ctx.rotate((angleDeg * Math.PI) / 180)
  const half = size * 0.5
  for (let r = 0; r < n; r++) {
    const row = grid[r]
    for (let c = 0; c < n; c++) {
      const idx = row[c]
      if (!idx) continue
      const hex = getColor(idx)
      const x = -half + c * cell
      const y = -half + r * cell
      // EditBird 2 style pixel cell with subtle crisp inner bevel
      ctx.fillStyle = darkenHex(hex, 0.35)
      ctx.fillRect(x, y, cell + 0.4, cell + 0.4)
      ctx.fillStyle = hex
      const pad = Math.max(0.5, cell * 0.1)
      ctx.fillRect(x + pad, y + pad, Math.max(1, cell - pad * 2 + 0.3), Math.max(1, cell - pad * 2 + 0.3))
    }
  }
  ctx.restore()
}

/**
 * Draws a single tile at pixel position (px, py) with tile size `tilePx`.
 * Note: py is the TOP edge of the tile in canvas coordinates!
 */
export function drawTile(ctx, type, colorIdx, px, py, tilePx, timeSec = 0, options = {}) {
  const { collected = false, used = false } = options
  const hex = getColor(colorIdx || 1)
  const dark = darkenHex(hex, 0.38)
  const light = lightenHex(hex, 0.28)
  const bw = Math.max(2, Math.round(tilePx * 0.08))

  switch (type) {
    case 'block': {
      ctx.fillStyle = dark
      ctx.fillRect(px, py, tilePx + 0.5, tilePx + 0.5)
      ctx.fillStyle = hex
      ctx.fillRect(px + bw, py + bw, tilePx - bw * 2, tilePx - bw * 2)
      // Top-left chunky highlight
      ctx.fillStyle = light
      ctx.fillRect(px + bw, py + bw, tilePx - bw * 2, Math.max(2, bw))
      ctx.fillRect(px + bw, py + bw, Math.max(2, bw), tilePx - bw * 2)
      // Subtle inner square accent
      ctx.fillStyle = 'rgba(255,255,255,0.18)'
      const inset = Math.round(tilePx * 0.28)
      ctx.fillRect(px + inset, py + inset, tilePx - inset * 2, tilePx - inset * 2)
      break
    }
    case 'spike': {
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(px + tilePx * 0.5, py + tilePx * 0.1)
      ctx.lineTo(px + tilePx * 0.92, py + tilePx)
      ctx.lineTo(px + tilePx * 0.08, py + tilePx)
      ctx.closePath()
      ctx.fillStyle = hex
      ctx.fill()
      ctx.lineWidth = Math.max(2, tilePx * 0.07)
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
      // Inner highlight triangle
      ctx.beginPath()
      ctx.moveTo(px + tilePx * 0.5, py + tilePx * 0.32)
      ctx.lineTo(px + tilePx * 0.72, py + tilePx * 0.88)
      ctx.lineTo(px + tilePx * 0.28, py + tilePx * 0.88)
      ctx.closePath()
      ctx.fillStyle = dark
      ctx.fill()
      ctx.restore()
      break
    }
    case 'spike_down': {
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(px + tilePx * 0.5, py + tilePx * 0.9)
      ctx.lineTo(px + tilePx * 0.92, py)
      ctx.lineTo(px + tilePx * 0.08, py)
      ctx.closePath()
      ctx.fillStyle = hex
      ctx.fill()
      ctx.lineWidth = Math.max(2, tilePx * 0.07)
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(px + tilePx * 0.5, py + tilePx * 0.68)
      ctx.lineTo(px + tilePx * 0.72, py + tilePx * 0.12)
      ctx.lineTo(px + tilePx * 0.28, py + tilePx * 0.12)
      ctx.closePath()
      ctx.fillStyle = dark
      ctx.fill()
      ctx.restore()
      break
    }
    case 'pad': {
      const h = tilePx * 0.34
      const pulse = 1 + 0.08 * Math.sin(timeSec * 8)
      ctx.save()
      // Glow halo
      ctx.fillStyle = 'rgba(253, 216, 53, 0.35)'
      ctx.beginPath()
      ctx.ellipse(px + tilePx * 0.5, py + tilePx - h * 0.3, tilePx * 0.48 * pulse, h * 0.85, 0, Math.PI, 0)
      ctx.fill()
      // Bounce arch
      ctx.fillStyle = '#fdd835'
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = Math.max(2, tilePx * 0.06)
      ctx.beginPath()
      ctx.ellipse(px + tilePx * 0.5, py + tilePx, tilePx * 0.42, h, 0, Math.PI, 0)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      // Base strip
      ctx.fillStyle = '#ff9800'
      ctx.fillRect(px + tilePx * 0.1, py + tilePx - bw * 1.4, tilePx * 0.8, bw * 1.4)
      ctx.restore()
      break
    }
    case 'orb': {
      const cx = px + tilePx * 0.5
      const cy = py + tilePx * 0.5
      const pulse = 1 + 0.1 * Math.sin(timeSec * 7)
      const r = tilePx * 0.36 * pulse
      ctx.save()
      ctx.globalAlpha = used ? 0.35 : 1
      // Outer ring glow
      ctx.beginPath()
      ctx.arc(cx, cy, r * 1.32, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)'
      ctx.fill()
      // Main bright ring
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fillStyle = colorIdx === 6 ? '#00bcd4' : '#fdd835'
      ctx.fill()
      ctx.lineWidth = Math.max(2.5, tilePx * 0.09)
      ctx.strokeStyle = '#ffffff'
      ctx.stroke()
      // Inner sparkle
      ctx.beginPath()
      ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2)
      ctx.fillStyle = '#ffffff'
      ctx.fill()
      ctx.restore()
      break
    }
    case 'star': {
      if (collected) return
      const bob = Math.sin(timeSec * 5 + px * 0.04) * tilePx * 0.09
      const spx = Math.max(2, tilePx / 11)
      const w = STAR[0].length * spx
      const h = STAR.length * spx
      drawPixelArt(ctx, STAR, px + (tilePx - w) * 0.5, py + (tilePx - h) * 0.5 + bob, spx)
      break
    }
    case 'goal': {
      // Tall checkered finish pillar extending upward from ground
      const cols = 2
      const sq = tilePx * 0.28
      const pillarH = tilePx * 5.2
      const gx = px + tilePx * 0.22
      const gyTop = py + tilePx - pillarH
      ctx.save()
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(gx - 3, gyTop - 3, sq * cols + 6, pillarH + 3)
      const rows = Math.ceil(pillarH / sq)
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#212121' : '#ffffff'
          ctx.fillRect(gx + c * sq, gyTop + r * sq, sq, Math.min(sq, py + tilePx - (gyTop + r * sq)))
        }
      }
      // Flag topper
      const fpx = Math.max(2, tilePx / 9)
      drawPixelArt(ctx, FLAG, gx + sq * 0.2, gyTop - FLAG.length * fpx + fpx, fpx)
      ctx.restore()
      break
    }
    default:
      break
  }
}

/**
 * Renders crash debris pieces in world coordinates.
 */
export function drawDebris(ctx, pieces, cameraX, groundY, tilePx) {
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i]
    const t = Math.min(1, p.age / DEBRIS_LIFETIME)
    const alpha = 1 - t * t
    if (alpha <= 0) continue
    const sx = (p.x - cameraX) * tilePx
    const sy = groundY - p.y * tilePx
    const sz = p.size * tilePx
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(sx, sy)
    ctx.rotate(p.rot)
    ctx.fillStyle = p.edge
    ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz)
    ctx.fillStyle = p.color
    ctx.fillRect(-sz * 0.38, -sz * 0.38, sz * 0.76, sz * 0.76)
    ctx.restore()
  }
}

/**
 * Renders an entire playable/replaying EditDash scene (scenery + tiles + ghost + hero + debris + tap hint).
 */
export function renderGameWorld(ctx, {
  width,
  height,
  sim,
  ghostSim = null,
  heroGrid,
  debris = [],
  particles = [],
  timeSec = 0,
  showTapHint = false,
  cameraXOverride = null,
}) {
  const groundShare = 0.14
  const groundY = Math.round(height * (1 - groundShare))
  const tilePx = Math.max(26, Math.min(54, Math.floor((groundY - 12) / 9.2)))
  const leadCols = Math.max(3.0, Math.min(5.2, (width / tilePx) * 0.24))
  const cameraX = cameraXOverride !== null ? cameraXOverride : Math.max(0, sim.x - leadCols)

  // 1. Scenery backdrop
  drawScenery(ctx, width, height, groundY, cameraX * tilePx, timeSec, sim.stage.theme)

  // 2. Visible tiles
  const minCol = Math.floor(cameraX) - 2
  const maxCol = Math.ceil(cameraX + width / tilePx) + 2
  const tiles = sim.stage.tiles
  let hasGoalTile = false
  for (let i = 0; i < tiles.length; i++) {
    const [col, row, type, colorIdx] = tiles[i]
    if (type === 'goal') hasGoalTile = true
    if (col < minCol || col > maxCol) continue
    const px = (col - cameraX) * tilePx
    const py = groundY - (row + 1) * tilePx
    const key = `${col},${row},${type}`
    drawTile(ctx, type, colorIdx, px, py, tilePx, timeSec, {
      collected: sim.collectedStars?.has(key),
      used: sim.usedOrbs?.has(key),
    })
  }
  // Ensure goal flag always renders at stage.goalCol even if omitted from tiles
  if (!hasGoalTile && sim.stage.goalCol >= minCol && sim.stage.goalCol <= maxCol) {
    drawTile(ctx, 'goal', 5, (sim.stage.goalCol - cameraX) * tilePx, groundY - tilePx, tilePx, timeSec)
  }

  // 3. Trail dots behind player
  if (sim.status === 'playing' && sim.trail?.length) {
    for (let i = 0; i < sim.trail.length; i++) {
      const pt = sim.trail[i]
      const frac = (i + 1) / sim.trail.length
      const sx = (pt.x - cameraX) * tilePx
      const sy = groundY - pt.y * tilePx
      ctx.fillStyle = `rgba(255, 255, 255, ${(frac * 0.35).toFixed(2)})`
      const r = tilePx * 0.14 * frac
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2)
    }
  }

  // 4. Optional Ghost runner (40% alpha)
  if (ghostSim && ghostSim.status !== 'crashed') {
    const gx = (ghostSim.x - cameraX + 0.5) * tilePx
    const gy = groundY - (ghostSim.y + 0.5) * tilePx
    drawHero(ctx, heroGrid, gx, gy, tilePx, ghostSim.angle, 0.4)
  }

  // 5. Player hero (hidden after crash while debris explodes)
  if (sim.status !== 'crashed') {
    const hx = (sim.x - cameraX + 0.5) * tilePx
    const hy = groundY - (sim.y + 0.5) * tilePx
    drawHero(ctx, heroGrid, hx, hy, tilePx, sim.angle, 1.0)
  }

  // 6. Crash debris & victory sparkles
  if (debris.length) {
    drawDebris(ctx, debris, cameraX, groundY, tilePx)
  }
  if (particles.length) {
    for (const p of particles) {
      ctx.save()
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife)
      ctx.fillStyle = p.color
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size)
      ctx.restore()
    }
  }

  // 7. Tap-hint hand (EditBird PixelArt.HAND) on READY state
  if (showTapHint) {
    const bob = Math.sin(timeSec * 6) * 8
    const handPx = Math.max(3, Math.round(tilePx / 10))
    const hx = width * 0.5 - (HAND[0].length * handPx) * 0.5
    const hy = groundY - tilePx * 2.7 + bob
    drawPixelArt(ctx, HAND, hx, hy, handPx)
  }

  return { groundY, tilePx, cameraX }
}

/**
 * Renders the horizontal Draw Stage editor canvas with grid, tiles, hover highlight & column rulers.
 */
export function renderStageEditor(ctx, {
  width,
  height,
  stage,
  scrollCol,
  hoverCell = null,
  selectedTool = 'block',
  selectedColor = 1,
  timeSec = 0,
}) {
  const groundShare = 0.14
  const groundY = Math.round(height * (1 - groundShare))
  const tilePx = Math.max(24, Math.min(44, Math.floor((groundY - 10) / GRID_ROWS)))

  drawScenery(ctx, width, height, groundY, scrollCol * tilePx, timeSec, stage.theme)

  const visibleCols = Math.ceil(width / tilePx) + 2
  const startCol = Math.max(0, Math.floor(scrollCol))
  const endCol = Math.min(stage.length - 1, startCol + visibleCols)

  // Subtle checkerboard grid overlay for editable region
  ctx.save()
  for (let c = startCol; c <= endCol; c++) {
    const px = (c - scrollCol) * tilePx
    for (let r = 0; r < GRID_ROWS; r++) {
      const py = groundY - (r + 1) * tilePx
      ctx.fillStyle = (c + r) % 2 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.06)'
      ctx.fillRect(px, py, tilePx, tilePx)
    }
    // Every 5 columns show a clean column marker along ground strip
    if (c % 5 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.font = 'bold 11px "Pixelify Sans", sans-serif'
      ctx.fillText(String(c), px + 3, groundY + 14)
    }
  }

  // Spawn marker at col 1
  const spawnX = (1 - scrollCol) * tilePx
  if (spawnX > -tilePx && spawnX < width) {
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.setLineDash([4, 3])
    ctx.strokeRect(spawnX + 2, groundY - tilePx + 2, tilePx - 4, tilePx - 4)
    ctx.setLineDash([])
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 10px "Pixelify Sans", sans-serif'
    ctx.fillText('START', spawnX + 2, groundY - tilePx - 4)
  }
  ctx.restore()

  // Draw placed tiles
  for (let i = 0; i < stage.tiles.length; i++) {
    const [col, row, type, colorIdx] = stage.tiles[i]
    if (col < startCol - 1 || col > endCol + 1) continue
    const px = (col - scrollCol) * tilePx
    const py = groundY - (row + 1) * tilePx
    drawTile(ctx, type, colorIdx, px, py, tilePx, timeSec)
  }

  // Hover ghost preview
  if (hoverCell && hoverCell.col >= 0 && hoverCell.col < stage.length && hoverCell.row >= 0 && hoverCell.row < GRID_ROWS) {
    const px = (hoverCell.col - scrollCol) * tilePx
    const py = groundY - (hoverCell.row + 1) * tilePx
    ctx.save()
    ctx.globalAlpha = 0.55
    if (selectedTool === 'eraser') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.5)'
      ctx.fillRect(px, py, tilePx, tilePx)
    } else {
      drawTile(ctx, selectedTool, selectedColor, px, py, tilePx, timeSec)
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2.5
    ctx.strokeRect(px + 1, py + 1, tilePx - 2, tilePx - 2)
    ctx.restore()
  }

  return { groundY, tilePx }
}
