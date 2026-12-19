import * as THREE from 'three'
import { COLORS, clampColorIndex } from '../editdash/palette.js'
import {
  TEXTURE_PRESET_BY_ID,
  TINTABLE_TEXTURE_IDS,
  resolveTextureDef,
  buildTintedTextureDef,
  createThreeBlockTexture,
  normalizeCustomTexture,
  sanitizeTextureId,
} from '../editcraft/blockTextures.js'
import {
  GRID_SIZE,
  BUILDING_DEFS,
  TROOP_DEFS,
  SPELL_DEFS,
  THEME_BY_ID,
  clampTheme,
} from './constants.js'
import { buildingCenter, distToAABB } from './sim.js'

const HALF = GRID_SIZE / 2

export function isSolidTextureKey(textureKey) {
  if (textureKey == null) return true
  const clean = String(textureKey).trim().toLowerCase()
  return clean === '' || clean === 'solid' || clean === 'none' || clean === 'plain' || clean === 'crayon'
}

function makeRadialShadowTexture() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 64
  const ctx = c.getContext('2d')
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30)
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)')
  grad.addColorStop(0.65, 'rgba(15, 23, 42, 0.28)')
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export class ClashMaterialCache {
  constructor() {
    this.customTextures = new Map()
    this.textures = new Map()
    this.materials = new Map()
    this.basicMaterials = new Map()
    this.geometries = new Map()
    this.unitBox = new THREE.BoxGeometry(1, 1, 1)
    this.shadowTex = makeRadialShadowTexture()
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
    if (isSolidTextureKey(textureKey)) return null
    const c = clampColorIndex(colorIdx) || 1
    const cleanHex = /^#[0-9a-fA-F]{6}$/.test(hexOverride) ? hexOverride.toLowerCase() : ''
    const cleanTex = sanitizeTextureId(textureKey)
    if (TINTABLE_TEXTURE_IDS.has(cleanTex)) {
      const preset = TEXTURE_PRESET_BY_ID[cleanTex]
      const tinted = buildTintedTextureDef(preset, cleanHex || COLORS[c])
      const key = `preset:${tinted.id}`
      if (!this.textures.has(key)) this.textures.set(key, createThreeBlockTexture(THREE, tinted))
      return this.textures.get(key)
    }
    const def = resolveTextureDef(textureKey, c, this.customTextures)
    const key = def?.id && TEXTURE_PRESET_BY_ID[def.id]
      ? `preset:${def.id}`
      : `custom:${def?.key || def?.id}:${(def?.rows || [])[0] || ''}`
    if (!this.textures.has(key)) this.textures.set(key, createThreeBlockTexture(THREE, def))
    return this.textures.get(key)
  }

  getMaterial(colorIdx, textureKey = '', opts = {}) {
    const c = clampColorIndex(colorIdx) || 1
    const hex = typeof opts.hex === 'string' ? opts.hex.toLowerCase() : ''
    const solid = isSolidTextureKey(textureKey)
    const ei = opts.emissiveIntensity ?? 0.5
    const key = `${c}|${solid ? 'solid' : textureKey}|${hex}|${opts.emissive || 0}|${opts.emissive ? ei : 0}|${opts.transparent ? opts.opacity : 1}`
    if (!this.materials.has(key)) {
      const map = solid ? null : this.getTexture(c, textureKey, hex)
      const params = {
        color: map ? 0xffffff : new THREE.Color(/^#[0-9a-fA-F]{6}$/.test(hex) ? hex : COLORS[c]),
      }
      if (map) params.map = map
      const mat = new THREE.MeshLambertMaterial(params)
      if (opts.emissive) {
        mat.emissive = new THREE.Color(opts.emissive)
        mat.emissiveIntensity = ei
      }
      if (opts.transparent) {
        mat.transparent = true
        mat.opacity = opts.opacity ?? 0.6
        mat.depthWrite = false
      }
      this.materials.set(key, mat)
    }
    return this.materials.get(key)
  }

  getBasic(color, opts = {}) {
    const key = `${color}|${opts.opacity ?? 1}|${opts.blending || 0}|${opts.map ? 'map' : 'nomap'}`
    if (!this.basicMaterials.has(key)) {
      const params = {
        color,
        transparent: (opts.opacity ?? 1) < 1 || Boolean(opts.map),
        opacity: opts.opacity ?? 1,
        blending: opts.blending || THREE.NormalBlending,
        depthWrite: (opts.opacity ?? 1) >= 1 && !opts.map,
        side: opts.side || THREE.FrontSide,
      }
      if (opts.map) params.map = opts.map
      this.basicMaterials.set(key, new THREE.MeshBasicMaterial(params))
    }
    return this.basicMaterials.get(key)
  }

  getPrimitive(kind, ...args) {
    const key = `${kind}:${args.join(':')}`
    if (!this.geometries.has(key)) {
      let geo
      if (kind === 'sphere') geo = new THREE.SphereGeometry(...args)
      else if (kind === 'cylinder') geo = new THREE.CylinderGeometry(...args)
      else if (kind === 'cone') geo = new THREE.ConeGeometry(...args)
      else if (kind === 'torus') geo = new THREE.TorusGeometry(...args)
      else if (kind === 'octahedron') geo = new THREE.OctahedronGeometry(...args)
      else if (kind === 'plane') geo = new THREE.PlaneGeometry(...args)
      else if (kind === 'ring') geo = new THREE.RingGeometry(...args)
      else if (kind === 'circle') geo = new THREE.CircleGeometry(...args)
      else geo = new THREE.BoxGeometry(...args)
      this.geometries.set(key, geo)
    }
    return this.geometries.get(key)
  }

  dispose() {
    for (const t of this.textures.values()) t?.dispose?.()
    for (const m of this.materials.values()) m.dispose()
    for (const m of this.basicMaterials.values()) m.dispose()
    for (const g of this.geometries.values()) g.dispose()
    this.unitBox.dispose()
    this.shadowTex?.dispose?.()
    this.textures.clear()
    this.materials.clear()
    this.basicMaterials.clear()
    this.geometries.clear()
  }
}

function addBox(parent, w, h, d, material, cache, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(cache.unitBox, material)
  mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

function addPrim(parent, kind, args, material, cache, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(cache.getPrimitive(kind, ...args), material)
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}

function makeBlobShadow(cache, radius = 0.5) {
  const mat = cache.getBasic(0x0f172a, { opacity: 0.32, map: cache.shadowTex })
  const m = new THREE.Mesh(cache.getPrimitive('plane', 1, 1), mat)
  m.rotation.x = -Math.PI / 2
  m.scale.setScalar(radius * 2)
  m.position.y = 0.018
  m.renderOrder = 1
  return m
}

function makePitchedRoof(parent, w, d, h, mat, cache, x, y, z) {
  const roof = addPrim(parent, 'cone', [1, 1, 4], mat, cache, x, y, z)
  roof.rotation.y = Math.PI / 4
  roof.scale.set(w * 0.78, h, d * 0.78)
  return roof
}

function addFlagPole(parent, cache, style, x, y, z, height = 1.1) {
  const poleMat = cache.getMaterial(8, '', { hex: '#94a3b8' })
  addPrim(parent, 'cylinder', [0.035, 0.035, height, 6], poleMat, cache, x, y + height / 2, z)
  const flagGroup = new THREE.Group()
  flagGroup.position.set(x, y + height - 0.18, z)
  const flagColor = COLORS[clampColorIndex(style?.castleColor) || 1]
  const flagMat = style?.usePixelFlags
    ? cache.getMaterial(style?.castleColor || 1, 'checker')
    : cache.getMaterial(style?.castleColor || 1, '', { hex: flagColor })
  const seg1 = addBox(flagGroup, 0.26, 0.24, 0.04, flagMat, cache, 0.15, 0, 0)
  const seg2 = addBox(flagGroup, 0.24, 0.24, 0.04, flagMat, cache, 0.39, -0.02, 0)
  const tip = addPrim(flagGroup, 'cone', [0.09, 0.18, 4], cache.getMaterial(4, '', { hex: '#fdd835' }), cache, 0.55, -0.04, 0)
  tip.rotation.z = -Math.PI / 2
  parent.add(flagGroup)
  return flagGroup
}

// ============================================================================
// Blocky Building Models (clean solid EditBird colors + selective pixel accents)
// ============================================================================
export function buildBuildingModel(type, cache, style = {}, neighborWalls = null) {
  const root = new THREE.Group()
  const roofColor = style?.castleColor || 1
  const roofMat = cache.getMaterial(roofColor, '')
  const creamMat = cache.getMaterial(14, '', { hex: '#fef3c7' })
  const whiteMat = cache.getMaterial(14, '')
  const woodMat = cache.getMaterial(12, '', { hex: '#8d6e63' })
  const darkWoodMat = cache.getMaterial(12, '', { hex: '#5d4037' })
  const stoneTex = style?.wallTexture || 'stone_brick'
  const stoneMat = cache.getMaterial(8, stoneTex)
  const ironMat = cache.getMaterial(5, '', { hex: '#334155' })
  const goldMat = cache.getMaterial(4, '', { hex: '#facc15', emissive: 0xca8a04, emissiveIntensity: 0.18 })
  const parts = {}

  switch (type) {
    case 'town_hall': {
      addBox(root, 1.82, 0.24, 1.82, stoneMat, cache, 0, 0.12, 0)
      addBox(root, 1.58, 0.72, 1.58, creamMat, cache, 0, 0.58, 0)
      // Timber frame corners
      for (const sx of [-0.72, 0.72]) {
        for (const sz of [-0.72, 0.72]) {
          addBox(root, 0.14, 0.74, 0.14, darkWoodMat, cache, sx, 0.58, sz)
        }
      }
      // Door & windows on front (+Z)
      addBox(root, 0.38, 0.5, 0.08, darkWoodMat, cache, 0, 0.45, 0.81)
      addBox(root, 0.1, 0.1, 0.04, goldMat, cache, 0.12, 0.45, 0.86)
      const glassMat = cache.getMaterial(6, '', { hex: '#7dd3fc', emissive: 0x38bdf8, emissiveIntensity: 0.3 })
      for (const sx of [-0.46, 0.46]) {
        addBox(root, 0.24, 0.24, 0.06, whiteMat, cache, sx, 0.66, 0.81)
        addBox(root, 0.16, 0.16, 0.07, glassMat, cache, sx, 0.66, 0.83)
      }
      // First tier roof
      addBox(root, 1.82, 0.14, 1.82, roofMat, cache, 0, 0.99, 0)
      makePitchedRoof(root, 1.65, 1.65, 0.52, roofMat, cache, 0, 1.28, 0)
      // Second tier keep
      addBox(root, 0.86, 0.56, 0.86, creamMat, cache, 0, 1.44, 0)
      addBox(root, 1.0, 0.12, 1.0, goldMat, cache, 0, 1.73, 0)
      makePitchedRoof(root, 1.05, 1.05, 0.56, roofMat, cache, 0, 2.04, 0)
      parts.flag = addFlagPole(root, cache, style, 0, 2.28, 0, 0.92)
      break
    }

    case 'cannon': {
      addBox(root, 0.92, 0.18, 0.92, stoneMat, cache, 0, 0.09, 0)
      addBox(root, 0.7, 0.22, 0.7, cache.getMaterial(8, '', { hex: '#64748b' }), cache, 0, 0.28, 0)
      const turret = new THREE.Group()
      turret.position.y = 0.42
      addPrim(turret, 'sphere', [0.28, 10, 8], ironMat, cache, 0, 0.04, 0)
      const barrel = addPrim(turret, 'cylinder', [0.14, 0.18, 0.68, 10], ironMat, cache, 0.3, 0.12, 0)
      barrel.rotation.z = -Math.PI / 2
      const muzzle = addPrim(turret, 'cylinder', [0.19, 0.19, 0.12, 10], cache.getMaterial(5, '', { hex: '#1e293b' }), cache, 0.62, 0.12, 0)
      muzzle.rotation.z = -Math.PI / 2
      root.add(turret)
      parts.turret = turret
      parts.barrel = barrel
      break
    }

    case 'archer_tower': {
      addBox(root, 0.88, 0.18, 0.88, stoneMat, cache, 0, 0.09, 0)
      // 4 timber/stone legs
      for (const sx of [-0.28, 0.28]) {
        for (const sz of [-0.28, 0.28]) {
          addBox(root, 0.14, 1.25, 0.14, woodMat, cache, sx, 0.76, sz)
        }
      }
      addBox(root, 0.78, 0.12, 0.78, darkWoodMat, cache, 0, 1.4, 0)
      // Crenellated top
      const crenMat = cache.getMaterial(8, style?.towerTexture || '')
      for (const [cx, cz] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32], [0, -0.34], [0, 0.34], [-0.34, 0], [0.34, 0]]) {
        addBox(root, 0.16, 0.22, 0.16, crenMat, cache, cx, 1.55, cz)
      }
      // Perched blocky owl
      const owl = new THREE.Group()
      owl.position.set(0, 1.62, 0)
      const owlBody = cache.getMaterial(12, '', { hex: '#8d6e63' })
      addBox(owl, 0.34, 0.36, 0.3, owlBody, cache, 0, 0.18, 0)
      addBox(owl, 0.4, 0.3, 0.34, owlBody, cache, 0, 0.46, 0)
      for (const sx of [-0.1, 0.1]) {
        addBox(owl, 0.13, 0.13, 0.05, whiteMat, cache, sx, 0.49, 0.18)
        addBox(owl, 0.06, 0.07, 0.04, cache.getMaterial(5, ''), cache, sx, 0.49, 0.21)
      }
      const beak = addPrim(owl, 'cone', [0.06, 0.1, 4], cache.getMaterial(9, ''), cache, 0, 0.41, 0.2)
      beak.rotation.x = Math.PI / 2
      const wingL = addBox(owl, 0.08, 0.26, 0.24, cache.getMaterial(12, '', { hex: '#6d4c41' }), cache, -0.2, 0.2, 0)
      const wingR = addBox(owl, 0.08, 0.26, 0.24, cache.getMaterial(12, '', { hex: '#6d4c41' }), cache, 0.2, 0.2, 0)
      root.add(owl)
      parts.owl = owl
      parts.wingL = wingL
      parts.wingR = wingR
      break
    }

    case 'wizard_tower': {
      addBox(root, 0.9, 0.2, 0.9, stoneMat, cache, 0, 0.1, 0)
      const spireMat = cache.getMaterial(10, style?.towerTexture || '', { hex: style?.towerTexture ? undefined : '#7c3aed' })
      addPrim(root, 'cylinder', [0.24, 0.36, 1.45, 6], spireMat, cache, 0, 0.9, 0)
      addPrim(root, 'cylinder', [0.34, 0.34, 0.12, 6], goldMat, cache, 0, 1.62, 0)
      const crystal = addPrim(
        root, 'octahedron', [0.28, 0],
        cache.getMaterial(6, '', { hex: '#22d3ee', emissive: 0x06b6d4, emissiveIntensity: 0.85 }),
        cache, 0, 1.98, 0
      )
      crystal.scale.y = 1.35
      const halo = addPrim(
        root, 'torus', [0.34, 0.035, 6, 18],
        cache.getBasic(0x67e8f9, { opacity: 0.85 }),
        cache, 0, 1.98, 0
      )
      halo.rotation.x = Math.PI / 2
      parts.crystal = crystal
      parts.halo = halo
      break
    }

    case 'air_rocket': {
      addBox(root, 0.9, 0.16, 0.9, cache.getMaterial(8, style?.towerTexture || 'metal_plate'), cache, 0, 0.08, 0)
      addBox(root, 0.5, 0.42, 0.5, cache.getMaterial(2, '', { hex: '#3b82f6' }), cache, 0, 0.36, 0)
      const rack = new THREE.Group()
      rack.position.set(0, 0.58, 0)
      for (const sx of [-0.17, 0.17]) {
        const tube = addPrim(rack, 'cylinder', [0.12, 0.14, 0.52, 8], whiteMat, cache, sx, 0.18, 0)
        tube.rotation.x = -0.35
        const nose = addPrim(rack, 'cone', [0.12, 0.2, 8], cache.getMaterial(1, ''), cache, sx, 0.47, -0.1)
        nose.rotation.x = -0.35
      }
      root.add(rack)
      parts.rack = rack
      break
    }

    case 'gold_mine': {
      addBox(root, 0.92, 0.14, 0.92, cache.getMaterial(12, '', { hex: '#a16207' }), cache, 0, 0.07, 0)
      addBox(root, 0.62, 0.44, 0.56, darkWoodMat, cache, 0, 0.34, -0.1)
      addBox(root, 0.74, 0.12, 0.68, roofMat, cache, 0, 0.6, -0.1)
      // Gold ore pile out front
      const oreMat = cache.getMaterial(4, 'gold_block')
      addBox(root, 0.34, 0.24, 0.3, oreMat, cache, -0.18, 0.24, 0.26)
      addBox(root, 0.26, 0.32, 0.24, oreMat, cache, 0.16, 0.28, 0.24)
      addBox(root, 0.2, 0.18, 0.2, oreMat, cache, 0.02, 0.2, 0.38)
      // Minecart wheels
      for (const sx of [-0.34, 0.34]) {
        const wheel = addPrim(root, 'cylinder', [0.12, 0.12, 0.08, 8], ironMat, cache, sx, 0.14, -0.1)
        wheel.rotation.z = Math.PI / 2
      }
      break
    }

    case 'star_vault': {
      addBox(root, 0.92, 0.16, 0.92, stoneMat, cache, 0, 0.08, 0)
      addBox(root, 0.74, 0.62, 0.7, cache.getMaterial(4, '', { hex: '#eab308' }), cache, 0, 0.46, 0)
      const dome = addPrim(root, 'sphere', [0.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2], goldMat, cache, 0, 0.77, 0)
      dome.scale.set(1, 0.75, 1)
      // Star emblem on front (+Z)
      const star = addPrim(root, 'octahedron', [0.2, 0], whiteMat, cache, 0, 0.48, 0.37)
      star.scale.set(1, 1, 0.3)
      addBox(root, 0.22, 0.3, 0.06, darkWoodMat, cache, 0, 0.26, 0.36)
      break
    }

    case 'wall': {
      const wallMat = cache.getMaterial(8, style?.wallTexture || 'stone_brick')
      const capMat = cache.getMaterial(8, '', { hex: '#e2e8f0' })
      const n = neighborWalls || { n: false, e: false, s: false, w: false }
      const anyConn = n.n || n.e || n.s || n.w
      addBox(root, anyConn ? 0.64 : 0.72, 0.72, anyConn ? 0.64 : 0.72, wallMat, cache, 0, 0.36, 0)
      // Flush rampart connectors reaching neighbor center blocks with zero gaps
      if (n.n) {
        addBox(root, 0.48, 0.58, 0.74, wallMat, cache, 0, 0.29, -0.36)
        addBox(root, 0.52, 0.08, 0.74, capMat, cache, 0, 0.6, -0.36)
      }
      if (n.s) {
        addBox(root, 0.48, 0.58, 0.74, wallMat, cache, 0, 0.29, 0.36)
        addBox(root, 0.52, 0.08, 0.74, capMat, cache, 0, 0.6, 0.36)
      }
      if (n.e) {
        addBox(root, 0.74, 0.58, 0.48, wallMat, cache, 0.36, 0.29, 0)
        addBox(root, 0.74, 0.08, 0.52, capMat, cache, 0.36, 0.6, 0)
      }
      if (n.w) {
        addBox(root, 0.74, 0.58, 0.48, wallMat, cache, -0.36, 0.29, 0)
        addBox(root, 0.74, 0.08, 0.52, capMat, cache, -0.36, 0.6, 0)
      }
      for (const [cx, cz] of [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]]) {
        addBox(root, 0.19, 0.16, 0.19, capMat, cache, cx, 0.79, cz)
      }
      break
    }

    case 'spring_pad': {
      addPrim(root, 'cylinder', [0.4, 0.44, 0.1, 12], cache.getMaterial(5, '', { hex: '#475569' }), cache, 0, 0.05, 0)
      const coil = addPrim(root, 'torus', [0.22, 0.05, 6, 14], cache.getMaterial(8, '', { hex: '#cbd5e1' }), cache, 0, 0.16, 0)
      coil.rotation.x = Math.PI / 2
      const plate = addBox(root, 0.62, 0.08, 0.62, cache.getMaterial(1, '', { hex: '#ef4444' }), cache, 0, 0.25, 0)
      addBox(root, 0.3, 0.04, 0.3, goldMat, cache, 0, 0.3, 0)
      parts.plate = plate
      parts.coil = coil
      break
    }

    case 'confetti_bomb': {
      const bombMat = cache.getMaterial(10, '', { hex: '#4c1d95' })
      const ball = addPrim(root, 'sphere', [0.32, 12, 10], bombMat, cache, 0, 0.32, 0)
      ball.scale.y = 0.9
      const spots = [0xf472b6, 0xfacc15, 0x22d3ee, 0x4ade80, 0xffffff]
      spots.forEach((hex, i) => {
        const ang = (i / spots.length) * Math.PI * 2
        addBox(root, 0.08, 0.08, 0.04, cache.getBasic(hex), cache, Math.cos(ang) * 0.22, 0.34 + (i % 2) * 0.1, Math.sin(ang) * 0.22 + 0.12)
      })
      addPrim(root, 'cylinder', [0.08, 0.1, 0.12, 8], ironMat, cache, 0, 0.6, 0)
      const spark = addPrim(root, 'octahedron', [0.1, 0], cache.getBasic(0xfde047), cache, 0.06, 0.74, 0)
      parts.spark = spark
      break
    }

    case 'tree': {
      const trunkMat = cache.getMaterial(12, 'oak_log')
      const leafMat = cache.getMaterial(3, 'leaves')
      addBox(root, 0.24, 0.7, 0.24, trunkMat, cache, 0, 0.35, 0)
      addBox(root, 0.85, 0.55, 0.85, leafMat, cache, 0, 0.92, 0)
      addBox(root, 0.6, 0.42, 0.6, leafMat, cache, 0, 1.36, 0)
      addBox(root, 0.34, 0.28, 0.34, leafMat, cache, 0, 1.66, 0)
      break
    }

    case 'flag': {
      parts.flag = addFlagPole(root, cache, { ...style, usePixelFlags: true }, 0, 0.02, 0, 1.45)
      addBox(root, 0.4, 0.1, 0.4, stoneMat, cache, 0, 0.05, 0)
      break
    }

    default:
      addBox(root, 0.8, 0.8, 0.8, stoneMat, cache, 0, 0.4, 0)
  }

  root.userData.parts = parts
  return root
}

