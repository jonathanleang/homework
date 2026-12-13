/**
 * EditSurf 3D — Three.js 3-Lane Endless Runner World + Interactive Voxel Studio.
 *
 * Features:
 * - Articulated voxel/primitive runner rig (swinging arms/legs, lane lean, jump,
 *   roll tuck, hoverboard + glowing trail, jetpack flames) built from EditCraft shapes.
 * - Comical blocky Owl Inspector chaser that closes in on stumbles.
 * - 4 themed worlds (Subway City, Candy Express, Dino Jungle, Space Station) with
 *   crisp 16×16 NearestFilter Minecraft pixel textures, pooled scenery, rails & sleepers.
 * - Stationary trains (runnable roofs), ramp trains, oncoming trains with glowing
 *   headlights, low/high barriers, coins, power-ups, checkered Finish Gate & confetti.
 * - Interactive Studio mode: orbit/pinch camera, raycast block placement/removal,
 *   ghost preview, live runner/board preview.
 */
import * as THREE from 'three'
import { COLORS, clampColorIndex, lightenHex, darkenHex } from '../editdash/palette.js'
import { buildShapeGeometry } from '../editcraft/shapes.js'
import {
  TEXTURE_PRESET_BY_ID,
  TINTABLE_TEXTURE_IDS,
  resolveTextureDef,
  buildTintedTextureDef,
  createThreeBlockTexture,
  normalizeCustomTexture,
  sanitizeTextureId,
  pxHash,
} from '../editcraft/blockTextures.js'
import {
  LANE_X,
  TRAIN_HEIGHT,
  TRAIN_WIDTH,
  TRAIN_LENGTH,
  RAMP_LENGTH,
  LOW_BARRIER_HEIGHT,
  HIGH_BARRIER_BOTTOM,
  HIGH_BARRIER_TOP,
  THEME_BY_ID,
  POWERUP_BY_ID,
} from './constants.js'
import { RUNNER_GRID, BOARD_GRID, RUNNER_PIVOTS, TRAIN_STYLE_BY_ID, inferRunnerPart } from './presets.js'

const TRAIN_HALF = TRAIN_LENGTH / 2
const RAMP_HALF = RAMP_LENGTH / 2

function hexNum(idx) {
  return new THREE.Color(COLORS[clampColorIndex(idx) || 1])
}

function makeCanvasTexture16(drawFn, repeatX = 1, repeatY = 1) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null
  const canvas = document.createElement('canvas')
  canvas.width = 16
  canvas.height = 16
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  drawFn(ctx)
  const tex = new THREE.CanvasTexture(canvas)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function paintNoise(ctx, palette, seed) {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = palette[Math.floor(pxHash(x, y, seed) * palette.length) % palette.length]
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

class SurfMaterialCache {
  constructor() {
    this.customTextures = new Map()
    this.textures = new Map()
    this.materials = new Map()
    this.geometries = new Map()
    this.basicMaterials = new Map()
    this.envTextures = []

    this.hazardTex = makeCanvasTexture16((ctx) => {
      ctx.fillStyle = '#facc15'
      ctx.fillRect(0, 0, 16, 16)
      ctx.fillStyle = '#1e293b'
      for (let i = -16; i < 16; i += 8) {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 8; x++) {
            const px = i + y + x
            if (px >= 0 && px < 16) ctx.fillRect(px, y, 1, 1)
          }
        }
      }
    })
    this.checkerTex = makeCanvasTexture16((ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0 ? '#f8fafc' : '#0f172a'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    this.grassTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#4ade80', '#22c55e', '#34d399', '#16a34a'], 21)
      ctx.fillStyle = '#86efac'
      for (const [x, y] of [[2, 3], [10, 6], [5, 11], [12, 13]]) ctx.fillRect(x, y, 2, 1)
      ctx.fillStyle = '#15803d'
      ctx.fillRect(7, 2, 1, 2)
      ctx.fillRect(13, 9, 1, 2)
    }, 18, 108))

    this.gravelTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#a8b3c2', '#94a3b8', '#cbd5e1', '#8b98ab', '#b6c1d1'], 33)
      ctx.fillStyle = '#e2e8f0'
      ctx.fillRect(3, 4, 2, 1)
      ctx.fillRect(11, 10, 2, 1)
      ctx.fillStyle = '#64748b'
      ctx.fillRect(6, 12, 2, 1)
      ctx.fillRect(12, 2, 1, 2)
    }, 1, 150))

    this.sidewalkTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#e2e8f0', '#edf2f7', '#dbe3ee'], 44)
      ctx.fillStyle = '#b8c4d4'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillRect(8, 8, 8, 1)
      ctx.fillRect(8, 8, 1, 8)
      ctx.fillStyle = '#f8fafc'
      ctx.fillRect(1, 1, 15, 1)
    }, 1, 210))

    this.candyGroundTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#f9a8d4', '#f8b4d9', '#f472b6', '#fbcfe8'], 55)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(3, 3, 1, 1)
      ctx.fillRect(11, 7, 1, 1)
      ctx.fillStyle = '#fef08a'
      ctx.fillRect(7, 12, 1, 1)
      ctx.fillStyle = '#99f6e4'
      ctx.fillRect(13, 2, 1, 1)
    }, 18, 108))

    this.candyBedTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#fbcfe8', '#f9a8d4', '#fce7f3', '#f472b6'], 56)
      ctx.fillStyle = '#ffffff'
      for (let x = 0; x < 16; x += 4) ctx.fillRect(x, 0, 2, 16)
    }, 1, 150))

    this.sandBedTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#d6a667', '#c89656', '#e2b878', '#b78343'], 57)
      ctx.fillStyle = '#f5d782'
      ctx.fillRect(2, 5, 3, 1)
      ctx.fillRect(10, 11, 3, 1)
      ctx.fillStyle = '#92400e'
      ctx.fillRect(7, 3, 2, 1)
    }, 1, 150))

    this.spaceDeckTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#4338ca', '#4f46e5', '#3f37c9', '#5855e8'], 58)
      ctx.fillStyle = '#818cf8'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillStyle = '#22d3ee'
      ctx.fillRect(3, 3, 1, 1)
      ctx.fillRect(12, 11, 1, 1)
    }, 18, 108))

    this.spaceBedTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#4f46e5', '#6366f1', '#4338ca', '#7c7bf2'], 59)
      ctx.fillStyle = '#a5b4fc'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      ctx.fillStyle = '#22d3ee'
      ctx.fillRect(7, 0, 2, 16)
    }, 1, 150))

    this.coinTex = this._trackEnv(makeCanvasTexture16((ctx) => {
      paintNoise(ctx, ['#fde047', '#facc15', '#ffe55c', '#fbbf24'], 60)
      ctx.fillStyle = '#eab308'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillRect(15, 0, 1, 16)
      ctx.fillStyle = '#fef08a'
      ctx.fillRect(1, 1, 14, 1)
      ctx.fillRect(1, 1, 1, 14)
      ctx.fillRect(4, 4, 3, 2)
      ctx.fillStyle = '#ca8a04'
      ctx.fillRect(5, 9, 6, 1)
      ctx.fillRect(5, 11, 6, 1)
      ctx.fillStyle = '#fef9c3'
      ctx.fillRect(6, 9, 4, 3)
    }))
  }

  _trackEnv(tex) {
    if (tex) this.envTextures.push(tex)
    return tex
  }

  setCustomTextures(raw) {
    this.customTextures.clear()
    if (!raw) return
    const entries = raw instanceof Map ? Array.from(raw.entries()) : Object.entries(raw)
    for (const [k, val] of entries) {
      if (!val) continue
      const norm = val.rows && val.palette ? val : normalizeCustomTexture({ ...val, key: k })
      if (norm) {
        const clean = sanitizeTextureId(k || norm.key)
        if (clean) this.customTextures.set(clean, norm)
        if (norm.key) this.customTextures.set(norm.key, norm)
      }
    }
  }

  getTexture(colorIdx, textureKey = '', hexOverride = '') {
    const c = clampColorIndex(colorIdx) || 1
    const cleanHex = /^#[0-9a-fA-F]{6}$/.test(hexOverride) ? hexOverride.toLowerCase() : ''
    const isPlain = !textureKey || textureKey === 'crayon' || textureKey === 'plain'
    if (isPlain) {
      if (cleanHex) {
        const key = `hex:${cleanHex}`
        if (!this.textures.has(key)) {
          const base = cleanHex
          const hi = lightenHex(cleanHex, 0.16)
          const lo = darkenHex(cleanHex, 0.16)
          const grid = Array.from({ length: 16 }, (_, y) =>
            Array.from({ length: 16 }, (_, x) => {
              const h = pxHash(x, y, 7)
              return h > 0.78 ? hi : h < 0.22 ? lo : base
            })
          )
          this.textures.set(key, createThreeBlockTexture(THREE, { id: key, palette: [base, hi, lo], rows: grid.map((r) => r.map((v) => (v === base ? '0' : v === hi ? '1' : '2')).join('')) }))
        }
        return this.textures.get(key)
      }
      const key = `crayon:${c}`
      if (!this.textures.has(key)) {
        this.textures.set(key, createThreeBlockTexture(THREE, resolveTextureDef('', c, this.customTextures)))
      }
      return this.textures.get(key)
    }
    const cleanTex = sanitizeTextureId(textureKey)
    if (TINTABLE_TEXTURE_IDS.has(cleanTex)) {
      const preset = TEXTURE_PRESET_BY_ID[cleanTex]
      const tinted = buildTintedTextureDef(preset, cleanHex || COLORS[c])
      const key = `preset:${tinted.id}`
      if (!this.textures.has(key)) {
        this.textures.set(key, createThreeBlockTexture(THREE, tinted))
      }
      return this.textures.get(key)
    }
    const def = resolveTextureDef(textureKey, c, this.customTextures)
    const key = def?.isCrayon
      ? `crayon:${def.defaultColor || c}`
      : def?.id && TEXTURE_PRESET_BY_ID[def.id]
        ? `preset:${def.id}`
        : `custom:${def?.key || def?.id}:${(def?.rows || [])[0] || ''}`
    if (!this.textures.has(key)) {
      this.textures.set(key, createThreeBlockTexture(THREE, def))
    }
    return this.textures.get(key)
  }

  getMaterial(colorIdx, textureKey = '', opts = {}) {
    const c = clampColorIndex(colorIdx) || 1
    const hex = typeof opts.hex === 'string' ? opts.hex.toLowerCase() : ''
    const ei = opts.emissiveIntensity ?? 0.45
    const key = `${c}|${textureKey || ''}|${hex}|${opts.emissive || 0}|${opts.emissive ? ei : 0}|${opts.transparent ? opts.opacity : 1}`
    if (!this.materials.has(key)) {
      const map = this.getTexture(c, textureKey, hex)
      const mat = new THREE.MeshLambertMaterial({
        map: map || undefined,
        color: map ? 0xffffff : new THREE.Color(hex || COLORS[c]),
        flatShading: true,
      })
      if (opts.emissive) {
        mat.emissive = new THREE.Color(opts.emissive)
        mat.emissiveIntensity = ei
      }
      if (opts.transparent) {
        mat.transparent = true
        mat.opacity = opts.opacity ?? 0.65
        mat.depthWrite = false
      }
      this.materials.set(key, mat)
    }
    return this.materials.get(key)
  }

  getBasic(color, opts = {}) {
    const key = `${color}|${opts.opacity ?? 1}|${opts.blending || 0}`
    if (!this.basicMaterials.has(key)) {
      this.basicMaterials.set(
        key,
        new THREE.MeshBasicMaterial({
          color,
          transparent: (opts.opacity ?? 1) < 1,
          opacity: opts.opacity ?? 1,
          blending: opts.blending || THREE.NormalBlending,
          depthWrite: (opts.opacity ?? 1) >= 1,
          side: opts.side || THREE.FrontSide,
        })
      )
    }
    return this.basicMaterials.get(key)
  }

  getGeometry(shape = 'box') {
    if (!this.geometries.has(shape)) {
      this.geometries.set(shape, buildShapeGeometry(THREE, shape))
    }
    return this.geometries.get(shape)
  }

  dispose() {
    for (const t of this.textures.values()) t?.dispose?.()
    for (const m of this.materials.values()) m.dispose()
    for (const m of this.basicMaterials.values()) m.dispose()
    for (const g of this.geometries.values()) g.dispose()
    for (const t of this.envTextures) t?.dispose?.()
    this.envTextures.length = 0
    this.hazardTex?.dispose?.()
    this.checkerTex?.dispose?.()
    this.textures.clear()
    this.materials.clear()
    this.basicMaterials.clear()
    this.geometries.clear()
  }
}

