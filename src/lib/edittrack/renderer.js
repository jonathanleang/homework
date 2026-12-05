/**
 * Shared Canvas 2D top-down micro-racer renderer for EditTrack.
 * Used by Title demo, Play, Replay, Explore live feed, and Draw Track editor.
 */
import { getColor, darkenHex, lightenHex } from '../editdash/palette.js'
import {
  GRID_COLS,
  GRID_ROWS,
  SPARK_LIFETIME,
  getTrackTheme,
  buildTrackGrid,
} from './trackSim.js'

/**
 * Computes centered pixel viewport metrics for the 24x16 grid inside any canvas.
 */
export function computeTrackViewport(width, height, padding = 10) {
  const availW = Math.max(120, width - padding * 2)
  const availH = Math.max(80, height - padding * 2)
  const tilePx = Math.max(10, Math.floor(Math.min(availW / GRID_COLS, availH / GRID_ROWS)))
  const boardW = tilePx * GRID_COLS
  const boardH = tilePx * GRID_ROWS
  const offsetX = Math.floor((width - boardW) * 0.5)
  const offsetY = Math.floor((height - boardH) * 0.5)
  return { tilePx, boardW, boardH, offsetX, offsetY }
}

/**
 * Draws a 12x12 top-down pixel car centered at (cx, cy) with side `size` and heading `angleRad`.
 */
export function drawCar(ctx, grid, cx, cy, size, angleRad = 0, alpha = 1.0, boosting = false) {
  if (!Array.isArray(grid) || !grid.length || alpha <= 0) return
  const n = grid.length
  const cell = size / n
  const half = size * 0.5

  ctx.save()
  ctx.globalAlpha = alpha
  ctx.translate(cx, cy)

  // Drop shadow
  ctx.save()
  ctx.translate(2, 3)
  ctx.rotate(angleRad)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.32)'
  ctx.beginPath()
  ctx.roundRect(-half * 0.92, -half * 0.78, size * 0.92, size * 0.78, Math.max(3, size * 0.14))
  ctx.fill()
  ctx.restore()

  ctx.rotate(angleRad)

  // Boost exhaust flames behind car (-X side)
  if (boosting) {
    const flick = 0.75 + 0.35 * Math.sin(performance.now() * 0.04)
    ctx.fillStyle = '#ff9800'
    ctx.beginPath()
    ctx.moveTo(-half * 0.9, -half * 0.36)
    ctx.lineTo(-half * (1.55 + flick * 0.35), 0)
    ctx.lineTo(-half * 0.9, half * 0.36)
    ctx.closePath()
    ctx.fill()

    ctx.fillStyle = '#fdd835'
    ctx.beginPath()
    ctx.moveTo(-half * 0.9, -half * 0.2)
    ctx.lineTo(-half * (1.3 + flick * 0.22), 0)
    ctx.lineTo(-half * 0.9, half * 0.2)
    ctx.closePath()
    ctx.fill()
  }

  for (let r = 0; r < n; r++) {
    const row = grid[r]
    for (let c = 0; c < n; c++) {
      const idx = row[c]
      if (!idx) continue
      const hex = getColor(idx)
      const x = -half + c * cell
      const y = -half + r * cell
      ctx.fillStyle = darkenHex(hex, 0.34)
      ctx.fillRect(x, y, cell + 0.35, cell + 0.35)
      ctx.fillStyle = hex
      const pad = Math.max(0.4, cell * 0.09)
      ctx.fillRect(x + pad, y + pad, Math.max(0.8, cell - pad * 2 + 0.25), Math.max(0.8, cell - pad * 2 + 0.25))
    }
  }
  ctx.restore()
}

function isDriveable(type) {
  return type === 'road' || type === 'boost' || type === 'cp1' || type === 'cp2' || type === 'cp3' || type === 'finish'
}