export function getBuildingHeight(type) {
  switch (type) {
    case 'town_hall': return 2.55
    case 'archer_tower': return 2.15
    case 'wizard_tower': return 2.35
    case 'cannon': return 0.95
    case 'air_rocket': return 1.15
    case 'wall': return 0.95
    case 'tree': return 1.85
    case 'flag': return 1.6
    default: return 1.05
  }
}

// ============================================================================
// Animated Blocky Troop Rigs
// ============================================================================
function addEyes(parent, cache, y, z, spread = 0.1, size = 0.07) {
  const white = cache.getMaterial(14, '')
  const black = cache.getMaterial(5, '')
  for (const sx of [-spread, spread]) {
    addBox(parent, size * 1.5, size * 1.6, size * 0.6, white, cache, sx, y, z)
    addBox(parent, size * 0.7, size * 0.8, size * 0.5, black, cache, sx, y, z + size * 0.35)
  }
}

export function buildTroopModel(kind, cache, troopColor = 4) {
  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)
  const parts = { body }
  const white = cache.getMaterial(14, '')
  const black = cache.getMaterial(5, '')

  switch (kind) {
    case 'brawler': {
      const yellow = cache.getMaterial(4, '')
      const orange = cache.getMaterial(9, '')
      addBox(body, 0.44, 0.4, 0.4, yellow, cache, 0, 0.42, 0)
      addBox(body, 0.36, 0.32, 0.34, yellow, cache, 0, 0.74, 0.03)
      const beak = addPrim(body, 'cone', [0.08, 0.14, 4], orange, cache, 0, 0.71, 0.24)
      beak.rotation.x = Math.PI / 2
      addEyes(body, cache, 0.79, 0.19, 0.09, 0.055)
      // Little head tuft
      addBox(body, 0.08, 0.12, 0.08, yellow, cache, 0, 0.95, 0)
      const wingL = addBox(body, 0.08, 0.22, 0.26, cache.getMaterial(4, '', { hex: '#f59e0b' }), cache, -0.25, 0.44, -0.02)
      const wingR = addBox(body, 0.08, 0.22, 0.26, cache.getMaterial(4, '', { hex: '#f59e0b' }), cache, 0.25, 0.44, -0.02)
      const legL = addBox(body, 0.08, 0.2, 0.08, orange, cache, -0.12, 0.12, 0)
      const legR = addBox(body, 0.08, 0.2, 0.08, orange, cache, 0.12, 0.12, 0)
      Object.assign(parts, { wingL, wingR, legL, legR })
      break
    }

    case 'archer': {
      const hoodMat = cache.getMaterial(3, '', { hex: '#22c55e' })
      const owlMat = cache.getMaterial(12, '', { hex: '#a1887f' })
      addBox(body, 0.38, 0.42, 0.34, owlMat, cache, 0, 0.42, 0)
      addBox(body, 0.44, 0.36, 0.38, hoodMat, cache, 0, 0.75, 0)
      addBox(body, 0.34, 0.24, 0.06, white, cache, 0, 0.73, 0.2)
      addEyes(body, cache, 0.75, 0.24, 0.09, 0.055)
      const beak = addPrim(body, 'cone', [0.06, 0.1, 4], cache.getMaterial(9, ''), cache, 0, 0.65, 0.25)
      beak.rotation.x = Math.PI / 2
      const wingL = addBox(body, 0.08, 0.3, 0.26, owlMat, cache, -0.23, 0.44, 0)
      const wingR = addBox(body, 0.08, 0.3, 0.26, owlMat, cache, 0.23, 0.44, 0)
      // Little bow in front
      const bow = addPrim(body, 'torus', [0.18, 0.025, 5, 10, Math.PI], cache.getMaterial(12, '', { hex: '#5d4037' }), cache, 0.12, 0.45, 0.24)
      bow.rotation.y = Math.PI / 2
      const legL = addBox(body, 0.09, 0.2, 0.09, cache.getMaterial(9, ''), cache, -0.1, 0.1, 0)
      const legR = addBox(body, 0.09, 0.2, 0.09, cache.getMaterial(9, ''), cache, 0.1, 0.1, 0)
      Object.assign(parts, { wingL, wingR, legL, legR, bow })
      break
    }

    case 'giant': {
      const armor = cache.getMaterial(2, '', { hex: '#3b82f6' })
      const skin = cache.getMaterial(12, '', { hex: '#d7a67a' })
      const helmet = cache.getMaterial(8, '', { hex: '#cbd5e1' })
      addBox(body, 0.72, 0.66, 0.48, armor, cache, 0, 0.78, 0)
      addBox(body, 0.48, 0.44, 0.44, skin, cache, 0, 1.32, 0.02)
      addBox(body, 0.54, 0.18, 0.48, helmet, cache, 0, 1.56, 0.02)
      addBox(body, 0.12, 0.2, 0.5, helmet, cache, 0, 1.68, 0.02)
      addEyes(body, cache, 1.35, 0.24, 0.11, 0.055)
      // Giant shield on left arm
      const shieldGroup = new THREE.Group()
      shieldGroup.position.set(-0.46, 0.82, 0.12)
      const shield = addPrim(shieldGroup, 'cylinder', [0.36, 0.36, 0.08, 10], cache.getMaterial(12, '', { hex: '#b45309' }), cache)
      shield.rotation.x = Math.PI / 2
      const boss = addPrim(shieldGroup, 'sphere', [0.12, 8, 6], cache.getMaterial(4, ''), cache, 0, 0, 0.07)
      body.add(shieldGroup)
      const armR = addBox(body, 0.2, 0.52, 0.22, skin, cache, 0.46, 0.82, 0)
      const legL = addBox(body, 0.24, 0.42, 0.26, cache.getMaterial(5, '', { hex: '#334155' }), cache, -0.2, 0.22, 0)
      const legR = addBox(body, 0.24, 0.42, 0.26, cache.getMaterial(5, '', { hex: '#334155' }), cache, 0.2, 0.22, 0)
      Object.assign(parts, { shieldGroup, armR, legL, legR })
      break
    }

    case 'wallbreaker': {
      const metal = cache.getMaterial(8, '', { hex: '#94a3b8' })
      const glow = cache.getMaterial(6, '', { hex: '#22d3ee', emissive: 0x06b6d4, emissiveIntensity: 0.9 })
      addBox(body, 0.4, 0.38, 0.36, metal, cache, 0, 0.42, 0)
      addBox(body, 0.42, 0.28, 0.38, metal, cache, 0, 0.72, 0)
      addBox(body, 0.1, 0.07, 0.04, glow, cache, -0.1, 0.74, 0.2)
      addBox(body, 0.1, 0.07, 0.04, glow, cache, 0.1, 0.74, 0.2)
      // Bomb barrel on back
      const barrel = addPrim(body, 'cylinder', [0.16, 0.16, 0.32, 8], cache.getMaterial(5, '', { hex: '#1e293b' }), cache, 0, 0.5, -0.26)
      barrel.rotation.x = Math.PI / 2
      // Wind-up key
      const key = new THREE.Group()
      key.position.set(0, 0.76, -0.22)
      addBox(key, 0.04, 0.18, 0.04, cache.getMaterial(4, ''), cache, 0, 0.08, 0)
      addBox(key, 0.24, 0.12, 0.04, cache.getMaterial(4, ''), cache, 0, 0.2, 0)
      body.add(key)
      const legL = addBox(body, 0.1, 0.22, 0.12, cache.getMaterial(5, ''), cache, -0.12, 0.12, 0)
      const legR = addBox(body, 0.1, 0.22, 0.12, cache.getMaterial(5, ''), cache, 0.12, 0.12, 0)
      Object.assign(parts, { key, legL, legR })
      break
    }

    case 'dragon': {
      const scaleMat = cache.getMaterial(3, '', { hex: '#16a34a' })
      const bellyMat = cache.getMaterial(4, '', { hex: '#fde047' })
      const wingMat = cache.getMaterial(10, '', { hex: '#a855f7' })
      addBox(body, 0.56, 0.44, 0.78, scaleMat, cache, 0, 0.42, -0.05)
      addBox(body, 0.4, 0.2, 0.6, bellyMat, cache, 0, 0.24, 0)
      addBox(body, 0.46, 0.4, 0.46, scaleMat, cache, 0, 0.72, 0.42)
      addBox(body, 0.34, 0.22, 0.3, scaleMat, cache, 0, 0.64, 0.72)
      addEyes(body, cache, 0.8, 0.64, 0.13, 0.055)
      for (const sx of [-0.14, 0.14]) {
        const horn = addPrim(body, 'cone', [0.06, 0.2, 4], white, cache, sx, 0.98, 0.34)
        horn.rotation.x = -0.4
      }
      const wingL = addBox(body, 0.72, 0.06, 0.5, wingMat, cache, -0.58, 0.6, -0.08)
      const wingR = addBox(body, 0.72, 0.06, 0.5, wingMat, cache, 0.58, 0.6, -0.08)
      const tail = addBox(body, 0.18, 0.18, 0.55, scaleMat, cache, 0, 0.42, -0.68)
      Object.assign(parts, { wingL, wingR, tail })
      break
    }

    case 'healer': {
      const dress = cache.getMaterial(11, '', { hex: '#f472b6' })
      const skin = cache.getMaterial(14, '', { hex: '#fde68a' })
      addBox(body, 0.3, 0.36, 0.26, dress, cache, 0, 0.34, 0)
      addBox(body, 0.32, 0.3, 0.3, skin, cache, 0, 0.64, 0)
      addBox(body, 0.36, 0.12, 0.34, cache.getMaterial(4, ''), cache, 0, 0.8, 0)
      addEyes(body, cache, 0.66, 0.16, 0.07, 0.045)
      const wand = addBox(body, 0.04, 0.34, 0.04, cache.getMaterial(4, ''), cache, 0.22, 0.42, 0.12)
      const star = addPrim(body, 'octahedron', [0.09, 0], cache.getMaterial(4, '', { hex: '#fde047', emissive: 0xfacc15, emissiveIntensity: 0.8 }), cache, 0.22, 0.62, 0.12)
      const wingMat = cache.getBasic(0xa5f3fc, { opacity: 0.72, side: THREE.DoubleSide })
      const wingL = addBox(body, 0.06, 0.36, 0.26, wingMat, cache, -0.2, 0.5, -0.12)
      const wingR = addBox(body, 0.06, 0.36, 0.26, wingMat, cache, 0.2, 0.5, -0.12)
      Object.assign(parts, { wingL, wingR, star, wand })
      break
    }

    default:
      addBox(body, 0.4, 0.4, 0.4, cache.getMaterial(troopColor, ''), cache, 0, 0.3, 0)
  }

  root.userData.parts = parts
  return root
}