function addBlockMesh(group, blk, cache, unit, pivot) {
  const geo = cache.getGeometry(blk.shape)
  const mat = cache.getMaterial(blk.color, blk.texture, { hex: blk.hexColor })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(
    (blk.x - pivot.x) * unit,
    (blk.y - pivot.y) * unit,
    (blk.z - pivot.z) * unit
  )
  // EditCraft unit geometries are ~1.0 world unit; scale each voxel to its grid unit.
  mesh.scale.setScalar(unit)
  mesh.rotation.y = (blk.rot || 0) * (Math.PI / 2)
  group.add(mesh)
  return mesh
}

/**
 * Builds an articulated runner rig from studio blocks using exact grid-space pivots
 * so arms, legs, and head connect flush to the torso with zero gaps.
 */
export function buildRunnerRig(blocks, cache) {
  const root = new THREE.Group()
  const lean = new THREE.Group()
  const u = RUNNER_GRID.unit

  root.rotation.y = Math.PI
  lean.position.y = u * 0.5

  const partGroups = {}
  for (const [part, p] of Object.entries(RUNNER_PIVOTS)) {
    const g = new THREE.Group()
    g.position.set(p.x * u, p.y * u, p.z * u)
    partGroups[part] = g
    lean.add(g)
  }
  const { body, head, armL, armR, legL, legR } = partGroups
  root.add(lean)

  const list = Array.isArray(blocks) && blocks.length > 0 ? blocks : []
  for (const blk of list) {
    const part = inferRunnerPart(blk)
    addBlockMesh(partGroups[part] || body, blk, cache, u, RUNNER_PIVOTS[part] || RUNNER_PIVOTS.body)
  }

  // Jetpack flame cones (shown during jetpack flight)
  const flameGroup = new THREE.Group()
  flameGroup.position.set(0, -0.9 * u, -1.25 * u)
  const flameOuter = new THREE.Mesh(
    new THREE.ConeGeometry(0.15, 0.52, 8),
    cache.getBasic(0xff7a00, { opacity: 0.88 })
  )
  flameOuter.rotation.x = Math.PI
  flameOuter.position.y = -0.24
  const flameInner = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.32, 8),
    cache.getBasic(0xfef08a, { opacity: 0.95 })
  )
  flameInner.rotation.x = Math.PI
  flameInner.position.y = -0.18
  flameGroup.add(flameOuter, flameInner)
  flameGroup.visible = false
  body.add(flameGroup)

  root.userData = {
    lean,
    body,
    head,
    armL,
    armR,
    legL,
    legR,
    flameGroup,
    flameOuter,
    flameInner,
  }
  return root
}

export function buildBoardMesh(blocks, cache) {
  const group = new THREE.Group()
  const u = BOARD_GRID.unit
  const list = Array.isArray(blocks) ? blocks : []
  for (const blk of list) {
    addBlockMesh(group, blk, cache, u, { x: 0, y: 0, z: 0 })
  }
  // Glowing hover trail ribbon behind the board (+Z)
  const trailGeo = new THREE.PlaneGeometry(0.72, 2.6)
  trailGeo.rotateX(-Math.PI / 2)
  const trail = new THREE.Mesh(trailGeo, cache.getBasic(0x38e8ff, { opacity: 0.62, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }))
  trail.position.set(0, -0.08, 1.65)
  group.add(trail)
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 2.0),
    cache.getBasic(0x67e8f9, { opacity: 0.22, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
  )
  glow.rotation.x = -Math.PI / 2
  glow.position.set(0, -0.13, 0.2)
  group.add(glow)
  group.userData = { trail, glow }
  return group
}

/**
 * Comical blocky Owl Inspector chaser (big eyes, angry brows, flapping wings, cap & badge).
 */
export function buildOwlInspector(cache) {
  const root = new THREE.Group()
  const bodyMat = cache.getMaterial(12, 'wool')
  const wingMat = cache.getMaterial(12, '')
  const whiteMat = cache.getMaterial(14, '')
  const blackMat = cache.getMaterial(5, '')
  const orangeMat = cache.getMaterial(9, '')
  const blueMat = cache.getMaterial(2, '')

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.25, 0.95), bodyMat)
  body.position.y = 0.95
  root.add(body)

  const belly = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.1), cache.getMaterial(4, 'wool'))
  belly.position.set(0, 0.82, -0.48)
  root.add(belly)

  const head = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.85, 1.0), bodyMat)
  head.position.y = 1.85
  root.add(head)

  // Big white eyes + pupils facing the runner (+Z)
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.12), whiteMat)
    eye.position.set(sx * 0.31, 1.92, 0.5)
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.08), blackMat)
    pupil.position.set(sx * 0.28, 1.9, 0.58)
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.1, 0.12), blackMat)
    brow.position.set(sx * 0.31, 2.16, 0.53)
    brow.rotation.z = sx * 0.32
    root.add(eye, pupil, brow)
  }

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 4), orangeMat)
  beak.rotation.x = Math.PI / 2
  beak.position.set(0, 1.68, 0.58)
  root.add(beak)

  // Inspector cap
  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 0.9), blueMat)
  cap.position.set(0, 2.36, 0)
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.42), blackMat)
  brim.position.set(0, 2.28, 0.56)
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.06), cache.getMaterial(4, 'gold_block'))
  badge.position.set(0, 2.36, 0.47)
  root.add(cap, brim, badge)

  const wingGeo = new THREE.BoxGeometry(0.22, 0.78, 0.72)
  const wingL = new THREE.Mesh(wingGeo, wingMat)
  wingL.position.set(-0.68, 1.15, 0)
  const wingR = new THREE.Mesh(wingGeo, wingMat)
  wingR.position.set(0.68, 1.15, 0)
  root.add(wingL, wingR)

  const footGeo = new THREE.BoxGeometry(0.32, 0.16, 0.45)
  const footL = new THREE.Mesh(footGeo, orangeMat)
  footL.position.set(-0.3, 0.1, 0.1)
  const footR = new THREE.Mesh(footGeo, orangeMat)
  footR.position.set(0.3, 0.1, 0.1)
  root.add(footL, footR)

  root.userData = { wingL, wingR, footL, footR, head }
  return root
}