function drawTrackTile(ctx, grid, c, r, px, py, tilePx, theme, timeSec, cpPassedSet, startDir) {
  const cell = grid[r][c]
  const type = cell.type

  // Base terrain underneath
  if (type === 'grass' || type === 'wall' || type === 'mud') {
    ctx.fillStyle = (c + r) % 2 === 0 ? theme.grass : theme.grassAlt
    ctx.fillRect(px, py, tilePx + 0.4, tilePx + 0.4)
    // Occasional cute pixel turf speckle
    if ((c * 7 + r * 13) % 11 === 0 && type === 'grass') {
      const dot = Math.max(2, Math.floor(tilePx * 0.14))
      ctx.fillStyle = theme.grassDecor
      ctx.fillRect(px + tilePx * 0.28, py + tilePx * 0.3, dot, dot)
      ctx.fillRect(px + tilePx * 0.52, py + tilePx * 0.56, dot, dot)
    }
  }

  if (isDriveable(type)) {
    ctx.fillStyle = theme.road
    ctx.fillRect(px, py, tilePx + 0.4, tilePx + 0.4)

    // Crisp white/colored road borders adjacent to non-driveable cells
    const curbW = Math.max(2, Math.round(tilePx * 0.12))
    const up = r > 0 ? grid[r - 1][c].type : 'grass'
    const dn = r < GRID_ROWS - 1 ? grid[r + 1][c].type : 'grass'
    const lf = c > 0 ? grid[r][c - 1].type : 'grass'
    const rt = c < GRID_COLS - 1 ? grid[r][c + 1].type : 'grass'

    const curbColor = (c + r) % 2 === 0 ? theme.curbA : theme.curbB
    if (!isDriveable(up)) {
      ctx.fillStyle = curbColor
      ctx.fillRect(px, py, tilePx + 0.4, curbW)
    }
    if (!isDriveable(dn)) {
      ctx.fillStyle = curbColor
      ctx.fillRect(px, py + tilePx - curbW, tilePx + 0.4, curbW)
    }
    if (!isDriveable(lf)) {
      ctx.fillStyle = curbColor
      ctx.fillRect(px, py, curbW, tilePx + 0.4)
    }
    if (!isDriveable(rt)) {
      ctx.fillStyle = curbColor
      ctx.fillRect(px + tilePx - curbW, py, curbW, tilePx + 0.4)
    }

    // Subtle road asphalt grain
    if (type === 'road' && (c + r) % 3 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      ctx.fillRect(px + tilePx * 0.42, py + tilePx * 0.42, tilePx * 0.16, tilePx * 0.16)
    }
  }

  switch (type) {
    case 'mud': {
      ctx.fillStyle = theme.mud
      const m = tilePx * 0.08
      ctx.beginPath()
      ctx.roundRect(px + m, py + m, tilePx - m * 2, tilePx - m * 2, tilePx * 0.26)
      ctx.fill()
      ctx.fillStyle = theme.mudSpot
      ctx.fillRect(px + tilePx * 0.24, py + tilePx * 0.28, tilePx * 0.2, tilePx * 0.16)
      ctx.fillRect(px + tilePx * 0.56, py + tilePx * 0.56, tilePx * 0.22, tilePx * 0.18)
      break
    }
    case 'wall': {
      const hex = getColor(cell.meta || 1)
      const dark = darkenHex(hex, 0.36)
      const light = lightenHex(hex, 0.3)
      const bw = Math.max(2, Math.round(tilePx * 0.11))
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(px + 0.5, py + 0.5, tilePx - 1, tilePx - 1)
      ctx.fillStyle = dark
      ctx.fillRect(px + bw * 0.6, py + bw * 0.6, tilePx - bw * 1.2, tilePx - bw * 1.2)
      ctx.fillStyle = hex
      ctx.fillRect(px + bw, py + bw, tilePx - bw * 2, tilePx - bw * 2)
      ctx.fillStyle = light
      ctx.fillRect(px + bw, py + bw, tilePx - bw * 2, Math.max(2, bw * 0.7))
      break
    }
    case 'boost': {
      const dir = cell.meta || 0
      const pulse = 0.65 + 0.35 * Math.sin(timeSec * 10)
      ctx.save()
      ctx.translate(px + tilePx * 0.5, py + tilePx * 0.5)
      ctx.rotate(dir * (Math.PI / 2))
      ctx.fillStyle = `rgba(0, 229, 255, ${(0.22 + pulse * 0.16).toFixed(2)})`
      ctx.fillRect(-tilePx * 0.42, -tilePx * 0.42, tilePx * 0.84, tilePx * 0.84)
      // Two bright pixel chevrons pointing +X
      ctx.strokeStyle = '#fdd835'
      ctx.lineWidth = Math.max(2.2, tilePx * 0.12)
      ctx.lineCap = 'square'
      ctx.lineJoin = 'miter'
      for (const ox of [-tilePx * 0.14, tilePx * 0.14]) {
        ctx.beginPath()
        ctx.moveTo(ox - tilePx * 0.16, -tilePx * 0.24)
        ctx.lineTo(ox + tilePx * 0.12, 0)
        ctx.lineTo(ox - tilePx * 0.16, tilePx * 0.24)
        ctx.stroke()
      }
      ctx.restore()
      break
    }
    case 'cp1':
    case 'cp2':
    case 'cp3': {
      const idx = type === 'cp1' ? 1 : type === 'cp2' ? 2 : 3
      const passed = cpPassedSet && cpPassedSet.has(type)
      const col = passed ? '#66bb6a' : idx === 1 ? '#fdd835' : idx === 2 ? '#00e5ff' : '#ff4081'
      ctx.fillStyle = passed ? 'rgba(102, 187, 106, 0.34)' : 'rgba(255, 255, 255, 0.2)'
      ctx.fillRect(px + 2, py + 2, tilePx - 4, tilePx - 4)
      ctx.strokeStyle = col
      ctx.lineWidth = Math.max(2, tilePx * 0.1)
      ctx.strokeRect(px + 3, py + 3, tilePx - 6, tilePx - 6)
      ctx.fillStyle = col
      ctx.font = `700 ${Math.max(10, Math.floor(tilePx * 0.56))}px "Pixelify Sans", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(idx), px + tilePx * 0.5, py + tilePx * 0.52)
      break
    }
    case 'finish': {
      const sq = tilePx / 4
      for (let rr = 0; rr < 4; rr++) {
        for (let cc = 0; cc < 4; cc++) {
          ctx.fillStyle = (rr + cc) % 2 === 0 ? '#ffffff' : '#212121'
          ctx.fillRect(px + cc * sq, py + rr * sq, sq + 0.3, sq + 0.3)
        }
      }
      // Subtle gold direction triangle on finish line
      ctx.save()
      ctx.translate(px + tilePx * 0.5, py + tilePx * 0.5)
      ctx.rotate((startDir || 0) * (Math.PI / 2))
      ctx.fillStyle = '#fdd835'
      ctx.strokeStyle = '#263238'
      ctx.lineWidth = Math.max(1.5, tilePx * 0.06)
      ctx.beginPath()
      ctx.moveTo(tilePx * 0.28, 0)
      ctx.lineTo(-tilePx * 0.16, -tilePx * 0.2)
      ctx.lineTo(-tilePx * 0.16, tilePx * 0.2)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
      break
    }
    default:
      break
  }
}

/**
 * Renders a complete live EditTrack race/replay/demo scene.
 */
export function renderTrackWorld(ctx, {
  width,
  height,
  sim,
  ghostSim = null,
  carGrid,
  sparks = [],
  timeSec = 0,
}) {
  const theme = getTrackTheme(sim.track.theme)
  const vp = computeTrackViewport(width, height, 10)
  const { tilePx, boardW, boardH, offsetX, offsetY } = vp

  // Outer theme surround
  ctx.fillStyle = theme.bgOuter
  ctx.fillRect(0, 0, width, height)

  // Crisp EditBird white board frame
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(offsetX - 4, offsetY - 4, boardW + 8, boardH + 8)

  const cpPassedSet = new Set(sim.requiredCps.slice(0, sim.cpIndex))

  // Draw 24x16 tiles
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      drawTrackTile(
        ctx,
        sim.grid,
        c,
        r,
        offsetX + c * tilePx,
        offsetY + r * tilePx,
        tilePx,
        theme,
        timeSec,
        cpPassedSet,
        sim.track.startDir
      )
    }
  }

  // Draw tire skid marks
  if (sim.skids && sim.skids.length) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(1.6, tilePx * 0.09)
    for (let i = 0; i < sim.skids.length; i++) {
      const sk = sim.skids[i]
      const fade = (i + 1) / sim.skids.length
      ctx.strokeStyle = sk.dark
        ? `rgba(78, 52, 46, ${(0.45 * fade).toFixed(2)})`
        : `rgba(20, 24, 28, ${(0.34 * fade).toFixed(2)})`
      ctx.beginPath()
      ctx.moveTo(offsetX + sk.x1 * tilePx, offsetY + sk.y1 * tilePx)
      ctx.lineTo(offsetX + sk.x2 * tilePx, offsetY + sk.y2 * tilePx)
      ctx.stroke()
    }
    ctx.restore()
  }

  const carSize = tilePx * 0.96

  // Draw Ghost car at 40% alpha
  if (ghostSim) {
    drawCar(
      ctx,
      carGrid,
      offsetX + ghostSim.x * tilePx,
      offsetY + ghostSim.y * tilePx,
      carSize,
      ghostSim.angle,
      0.4,
      ghostSim.boostTimer > 0
    )
  }

  // Draw Player car
  drawCar(
    ctx,
    carGrid,
    offsetX + sim.x * tilePx,
    offsetY + sim.y * tilePx,
    carSize,
    sim.angle,
    1.0,
    sim.boostTimer > 0
  )

  // Draw wall-scrape sparks
  for (let i = 0; i < sparks.length; i++) {
    const p = sparks[i]
    const t = Math.min(1, p.age / SPARK_LIFETIME)
    const alpha = 1 - t * t
    if (alpha <= 0) continue
    const sx = offsetX + p.x * tilePx
    const sy = offsetY + p.y * tilePx
    const sz = p.size * tilePx
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(sx, sy)
    ctx.rotate(p.rot)
    ctx.fillStyle = p.edge
    ctx.fillRect(-sz * 0.5, -sz * 0.5, sz, sz)
    ctx.fillStyle = p.color
    ctx.fillRect(-sz * 0.35, -sz * 0.35, sz * 0.7, sz * 0.7)
    ctx.restore()
  }

  return vp
}

/**
 * Renders the interactive 24x16 Draw Track editor canvas.
 */
export function renderTrackEditor(ctx, {
  width,
  height,
  track,
  hoverCell = null,
  timeSec = 0,
}) {
  const theme = getTrackTheme(track.theme)
  const vp = computeTrackViewport(width, height, 8)
  const { tilePx, boardW, boardH, offsetX, offsetY } = vp
  const grid = buildTrackGrid(track)

  ctx.fillStyle = theme.bgOuter
  ctx.fillRect(0, 0, width, height)

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(offsetX - 3, offsetY - 3, boardW + 6, boardH + 6)

  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      drawTrackTile(
        ctx,
        grid,
        c,
        r,
        offsetX + c * tilePx,
        offsetY + r * tilePx,
        tilePx,
        theme,
        timeSec,
        null,
        track.startDir
      )
    }
  }

  // Subtle editor grid overlay
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'
  ctx.lineWidth = 1
  for (let c = 0; c <= GRID_COLS; c++) {
    const x = offsetX + c * tilePx + 0.5
    ctx.beginPath()
    ctx.moveTo(x, offsetY)
    ctx.lineTo(x, offsetY + boardH)
    ctx.stroke()
  }
  for (let r = 0; r <= GRID_ROWS; r++) {
    const y = offsetY + r * tilePx + 0.5
    ctx.beginPath()
    ctx.moveTo(offsetX, y)
    ctx.lineTo(offsetX + boardW, y)
    ctx.stroke()
  }

  if (hoverCell && hoverCell.col >= 0 && hoverCell.col < GRID_COLS && hoverCell.row >= 0 && hoverCell.row < GRID_ROWS) {
    ctx.strokeStyle = '#fdd835'
    ctx.lineWidth = 3
    ctx.strokeRect(
      offsetX + hoverCell.col * tilePx + 1.5,
      offsetY + hoverCell.row * tilePx + 1.5,
      tilePx - 3,
      tilePx - 3
    )
  }

  return vp
}