export function buildProjectileMesh(kind, cache) {
  const g = new THREE.Group()
  switch (kind) {
    case 'shell':
      addPrim(g, 'sphere', [0.13, 8, 6], cache.getBasic(0x1e293b), cache)
      break
    case 'arrow':
      addBox(g, 0.36, 0.035, 0.035, cache.getBasic(0x92400e), cache)
      addPrim(g, 'cone', [0.06, 0.12, 4], cache.getBasic(0xe2e8f0), cache, 0.22, 0, 0).rotation.z = -Math.PI / 2
      break
    case 'rocket':
      addBox(g, 0.28, 0.09, 0.09, cache.getBasic(0xf8fafc), cache)
      addPrim(g, 'cone', [0.07, 0.14, 6], cache.getBasic(0xef4444), cache, 0.2, 0, 0).rotation.z = -Math.PI / 2
      addPrim(g, 'cone', [0.06, 0.16, 6], cache.getBasic(0xfacc15), cache, -0.2, 0, 0).rotation.x = Math.PI / 2
      break
    case 'bolt':
      addPrim(g, 'octahedron', [0.16, 0], cache.getBasic(0xc084fc), cache)
      break
    case 'fire':
      addPrim(g, 'sphere', [0.15, 8, 6], cache.getBasic(0xff7a00), cache)
      addPrim(g, 'sphere', [0.08, 6, 4], cache.getBasic(0xfef08a), cache)
      break
    default:
      addPrim(g, 'sphere', [0.1, 6, 4], cache.getBasic(0xffffff), cache)
  }
  return g
}