function makeTrainMesh(kind, trainCfg, themeCfg, cache, moving = false, ob = null) {
  const group = new THREE.Group()
  const metroDefault = TRAIN_STYLE_BY_ID.metro
  const isUntouchedMetro = !trainCfg || (
    (!trainCfg.styleId || trainCfg.styleId === 'metro') &&
    trainCfg.primary === metroDefault.primary &&
    trainCfg.accent === metroDefault.accent &&
    trainCfg.texture === metroDefault.texture &&
    !trainCfg.primaryHex &&
    !trainCfg.accentHex
  )
  const isCityMetro = isUntouchedMetro && themeCfg.id === 'city'
  const themeStyle = TRAIN_STYLE_BY_ID[themeCfg.id] || metroDefault
  const cityLaneColors = [1, 2, 4]

  const primary = isCityMetro
    ? (moving ? 1 : cityLaneColors[ob?.lane ?? 1])
    : isUntouchedMetro
      ? themeCfg.trainPrimary
      : (trainCfg?.primary ?? themeCfg.trainPrimary)
  const accent = isCityMetro
    ? (primary === 4 ? 14 : 4)
    : isUntouchedMetro
      ? themeCfg.trainAccent
      : (trainCfg?.accent ?? themeCfg.trainAccent)
  const primaryHex = isUntouchedMetro ? '' : (trainCfg?.primaryHex || '')
  const accentHex = isUntouchedMetro ? '' : (trainCfg?.accentHex || '')
  const tex = isUntouchedMetro ? themeCfg.trainTexture : (trainCfg?.texture || themeCfg.trainTexture)
  const roofTex = isUntouchedMetro
    ? (themeCfg.id === 'candy' ? 'snow' : themeCfg.id === 'space' ? 'space_hull' : 'metal_plate')
    : (trainCfg?.roofTexture || 'metal_plate')
  const roofColor = isCityMetro ? 8 : isUntouchedMetro ? themeStyle.accent : accent

  const bodyLen = kind === 'ramp' ? TRAIN_LENGTH - RAMP_LENGTH : TRAIN_LENGTH
  const bodyZ = kind === 'ramp' ? -RAMP_HALF : 0

  const body = new THREE.Mesh(new THREE.BoxGeometry(TRAIN_WIDTH, TRAIN_HEIGHT - 0.22, bodyLen), cache.getMaterial(primary, tex, { hex: primaryHex }))
  body.position.set(0, (TRAIN_HEIGHT - 0.22) / 2, bodyZ)
  group.add(body)

  const roof = new THREE.Mesh(new THREE.BoxGeometry(TRAIN_WIDTH - 0.16, 0.22, bodyLen - 0.08), cache.getMaterial(roofColor, roofTex, { hex: accentHex }))
  roof.position.set(0, TRAIN_HEIGHT - 0.11, bodyZ)
  group.add(roof)

  // Undercarriage skirt
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(TRAIN_WIDTH + 0.08, 0.28, bodyLen - 0.2), cache.getMaterial(8, 'metal_plate'))
  skirt.position.set(0, 0.14, bodyZ)
  group.add(skirt)

  // Side windows (3 per side)
  const winMat = cache.getMaterial(trainCfg?.windowColor ?? 6, 'ice', { emissive: moving ? 0x22d3ee : 0x38bdf8, emissiveIntensity: 0.32 })
  const winGeo = new THREE.BoxGeometry(0.06, 0.62, 1.45)
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      const w = new THREE.Mesh(winGeo, winMat)
      w.position.set(side * (TRAIN_WIDTH / 2 + 0.01), 1.55, bodyZ + i * 2.55)
      group.add(w)
    }
    // Accent stripe along side
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, bodyLen - 0.3), cache.getMaterial(accent, tex))
    stripe.position.set(side * (TRAIN_WIDTH / 2 + 0.02), 0.72, bodyZ)
    group.add(stripe)
  }

  if (kind === 'ramp') {
    // Sloped front wedge: tall at local -Z, low at local +Z (approach side).
    const wedge = new THREE.Mesh(cache.getGeometry('wedge'), cache.getMaterial(primary, tex, { hex: primaryHex }))
    wedge.scale.set(TRAIN_WIDTH, TRAIN_HEIGHT, RAMP_LENGTH)
    wedge.position.set(0, TRAIN_HEIGHT / 2, TRAIN_HALF - RAMP_HALF)
    group.add(wedge)

    const rampStripe = new THREE.Mesh(new THREE.BoxGeometry(TRAIN_WIDTH * 0.55, 0.06, RAMP_LENGTH * 0.92), cache.getMaterial(5, 'checker'))
    rampStripe.rotation.x = Math.atan2(TRAIN_HEIGHT, RAMP_LENGTH)
    rampStripe.position.set(0, TRAIN_HEIGHT / 2 + 0.05, TRAIN_HALF - RAMP_HALF)
    group.add(rampStripe)
  } else {
    // Front cab face at local +Z (approach side): dual windows + center door + headlights
    const frontZ = TRAIN_HALF + 0.02
    const doorMat = cache.getMaterial(primary, tex, { hex: primaryHex })
    const trimMat = cache.getMaterial(14, '')
    const cabTrim = new THREE.Mesh(new THREE.BoxGeometry(TRAIN_WIDTH - 0.18, 0.92, 0.06), trimMat)
    cabTrim.position.set(0, 1.56, frontZ)
    group.add(cabTrim)
    for (const sx of [-1, 1]) {
      const cabWin = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.64, 0.08), winMat)
      cabWin.position.set(sx * 0.56, 1.6, frontZ + 0.02)
      group.add(cabWin)
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.5, 0.08), doorMat)
    door.position.set(0, 1.06, frontZ + 0.02)
    const doorWin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.44, 0.1), winMat)
    doorWin.position.set(0, 1.48, frontZ + 0.03)
    group.add(door, doorWin)

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(TRAIN_WIDTH - 0.1, 0.26, 0.18), cache.getMaterial(8, 'metal_plate'))
    bumper.position.set(0, 0.24, TRAIN_HALF + 0.04)
    group.add(bumper)
    for (const sx of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.07), cache.getBasic(moving ? 0xfef9c3 : 0xfde047))
      lamp.position.set(sx * 0.74, 0.62, TRAIN_HALF + 0.06)
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.075), cache.getBasic(0xef4444))
      tail.position.set(sx * 0.48, 0.62, TRAIN_HALF + 0.06)
      group.add(lamp, tail)
    }
  }

  // Roof AC / cargo detail blocks so roof-hopping reads clearly in 3D
  const roofBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 1.3), cache.getMaterial(14, 'metal_plate'))
  roofBox.position.set(0, TRAIN_HEIGHT + 0.04, bodyZ - 1.4)
  group.add(roofBox)

  if (moving) {
    // Glowing headlights on the approach face (+Z) + light beam cones
    const lightMat = cache.getBasic(0xfef9c3)
    const beamMat = cache.getBasic(0xfde047, { opacity: 0.18, blending: THREE.AdditiveBlending })
    for (const sx of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), lightMat)
      lamp.position.set(sx * 0.62, 0.85, TRAIN_HALF + 0.08)
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.85, 4.2, 10, 1, true), beamMat)
      beam.rotation.x = -Math.PI / 2
      beam.position.set(sx * 0.62, 0.85, TRAIN_HALF + 2.1)
      group.add(lamp, beam)
    }
    const hornBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.16), cache.getMaterial(1, 'magma', { emissive: 0xef4444, emissiveIntensity: 0.8 }))
    hornBar.position.set(0, 2.48, TRAIN_HALF - 0.3)
    group.add(hornBar)
  }

  return group
}

function makeBarrierMesh(type, cache) {
  const group = new THREE.Group()
  if (type === 'low_barrier') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.42, 0.22), cache.getMaterial(9, 'checker'))
    bar.position.y = LOW_BARRIER_HEIGHT - 0.21
    group.add(bar)
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.18, 0.24), new THREE.MeshLambertMaterial({ map: cache.hazardTex }))
    stripe.position.y = LOW_BARRIER_HEIGHT - 0.12
    group.add(stripe)
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, LOW_BARRIER_HEIGHT, 0.18), cache.getMaterial(8, 'metal_plate'))
      post.position.set(sx * 0.82, LOW_BARRIER_HEIGHT / 2, 0)
      group.add(post)
    }
  } else {
    // High barrier: overhead gantry with open bottom (roll under!)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.0, HIGH_BARRIER_TOP - HIGH_BARRIER_BOTTOM, 0.2), cache.getMaterial(7, 'checker'))
    panel.position.y = (HIGH_BARRIER_BOTTOM + HIGH_BARRIER_TOP) / 2
    group.add(panel)
    const haz = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.22, 0.22), new THREE.MeshLambertMaterial({ map: cache.hazardTex }))
    haz.position.y = HIGH_BARRIER_BOTTOM + 0.11
    group.add(haz)
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, HIGH_BARRIER_TOP, 0.16), cache.getMaterial(8, 'metal_plate'))
      post.position.set(sx * 1.06, HIGH_BARRIER_TOP / 2, 0)
      group.add(post)
    }
  }
  return group
}

function makePowerupMesh(kind, cache) {
  const group = new THREE.Group()
  const info = POWERUP_BY_ID[kind] || POWERUP_BY_ID.magnet
  const color = new THREE.Color(info.color || '#38bdf8').getHex()
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), cache.getBasic(color))
  group.add(core)
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(0.54, 14, 12),
    cache.getBasic(color, { opacity: 0.24, blending: THREE.AdditiveBlending })
  )
  group.add(bubble)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 6, 20), cache.getBasic(0xffffff, { opacity: 0.8 }))
  ring.rotation.x = Math.PI / 2
  group.add(ring)
  group.userData = { core, ring, kind }
  return group
}

function makeFinishGate(cache) {
  const group = new THREE.Group()
  const checkMat = new THREE.MeshLambertMaterial({ map: cache.checkerTex })
  const postGeo = new THREE.BoxGeometry(0.42, 4.4, 0.42)
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, checkMat)
    post.position.set(sx * 4.1, 2.2, 0)
    group.add(post)
  }
  const top = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.85, 0.45), checkMat)
  top.position.set(0, 4.15, 0)
  group.add(top)
  const banner = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.55, 0.12), cache.getMaterial(4, 'gold_block', { emissive: 0xeab308, emissiveIntensity: 0.35 }))
  banner.position.set(0, 3.55, 0.1)
  group.add(banner)
  return group
}