function makeHpBar(cache, width = 0.8) {
  const group = new THREE.Group()
  const bg = new THREE.Mesh(cache.unitBox, cache.getBasic(0x0f172a, { opacity: 0.88 }))
  bg.scale.set(width + 0.06, 0.13, 0.02)
  const border = new THREE.Mesh(cache.unitBox, cache.getBasic(0xffffff))
  border.scale.set(width + 0.02, 0.09, 0.022)
  const fillMat = new THREE.MeshBasicMaterial({ color: 0x22c55e })
  const fill = new THREE.Mesh(cache.unitBox, fillMat)
  fill.scale.set(width, 0.07, 0.026)
  group.add(bg, border, fill)
  group.visible = false
  group.renderOrder = 20
  group.userData = { fill, fillMat, width, ownMaterial: fillMat }
  return group
}

const _tmpQuat = new THREE.Quaternion()

function updateHpBar(bar, hp, maxHp, camera) {
  const ratio = Math.max(0, Math.min(1, hp / maxHp))
  bar.visible = ratio < 0.999 && ratio > 0
  if (!bar.visible) return
  const { fill, fillMat, width } = bar.userData
  fill.scale.x = Math.max(0.001, width * ratio)
  fill.position.x = -width / 2 + (width * ratio) / 2
  if (ratio > 0.55) fillMat.color.setHex(0x22c55e)
  else if (ratio > 0.28) fillMat.color.setHex(0xf59e0b)
  else fillMat.color.setHex(0xef4444)
  if (camera) {
    if (bar.parent) {
      bar.parent.getWorldQuaternion(_tmpQuat)
      bar.quaternion.copy(_tmpQuat.invert()).multiply(camera.quaternion)
    } else {
      bar.quaternion.copy(camera.quaternion)
    }
  }
}

// ============================================================================
// EditClashWorld3D — Main Three.js Scene, Camera & Lifecycle
// ============================================================================
export class EditClashWorld3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas
    this.callbacks = callbacks
    this.disposed = false
    this.mode = 'build'
    this.themeId = 'sunny'
    this.style = { castleColor: 1, troopColor: 4, wallTexture: '', towerTexture: '' }
    this.base = null
    this.sim = null
    this.shake = 0
    this.elapsed = 0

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
    this.scene.fog = new THREE.Fog(0xbae6fd, 42, 105)
    this.camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 220)

    this.cache = new ClashMaterialCache()

    // Bright front-lit EditSurf daylight rig
    this.hemi = new THREE.HemisphereLight(0xe0f2fe, 0xb8c4d4, 1.55)
    this.sun = new THREE.DirectionalLight(0xfffbeb, 1.85)
    this.sun.position.set(14, 30, 24)
    this.fill = new THREE.DirectionalLight(0xbae6fd, 0.7)
    this.fill.position.set(-18, 12, 20)
    this.scene.add(this.hemi, this.sun, this.fill)

    // Scene groups
    this.envGroup = new THREE.Group()
    this.buildingGroup = new THREE.Group()
    this.rubbleGroup = new THREE.Group()
    this.unitGroup = new THREE.Group()
    this.projectileGroup = new THREE.Group()
    this.spellGroup = new THREE.Group()
    this.particleGroup = new THREE.Group()
    this.popupGroup = new THREE.Group()
    this.previewGroup = new THREE.Group()
    this.scene.add(
      this.envGroup,
      this.buildingGroup,
      this.rubbleGroup,
      this.unitGroup,
      this.projectileGroup,
      this.spellGroup,
      this.particleGroup,
      this.popupGroup,
      this.previewGroup
    )

    // Camera orbit / pan state (smoothly damped)
    this.camYaw = Math.PI * 0.25
    this.camPitch = 0.72
    this.camDist = 31.5
    this.camTarget = new THREE.Vector3(0, 0, 0)
    this.targetYaw = this.camYaw
    this.targetPitch = this.camPitch
    this.targetDist = this.camDist
    this.targetPan = new THREE.Vector3(0, 0, 0)
    this.defaultView = { yaw: Math.PI * 0.25, pitch: 0.72, dist: 31.5 }

    // Input state
    this.pointers = new Map()
    this.dragState = null
    this.pinchDist = 0
    this.raycaster = new THREE.Raycaster()
    this.ndc = new THREE.Vector2()
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

    // Entity mesh maps
    this.buildingMeshes = new Map()
    this.troopMeshes = new Map()
    this.projectileMeshes = new Map()
    this.healZoneMeshes = new Map()
    this.lightningBolts = []
    this.rubbleMeshes = []
    this.ghostGroup = null
    this.spellCursor = null

    // Particle pool
    this.particles = []
    this.particleCursor = 0
    this.particleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14)
    this._initParticlePool(160)

    // Popup sprite pool
    this.popups = []
    this.popupCursor = 0
    this._initPopupPool(24)

    this._buildEnvironment()
    this.setTheme('sunny')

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
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._handleResize)
    }
    this._handleResize()

    this.clock = new THREE.Timer()
    if (typeof document !== 'undefined') this.clock.connect(document)
    this._loop = this._loop.bind(this)
    this.rafId = requestAnimationFrame(this._loop)
  }

  _initParticlePool(count) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 })
      const mesh = new THREE.Mesh(this.particleGeo, mat)
      mesh.visible = false
      this.particleGroup.add(mesh)
      this.particles.push({
        mesh,
        mat,
        life: 0,
        maxLife: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 6,
        spin: 0,
        baseScale: 1,
      })
    }
  }

  _initPopupPool(count) {
    for (let i = 0; i < count; i++) {
      const canvasEl = typeof document !== 'undefined' ? document.createElement('canvas') : null
      if (canvasEl) {
        canvasEl.width = 128
        canvasEl.height = 64
      }
      const tex = canvasEl ? new THREE.CanvasTexture(canvasEl) : new THREE.DataTexture(new Uint8Array(4), 1, 1)
      tex.colorSpace = THREE.SRGBColorSpace
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false })
      const sprite = new THREE.Sprite(mat)
      sprite.scale.set(1.25, 0.62, 1)
      sprite.visible = false
      sprite.renderOrder = 30
      this.popupGroup.add(sprite)
      this.popups.push({ sprite, mat, tex, canvas: canvasEl, life: 0, maxLife: 1, vy: 0.9 })
    }
  }

  _buildEnvironment() {
    // Deep toy island cliff base
    this.cliffMat = new THREE.MeshLambertMaterial({ color: 0xb78343 })
    this.dirtMat = new THREE.MeshLambertMaterial({ color: 0xd6a667 })
    this.lawnMat = new THREE.MeshLambertMaterial({ color: 0x4ade80 })
    this.borderGrassMat = new THREE.MeshLambertMaterial({ color: 0x86efac })
    this.borderLineMat = new THREE.MeshBasicMaterial({ color: 0xfef08a })
    this.gridLineMat = new THREE.MeshBasicMaterial({ color: 0x15803d, transparent: true, opacity: 0.18 })
    this.deployZoneMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    })

    const baseSlab = new THREE.Mesh(this.cache.getPrimitive('box', 17.2, 1.1, 17.2), this.cliffMat)
    baseSlab.position.y = -0.58
    this.envGroup.add(baseSlab)

    const dirtSlab = new THREE.Mesh(this.cache.getPrimitive('box', 16.6, 0.22, 16.6), this.dirtMat)
    dirtSlab.position.y = -0.08
    this.envGroup.add(dirtSlab)

    // Outer 16x16 grass deployment ring
    const outerGrass = new THREE.Mesh(this.cache.getPrimitive('box', 16.04, 0.12, 16.04), this.borderGrassMat)
    outerGrass.position.y = 0.0
    this.envGroup.add(outerGrass)

    // Inner 14x14 smooth buildable lawn
    const innerLawn = new THREE.Mesh(this.cache.getPrimitive('box', 14.0, 0.14, 14.0), this.lawnMat)
    innerLawn.position.y = 0.02
    this.envGroup.add(innerLawn)

    // Deployment highlight overlay on outer ring
    const deployOverlay = new THREE.Mesh(this.cache.getPrimitive('plane', 16.1, 16.1), this.deployZoneMat)
    deployOverlay.rotation.x = -Math.PI / 2
    deployOverlay.position.y = 0.095
    this.envGroup.add(deployOverlay)
    this.deployOverlay = deployOverlay

    // Crisp inner boundary frame (marks open outer ring vs build zone)
    this.borderFrame = new THREE.Group()
    const edge = 7.02
    for (const [w, d, x, z] of [
      [14.12, 0.09, 0, -edge],
      [14.12, 0.09, 0, edge],
      [0.09, 14.12, -edge, 0],
      [0.09, 14.12, edge, 0],
    ]) {
      const bar = new THREE.Mesh(this.cache.unitBox, this.borderLineMat)
      bar.scale.set(w, 0.035, d)
      bar.position.set(x, 0.1, z)
      this.borderFrame.add(bar)
    }
    this.envGroup.add(this.borderFrame)

    // Subtle grid lines inside the 14x14 build zone (no pixel noise, just clean toy tiles)
    this.gridLines = new THREE.Group()
    for (let i = -6; i <= 6; i++) {
      const gx = new THREE.Mesh(this.cache.unitBox, this.gridLineMat)
      gx.scale.set(0.022, 0.012, 14)
      gx.position.set(i + 0.5, 0.096, 0)
      const gz = new THREE.Mesh(this.cache.unitBox, this.gridLineMat)
      gz.scale.set(14, 0.012, 0.022)
      gz.position.set(0, 0.096, i + 0.5)
      this.gridLines.add(gx, gz)
    }
    this.envGroup.add(this.gridLines)

    // Corner studs on the island rim
    this.rimGroup = new THREE.Group()
    this.envGroup.add(this.rimGroup)

    // Surrounding theme scenery
    this.sceneryGroup = new THREE.Group()
    this.envGroup.add(this.sceneryGroup)

    // Soft sky cloud puffs
    this.cloudGroup = new THREE.Group()
    const cloudMat = this.cache.getBasic(0xffffff, { opacity: 0.85 })
    for (const [cx, cy, cz, s] of [[-16, 7, -14, 1.4], [15, 9, -18, 1.8], [-19, 6, 10, 1.2], [18, 8, 12, 1.5]]) {
      const puff = new THREE.Group()
      addBox(puff, 2.4 * s, 0.55 * s, 1.2 * s, cloudMat, this.cache, 0, 0, 0)
      addBox(puff, 1.3 * s, 0.7 * s, 1.0 * s, cloudMat, this.cache, -0.3 * s, 0.35 * s, 0)
      puff.position.set(cx, cy, cz)
      this.cloudGroup.add(puff)
    }
    this.envGroup.add(this.cloudGroup)
  }

  setCustomTextures(map) {
    this.cache.setCustomTextures(map)
  }

  setTheme(themeId) {
    const cfg = THEME_BY_ID[clampTheme(themeId)]
    this.themeId = cfg.id
    this.scene.background = new THREE.Color(cfg.sky)
    this.scene.fog = new THREE.Fog(cfg.fog, cfg.id === 'space' ? 36 : 44, cfg.id === 'space' ? 95 : 110)
    this.lawnMat.color.setHex(cfg.lawn)
    this.borderGrassMat.color.setHex(cfg.borderGrass)
    this.dirtMat.color.setHex(cfg.dirt)
    this.cliffMat.color.setHex(cfg.cliff)
    this.borderLineMat.color.setHex(cfg.border)
    this.gridLineMat.color.setHex(cfg.id === 'space' ? 0x22d3ee : cfg.id === 'candy' ? 0xbe185d : 0x14532d)
    this.gridLineMat.opacity = cfg.id === 'space' ? 0.28 : 0.16

    this.hemi.color.setHex(cfg.hemiSky)
    this.hemi.groundColor.setHex(cfg.hemiGround)
    this.sun.color.setHex(cfg.sun)
    this.fill.color.setHex(cfg.fill)
    this.hemi.intensity = cfg.id === 'space' ? 1.5 : 1.58
    this.sun.intensity = cfg.id === 'space' ? 1.95 : 1.88
    this.fill.intensity = cfg.id === 'space' ? 0.85 : 0.72

    this._rebuildScenery(cfg)
  }

  _rebuildScenery(cfg) {
    this.sceneryGroup.clear()
    this.rimGroup.clear()
    const stoneMat = this.cache.getMaterial(8, cfg.id === 'space' ? 'space_hull' : 'cobble')
    for (const [rx, rz] of [[-8.3, -8.3], [8.3, -8.3], [-8.3, 8.3], [8.3, 8.3]]) {
      addBox(this.rimGroup, 0.55, 0.45, 0.55, stoneMat, this.cache, rx, 0.12, rz)
    }

    const propPositions = [
      [-10.4, -6.2], [10.3, -5.4], [-10.2, 5.8], [10.5, 6.4],
      [-5.8, -10.5], [5.4, -10.2], [-6.2, 10.4], [6.4, 10.3],
    ]
    propPositions.forEach(([px, pz], idx) => {
      const g = new THREE.Group()
      if (cfg.id === 'candy') {
        const stick = this.cache.getMaterial(14, '')
        const candyTop = this.cache.getMaterial(idx % 2 === 0 ? 11 : 7, '', { hex: idx % 2 === 0 ? '#f472b6' : '#e91e63' })
        addPrim(g, 'cylinder', [0.09, 0.09, 1.3, 8], stick, this.cache, 0, 0.65, 0)
        const swirl = addPrim(g, 'torus', [0.36, 0.14, 8, 16], candyTop, this.cache, 0, 1.5, 0)
        swirl.rotation.y = idx * 0.7
        addBox(g, 0.5, 0.5, 0.5, this.cache.getMaterial(4, '', { hex: '#fef08a' }), this.cache, 0.7, 0.25, 0.4)
      } else if (cfg.id === 'dino') {
        addBox(g, 0.22, 0.9, 0.22, this.cache.getMaterial(12, 'oak_log'), this.cache, 0, 0.45, 0)
        for (let f = 0; f < 4; f++) {
          const frond = addBox(g, 0.85, 0.08, 0.24, this.cache.getMaterial(3, '', { hex: '#15803d' }), this.cache, 0, 0.95, 0)
          frond.rotation.y = (f / 4) * Math.PI * 2
          frond.rotation.z = 0.3
        }
        if (idx % 3 === 0) {
          const egg = addPrim(g, 'sphere', [0.32, 8, 6], this.cache.getMaterial(14, ''), this.cache, 0.7, 0.3, 0.3)
          egg.scale.y = 1.3
        }
      } else if (cfg.id === 'space') {
        const crystal = addPrim(
          g, 'octahedron', [0.42, 0],
          this.cache.getMaterial(idx % 2 === 0 ? 6 : 10, '', { hex: idx % 2 === 0 ? '#22d3ee' : '#c084fc', emissive: idx % 2 === 0 ? 0x06b6d4 : 0x9333ea, emissiveIntensity: 0.8 }),
          this.cache, 0, 0.65, 0
        )
        crystal.scale.y = 1.6
        addBox(g, 0.7, 0.2, 0.7, this.cache.getMaterial(8, 'metal_plate'), this.cache, 0, 0.1, 0)
      } else {
        const tree = buildBuildingModel('tree', this.cache, this.style)
        tree.scale.setScalar(0.95 + (idx % 3) * 0.12)
        g.add(tree)
        if (idx % 2 === 0) {
          addPrim(g, 'sphere', [0.22, 8, 6], this.cache.getMaterial(9, ''), this.cache, 0.7, 0.2, 0.3)
        }
      }
      g.position.set(px, 0, pz)
      g.rotation.y = idx * 0.8
      this.sceneryGroup.add(g)
    })
  }

  setStyle(next = {}) {
    this.style = { ...this.style, ...next }
  }

  setMode(mode) {
    this.mode = mode
    this.gridLines.visible = mode === 'build' || mode === 'studio'
    this.borderFrame.visible = true
  }

  setBase(base) {
    this.clearBattleObjects()
    this.clearBuildings()
    this.base = base
    if (!base || !Array.isArray(base.buildings)) return
    if (base.theme) this.setTheme(base.theme)
    this.setStyle({
      castleColor: base.castleColor ?? this.style.castleColor,
      troopColor: base.troopColor ?? this.style.troopColor,
      wallTexture: base.wallTexture ?? '',
      towerTexture: base.towerTexture ?? '',
    })

    const wallSet = new Set(
      base.buildings.filter((b) => b.type === 'wall').map((b) => `${b.gx},${b.gz}`)
    )
    for (const b of base.buildings) {
      this._spawnBuildingMesh(b, wallSet)
    }
  }

  _wallNeighbors(gx, gz, wallSet) {
    return {
      n: wallSet.has(`${gx},${gz - 1}`),
      e: wallSet.has(`${gx + 1},${gz}`),
      s: wallSet.has(`${gx},${gz + 1}`),
      w: wallSet.has(`${gx - 1},${gz}`),
    }
  }

  _spawnBuildingMesh(b, wallSet = null) {
    const def = BUILDING_DEFS[b.type]
    if (!def) return null
    const c = buildingCenter(b.type, b.gx, b.gz)
    const holder = new THREE.Group()
    holder.position.set(c.x, 0.09, c.z)
    const neighbors = b.type === 'wall'
      ? (wallSet ? this._wallNeighbors(b.gx, b.gz, wallSet) : this._liveWallNeighbors(b.gx, b.gz))
      : null
    const model = buildBuildingModel(b.type, this.cache, this.style, neighbors)
    if (def.w === 1 && def.h === 1 && def.category !== 'wall' && def.category !== 'trap') {
      model.scale.setScalar(1.12)
    }
    holder.add(model)

    const isTrap = def.category === 'trap'
    if (isTrap && this.mode === 'raid') {
      model.visible = false
    } else if (isTrap && this.mode === 'build') {
      model.scale.setScalar(0.85)
    }

    // Invisible hitbox for easy tap/drag selection in Build mode
    const hitbox = new THREE.Mesh(
      this.cache.unitBox,
      this.cache.getBasic(0xffffff, { opacity: 0.0 })
    )
    const hitH = getBuildingHeight(b.type) + 0.35
    hitbox.scale.set(def.w * 1.02, hitH, def.h * 1.02)
    hitbox.position.y = hitH / 2
    hitbox.userData.buildingId = b.id
    holder.add(hitbox)

    const hpBar = makeHpBar(this.cache, def.w > 1 ? 1.5 : 0.9)
    hpBar.position.y = getBuildingHeight(b.type) + 0.32
    holder.add(hpBar)

    if (def.category !== 'decor') {
      const shadow = makeBlobShadow(this.cache, def.w > 1 ? 1.15 : 0.55)
      shadow.position.y = -0.07
      holder.add(shadow)
    }

    holder.userData = { buildingId: b.id, kind: b.type, model, hitbox, hpBar, recoil: 0 }
    this.buildingGroup.add(holder)
    this.buildingMeshes.set(b.id, holder)
    return holder
  }

  _liveWallNeighbors(gx, gz) {
    const list = this.sim ? this.sim.buildings : this.base?.buildings || []
    const has = (x, z) => list.some((b) => !b.destroyed && b.type === 'wall' && b.gx === x && b.gz === z)
    return { n: has(gx, gz - 1), e: has(gx + 1, gz), s: has(gx, gz + 1), w: has(gx - 1, gz) }
  }

  refreshWalls() {
    const walls = (this.sim ? this.sim.buildings : this.base?.buildings || []).filter((b) => b.type === 'wall' && !b.destroyed)
    const wallSet = new Set(walls.map((b) => `${b.gx},${b.gz}`))
    for (const b of walls) {
      const holder = this.buildingMeshes.get(b.id)
      if (!holder) continue
      const old = holder.userData.model
      holder.remove(old)
      const model = buildBuildingModel('wall', this.cache, this.style, this._wallNeighbors(b.gx, b.gz, wallSet))
      holder.add(model)
      holder.userData.model = model
      // Keep hitbox & hpBar on top
      holder.add(holder.userData.hitbox, holder.userData.hpBar)
    }
  }

  clearBuildings() {
    for (const holder of this.buildingMeshes.values()) {
      const hpBar = holder.userData.hpBar
      if (hpBar) hpBar.userData.ownMaterial?.dispose?.()
      this.buildingGroup.remove(holder)
    }
    this.buildingMeshes.clear()
    this.rubbleGroup.clear()
    this.rubbleMeshes = []
  }

  // --------------------------------------------------------------------------
  // Ghost Placement Preview & Spell Cursor
  // --------------------------------------------------------------------------
  setGhost(type, gx, gz, valid = true, ignoreId = null) {
    this.hideGhost()
    if (!type || !BUILDING_DEFS[type]) return
    const def = BUILDING_DEFS[type]
    const c = buildingCenter(type, gx, gz)
    const ghost = new THREE.Group()
    ghost.position.set(c.x, 0.1, c.z)
    const color = valid ? 0x22c55e : 0xef4444
    const fillMat = this.cache.getBasic(color, { opacity: 0.38 })
    const box = new THREE.Mesh(this.cache.unitBox, fillMat)
    box.scale.set(def.w * 0.94, Math.max(0.5, getBuildingHeight(type) * 0.8), def.h * 0.94)
    box.position.y = box.scale.y / 2
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(this.cache.unitBox),
      new THREE.LineBasicMaterial({ color, linewidth: 2 })
    )
    edges.scale.copy(box.scale).multiplyScalar(1.02)
    edges.position.copy(box.position)
    ghost.add(box, edges)
    ghost.userData.own = [edges.geometry, edges.material]
    this.previewGroup.add(ghost)
    this.ghostGroup = ghost
    void ignoreId
  }

  hideGhost() {
    if (this.ghostGroup) {
      for (const r of this.ghostGroup.userData.own || []) r.dispose?.()
      this.previewGroup.remove(this.ghostGroup)
      this.ghostGroup = null
    }
  }

  setSpellCursor(spellKind, x, z, visible = true) {
    if (!visible || !SPELL_DEFS[spellKind]) {
      if (this.spellCursor) this.spellCursor.visible = false
      return
    }
    const radius = SPELL_DEFS[spellKind].radius
    if (!this.spellCursor) {
      const g = new THREE.Group()
      const ring = new THREE.Mesh(
        this.cache.getPrimitive('ring', 0.92, 1.0, 40),
        this.cache.getBasic(0x4ade80, { opacity: 0.85, side: THREE.DoubleSide })
      )
      ring.rotation.x = -Math.PI / 2
      ring.position.y = 0.12
      const fill = new THREE.Mesh(
        this.cache.getPrimitive('circle', 1, 40) || this.cache.getPrimitive('ring', 0, 1, 40),
        this.cache.getBasic(0x4ade80, { opacity: 0.2, side: THREE.DoubleSide })
      )
      fill.rotation.x = -Math.PI / 2
      fill.position.y = 0.11
      g.add(ring, fill)
      this.spellGroup.add(g)
      this.spellCursor = g
    }
    const col = spellKind === 'zap' ? 0xfde047 : 0x4ade80
    this.spellCursor.children[0].material = this.cache.getBasic(col, { opacity: 0.9, side: THREE.DoubleSide })
    this.spellCursor.children[1].material = this.cache.getBasic(col, { opacity: 0.22, side: THREE.DoubleSide })
    this.spellCursor.scale.setScalar(radius)
    this.spellCursor.position.set(x, 0, z)
    this.spellCursor.visible = true
  }

  // --------------------------------------------------------------------------
  // Battle Lifecycle & Strict Cleanup
  // --------------------------------------------------------------------------
  setSim(sim) {
    this.clearBattleObjects()
    this.sim = sim
    if (sim) {
      this.setTheme(sim.theme)
      if (this.base) {
        // Ensure building meshes match sim buildings
        if (this.buildingMeshes.size !== sim.buildings.length) {
          this.setBase(sim)
        }
      }
    }
  }

  clearBattleObjects() {
    // Troops (dispose per-unit HP bar materials)
    for (const entry of this.troopMeshes.values()) {
      entry.hpBar?.userData?.ownMaterial?.dispose?.()
      this.unitGroup.remove(entry.root)
      this.unitGroup.remove(entry.shadow)
    }
    this.troopMeshes.clear()

    // Projectiles
    for (const mesh of this.projectileMeshes.values()) this.projectileGroup.remove(mesh)
    this.projectileMeshes.clear()

    // Heal zones
    for (const mesh of this.healZoneMeshes.values()) this.spellGroup.remove(mesh)
    this.healZoneMeshes.clear()

    // Lightning bolts
    for (const bolt of this.lightningBolts) {
      this.spellGroup.remove(bolt.group)
      for (const g of bolt.geos || []) g.dispose()
      for (const m of bolt.mats || []) m.dispose()
    }
    this.lightningBolts = []

    // Rubble
    this.rubbleGroup.clear()
    this.rubbleMeshes = []

    // Particles
    for (const p of this.particles) {
      p.life = 0
      p.mesh.visible = false
    }

    // Popups
    for (const p of this.popups) {
      p.life = 0
      p.sprite.visible = false
    }

    // Ghost & spell cursor
    this.hideGhost()
    if (this.spellCursor) {
      this.spellGroup.remove(this.spellCursor)
      this.spellCursor = null
    }
  }

  reset() {
    this.clearBattleObjects()
    this.shake = 0
    this.clock.reset()
    this.resetView()
  }

  _ensureTroopMesh(t) {
    let entry = this.troopMeshes.get(t.id)
    if (entry) return entry
    const def = TROOP_DEFS[t.kind]
    const root = buildTroopModel(t.kind, this.cache, this.style.troopColor)
    root.scale.setScalar(1.22)
    root.position.set(t.x, 0.09, t.z)
    const shadow = makeBlobShadow(this.cache, def.radius * 1.9)
    shadow.position.set(t.x, 0.105, t.z)
    const hpBar = makeHpBar(this.cache, def.flying || t.kind === 'giant' ? 0.85 : 0.68)
    hpBar.position.y = def.height + 0.42
    root.add(hpBar)
    this.unitGroup.add(root, shadow)
    entry = { root, shadow, hpBar, kind: t.kind, lastX: t.x, lastZ: t.z, deadHandled: false }
    this.troopMeshes.set(t.id, entry)
    return entry
  }

  syncFromSim(dt, elapsed) {
    this.elapsed = elapsed
    const sim = this.sim
    if (!sim) return

    // 1. Buildings
    for (const b of sim.buildings) {
      let holder = this.buildingMeshes.get(b.id)
      if (!holder) {
        holder = this._spawnBuildingMesh(b)
        if (b.type === 'wall') this.refreshWalls()
      }
      if (!holder) continue
      const def = BUILDING_DEFS[b.type]
      const parts = holder.userData.model.userData.parts || {}

      if (b.destroyed) {
        if (holder.visible) {
          holder.visible = false
          if (def.category !== 'trap') this._spawnRubble(b)
        }
        continue
      }

      // Trap reveal
      if (def.category === 'trap' && b.revealed && !holder.userData.model.visible) {
        holder.userData.model.visible = true
      }
      if (b.type === 'spring_pad' && parts.plate) {
        const pressed = b.rearmTicks > def.rearmTicks - 18
        parts.plate.position.y = pressed ? 0.08 : 0.25
        if (parts.coil) parts.coil.scale.y = pressed ? 0.3 : 1
      }
      if (b.type === 'confetti_bomb' && parts.spark) {
        parts.spark.rotation.y += dt * 8
        parts.spark.scale.setScalar(0.85 + Math.sin(elapsed * 12) * 0.2)
      }

      // Defense aiming & idle animations
      if (b.type === 'cannon' && parts.turret) {
        const localTarget = b.aimAngle - holder.rotation.y
        parts.turret.rotation.y += (localTarget - parts.turret.rotation.y) * Math.min(1, dt * 10)
      }
      if (b.type === 'air_rocket' && parts.rack) {
        parts.rack.rotation.y = b.aimAngle + Math.PI / 2
      }
      if (b.type === 'archer_tower' && parts.owl) {
        parts.owl.rotation.y = b.aimAngle - Math.PI / 2
        const flap = b.cooldown > def.attackTicks - 6 ? Math.sin(elapsed * 40) * 0.6 : Math.sin(elapsed * 3) * 0.08
        parts.wingL.rotation.z = flap
        parts.wingR.rotation.z = -flap
      }
      if (b.type === 'wizard_tower' && parts.crystal) {
        parts.crystal.rotation.y += dt * (b.targetId ? 5.5 : 1.8)
        parts.halo.rotation.z += dt * 2.2
        const pulse = b.cooldown < 8 ? 1.25 : 1.0 + Math.sin(elapsed * 4) * 0.08
        parts.crystal.scale.set(pulse, pulse * 1.35, pulse)
      }
      if (parts.flag) {
        parts.flag.rotation.y = Math.sin(elapsed * 2.4 + b.gx) * 0.22
      }

      // Hit flash
      const model = holder.userData.model
      if (b.hitFlash > 0) {
        model.position.y = 0.04
        model.rotation.z = Math.sin(elapsed * 55) * 0.02
      } else {
        model.position.y = 0
        model.rotation.z = 0
      }

      updateHpBar(holder.userData.hpBar, b.hp, b.maxHp, this.camera)
    }

    // 2. Troops
    for (const t of sim.troops) {
      const entry = this._ensureTroopMesh(t)
      if (t.dead) {
        if (!entry.deadHandled) {
          entry.deadHandled = true
          entry.root.visible = false
          entry.shadow.visible = false
          if (!t.suicide) {
            this.spawnBurst(t.x, 0.4, t.z, [0xffffff, 0xfde68a, 0xfbbf24], 10, 2.4)
          }
        }
        continue
      }

      const def = TROOP_DEFS[t.kind]
      let y = 0.09
      let spinY = t.facing - Math.PI / 2
      let tiltZ = 0

      if (t.launchedTicks > 0) {
        const prog = 1 - t.launchedTicks / (t.launchTotal || 24)
        y = 0.09 + Math.sin(prog * Math.PI) * 3.4
        spinY = prog * Math.PI * 6
        tiltZ = prog * Math.PI * 4
      } else if (def.flying) {
        y = 0.09 + def.height * 0.55 + Math.sin(elapsed * 4.2 + t.walkPhase) * 0.1
      }

      entry.root.position.set(t.x, y, t.z)
      entry.root.rotation.y = spinY
      entry.root.rotation.z = tiltZ
      entry.shadow.position.set(t.x, 0.105, t.z)
      const shScale = def.radius * 1.9 * (def.flying || t.launchedTicks > 0 ? Math.max(0.35, 1 - (y / 6)) : 1)
      entry.shadow.scale.setScalar(shScale)

      const moving = Math.hypot(t.x - entry.lastX, t.z - entry.lastZ) > 0.0005
      entry.lastX = t.x
      entry.lastZ = t.z
      const parts = entry.root.userData.parts || {}
      const wp = t.walkPhase

      if (t.kind === 'brawler') {
        if (parts.legL) parts.legL.rotation.x = moving ? Math.sin(wp) * 0.7 : 0
        if (parts.legR) parts.legR.rotation.x = moving ? -Math.sin(wp) * 0.7 : 0
        if (parts.wingL) parts.wingL.rotation.z = Math.sin(elapsed * 14) * 0.25
        if (parts.wingR) parts.wingR.rotation.z = -Math.sin(elapsed * 14) * 0.25
        parts.body.position.y = moving ? Math.abs(Math.sin(wp)) * 0.05 : 0
        parts.body.rotation.x = t.attackAnim > 0 ? -0.45 : 0
      } else if (t.kind === 'archer') {
        if (parts.legL) parts.legL.rotation.x = moving ? Math.sin(wp) * 0.55 : 0
        if (parts.legR) parts.legR.rotation.x = moving ? -Math.sin(wp) * 0.55 : 0
        const flap = t.attackAnim > 0 ? Math.sin(elapsed * 36) * 0.7 : Math.sin(elapsed * 6) * 0.12
        if (parts.wingL) parts.wingL.rotation.z = flap
        if (parts.wingR) parts.wingR.rotation.z = -flap
      } else if (t.kind === 'giant') {
        if (parts.legL) parts.legL.rotation.x = moving ? Math.sin(wp * 0.7) * 0.45 : 0
        if (parts.legR) parts.legR.rotation.x = moving ? -Math.sin(wp * 0.7) * 0.45 : 0
        if (parts.armR) parts.armR.rotation.x = t.attackAnim > 0 ? -1.2 : Math.sin(wp * 0.7) * 0.3
        if (parts.shieldGroup) parts.shieldGroup.rotation.x = t.attackAnim > 0 ? -0.6 : 0
        parts.body.position.y = moving ? Math.abs(Math.sin(wp * 0.7)) * 0.06 : 0
      } else if (t.kind === 'wallbreaker') {
        if (parts.key) parts.key.rotation.z += dt * (moving ? 16 : 3)
        if (parts.legL) parts.legL.rotation.x = moving ? Math.sin(wp * 1.4) * 0.8 : 0
        if (parts.legR) parts.legR.rotation.x = moving ? -Math.sin(wp * 1.4) * 0.8 : 0
      } else if (t.kind === 'dragon') {
        const flap = Math.sin(elapsed * 8 + wp) * 0.45
        if (parts.wingL) parts.wingL.rotation.z = flap
        if (parts.wingR) parts.wingR.rotation.z = -flap
        if (parts.tail) parts.tail.rotation.y = Math.sin(elapsed * 4) * 0.3
      } else if (t.kind === 'healer') {
        const flap = Math.sin(elapsed * 22) * 0.55
        if (parts.wingL) parts.wingL.rotation.z = flap
        if (parts.wingR) parts.wingR.rotation.z = -flap
        if (parts.star) parts.star.rotation.y += dt * 6
        if (t.attackAnim > 0) this.spawnHealSparkle(t.x, y + 0.2, t.z)
      }

      updateHpBar(entry.hpBar, t.hp, t.maxHp, this.camera)
    }

    // Prune removed troop meshes
    for (const [id, entry] of this.troopMeshes) {
      if (!sim.troops.some((t) => t.id === id)) {
        entry.hpBar?.userData?.ownMaterial?.dispose?.()
        this.unitGroup.remove(entry.root)
        this.unitGroup.remove(entry.shadow)
        this.troopMeshes.delete(id)
      }
    }

    // 3. Projectiles
    for (const p of sim.projectiles) {
      let mesh = this.projectileMeshes.get(p.id)
      if (!mesh) {
        mesh = buildProjectileMesh(p.kind, this.cache)
        this.projectileGroup.add(mesh)
        this.projectileMeshes.set(p.id, mesh)
      }
      if (p.dead) {
        mesh.visible = false
        continue
      }
      mesh.visible = true
      mesh.position.set(p.x, p.y, p.z)
      const alpha = Math.min(1, p.t / p.duration)
      const vx = p.tx - p.sx
      const vz = p.tz - p.sz
      const vy = (p.ty - p.sy) + Math.cos(alpha * Math.PI) * Math.PI * p.arc
      mesh.rotation.y = -Math.atan2(vz, vx)
      if (p.kind === 'arrow' || p.kind === 'rocket') {
        const horiz = Math.hypot(vx, vz) || 1
        mesh.rotation.z = Math.atan2(vy / p.duration, horiz / p.duration) * 0.6
      } else if (p.kind === 'bolt' || p.kind === 'fire') {
        mesh.rotation.x += dt * 8
        mesh.rotation.y += dt * 6
      }
    }
    for (const [id, mesh] of this.projectileMeshes) {
      if (!sim.projectiles.some((p) => p.id === id)) {
        this.projectileGroup.remove(mesh)
        this.projectileMeshes.delete(id)
      }
    }

    // 4. Heal zones
    for (const hz of sim.healZones) {
      let mesh = this.healZoneMeshes.get(hz.id)
      if (!mesh) {
        mesh = new THREE.Group()
        const ring = new THREE.Mesh(
          this.cache.getPrimitive('ring', 0.86, 1.0, 36),
          this.cache.getBasic(0x4ade80, { opacity: 0.9, side: THREE.DoubleSide })
        )
        ring.rotation.x = -Math.PI / 2
        ring.position.y = 0.13
        const disc = new THREE.Mesh(
          this.cache.getPrimitive('ring', 0, 0.86, 36),
          this.cache.getBasic(0x86efac, { opacity: 0.28, side: THREE.DoubleSide })
        )
        disc.rotation.x = -Math.PI / 2
        disc.position.y = 0.12
        mesh.add(ring, disc)
        mesh.scale.setScalar(hz.radius)
        this.spellGroup.add(mesh)
        this.healZoneMeshes.set(hz.id, mesh)
      }
      const pulse = 1 + Math.sin(elapsed * 6) * 0.05
      mesh.scale.setScalar(hz.radius * pulse)
      mesh.rotation.y += dt * 0.8
      if (this.rngChance(0.12)) {
        const ang = Math.random() * Math.PI * 2
        const rr = Math.random() * hz.radius * 0.8
        this.spawnParticle(hz.x + Math.cos(ang) * rr, 0.2, hz.z + Math.sin(ang) * rr, 0x4ade80, 0.7, 0.8, 0.5)
      }
    }
    for (const [id, mesh] of this.healZoneMeshes) {
      if (!sim.healZones.some((hz) => hz.id === id)) {
        this.spellGroup.remove(mesh)
        this.healZoneMeshes.delete(id)
      }
    }
  }

  rngChance(p) {
    return Math.random() < p
  }

  _spawnRubble(b) {
    const def = BUILDING_DEFS[b.type]
    const c = buildingCenter(b.type, b.gx, b.gz)
    const g = new THREE.Group()
    g.position.set(c.x, 0.1, c.z)
    const mat = this.cache.getMaterial(8, '', { hex: '#78716c' })
    const wood = this.cache.getMaterial(12, '', { hex: '#78716c' })
    const count = def.w > 1 ? 6 : 3
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + b.gx
      const rr = 0.15 + (i % 3) * 0.14
      const s = 0.18 + (i % 3) * 0.07
      const chunk = addBox(g, s, s * 0.6, s, i % 2 === 0 ? mat : wood, this.cache, Math.cos(ang) * rr, s * 0.3, Math.sin(ang) * rr)
      chunk.rotation.y = ang
    }
    this.rubbleGroup.add(g)
    this.rubbleMeshes.push(g)
    this.spawnBurst(c.x, 0.5, c.z, [0xcbd5e1, 0x94a3b8, 0xfde68a, 0xffffff], def.w > 1 ? 22 : 14, 3.0)
  }

  // --------------------------------------------------------------------------
  // Particles, Popups & Sim Events
  // --------------------------------------------------------------------------
  spawnParticle(x, y, z, color, life = 0.7, speed = 2.4, gravity = 5.5, scale = 1) {
    const p = this.particles[this.particleCursor]
    this.particleCursor = (this.particleCursor + 1) % this.particles.length
    const ang = Math.random() * Math.PI * 2
    const up = 0.6 + Math.random() * 0.9
    p.life = life
    p.maxLife = life
    p.vx = Math.cos(ang) * speed * (0.3 + Math.random() * 0.7)
    p.vz = Math.sin(ang) * speed * (0.3 + Math.random() * 0.7)
    p.vy = up * speed * 0.75
    p.gravity = gravity
    p.spin = (Math.random() - 0.5) * 12
    p.baseScale = scale * (0.7 + Math.random() * 0.7)
    p.mat.color.setHex(color)
    p.mat.opacity = 1
    p.mesh.position.set(x, y, z)
    p.mesh.scale.setScalar(p.baseScale)
    p.mesh.visible = true
  }

  spawnBurst(x, y, z, colors, count = 12, speed = 2.6, scale = 1) {
    for (let i = 0; i < count; i++) {
      const col = colors[i % colors.length]
      this.spawnParticle(x, y, z, col, 0.55 + Math.random() * 0.45, speed, 6.5, scale)
    }
  }

  spawnConfetti(x, y, z, count = 34) {
    const palette = [0xf43f5e, 0xf97316, 0xfacc15, 0x22c55e, 0x3b82f6, 0xa855f7, 0xec4899, 0xffffff]
    for (let i = 0; i < count; i++) {
      this.spawnParticle(x, y, z, palette[i % palette.length], 0.9 + Math.random() * 0.6, 4.2, 5.0, 1.15)
    }
  }

  spawnHealSparkle(x, y, z) {
    this.spawnParticle(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5, 0x4ade80, 0.6, 0.5, -1.2, 0.75)
  }

  spawnPopup(x, y, z, text, color = '#ffffff') {
    const p = this.popups[this.popupCursor]
    this.popupCursor = (this.popupCursor + 1) % this.popups.length
    if (p.canvas) {
      const ctx = p.canvas.getContext('2d')
      ctx.clearRect(0, 0, 128, 64)
      ctx.font = "900 34px 'Pixelify Sans', system-ui, sans-serif"
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 8
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)'
      ctx.strokeText(text, 64, 32)
      ctx.fillStyle = color
      ctx.fillText(text, 64, 32)
      p.tex.needsUpdate = true
    }
    p.life = 0.95
    p.maxLife = 0.95
    p.vy = 1.15
    p.mat.opacity = 1
    p.sprite.position.set(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3)
    p.sprite.visible = true
  }

  _spawnLightningBolt(x, z) {
    const pts = []
    let px = x + (Math.random() - 0.5) * 0.6
    let pz = z + (Math.random() - 0.5) * 0.6
    const segments = 7
    for (let i = 0; i <= segments; i++) {
      const py = 9.5 * (1 - i / segments) + 0.15
      pts.push(new THREE.Vector3(px, py, pz))
      px += (Math.random() - 0.5) * 0.7
      pz += (Math.random() - 0.5) * 0.7
      if (i === segments) {
        px = x
        pz = z
        pts[pts.length - 1].set(x, 0.18, z)
      }
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    const mat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 1 })
    const line = new THREE.Line(geo, mat)
    const group = new THREE.Group()
    group.add(line)
    const glowGeo = new THREE.BufferGeometry().setFromPoints(pts)
    const glowMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
    const inner = new THREE.Line(glowGeo, glowMat)
    inner.scale.setScalar(0.98)
    group.add(inner)
    this.spellGroup.add(group)
    this.lightningBolts.push({ group, geos: [geo, glowGeo], mats: [mat, glowMat], life: 0.32, maxLife: 0.32 })
    this.spawnBurst(x, 0.35, z, [0xfef08a, 0xffffff, 0x38bdf8], 18, 3.6)
    this.shake = Math.max(this.shake, 0.22)
  }

  handleSimEvents(events) {
    if (!events || events.length === 0) return
    for (const ev of events) {
      switch (ev.type) {
        case 'deploy':
          this.spawnBurst(ev.x, 0.25, ev.z, [0xffffff, 0xfde047, 0x86efac], 10, 2.0)
          break
        case 'projectile_hit':
          if (ev.kind === 'shell') {
            this.spawnBurst(ev.x, ev.y, ev.z, [0x475569, 0xf97316, 0xfacc15], 10, 2.4)
          } else if (ev.kind === 'bolt') {
            this.spawnBurst(ev.x, ev.y, ev.z, [0xc084fc, 0x67e8f9, 0xffffff], 10, 2.4)
          } else if (ev.kind === 'fire') {
            this.spawnBurst(ev.x, ev.y, ev.z, [0xff7a00, 0xfacc15, 0xef4444], 9, 2.0)
          } else if (ev.kind === 'rocket') {
            this.spawnBurst(ev.x, ev.y, ev.z, [0xf8fafc, 0xef4444, 0xfacc15], 6, 2.0)
          }
          break
        case 'melee_hit':
          this.spawnPopup(ev.x, 1.3, ev.z, '💥', '#fde047')
          break
        case 'wallbreaker_boom':
          this.spawnBurst(ev.x, 0.5, ev.z, [0xf97316, 0xfacc15, 0x94a3b8, 0x1e293b], 24, 4.2, 1.2)
          this.shake = Math.max(this.shake, 0.28)
          break
        case 'building_destroyed':
          if (ev.trap) {
            this.spawnBurst(ev.x, 0.4, ev.z, [0xa855f7, 0xf472b6], 14, 2.8)
          } else {
            this.shake = Math.max(this.shake, ev.kind === 'town_hall' ? 0.45 : 0.2)
            if (ev.kind === 'town_hall') {
              this.spawnConfetti(ev.x, 1.2, ev.z, 44)
              this.spawnPopup(ev.x, 2.8, ev.z, '⭐ TOWN HALL!', '#fbbf24')
            }
          }
          break
        case 'spring_pad':
          this.spawnBurst(ev.x, 0.4, ev.z, [0xef4444, 0xfacc15, 0xffffff], 16, 3.4)
          for (const tid of ev.troopIds || []) {
            const t = this.sim?.troopById?.get(tid)
            if (t) this.spawnPopup(t.x, 1.6, t.z, 'BOING!', '#facc15')
          }
          break
        case 'confetti_bomb':
          this.spawnConfetti(ev.x, 0.5, ev.z, 48)
          this.shake = Math.max(this.shake, 0.25)
          break
        case 'zap':
          this._spawnLightningBolt(ev.x - 0.35, ev.z + 0.2)
          this._spawnLightningBolt(ev.x + 0.35, ev.z - 0.2)
          this._spawnLightningBolt(ev.x, ev.z)
          break
        case 'heal_spell':
          this.spawnBurst(ev.x, 0.3, ev.z, [0x4ade80, 0x86efac, 0xffffff], 18, 2.2, 0.9)
          break
        case 'heal_pulse':
          this.spawnPopup(ev.x, 1.2, ev.z, `+${ev.amount}`, '#4ade80')
          break
        case 'star_earned':
          this.spawnConfetti(0, 3.5, 0, 30)
          break
        default:
          break
      }
    }
  }

  _updateParticlesAndPopups(dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.mesh.visible = false
        continue
      }
      p.vy -= p.gravity * dt
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08
        p.vy *= -0.35
        p.vx *= 0.7
        p.vz *= 0.7
      }
      p.mesh.rotation.x += p.spin * dt
      p.mesh.rotation.y += p.spin * dt
      const k = p.life / p.maxLife
      p.mat.opacity = Math.min(1, k * 2)
      p.mesh.scale.setScalar(p.baseScale * (0.4 + k * 0.6))
    }

    for (const p of this.popups) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.sprite.visible = false
        continue
      }
      p.sprite.position.y += p.vy * dt
      p.mat.opacity = Math.min(1, (p.life / p.maxLife) * 2.5)
    }

    for (let i = this.lightningBolts.length - 1; i >= 0; i--) {
      const bolt = this.lightningBolts[i]
      bolt.life -= dt
      if (bolt.life <= 0) {
        this.spellGroup.remove(bolt.group)
        for (const g of bolt.geos) g.dispose()
        for (const m of bolt.mats) m.dispose()
        this.lightningBolts.splice(i, 1)
      } else {
        const op = bolt.life / bolt.maxLife
        for (const m of bolt.mats) m.opacity = op
      }
    }
  }

  // --------------------------------------------------------------------------
  // Picking, Input & Camera
  // --------------------------------------------------------------------------
  screenToGround(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hit = new THREE.Vector3()
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null
    const gx = Math.round(hit.x + (GRID_SIZE - 1) / 2)
    const gz = Math.round(hit.z + (GRID_SIZE - 1) / 2)
    const inBounds = hit.x >= -HALF && hit.x <= HALF && hit.z >= -HALF && hit.z <= HALF
    const inner = HALF - 1
    const isDeployZone = inBounds && (hit.x <= -inner || hit.x >= inner || hit.z <= -inner || hit.z >= inner)
    return { x: hit.x, z: hit.z, gx, gz, inBounds, isDeployZone }
  }

  pickBuilding(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hitboxes = []
    for (const holder of this.buildingMeshes.values()) {
      if (holder.visible && holder.userData.hitbox) hitboxes.push(holder.userData.hitbox)
    }
    const hits = this.raycaster.intersectObjects(hitboxes, false)
    return hits.length > 0 ? hits[0].object.userData.buildingId : null
  }

  worldToScreen(x, y = 0, z = 0) {
    const rect = this.canvas.getBoundingClientRect()
    const v = new THREE.Vector3(x, y, z).project(this.camera)
    return {
      x: rect.left + ((v.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - v.y) / 2) * rect.height,
      visible: v.z > -1 && v.z < 1,
    }
  }

  resetView() {
    this.targetYaw = this.defaultView.yaw
    this.targetPitch = this.defaultView.pitch
    this.targetDist = this.defaultView.dist
    this.targetPan.set(0, 0, 0)
  }

  zoomBy(factor) {
    this.targetDist = Math.max(13, Math.min(42, this.targetDist * factor))
  }

  _onPointerDown(e) {
    if (this.disposed) return
    this.canvas.setPointerCapture?.(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values())
      this.pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      this.dragState = { mode: 'pinch', moved: true }
      return
    }
    const isOrbit = e.button === 2 || e.button === 1 || e.altKey || e.shiftKey
    this.dragState = {
      mode: isOrbit ? 'orbit' : 'pan',
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
      button: e.button,
      pointerId: e.pointerId,
      panningEnabled: true,
    }
    this.callbacks.onPointerDown?.(e, this.screenToGround(e.clientX, e.clientY))
  }

  _onPointerMove(e) {
    if (this.disposed) return
    const prev = this.pointers.get(e.pointerId)
    if (prev) {
      prev.x = e.clientX
      prev.y = e.clientY
    }
    if (this.pointers.size === 2 && this.dragState?.mode === 'pinch') {
      const pts = Array.from(this.pointers.values())
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      if (this.pinchDist > 0 && d > 0) {
        this.zoomBy(this.pinchDist / d)
        this.pinchDist = d
      }
      return
    }

    if (!this.dragState || this.dragState.pointerId !== e.pointerId) {
      this.callbacks.onHover?.(e, this.screenToGround(e.clientX, e.clientY))
      return
    }

    const dx = e.clientX - this.dragState.lastX
    const dy = e.clientY - this.dragState.lastY
    const totalDx = e.clientX - this.dragState.startX
    const totalDy = e.clientY - this.dragState.startY
    if (Math.hypot(totalDx, totalDy) > 6) this.dragState.moved = true

    if (this.dragState.mode === 'orbit') {
      this.targetYaw -= dx * 0.008
      this.targetPitch = Math.max(0.42, Math.min(1.35, this.targetPitch + dy * 0.006))
    } else if (this.dragState.moved && this.dragState.panningEnabled && !this.callbacks.isDraggingBuilding?.() && !this.callbacks.isBrushPainting?.()) {
      const scale = this.camDist * 0.0016
      const rightX = Math.cos(this.camYaw)
      const rightZ = -Math.sin(this.camYaw)
      const fwdX = -Math.sin(this.camYaw)
      const fwdZ = -Math.cos(this.camYaw)
      this.targetPan.x -= (dx * rightX - dy * fwdX) * scale
      this.targetPan.z -= (dx * rightZ - dy * fwdZ) * scale
      const lim = 7
      this.targetPan.x = Math.max(-lim, Math.min(lim, this.targetPan.x))
      this.targetPan.z = Math.max(-lim, Math.min(lim, this.targetPan.z))
    }

    this.dragState.lastX = e.clientX
    this.dragState.lastY = e.clientY
    this.callbacks.onDragMove?.(e, this.screenToGround(e.clientX, e.clientY), this.dragState)
  }

  _onPointerUp(e) {
    if (this.disposed) return
    const wasDrag = this.dragState
    this.pointers.delete(e.pointerId)
    if (this.pointers.size < 2) this.pinchDist = 0
    this.canvas.releasePointerCapture?.(e.pointerId)
    if (wasDrag && wasDrag.pointerId === e.pointerId) {
      this.callbacks.onTap?.(e, this.screenToGround(e.clientX, e.clientY), wasDrag)
      this.dragState = null
    }
    this.callbacks.onPointerUp?.(e, this.screenToGround(e.clientX, e.clientY))
  }

  _onWheel(e) {
    if (this.disposed) return
    e.preventDefault()
    this.zoomBy(e.deltaY > 0 ? 1.09 : 0.91)
  }

  _updateCamera(dt) {
    const k = 1 - Math.exp(-dt * 11)
    this.camYaw += (this.targetYaw - this.camYaw) * k
    this.camPitch += (this.targetPitch - this.camPitch) * k
    this.camDist += (this.targetDist - this.camDist) * k
    this.camTarget.lerp(this.targetPan, k)

    const cp = Math.cos(this.camPitch)
    const sp = Math.sin(this.camPitch)
    let sx = 0
    let sy = 0
    if (this.shake > 0.001) {
      sx = (Math.random() - 0.5) * this.shake
      sy = (Math.random() - 0.5) * this.shake
      this.shake *= Math.exp(-dt * 7)
    } else {
      this.shake = 0
    }

    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * cp * this.camDist + sx,
      this.camTarget.y + sp * this.camDist + sy,
      this.camTarget.z + Math.cos(this.camYaw) * cp * this.camDist
    )
    this.camera.lookAt(this.camTarget.x + sx, this.camTarget.y + sy * 0.4, this.camTarget.z)
    const size = this.renderer.getSize(new THREE.Vector2())
    if (size.y > 0) {
      this.camera.setViewOffset(size.x, size.y, 0, size.y * 0.08, size.x, size.y)
    }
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

  _loop() {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this._loop)
    this.clock.update()
    const dt = Math.min(0.05, this.clock.getDelta() || 1 / 60)
    const t = this.clock.elapsedTime || 0
    this.deployZoneMat.opacity = this.mode === 'raid' ? 0.18 + Math.sin(t * 3.2) * 0.08 : 0
    this._updateCamera(dt)
    this._updateParticlesAndPopups(dt)
    this.callbacks.onFrame?.(dt, this.clock.elapsedTime)
    this.renderer.render(this.scene, this.camera)
  }

  getSceneStats() {
    let buildingCount = 0
    for (const h of this.buildingMeshes.values()) if (h.visible) buildingCount++
    return {
      buildings: buildingCount,
      buildingEntries: this.buildingMeshes.size,
      troops: this.troopMeshes.size,
      visibleTroops: Array.from(this.troopMeshes.values()).filter((t) => t.root.visible).length,
      hpBars: Array.from(this.troopMeshes.values()).filter((t) => t.hpBar.visible).length +
        Array.from(this.buildingMeshes.values()).filter((b) => b.visible && b.userData.hpBar?.visible).length,
      projectiles: this.projectileMeshes.size,
      visibleProjectiles: Array.from(this.projectileMeshes.values()).filter((m) => m.visible).length,
      healZones: this.healZoneMeshes.size,
      lightningBolts: this.lightningBolts.length,
      rubble: this.rubbleMeshes.length,
      activeParticles: this.particles.filter((p) => p.life > 0).length,
      activePopups: this.popups.filter((p) => p.life > 0).length,
      ghosts: this.ghostGroup ? 1 : 0,
      unitGroupChildren: this.unitGroup.children.length,
      projectileGroupChildren: this.projectileGroup.children.length,
      spellGroupChildren: this.spellGroup.children.length,
      rubbleGroupChildren: this.rubbleGroup.children.length,
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.clock.disconnect?.()
    this.resizeObserver?.disconnect?.()
    if (typeof window !== 'undefined') window.removeEventListener('resize', this._handleResize)
    this.canvas.removeEventListener('pointerdown', this._onPointerDown)
    this.canvas.removeEventListener('pointermove', this._onPointerMove)
    this.canvas.removeEventListener('pointerup', this._onPointerUp)
    this.canvas.removeEventListener('pointercancel', this._onPointerUp)
    this.canvas.removeEventListener('wheel', this._onWheel)
    this.canvas.removeEventListener('contextmenu', this._onContextMenu)

    this.clearBattleObjects()
    this.clearBuildings()
    this.hideGhost()

    for (const p of this.particles) p.mat.dispose()
    this.particleGeo.dispose()
    for (const p of this.popups) {
      p.tex.dispose()
      p.mat.dispose()
    }
    this.cliffMat.dispose()
    this.dirtMat.dispose()
    this.lawnMat.dispose()
    this.borderGrassMat.dispose()
    this.borderLineMat.dispose()
    this.gridLineMat.dispose()
    this.deployZoneMat.dispose()
    this.cache.dispose()
    this.renderer.dispose()
  }
}