export class EditSurfWorld3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas
    this.callbacks = callbacks
    this.disposed = false
    this.mode = 'play'
    this.themeId = 'city'
    this.track = null
    this.playMode = 'endless'
    this.studioKind = 'runner'
    this.studioBlocks = []
    this.selectedShape = 'box'
    this.selectedColor = 1
    this.selectedTexture = ''
    this.selectedRot = 0
    this.selectedPart = 'auto'
    this.studioTool = 'place'
    this.shake = 0

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.toneMappingExposure = 1.0

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x7dd3fc)
    this.scene.fog = new THREE.Fog(0xbae6fd, 75, 210)
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 420)
    this.camera.position.set(0, 4.9, 8.4)

    this.cache = new SurfMaterialCache()

    // Bright daylight rig matched to EditCraft's Lambert/sRGB pipeline, angled toward
    // the chase camera (+Z) so vertical runner/coin/train faces stay vivid, never muddy.
    this.hemi = new THREE.HemisphereLight(0xe0f2fe, 0xb8c4d4, 1.55)
    this.sun = new THREE.DirectionalLight(0xfffbeb, 1.85)
    this.sun.position.set(14, 30, 24)
    this.fill = new THREE.DirectionalLight(0xbae6fd, 0.7)
    this.fill.position.set(-18, 12, 20)
    this.scene.add(this.hemi, this.sun, this.fill)

    // Groups
    this.playGroup = new THREE.Group()
    this.envGroup = new THREE.Group()
    this.trackObjGroup = new THREE.Group()
    this.studioGroup = new THREE.Group()
    this.particleGroup = new THREE.Group()
    this.scene.add(this.playGroup, this.studioGroup, this.particleGroup)
    this.playGroup.add(this.envGroup, this.trackObjGroup)

    // Studio state
    this.orbitYaw = 0.62
    this.orbitPitch = 0.48
    this.orbitDist = 7.2
    this.orbitTarget = new THREE.Vector3(0, 0.95, 0)
    this.studioHitMeshes = []
    this.studioDisposable = []
    this.pointers = new Map()
    this.dragState = null
    this.pinchDist = 0
    this.raycaster = new THREE.Raycaster()
    this.ndc = new THREE.Vector2()
    this.ghostMesh = null
    this.eraseBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.04, 1.04, 1.04)),
      new THREE.LineBasicMaterial({ color: 0xf43f5e })
    )
    this.eraseBox.visible = false
    this.studioGroup.add(this.eraseBox)

    // Pools
    this.obstaclePools = { train: [], ramp: [], moving_train: [], low_barrier: [], high_barrier: [] }
    this.coinPool = []
    this.powerupPools = { jetpack: [], magnet: [], sneakers: [], multiplier: [], board: [] }
    this.scenerySlots = []
    this.particles = []
    this.particleGeo = new THREE.BoxGeometry(0.13, 0.13, 0.13)

    this._buildTrackEnvironment()
    this._buildParticles()
    this.setTheme('city')

    // Input & resize
    this._handleResize = this._handleResize.bind(this)
    this._onPointerDown = this._onPointerDown.bind(this)
    this._onPointerMove = this._onPointerMove.bind(this)
    this._onPointerUp = this._onPointerUp.bind(this)
    this._onWheel = this._onWheel.bind(this)
    this._onContextMenu = (e) => e.preventDefault()

    canvas.addEventListener('pointerdown', this._onPointerDown)
    canvas.addEventListener('pointermove', this._onPointerMove)
    canvas.addEventListener('pointerup', this._onPointerUp)
    canvas.addEventListener('pointercancel', this._onPointerUp)
    canvas.addEventListener('wheel', this._onWheel, { passive: false })
    canvas.addEventListener('contextmenu', this._onContextMenu)

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this._handleResize)
      this.resizeObserver.observe(canvas.parentElement || canvas)
    } else {
      window.addEventListener('resize', this._handleResize)
    }
    this._handleResize()

    this.clock = new THREE.Clock()
    this.simState = null
    this._loop = this._loop.bind(this)
    this.rafId = requestAnimationFrame(this._loop)
  }

  setCustomTextures(map) {
    this.cache.setCustomTextures(map)
  }

  _handleResize() {
    if (this.disposed) return
    const parent = this.canvas.parentElement
    const w = Math.max(280, parent ? parent.clientWidth : this.canvas.clientWidth || 800)
    const h = Math.max(220, parent ? parent.clientHeight : this.canvas.clientHeight || 500)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  _buildTrackEnvironment() {
    // Ground plane
    this.groundMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: this.cache.grassTex || undefined })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(70, 420), this.groundMat)
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -0.24, -165)
    this.envGroup.add(ground)

    // 3 track beds + 6 rails + side sidewalks
    this.bedMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: this.cache.gravelTex || undefined })
    this.railMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    this.sidewalkMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: this.cache.sidewalkTex || undefined })
    const bedGeo = new THREE.BoxGeometry(2.18, 0.14, 420)
    const railGeo = new THREE.BoxGeometry(0.09, 0.12, 420)
    const walkGeo = new THREE.BoxGeometry(1.6, 0.12, 420)
    for (const sx of [-4.55, 4.55]) {
      const walk = new THREE.Mesh(walkGeo, this.sidewalkMat)
      walk.position.set(sx, -0.15, -165)
      this.envGroup.add(walk)
    }
    for (const lx of LANE_X) {
      const bed = new THREE.Mesh(bedGeo, this.bedMat)
      bed.position.set(lx, -0.12, -165)
      this.envGroup.add(bed)
      for (const off of [-0.68, 0.68]) {
        const rail = new THREE.Mesh(railGeo, this.railMat)
        rail.position.set(lx + off, -0.01, -165)
        this.envGroup.add(rail)
      }
    }

    // Scrolling sleepers via InstancedMesh
    this.sleeperCountPerLane = 88
    this.sleeperSpacing = 2.35
    const sleeperGeo = new THREE.BoxGeometry(1.82, 0.08, 0.3)
    this.sleeperMat = new THREE.MeshLambertMaterial({ color: 0x9a6b3f })
    this.sleepers = new THREE.InstancedMesh(sleeperGeo, this.sleeperMat, this.sleeperCountPerLane * 3)
    this.sleepers.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.envGroup.add(this.sleepers)

    // Scenery container + space starfield
    this.sceneryGroup = new THREE.Group()
    this.envGroup.add(this.sceneryGroup)

    const starCount = 700
    const starPos = new Float32Array(starCount * 3)
    const starColors = new Float32Array(starCount * 3)
    const starPalette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xbae6fd),
      new THREE.Color(0xfef08a),
      new THREE.Color(0xfbcfe8),
      new THREE.Color(0x67e8f9),
    ]
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 240
      starPos[i * 3 + 1] = 10 + Math.random() * 95
      starPos[i * 3 + 2] = -25 - Math.random() * 260
      const sc = starPalette[i % starPalette.length]
      starColors[i * 3] = sc.r
      starColors[i * 3 + 1] = sc.g
      starColors[i * 3 + 2] = sc.b
    }
    const starGeo = new THREE.BufferGeometry()
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3))
    this.starMat = new THREE.PointsMaterial({ size: 0.72, vertexColors: true, sizeAttenuation: true })
    this.starfield = new THREE.Points(starGeo, this.starMat)
    this.starfield.visible = false
    this.envGroup.add(this.starfield)

    // Runner, board & chaser
    this.runnerSlot = new THREE.Group()
    this.boardSlot = new THREE.Group()
    this.chaser = buildOwlInspector(this.cache)
    this.chaser.scale.setScalar(0.78)
    this.chaser.position.set(0, 0.1, 10.5)
    this.playGroup.add(this.runnerSlot, this.boardSlot, this.chaser)

    this.finishGate = makeFinishGate(this.cache)
    this.finishGate.visible = false
    this.playGroup.add(this.finishGate)
  }

  setTheme(themeId) {
    const cfg = THEME_BY_ID[themeId] || THEME_BY_ID.city
    this.themeId = cfg.id
    this.scene.background = new THREE.Color(cfg.sky)
    this.scene.fog = new THREE.Fog(cfg.fog, cfg.id === 'space' ? 65 : 78, cfg.id === 'space' ? 200 : 215)
    this.groundMat.color.setHex(cfg.ground)
    this.bedMat.color.setHex(cfg.trackBed)
    this.railMat.color.setHex(cfg.rail)
    this.sleeperMat.color.setHex(cfg.sleeper)
    this.sidewalkMat.color.setHex(cfg.sidewalk ?? 0xffffff)

    const groundMaps = { city: 'grassTex', dino: 'grassTex', candy: 'candyGroundTex', space: 'spaceDeckTex' }
    const bedMaps = { city: 'gravelTex', dino: 'sandBedTex', candy: 'candyBedTex', space: 'spaceBedTex' }
    this.groundMat.map = this.cache[groundMaps[cfg.id]] || null
    this.bedMat.map = this.cache[bedMaps[cfg.id]] || null
    this.sidewalkMat.map = cfg.id === 'space' ? this.cache.spaceDeckTex : cfg.id === 'candy' ? this.cache.candyBedTex : this.cache.sidewalkTex
    this.groundMat.needsUpdate = true
    this.bedMat.needsUpdate = true
    this.sidewalkMat.needsUpdate = true

    this.starfield.visible = cfg.id === 'space'
    if (cfg.id === 'space') {
      this.hemi.color.setHex(0xc4b5fd)
      this.hemi.groundColor.setHex(0x4338ca)
      this.hemi.intensity = 1.45
      this.sun.color.setHex(0xe0e7ff)
      this.sun.intensity = 2.05
      this.fill.color.setHex(0x67e8f9)
      this.fill.intensity = 0.8
      this.railMat.emissive = new THREE.Color(0x22d3ee)
      this.railMat.emissiveIntensity = 0.85
    } else if (cfg.id === 'candy') {
      this.hemi.color.setHex(0xfff1f7)
      this.hemi.groundColor.setHex(0xfbcfe8)
      this.hemi.intensity = 1.6
      this.sun.color.setHex(0xfffbeb)
      this.sun.intensity = 1.85
      this.fill.color.setHex(0xe0f2fe)
      this.fill.intensity = 0.72
      this.railMat.emissive = new THREE.Color(0x000000)
      this.railMat.emissiveIntensity = 0
    } else if (cfg.id === 'dino') {
      this.hemi.color.setHex(0xe0f2fe)
      this.hemi.groundColor.setHex(0x86efac)
      this.hemi.intensity = 1.55
      this.sun.color.setHex(0xfffbeb)
      this.sun.intensity = 1.9
      this.fill.color.setHex(0xbae6fd)
      this.fill.intensity = 0.7
      this.railMat.emissive = new THREE.Color(0x000000)
      this.railMat.emissiveIntensity = 0
    } else {
      this.hemi.color.setHex(0xe0f2fe)
      this.hemi.groundColor.setHex(0xb8c4d4)
      this.hemi.intensity = 1.55
      this.sun.color.setHex(0xfffbeb)
      this.sun.intensity = 1.85
      this.fill.color.setHex(0xbae6fd)
      this.fill.intensity = 0.7
      this.railMat.emissive = new THREE.Color(0x000000)
      this.railMat.emissiveIntensity = 0
    }
    // Clear pooled obstacles so theme-specific train colors refresh immediately.
    for (const key of ['train', 'ramp', 'moving_train']) {
      for (const m of this.obstaclePools[key]) this.trackObjGroup.remove(m)
      this.obstaclePools[key] = []
    }
    if (this.track) {
      for (const ob of this.track.obstacles) {
        if (ob._mesh) {
          this.trackObjGroup.remove(ob._mesh)
          ob._mesh = null
        }
      }
    }
    this._rebuildScenery(cfg)
  }

  _makeSceneryItem(cfg, rng) {
    const g = new THREE.Group()
    const variant = Math.floor(rng() * 4)
    if (cfg.scenery === 'city') {
      if (variant === 3) {
        // Sidewalk park tree + green hedge planter
        const planter = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.45, 1.7), this.cache.getMaterial(14, 'stone_brick'))
        planter.position.y = 0.05
        const grassTop = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 1.5), this.cache.getMaterial(3, 'grass'))
        grassTop.position.y = 0.3
        const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.7, 0.34), this.cache.getMaterial(12, 'oak_log'))
        trunk.position.y = 1.1
        g.add(planter, grassTop, trunk)
        for (let i = 0; i < 3; i++) {
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.8 - i * 0.42, 0.65, 1.8 - i * 0.42), this.cache.getMaterial(3, 'leaves'))
          leaf.position.set(0, 1.95 + i * 0.48, 0)
          g.add(leaf)
        }
      } else {
        // Cheerful sunlit textured city towers (red brick, blue, yellow sandstone, mint/pink)
        const h = 3.8 + rng() * 7.8
        const w = 2.2 + rng() * 2.0
        const styles = [
          { col: 1, tex: 'red_brick' },
          { col: 2, tex: 'stone_brick' },
          { col: 4, tex: 'stone_brick' },
          { col: 13, tex: 'stone_brick' },
          { col: 11, tex: 'stone_brick' },
          { col: 14, tex: 'birch_plank' },
        ]
        const st = styles[Math.floor(rng() * styles.length)]
        const bld = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), this.cache.getMaterial(st.col, st.tex))
        bld.position.y = h / 2 - 0.2
        g.add(bld)
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 0.26, w + 0.24), this.cache.getMaterial(14, 'snow'))
        cornice.position.y = h - 0.08
        const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.12, 0.42, w + 0.12), this.cache.getMaterial(14, 'stone_brick'))
        baseTrim.position.y = 0.02
        g.add(cornice, baseTrim)
        const winMat = this.cache.getMaterial(6, 'ice', { emissive: 0x7dd3fc, emissiveIntensity: 0.24 })
        const sillMat = this.cache.getMaterial(14, '')
        const paneW = Math.min(0.52, w * 0.24)
        const offsets = w > 3.1 ? [-w * 0.28, 0, w * 0.28] : [-w * 0.23, w * 0.23]
        for (let wy = 1.2; wy < h - 0.6; wy += 1.35) {
          for (const off of offsets) {
            for (const face of [-1, 1]) {
              const zf = face * (w / 2 + 0.03)
              const xf = face * (w / 2 + 0.03)
              const winZ = new THREE.Mesh(new THREE.BoxGeometry(paneW, 0.68, 0.05), winMat)
              winZ.position.set(off, wy, zf)
              const sillZ = new THREE.Mesh(new THREE.BoxGeometry(paneW + 0.1, 0.08, 0.09), sillMat)
              sillZ.position.set(off, wy - 0.37, zf)
              const winX = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.68, paneW), winMat)
              winX.position.set(xf, wy, off)
              const sillX = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, paneW + 0.1), sillMat)
              sillX.position.set(xf, wy - 0.37, off)
              g.add(winZ, sillZ, winX, sillX)
            }
          }
        }
        if (rng() > 0.45) {
          const roofTree = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), this.cache.getMaterial(3, 'leaves'))
          roofTree.position.set((rng() - 0.5) * w * 0.4, h + 0.45, (rng() - 0.5) * w * 0.4)
          g.add(roofTree)
        }
      }
    } else if (cfg.scenery === 'candy') {
      const candyColors = [11, 6, 4, 7, 10, 13]
      const col = candyColors[Math.floor(rng() * candyColors.length)]
      if (variant % 2 === 0) {
        // Swirled lollipop tree with white frosting rim — vivid pink/mint/lemon/grape!
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 2.2, 8), this.cache.getMaterial(14, 'wool'))
        trunk.position.y = 0.9
        const pop = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.34, 16), this.cache.getMaterial(col, ''))
        pop.rotation.x = Math.PI / 2
        pop.position.y = 2.3
        const popRim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.17, 8, 18), this.cache.getMaterial(14, 'wool'))
        popRim.position.y = 2.3
        const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.11, 6, 14), this.cache.getMaterial(14, ''))
        swirl.position.set(0, 2.3, 0.18)
        const center = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), this.cache.getMaterial(14, ''))
        center.position.set(0, 2.3, 0.2)
        g.add(trunk, pop, popRim, swirl, center)
      } else {
        // Frosted gumdrop sphere — bright candy color with white sugar frosting cap
        const r = 0.85 + rng() * 0.5
        const gum = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 9), this.cache.getMaterial(col, ''))
        gum.scale.y = 0.8
        gum.position.y = r * 0.55
        const frost = new THREE.Mesh(new THREE.SphereGeometry(r * 0.72, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), this.cache.getMaterial(14, 'snow'))
        frost.scale.y = 0.8
        frost.position.y = r * 0.55 + r * 0.18
        g.add(gum, frost)
      }
    } else if (cfg.scenery === 'dino') {
      if (variant !== 3) {
        // Lush sunlit Minecraft oak tree
        const h = 2.3 + rng() * 2.3
        const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.52, h, 0.52), this.cache.getMaterial(12, 'oak_log'))
        trunk.position.y = h / 2 - 0.2
        g.add(trunk)
        for (let i = 0; i < 3; i++) {
          const size = i === 0 ? 2.3 : i === 1 ? 1.85 : 1.2
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(size, 0.8, size), this.cache.getMaterial(3, 'leaves'))
          leaf.position.set((rng() - 0.5) * 0.3, h + i * 0.58 - 0.25, (rng() - 0.5) * 0.3)
          g.add(leaf)
        }
      } else {
        // Sunlit golden sandstone & moss ruins with jungle ferns
        const ruinH = 0.9 + rng() * 1.1
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, ruinH, 1.1), this.cache.getMaterial(4, 'stone_brick'))
        pillar.position.y = ruinH / 2 - 0.15
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.28, 1.35), this.cache.getMaterial(9, 'stone_brick'))
        cap.position.y = ruinH - 0.05
        const moss = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 1.38), this.cache.getMaterial(13, 'leaves'))
        moss.position.y = ruinH + 0.12
        const fern = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.25, 5), this.cache.getMaterial(3, 'leaves'))
        fern.position.set(0.95, 0.42, 0.45)
        g.add(pillar, cap, moss, fern)
      }
    } else {
      // Space Station: glowing neon crystals, silver/cyan/gold pylons & ringed planets
      if (variant === 0 || variant === 3) {
        const gemCol = variant === 0 ? 6 : 10
        const gemEmissive = variant === 0 ? 0x22d3ee : 0xa855f7
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 0.4, 6), this.cache.getMaterial(14, 'space_hull'))
        base.position.y = 0
        const crystal = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.68, 0),
          this.cache.getMaterial(gemCol, '', { emissive: gemEmissive, emissiveIntensity: 0.78 })
        )
        crystal.position.y = 1.1
        crystal.scale.y = 1.75
        const shard = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.34, 0),
          this.cache.getMaterial(variant === 0 ? 10 : 6, '', { emissive: variant === 0 ? 0xa855f7 : 0x22d3ee, emissiveIntensity: 0.78 })
        )
        shard.position.set(0.55, 0.55, 0.25)
        shard.scale.y = 1.6
        g.add(base, crystal, shard)
      } else if (variant === 1) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 3.2, 0.38), this.cache.getMaterial(14, 'space_hull'))
        pylon.position.y = 1.4
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.35, 0.44), this.cache.getMaterial(4, 'gold_block'))
        band.position.y = 2.2
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.26, 10, 10),
          this.cache.getMaterial(6, '', { emissive: 0x22d3ee, emissiveIntensity: 0.95 })
        )
        beacon.position.y = 3.15
        g.add(pylon, band, beacon)
      } else {
        // Colorful floating ringed planet in the starry indigo sky
        const planetCol = [11, 10, 6, 4][Math.floor(rng() * 4)]
        const planet = new THREE.Mesh(
          new THREE.SphereGeometry(1.15, 14, 10),
          this.cache.getMaterial(planetCol, '', { emissive: 0x312e81, emissiveIntensity: 0.28 })
        )
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.75, 0.18, 6, 24),
          this.cache.getMaterial(4, 'gold_block', { emissive: 0xfacc15, emissiveIntensity: 0.35 })
        )
        ring.rotation.x = Math.PI / 2.35
        ring.rotation.z = 0.28
        const moon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), this.cache.getMaterial(14, 'snow'))
        moon.position.set(1.5, 0.85, 0.4)
        g.add(planet, ring, moon)
        g.position.y = 3.2 + rng() * 4.5
      }
    }
    return g
  }

  _rebuildScenery(cfg) {
    for (const slot of this.scenerySlots) {
      this.sceneryGroup.remove(slot.group)
    }
    this.scenerySlots = []
    let seed = 12345 + cfg.id.length * 977
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    const total = 30
    for (let i = 0; i < total; i++) {
      const side = i % 2 === 0 ? -1 : 1
      const distFromTrack = 6.2 + rng() * 8.5
      const group = this._makeSceneryItem(cfg, rng)
      const s = 0.85 + rng() * 0.55
      group.scale.setScalar(s)
      group.position.set(side * distFromTrack, 0, 14 - Math.floor(i / 2) * 13.5 - rng() * 4)
      group.rotation.y = rng() * Math.PI * 2
      this.sceneryGroup.add(group)
      this.scenerySlots.push({ group, side, rng })
    }
  }

  setRunner(blocks) {
    if (this.runnerRig) this.runnerSlot.remove(this.runnerRig)
    this.runnerRig = buildRunnerRig(blocks, this.cache)
    this.runnerSlot.add(this.runnerRig)
  }

  setBoard(blocks) {
    if (this.boardMesh) this.boardSlot.remove(this.boardMesh)
    this.boardMesh = buildBoardMesh(blocks, this.cache)
    this.boardSlot.add(this.boardMesh)
  }

  setTrainConfig(cfg) {
    this.trainCfg = cfg
    // Reset pooled trains so they pick up the new style/textures on next acquire.
    for (const key of ['train', 'ramp', 'moving_train']) {
      for (const m of this.obstaclePools[key]) this.trackObjGroup.remove(m)
      this.obstaclePools[key] = []
    }
    if (this.track) {
      for (const ob of this.track.obstacles) {
        if (ob._mesh) {
          this.trackObjGroup.remove(ob._mesh)
          ob._mesh = null
        }
      }
    }
  }

  setMode(mode, opts = {}) {
    this.mode = mode
    this.playGroup.visible = mode === 'play'
    this.studioGroup.visible = mode === 'studio'
    this.eraseBox.visible = false
    if (this.ghostMesh) this.ghostMesh.visible = false
    if (mode === 'studio') {
      this.studioKind = opts.kind === 'board' ? 'board' : 'runner'
      this._buildStudioPad()
      if (opts.blocks) this.syncStudioBlocks(opts.blocks)
      this.resetStudioCamera()
    }
  }

  setTrack(track, playMode = 'endless') {
    this.track = track
    this.playMode = playMode
    this.finishGate.visible = playMode === 'course' && Number.isFinite(track?.finishS)
    if (this.finishGate.visible) {
      this.finishGate.position.z = (this.simState?.distance || 0) - track.finishS
    }
  }

  setSimState(state) {
    this.simState = state
  }

  // ==========================================================================
  // Studio Voxel Editor
  // ==========================================================================
  _buildStudioPad() {
    for (const obj of this.studioDisposable) {
      this.studioGroup.remove(obj)
      obj.geometry?.dispose?.()
      if (obj.material && !Object.values(this.cache.materials).includes(obj.material)) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.())
        else obj.material.dispose?.()
      }
    }
    this.studioDisposable = []
    this.studioHitMeshes = []

    const grid = this.studioKind === 'board' ? BOARD_GRID : RUNNER_GRID
    const w = grid.maxX - grid.minX + 1
    const d = grid.maxZ - grid.minZ + 1
    const u = grid.unit

    const padW = w * u + 0.7
    const padD = d * u + 0.7
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(padW + 0.2, 0.16, padD + 0.2),
      this.cache.getMaterial(8, 'stone_brick')
    )
    base.position.y = -0.1
    this.studioGroup.add(base)
    this.studioDisposable.push(base)

    const tileGeo = new THREE.BoxGeometry(u * 0.97, 0.04, u * 0.97)
    for (let x = grid.minX; x <= grid.maxX; x++) {
      for (let z = grid.minZ; z <= grid.maxZ; z++) {
        const t = new THREE.Mesh(tileGeo, this.cache.getMaterial((x + z) % 2 === 0 ? 14 : 6, ''))
        t.position.set(x * u, -0.01, z * u)
        this.studioGroup.add(t)
        this.studioDisposable.push(t)
      }
    }

    const hitGeo = new THREE.PlaneGeometry(w * u, d * u)
    hitGeo.rotateX(-Math.PI / 2)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })
    const hit = new THREE.Mesh(hitGeo, hitMat)
    hit.position.y = 0.005
    hit.userData.isGround = true
    this.studioGroup.add(hit)
    this.studioDisposable.push(hit)
    this.studioHitMeshes.push(hit)

    if (this.ghostMesh) this.studioGroup.remove(this.ghostMesh)
    this.ghostMesh = new THREE.Mesh(this.cache.getGeometry(this.selectedShape), this.cache.getBasic(0x4ade80, { opacity: 0.42 }))
    this.ghostMesh.visible = false
    this.studioGroup.add(this.ghostMesh)
  }

  setStudioTool(tool) {
    this.studioTool = tool
    if (this.ghostMesh) {
      this.ghostMesh.material = tool === 'erase'
        ? this.cache.getBasic(0xf43f5e, { opacity: 0.42 })
        : this.cache.getBasic(0x4ade80, { opacity: 0.42 })
    }
  }

  setStudioBrush({ shape, color, texture, rot, part }) {
    if (shape) this.selectedShape = shape
    if (color != null) this.selectedColor = color
    if (texture !== undefined) this.selectedTexture = texture
    if (rot != null) this.selectedRot = rot
    if (part !== undefined) this.selectedPart = part
  }

  syncStudioBlocks(blocks) {
    this.studioBlocks = Array.isArray(blocks) ? blocks : []
    for (const m of this.studioHitMeshes.filter((x) => !x.userData.isGround)) {
      this.studioGroup.remove(m)
    }
    this.studioHitMeshes = this.studioHitMeshes.filter((x) => x.userData.isGround)

    // Remove old preview rig
    if (this.studioPreview) {
      this.studioGroup.remove(this.studioPreview)
      this.studioPreview = null
    }

    const grid = this.studioKind === 'board' ? BOARD_GRID : RUNNER_GRID
    if (this.studioKind === 'board') {
      this.studioPreview = buildBoardMesh(this.studioBlocks, this.cache)
      this.studioPreview.position.y = 0.24
      this.studioGroup.add(this.studioPreview)
      this.orbitTarget.set(0, 0.28, 0)
    } else {
      this.studioPreview = buildRunnerRig(this.studioBlocks, this.cache)
      this.studioPreview.rotation.y = Math.PI
      this.studioGroup.add(this.studioPreview)
      this.orbitTarget.set(0, 0.82, 0)
    }

    // Invisible hit boxes for each block cell so clicks place/remove reliably
    if (!this.studioHitGeo) this.studioHitGeo = new THREE.BoxGeometry(1, 1, 1)
    for (const blk of this.studioBlocks) {
      const hitMesh = new THREE.Mesh(this.studioHitGeo, this.cache.getBasic(0xffffff, { opacity: 0.001 }))
      hitMesh.scale.setScalar(grid.unit)
      hitMesh.position.set(blk.x * grid.unit, (blk.y + 0.5) * grid.unit, blk.z * grid.unit)
      hitMesh.userData.block = blk
      this.studioGroup.add(hitMesh)
      this.studioHitMeshes.push(hitMesh)
    }
  }

  resetStudioCamera() {
    this.orbitYaw = 0.58
    this.orbitPitch = 0.42
    this.orbitDist = this.studioKind === 'board' ? 4.4 : 5.6
  }

  _updateNdc(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
  }

  _raycastStudio(clientX, clientY) {
    this._updateNdc(clientX, clientY)
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hits = this.raycaster.intersectObjects(this.studioHitMeshes, false)
    if (hits.length === 0) return null
    const h = hits[0]
    const grid = this.studioKind === 'board' ? BOARD_GRID : RUNNER_GRID
    if (h.object.userData.block) {
      const blk = h.object.userData.block
      if (this.studioTool === 'erase') {
        return { kind: 'erase', block: blk }
      }
      const n = h.face.normal
      const nx = blk.x + Math.round(n.x)
      const ny = blk.y + Math.round(n.y)
      const nz = blk.z + Math.round(n.z)
      if (nx < grid.minX || nx > grid.maxX || ny < grid.minY || ny > grid.maxY || nz < grid.minZ || nz > grid.maxZ) {
        return { kind: 'erase', block: blk }
      }
      return { kind: 'place', x: nx, y: ny, z: nz }
    }
    // Ground plane
    const gx = Math.round(h.point.x / grid.unit)
    const gz = Math.round(h.point.z / grid.unit)
    if (gx < grid.minX || gx > grid.maxX || gz < grid.minZ || gz > grid.maxZ) return null
    if (this.studioTool === 'erase') return null
    return { kind: 'place', x: gx, y: grid.minY, z: gz }
  }

  _onContextMenuStudio(e) {
    const res = this._raycastStudio(e.clientX, e.clientY)
    if (res?.kind === 'erase' && res.block) {
      this.callbacks.onRemoveBlock?.(res.block)
    }
  }

  // ==========================================================================
  // Object Pools (Obstacles, Coins, Powerups, Particles)
  // ==========================================================================
  _acquireObstacle(ob) {
    if (ob._mesh) return ob._mesh
    const pool = this.obstaclePools[ob.type] || this.obstaclePools.train
    let mesh = pool.pop()
    if (!mesh) {
      if (ob.type === 'low_barrier' || ob.type === 'high_barrier') {
        mesh = makeBarrierMesh(ob.type, this.cache)
      } else {
        mesh = makeTrainMesh(ob.type, this.trainCfg, THEME_BY_ID[this.themeId], this.cache, ob.type === 'moving_train', ob)
      }
    }
    mesh.visible = true
    this.trackObjGroup.add(mesh)
    ob._mesh = mesh
    return mesh
  }

  _releaseObstacle(ob) {
    if (!ob._mesh) return
    const pool = this.obstaclePools[ob.type] || this.obstaclePools.train
    this.trackObjGroup.remove(ob._mesh)
    ob._mesh.visible = false
    pool.push(ob._mesh)
    ob._mesh = null
  }

  _acquireCoin(coin) {
    if (coin._mesh) return coin._mesh
    let mesh = this.coinPool.pop()
    if (!mesh) {
      const coinMat = new THREE.MeshLambertMaterial({
        map: this.cache.coinTex || undefined,
        color: 0xffffff,
        emissive: new THREE.Color(0xfacc15),
        emissiveIntensity: 0.42,
      })
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 14), coinMat)
      mesh.rotation.z = Math.PI / 2
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.05, 6, 16), this.cache.getBasic(0xfde047))
      rim.rotation.y = Math.PI / 2
      mesh.add(rim)
    }
    mesh.visible = true
    this.trackObjGroup.add(mesh)
    coin._mesh = mesh
    return mesh
  }

  _releaseCoin(coin) {
    if (!coin._mesh) return
    this.trackObjGroup.remove(coin._mesh)
    coin._mesh.visible = false
    this.coinPool.push(coin._mesh)
    coin._mesh = null
  }

  _acquirePowerup(pu) {
    if (pu._mesh) return pu._mesh
    const pool = this.powerupPools[pu.kind] || this.powerupPools.magnet
    let mesh = pool.pop()
    if (!mesh) mesh = makePowerupMesh(pu.kind, this.cache)
    mesh.visible = true
    this.trackObjGroup.add(mesh)
    pu._mesh = mesh
    return mesh
  }

  _releasePowerup(pu) {
    if (!pu._mesh) return
    const pool = this.powerupPools[pu.kind] || this.powerupPools.magnet
    this.trackObjGroup.remove(pu._mesh)
    pu._mesh.visible = false
    pool.push(pu._mesh)
    pu._mesh = null
  }

  _buildParticles() {
    for (let i = 0; i < 140; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 1 })
      const m = new THREE.Mesh(this.particleGeo, mat)
      m.visible = false
      this.particleGroup.add(m)
      this.particles.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 1, spin: 0 })
    }
  }

  spawnBurst(x, y, z, colors = [0xfacc15, 0xfef08a, 0xffffff], count = 10, power = 3.2, gravity = 7) {
    let spawned = 0
    for (const p of this.particles) {
      if (p.life > 0) continue
      p.life = 0.55 + Math.random() * 0.55
      p.maxLife = p.life
      p.gravity = gravity
      p.mesh.visible = true
      p.mesh.position.set(x, y, z)
      p.mesh.scale.setScalar(0.7 + Math.random() * 1.1)
      p.mesh.material.color.setHex(colors[Math.floor(Math.random() * colors.length)])
      p.mesh.material.opacity = 1
      p.vel.set((Math.random() - 0.5) * power, Math.random() * power * 0.85 + 1.2, (Math.random() - 0.5) * power + 1.5)
      p.spin = (Math.random() - 0.5) * 12
      spawned++
      if (spawned >= count) break
    }
  }

  spawnConfetti(z = -2) {
    const colors = [0xf43f5e, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0xa855f7, 0xec4899]
    for (let wave = 0; wave < 3; wave++) {
      this.spawnBurst((Math.random() - 0.5) * 5, 3.2 + wave * 0.5, z - wave * 1.5, colors, 36, 6.5, 3.5)
    }
  }

  triggerShake(amount = 0.35) {
    this.shake = Math.max(this.shake, amount)
  }

  _updateParticles(dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.mesh.visible = false
        continue
      }
      p.vel.y -= (p.gravity ?? 7) * dt
      p.mesh.position.addScaledVector(p.vel, dt)
      p.mesh.rotation.x += p.spin * dt
      p.mesh.rotation.y += p.spin * 0.7 * dt
      p.mesh.material.opacity = Math.min(1, p.life / (p.maxLife * 0.45))
    }
  }

  _syncTrackObjects(state, dt, elapsed) {
    if (!this.track) return
    const dist = state.distance
    const zMin = -175
    const zMax = 24

    for (const ob of this.track.obstacles) {
      const z = dist - ob.s
      if (ob.destroyed || z < zMin || z > zMax) {
        if (ob._mesh) this._releaseObstacle(ob)
        continue
      }
      const mesh = this._acquireObstacle(ob)
      mesh.position.set(LANE_X[ob.lane] ?? 0, 0, z)
      if (ob.type === 'moving_train') {
        mesh.position.y = Math.sin(elapsed * 22 + ob.s) * 0.02
      }
    }

    for (const coin of this.track.coins) {
      if (coin.collected) {
        if (coin._mesh) {
          const p = coin._mesh.position
          this.spawnBurst(p.x, p.y, p.z, [0xfacc15, 0xfef08a, 0xffffff], 4, 1.8, 3)
          this._releaseCoin(coin)
        }
        continue
      }
      const z = dist - coin.s
      if (z < zMin || z > 10) {
        if (coin._mesh) this._releaseCoin(coin)
        continue
      }
      const mesh = this._acquireCoin(coin)
      const cx = coin.magnetized ? (coin.laneF ?? coin.lane) * 2.4 : (LANE_X[coin.lane] ?? 0)
      mesh.position.set(cx, coin.y ?? 0.95, z)
      mesh.rotation.y = elapsed * 4.5 + coin.s * 0.1
    }

    for (const pu of this.track.powerups) {
      if (pu.collected) {
        if (pu._mesh) {
          const p = pu._mesh.position
          this.spawnBurst(p.x, p.y, p.z, [0x38bdf8, 0xa855f7, 0xffffff], 12, 2.8, 2)
          this._releasePowerup(pu)
        }
        continue
      }
      const z = dist - pu.s
      if (z < zMin || z > 10) {
        if (pu._mesh) this._releasePowerup(pu)
        continue
      }
      const mesh = this._acquirePowerup(pu)
      mesh.position.set(LANE_X[pu.lane] ?? 0, (pu.y ?? 1.15) + Math.sin(elapsed * 3 + pu.s) * 0.12, z)
      mesh.userData.core.rotation.y += dt * 2.6
      mesh.userData.ring.rotation.z += dt * 1.4
    }

    if (this.finishGate.visible) {
      this.finishGate.position.z = dist - this.track.finishS
    }
  }

  _updateSleepersAndScenery(dist, dt) {
    const m = new THREE.Matrix4()
    const spacing = this.sleeperSpacing
    const offset = dist % spacing
    let idx = 0
    for (let lane = 0; lane < 3; lane++) {
      for (let i = 0; i < this.sleeperCountPerLane; i++) {
        const z = 18 - i * spacing + offset
        m.makeTranslation(LANE_X[lane], -0.05, z)
        this.sleepers.setMatrixAt(idx++, m)
      }
    }
    this.sleepers.instanceMatrix.needsUpdate = true

    const scroll = (this.simState?.speed ?? 11) * dt
    for (const slot of this.scenerySlots) {
      slot.group.position.z += scroll
      if (slot.group.position.z > 22) {
        slot.group.position.z -= 205
        slot.group.position.x = slot.side * (6.2 + slot.rng() * 9)
      }
    }
  }

  _animateRunner(state, dt, elapsed) {
    if (!this.runnerRig) return
    const u = this.runnerRig.userData
    this.runnerSlot.position.set(state.x, state.y, 0)
    this.boardSlot.position.set(state.x, state.y - 0.14, 0.05)

    const laneDelta = LANE_X[state.lane] - state.x
    u.lean.rotation.z = THREE.MathUtils.lerp(u.lean.rotation.z, -laneDelta * 0.22, Math.min(1, dt * 10))
    u.lean.rotation.y = THREE.MathUtils.lerp(u.lean.rotation.y, -laneDelta * 0.14, Math.min(1, dt * 10))

    const phase = state.animTime * (9.5 + state.speed * 0.22)
    const swing = Math.sin(phase)
    const isRolling = state.rollTimer > 0 && state.onGround && state.jetpackTimer <= 0
    const isJetpack = state.jetpackTimer > 0
    const isBoard = state.boardActive || state.boardTimer > 0
    const isStumbling = state.stumbleTimer > 0

    u.flameGroup.visible = isJetpack
    if (isJetpack) {
      const f = 0.85 + Math.sin(elapsed * 32) * 0.22
      u.flameOuter.scale.set(f, 1 + Math.sin(elapsed * 28) * 0.25, f)
      u.flameInner.scale.set(f, 1.1, f)
    }

    if (isRolling) {
      u.lean.scale.y = THREE.MathUtils.lerp(u.lean.scale.y, 0.5, Math.min(1, dt * 18))
      u.lean.rotation.x = THREE.MathUtils.lerp(u.lean.rotation.x, -0.55, Math.min(1, dt * 16))
      u.armL.rotation.x = -1.1
      u.armR.rotation.x = -1.1
      u.legL.rotation.x = 1.1
      u.legR.rotation.x = 1.1
      u.body.position.y = 0
    } else {
      u.lean.scale.y = THREE.MathUtils.lerp(u.lean.scale.y, 1, Math.min(1, dt * 14))
      u.lean.rotation.x = THREE.MathUtils.lerp(u.lean.rotation.x, isBoard ? 0.08 : 0, Math.min(1, dt * 10))

      if (!state.onGround && !isJetpack) {
        // Jump / fall pose
        u.armL.rotation.x = THREE.MathUtils.lerp(u.armL.rotation.x, -2.3, Math.min(1, dt * 10))
        u.armR.rotation.x = THREE.MathUtils.lerp(u.armR.rotation.x, -2.3, Math.min(1, dt * 10))
        u.legL.rotation.x = THREE.MathUtils.lerp(u.legL.rotation.x, 0.55, Math.min(1, dt * 10))
        u.legR.rotation.x = THREE.MathUtils.lerp(u.legR.rotation.x, -0.35, Math.min(1, dt * 10))
      } else if (isBoard) {
        u.armL.rotation.x = Math.sin(elapsed * 3) * 0.25 - 0.25
        u.armR.rotation.x = -Math.sin(elapsed * 3) * 0.25 - 0.25
        u.armL.rotation.z = 0.35
        u.armR.rotation.z = -0.35
        u.legL.rotation.x = 0.18
        u.legR.rotation.x = -0.18
      } else {
        const amp = isJetpack ? 0.28 : 0.58
        u.armL.rotation.x = swing * amp
        u.armR.rotation.x = -swing * amp
        u.armL.rotation.z = 0.06
        u.armR.rotation.z = -0.06
        u.legL.rotation.x = isJetpack ? 0.3 : -swing * 0.65
        u.legR.rotation.x = isJetpack ? -0.18 : swing * 0.65
      }
      u.body.position.y = state.onGround && !isBoard ? Math.abs(Math.cos(phase)) * 0.045 : 0
      u.head.rotation.y = Math.sin(elapsed * 1.7) * 0.08
    }

    if (isStumbling) {
      u.armL.rotation.z = Math.sin(elapsed * 28) * 0.9
      u.armR.rotation.z = -Math.sin(elapsed * 28) * 0.9
      u.head.rotation.z = Math.sin(elapsed * 24) * 0.18
    } else {
      u.head.rotation.z = 0
    }

    // Blink runner briefly while invincible
    this.runnerSlot.visible = !(state.invincibleTimer > 0 && Math.floor(elapsed * 14) % 2 === 0 && !isBoard)

    // Hoverboard visibility & trail pulse
    this.boardSlot.visible = isBoard
    if (isBoard && this.boardMesh) {
      this.boardSlot.rotation.z = -laneDelta * 0.3
      this.boardSlot.rotation.x = state.onGround ? 0 : -0.14
      const trail = this.boardMesh.userData.trail
      trail.material.opacity = 0.3 + Math.sin(elapsed * 12) * 0.14
    }

    // Owl Inspector chaser position & flapping (just behind the runner, peeking over shoulder)
    const targetZ = 10.5 - state.chaserClose * 8.1
    const targetX = state.x * 0.82 - state.chaserClose * 1.05
    this.chaser.position.z = THREE.MathUtils.lerp(this.chaser.position.z, targetZ, Math.min(1, dt * 4))
    this.chaser.position.x = THREE.MathUtils.lerp(this.chaser.position.x, targetX, Math.min(1, dt * 5))
    this.chaser.position.y = 0.08 + Math.abs(Math.sin(phase * 1.15)) * (0.22 + state.chaserClose * 0.22)
    this.chaser.userData.wingL.rotation.z = Math.sin(elapsed * 16) * 0.75
    this.chaser.userData.wingR.rotation.z = -Math.sin(elapsed * 16) * 0.75
    this.chaser.userData.head.rotation.z = Math.sin(elapsed * 5) * 0.08
  }

  _updatePlayCamera(state, dt) {
    const jetpackCam = state.jetpackTimer > 0 ? 1.6 : 0
    const targetCamX = state.x * 0.44
    const targetCamY = 4.35 + state.y * 0.24 + jetpackCam
    const targetCamZ = 7.5 + (state.boardActive ? 0.4 : 0)
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, targetCamX, Math.min(1, dt * 6))
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, targetCamY, Math.min(1, dt * 5))
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, targetCamZ, Math.min(1, dt * 5))

    if (this.shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake
      this.camera.position.y += (Math.random() - 0.5) * this.shake
      this.shake *= Math.exp(-dt * 7.5)
    }

    this.camera.lookAt(state.x * 0.3, 1.5 + state.y * 0.36 + jetpackCam * 0.6, -5.6)
  }

  _updateStudioCamera(dt, elapsed) {
    const cp = Math.cos(this.orbitPitch)
    this.camera.position.set(
      this.orbitTarget.x + Math.sin(this.orbitYaw) * cp * this.orbitDist,
      this.orbitTarget.y + Math.sin(this.orbitPitch) * this.orbitDist,
      this.orbitTarget.z + Math.cos(this.orbitYaw) * cp * this.orbitDist
    )
    this.camera.lookAt(this.orbitTarget)

    if (this.studioPreview) {
      if (this.studioKind === 'runner') {
        const u = this.studioPreview.userData
        const swing = Math.sin(elapsed * 5.5) * 0.55
        u.armL.rotation.x = swing
        u.armR.rotation.x = -swing
        u.legL.rotation.x = -swing * 0.7
        u.legR.rotation.x = swing * 0.7
        u.body.position.y = Math.abs(Math.cos(elapsed * 5.5)) * 0.03
      } else {
        this.studioPreview.position.y = 0.28 + Math.sin(elapsed * 2.4) * 0.06
        this.studioPreview.rotation.y = Math.sin(elapsed * 0.9) * 0.18
      }
      if (this.studioKind === 'runner') {
        this.studioPreview.rotation.y = Math.PI + Math.sin(elapsed * 0.65) * 0.3
      }
    }
  }

  _loop() {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this._loop)
    const dt = Math.min(0.05, this.clock.getDelta() || 0.016)
    const elapsed = this.clock.elapsedTime

    if (this.mode === 'play' && this.simState) {
      if (this.camera.view) this.camera.clearViewOffset()
      const state = this.simState
      this.callbacks.onFrame?.(dt)
      if (this.mode !== 'play') {
        // Mode may have changed inside onFrame (e.g. game over -> studio)
      } else {
        this._updateSleepersAndScenery(state.distance, state.status === 'running' ? dt : 0)
        this._syncTrackObjects(state, dt, elapsed)
        this._animateRunner(state, dt, elapsed)
        this._updatePlayCamera(state, dt)
      }
    } else if (this.mode === 'studio') {
      const size = this.renderer.getSize(new THREE.Vector2())
      this.camera.setViewOffset(size.x, size.y, 0, Math.round(size.y * 0.15), size.x, size.y)
      this._updateStudioCamera(dt, elapsed)
    }

    this._updateParticles(dt)
    this.renderer.render(this.scene, this.camera)
  }

  // ==========================================================================
  // Pointer Input (Play swipes / Studio orbit + place/erase)
  // ==========================================================================
  _onPointerDown(e) {
    if (e.target !== this.canvas) return
    this.canvas.setPointerCapture?.(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (this.mode === 'studio' && this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values())
      this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      this.dragState = null
      return
    }

    this.dragState = {
      pointerId: e.pointerId,
      button: e.button,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: 0,
    }
  }

  _onPointerMove(e) {
    if (e.target !== this.canvas && !this.dragState) return
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    if (this.mode === 'studio' && this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values())
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      if (this.pinchDist > 0) {
        this.orbitDist = Math.max(2.2, Math.min(14, this.orbitDist + (this.pinchDist - dist) * 0.018))
      }
      this.pinchDist = dist
      return
    }

    if (this.dragState && this.dragState.pointerId === e.pointerId) {
      const dx = e.clientX - this.dragState.lastX
      const dy = e.clientY - this.dragState.lastY
      this.dragState.lastX = e.clientX
      this.dragState.lastY = e.clientY
      this.dragState.moved += Math.hypot(dx, dy)

      if (this.mode === 'studio' && this.dragState.moved >= 6) {
        this.orbitYaw -= dx * 0.009
        this.orbitPitch = Math.max(0.12, Math.min(1.42, this.orbitPitch + dy * 0.008))
        if (this.ghostMesh) this.ghostMesh.visible = false
        this.eraseBox.visible = false
      }
      return
    }

    if (this.mode === 'studio' && e.target === this.canvas && this.studioTool === 'erase') {
      const res = this._raycastStudio(e.clientX, e.clientY)
      if (res?.kind === 'erase' && res.block) {
        const grid = this.studioKind === 'board' ? BOARD_GRID : RUNNER_GRID
        this.eraseBox.position.set(res.block.x * grid.unit, (res.block.y + 0.5) * grid.unit, res.block.z * grid.unit)
        this.eraseBox.scale.setScalar(grid.unit)
        this.eraseBox.visible = true
      } else {
        this.eraseBox.visible = false
      }
    }
  }

  _onPointerUp(e) {
    this.pointers.delete(e.pointerId)
    if (this.pointers.size < 2) this.pinchDist = 0
    if (!this.dragState || this.dragState.pointerId !== e.pointerId) return
    const drag = this.dragState
    this.dragState = null
    if (e.target !== this.canvas) return

    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY

    if (this.mode === 'play') {
      const adx = Math.abs(dx)
      const ady = Math.abs(dy)
      if (Math.max(adx, ady) >= 28) {
        if (adx > ady) this.callbacks.onSwipe?.(dx > 0 ? 'right' : 'left')
        else this.callbacks.onSwipe?.(dy > 0 ? 'down' : 'up')
      } else if (drag.moved < 12) {
        // Quick tap: upper half jumps, lower half rolls
        const rect = this.canvas.getBoundingClientRect()
        const relY = (e.clientY - rect.top) / Math.max(1, rect.height)
        this.callbacks.onSwipe?.(relY < 0.62 ? 'up' : 'down')
      }
      return
    }

    if (this.mode === 'studio') {
      if (drag.moved <= 8) {
        if (drag.button === 2) {
          this._onContextMenuStudio(e)
          return
        }
        const res = this._raycastStudio(e.clientX, e.clientY)
        if (!res) return
        if (res.kind === 'erase' && res.block) {
          this.callbacks.onRemoveBlock?.(res.block)
        } else if (res.kind === 'place') {
          this.callbacks.onPlaceBlock?.({
            x: res.x,
            y: res.y,
            z: res.z,
            shape: this.selectedShape,
            color: this.selectedColor,
            rot: this.selectedRot,
            texture: this.selectedTexture || '',
            part: this.selectedPart === 'auto' ? undefined : this.selectedPart,
          })
        }
      }
    }
  }

  _onWheel(e) {
    if (this.mode !== 'studio' || e.target !== this.canvas) return
    e.preventDefault()
    this.orbitDist = Math.max(2.2, Math.min(14, this.orbitDist + e.deltaY * 0.006))
  }

  dispose() {
    this.disposed = true
    if (this.rafId) cancelAnimationFrame(this.rafId)
    this.canvas.removeEventListener('pointerdown', this._onPointerDown)
    this.canvas.removeEventListener('pointermove', this._onPointerMove)
    this.canvas.removeEventListener('pointerup', this._onPointerUp)
    this.canvas.removeEventListener('pointercancel', this._onPointerUp)
    this.canvas.removeEventListener('wheel', this._onWheel)
    this.canvas.removeEventListener('contextmenu', this._onContextMenu)
    this.resizeObserver?.disconnect?.()
    if (!this.resizeObserver) window.removeEventListener('resize', this._handleResize)

    for (const p of this.particles) p.mesh.material.dispose()
    this.particleGeo.dispose()
    this.groundMat.dispose()
    this.bedMat.dispose()
    this.railMat.dispose()
    this.sleeperMat.dispose()
    this.sleepers.dispose()
    this.starfield.geometry.dispose()
    this.starMat.dispose()
    this.studioHitGeo?.dispose?.()
    this.cache.dispose()
    this.renderer.dispose()
  }
}
