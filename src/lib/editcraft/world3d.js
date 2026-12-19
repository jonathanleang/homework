/**
 * EditCraft 3D — Three.js Scene, Build Studio & Minecraft Voxel Realm Renderer
 *
 * Manages:
 * - Build Mode (15x15 grass/stone pad surrounded by blocky Minecraft voxel island backdrop)
 * - Land, Sea, Air, Space & Building Town live Minecraft cubic voxel worlds via InstancedMesh
 * - Crisp 16x16 NearestFilter procedural pixel-art block textures
 * - Interactive Play Mode block hover highlight, live Break (with textured 3D debris),
 *   Place (with adjacent face snapping), and free camera orbit drag
 * - Dynamic vehicle meshes (spinning wheels, spinning propellers, thruster flames, EditChick pilot)
 * - Clean full dispose() of every texture, InstancedMesh, material, and geometry
 */
import * as THREE from 'three'
import { COLORS, clampColorIndex, hexToRgb, lightenHex } from '../editdash/palette.js'
import {
  GRID_MIN_X,
  GRID_MAX_X,
  GRID_MIN_Y,
  GRID_MAX_Y,
  GRID_MIN_Z,
  GRID_MAX_Z,
  blockKey,
  buildShapeGeometry,
  normalizeBlocks,
  measureBlocks,
} from './shapes.js'
import { sampleTerrainHeight } from './vehiclePhysics.js'
import {
  VOXEL_SIZE,
  createVoxelWorld,
  getSurfaceHeight,
} from './voxelWorld.js'
import { createVoxelMaterialSet } from './voxelTextures.js'
import {
  TEXTURE_PRESET_BY_ID,
  resolveTextureDef,
  createThreeBlockTexture,
  sanitizeTextureId,
  normalizeCustomTexture,
} from './blockTextures.js'

const BLOCK_EDGE_COLOR = 0x1e293b
const MAX_PARTICLES = 160
const TEMP_MATRIX = new THREE.Matrix4()

function createEditChickPilot(materialCache) {
  const group = new THREE.Group()
  const yellowMat = materialCache.getSolid(4)
  const orangeMat = materialCache.getSolid(9)
  const blackMat = materialCache.getSolid(5)
  const whiteMat = materialCache.getSolid(14)

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), yellowMat)
  body.position.set(0, 0.24, 0)
  group.add(body)

  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.24), orangeMat)
  crest.position.set(0, 0.58, 0.02)
  group.add(crest)

  const beak = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), orangeMat)
  beak.position.set(0, 0.22, 0.34)
  group.add(beak)

  const eyeGeo = new THREE.BoxGeometry(0.1, 0.11, 0.06)
  const eyeL = new THREE.Mesh(eyeGeo, blackMat)
  eyeL.position.set(-0.15, 0.32, 0.28)
  const eyeR = new THREE.Mesh(eyeGeo, blackMat)
  eyeR.position.set(0.15, 0.32, 0.28)
  group.add(eyeL, eyeR)

  const band = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.1), whiteMat)
  band.position.set(0, 0.42, 0.24)
  group.add(band)

  const wingGeo = new THREE.BoxGeometry(0.12, 0.26, 0.32)
  const wingL = new THREE.Mesh(wingGeo, yellowMat)
  wingL.position.set(-0.33, 0.18, 0)
  const wingR = new THREE.Mesh(wingGeo, yellowMat)
  wingR.position.set(0.33, 0.18, 0)
  group.add(wingL, wingR)

  return group
}

function makeGlassCanvasTexture(hex) {
  const { r, g, b } = hexToRgb(hex || '#00bcd4')
  const rim = lightenHex(hex || '#00bcd4', 0.44)
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.42)`
    ctx.fillRect(0, 0, 16, 16)
    ctx.fillStyle = rim
    ctx.fillRect(0, 0, 16, 1)
    ctx.fillRect(0, 15, 16, 1)
    ctx.fillRect(0, 0, 1, 16)
    ctx.fillRect(15, 0, 1, 16)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(3, 3, 2, 1)
    ctx.fillRect(4, 4, 2, 1)
    ctx.fillRect(5, 5, 1, 1)
    ctx.fillRect(10, 10, 2, 1)
    ctx.fillRect(11, 11, 2, 1)
    const tex = new THREE.CanvasTexture(canvas)
    tex.magFilter = THREE.NearestFilter
    tex.minFilter = THREE.NearestFilter
    tex.generateMipmaps = false
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }
  return null
}

class MaterialCache {
  constructor() {
    this.customTextures = new Map()
    this.textures = new Map()
    this.glassTextures = new Map()
    this.solid = new Map()
    this.glass = new Map()
    this.edges = new Map()
    this.edgeMat = new THREE.LineBasicMaterial({
      color: BLOCK_EDGE_COLOR,
      transparent: true,
      opacity: 0.34,
    })

    this.tireTex = createThreeBlockTexture(THREE, TEXTURE_PRESET_BY_ID.carbon)
    this.rimTex = createThreeBlockTexture(THREE, TEXTURE_PRESET_BY_ID.metal_plate)
    this.bladeTex = createThreeBlockTexture(THREE, TEXTURE_PRESET_BY_ID.space_hull)

    this.rimMat = new THREE.MeshLambertMaterial({ map: this.rimTex, flatShading: true })
    this.tireMat = new THREE.MeshLambertMaterial({ map: this.tireTex, flatShading: true })
    this.bladeMat = new THREE.MeshLambertMaterial({ map: this.bladeTex, flatShading: true })
    this.flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff7a00,
      transparent: true,
      opacity: 0.88,
    })
    this.flameInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.95,
    })

    // Shared sub-part geometries (disposed cleanly on teardown)
    this.wheelRimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.6, 10)
    this.wheelRimGeo.rotateZ(Math.PI / 2)
    this.wheelSpokeGeo = new THREE.BoxGeometry(0.64, 0.1, 0.44)
    this.propBladeGeo = new THREE.BoxGeometry(0.18, 1.38, 0.08)
    this.propCapGeo = new THREE.SphereGeometry(0.16, 8, 8)
    this.flameOuterGeo = new THREE.ConeGeometry(0.32, 1.15, 8)
    this.flameOuterGeo.rotateX(-Math.PI / 2)
    this.flameOuterGeo.translate(0, 0, -0.52)
    this.flameInnerGeo = new THREE.ConeGeometry(0.18, 0.72, 8)
    this.flameInnerGeo.rotateX(-Math.PI / 2)
    this.flameInnerGeo.translate(0, 0, -0.32)
  }

  setCustomTextures(rawMapOrObj) {
    this.customTextures.clear()
    if (!rawMapOrObj) return
    const entries =
      rawMapOrObj instanceof Map
        ? Array.from(rawMapOrObj.entries())
        : Object.entries(rawMapOrObj)
    for (const [k, val] of entries) {
      if (!val) continue
      const norm = val.rows && val.palette ? val : normalizeCustomTexture({ ...val, key: k })
      if (norm) {
        const cleanK = sanitizeTextureId(k || norm.key)
        if (cleanK) this.customTextures.set(cleanK, norm)
        if (norm.key) this.customTextures.set(norm.key, norm)
      }
    }
  }

  _resolvedCacheKey(texDef) {
    if (!texDef) return 'crayon:1'
    if (texDef.isCrayon) return `crayon:${texDef.defaultColor || 1}`
    if (texDef.id && TEXTURE_PRESET_BY_ID[texDef.id]) return `preset:${texDef.id}`
    return `custom:${texDef.key || texDef.id}:${(texDef.rows || [])[0] || ''}`
  }

  getSolidTexture(colorIdx, texture = '') {
    const def = resolveTextureDef(texture, colorIdx, this.customTextures)
    const key = this._resolvedCacheKey(def)
    if (!this.textures.has(key)) {
      this.textures.set(key, createThreeBlockTexture(THREE, def))
    }
    return this.textures.get(key)
  }

  getSolid(colorIdx, texture = '') {
    const def = resolveTextureDef(texture, colorIdx, this.customTextures)
    const key = this._resolvedCacheKey(def)
    if (!this.solid.has(key)) {
      const map = this.getSolidTexture(colorIdx, texture)
      this.solid.set(
        key,
        new THREE.MeshLambertMaterial({
          map,
          flatShading: true,
        })
      )
    }
    return this.solid.get(key)
  }

  getGlassTexture(colorIdx, texture = '') {
    const idx = clampColorIndex(colorIdx) || 6
    const cleanTex = sanitizeTextureId(texture)
    const def = cleanTex ? resolveTextureDef(cleanTex, idx, this.customTextures) : null
    const hex = (def && !def.isCrayon && def.primaryColor) || COLORS[idx] || '#00bcd4'
    const key = `glass:${hex}`
    if (!this.glassTextures.has(key)) {
      this.glassTextures.set(key, makeGlassCanvasTexture(hex))
    }
    return this.glassTextures.get(key)
  }

  getGlass(colorIdx, texture = '') {
    const idx = clampColorIndex(colorIdx) || 6
    const cleanTex = sanitizeTextureId(texture)
    const def = cleanTex ? resolveTextureDef(cleanTex, idx, this.customTextures) : null
    const hex = (def && !def.isCrayon && def.primaryColor) || COLORS[idx] || '#00bcd4'
    const key = `glass:${hex}`
    if (!this.glass.has(key)) {
      const map = this.getGlassTexture(idx, cleanTex)
      this.glass.set(
        key,
        new THREE.MeshPhongMaterial({
          map: map || undefined,
          color: map ? 0xffffff : new THREE.Color(hex),
          transparent: true,
          opacity: 0.66,
          shininess: 115,
          specular: new THREE.Color(0xffffff),
          depthWrite: false,
        })
      )
    }
    return this.glass.get(key)
  }

  getEdgeGeometry(shapeId) {
    if (!this.edges.has(shapeId)) {
      const geo = buildShapeGeometry(THREE, shapeId)
      const edgeGeo = new THREE.EdgesGeometry(geo, 24)
      this.edges.set(shapeId, edgeGeo)
    }
    return this.edges.get(shapeId)
  }

  dispose() {
    for (const t of this.textures.values()) t?.dispose?.()
    for (const t of this.glassTextures.values()) t?.dispose?.()
    this.textures.clear()
    this.glassTextures.clear()
    this.tireTex?.dispose?.()
    this.rimTex?.dispose?.()
    this.bladeTex?.dispose?.()
    for (const m of this.solid.values()) m.dispose()
    for (const m of this.glass.values()) m.dispose()
    for (const g of this.edges.values()) g.dispose()
    this.solid.clear()
    this.glass.clear()
    this.edges.clear()
    this.wheelRimGeo.dispose()
    this.wheelSpokeGeo.dispose()
    this.propBladeGeo.dispose()
    this.propCapGeo.dispose()
    this.flameOuterGeo.dispose()
    this.flameInnerGeo.dispose()
    this.edgeMat.dispose()
    this.rimMat.dispose()
    this.tireMat.dispose()
    this.bladeMat.dispose()
    this.flameOuterMat.dispose()
    this.flameInnerMat.dispose()
  }
}

function buildBlockObject(block, matCache, includePilot = true) {
  const geo = buildShapeGeometry(THREE, block.shape)
  const group = new THREE.Group()
  group.position.set(block.x, block.y + 0.5, block.z)
  group.rotation.y = -(block.rot || 0) * (Math.PI / 2)

  const blkTex = block.texture || ''
  let mainMat =
    block.shape === 'glass'
      ? matCache.getGlass(block.color, blkTex)
      : matCache.getSolid(block.color, blkTex)
  if (block.shape === 'wheel') {
    mainMat = matCache.tireMat
  }

  const mesh = new THREE.Mesh(geo, mainMat)
  mesh.userData = { isCraftBlock: true, blockKey: blockKey(block.x, block.y, block.z), block }
  group.add(mesh)

  if (block.shape !== 'sphere') {
    const edges = new THREE.LineSegments(matCache.getEdgeGeometry(block.shape), matCache.edgeMat)
    edges.raycast = () => {}
    mesh.add(edges)
  }

  const anim = { wheel: null, propeller: null, flame: null }

  if (block.shape === 'wheel') {
    const wheelSpinGroup = new THREE.Group()
    const hubMat = blkTex ? matCache.getSolid(block.color, blkTex) : matCache.rimMat
    const rim = new THREE.Mesh(matCache.wheelRimGeo, hubMat)
    rim.raycast = () => {}
    wheelSpinGroup.add(rim)

    const spokeMat = matCache.getSolid(
      block.color === 5 && !blkTex ? 4 : block.color,
      blkTex
    )
    const spokeA = new THREE.Mesh(matCache.wheelSpokeGeo, spokeMat)
    spokeA.raycast = () => {}
    const spokeB = new THREE.Mesh(matCache.wheelSpokeGeo, spokeMat)
    spokeB.rotation.x = Math.PI / 2
    spokeB.raycast = () => {}
    wheelSpinGroup.add(spokeA, spokeB)
    group.add(wheelSpinGroup)
    anim.wheel = wheelSpinGroup
  } else if (block.shape === 'propeller') {
    const spinGroup = new THREE.Group()
    spinGroup.position.set(0, 0, 0.24)
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(matCache.propBladeGeo, matCache.bladeMat)
      blade.rotation.z = (i * Math.PI) / 3
      blade.raycast = () => {}
      spinGroup.add(blade)
    }
    const cap = new THREE.Mesh(
      matCache.propCapGeo,
      matCache.getSolid(blkTex ? block.color : 4, blkTex)
    )
    cap.raycast = () => {}
    spinGroup.add(cap)
    group.add(spinGroup)
    anim.propeller = spinGroup
  } else if (block.shape === 'thruster') {
    const flameGroup = new THREE.Group()
    flameGroup.position.set(0, 0, -0.52)
    const outer = new THREE.Mesh(matCache.flameOuterGeo, matCache.flameOuterMat)
    outer.raycast = () => {}

    const inner = new THREE.Mesh(matCache.flameInnerGeo, matCache.flameInnerMat)
    inner.raycast = () => {}

    flameGroup.add(outer, inner)
    flameGroup.scale.set(0.01, 0.01, 0.01)
    flameGroup.visible = false
    group.add(flameGroup)
    anim.flame = flameGroup
  } else if (block.shape === 'seat' && includePilot) {
    const pilot = createEditChickPilot(matCache)
    pilot.position.set(0, 0.06, 0.02)
    pilot.traverse((c) => {
      c.raycast = () => {}
    })
    group.add(pilot)
  }

  return { group, mesh, anim }
}

function buildStaticCraftGroup(blocks, matCache) {
  const root = new THREE.Group()
  for (const blk of blocks) {
    const { group } = buildBlockObject(blk, matCache, false)
    group.traverse((c) => {
      c.raycast = () => {}
    })
    root.add(group)
  }
  return root
}

function disposeObjectSubtree(root, keepGeos = new Set(), keepMats = new Set()) {
  root.traverse((obj) => {
    if (obj.geometry && !keepGeos.has(obj.geometry)) {
      obj.geometry.dispose?.()
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
      for (const m of mats) {
        if (m && !keepMats.has(m)) {
          m.dispose?.()
        }
      }
    }
  })
}

export class EditCraftWorld3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas
    this.callbacks = callbacks
    this.disposed = false
    this.mode = 'build' // 'build' | 'play'
    this.realm = 'land' // 'building' | 'land' | 'sea' | 'air' | 'space'

    // Build mode tool state
    this.selectedShape = 'box'
    this.selectedColor = 1
    this.selectedRot = 0
    this.selectedTexture = ''
    this.blocks = []
    this.townBuildings = []

    // Play mode Minecraft world tool state
    this.playTool = 'break' // 'break' | 'place' | 'drive'
    this.placeVoxelType = 'grass'
    this.voxelWorld = null
    this.voxelMeshesByType = new Map() // type -> THREE.InstancedMesh
    this.voxelHitMeshes = []
    this.buildBackdropMeshes = []

    // Orbit camera state (Build Mode)
    this.orbitYaw = 0.66
    this.orbitPitch = 0.41
    this.orbitDist = 16.2
    this.orbitTarget = new THREE.Vector3(0, 2.0, 0)

    // Smooth play camera state + drag orbit offset
    this.camPos = new THREE.Vector3(0, 10, -16)
    this.camLook = new THREE.Vector3(0, 4, 0)
    this.playCamYawOffset = 0
    this.playCamPitchOffset = 0

    // Pointer / Touch tracking
    this.pointers = new Map()
    this.dragState = null
    this.pinchDist = 0
    this.hoverInfo = null
    this.raycaster = new THREE.Raycaster()
    this.ndc = new THREE.Vector2()

    // Drop-in animation state
    this.dropAnimTime = 99
    this.dropMeshes = []

    // Dynamic vehicle anim handles
    this.wheelHandles = []
    this.propellerHandles = []
    this.flameHandles = []
    this.isTallRocket = false

    // Particles (bursts, trails & pixel-textured voxel shattering debris)
    this.particles = []
    this.particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32)
    this.debrisGeo = new THREE.BoxGeometry(0.46, 0.46, 0.46)

    // Shared voxel cube geometry & procedural 16x16 pixel-art material set
    this.voxelBoxGeo = new THREE.BoxGeometry(VOXEL_SIZE, VOXEL_SIZE, VOXEL_SIZE)
    this.voxelMats = createVoxelMaterialSet()

    // Three.js core setup
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x7dd3fc)
    this.scene.fog = new THREE.Fog(0xbae6fd, 75, 220)

    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.2, 420)
    this.matCache = new MaterialCache()

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.92)
    this.scene.add(this.hemiLight)

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.18)
    this.sunLight.position.set(36, 62, 44)
    this.scene.add(this.sunLight)

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.4)
    this.fillLight.position.set(-34, 24, -36)
    this.scene.add(this.fillLight)

    // Scene containers
    this.buildEnvGroup = new THREE.Group()
    this.buildVoxelBackdrop = new THREE.Group()
    this.buildEnvGroup.add(this.buildVoxelBackdrop)

    this.playEnvGroup = new THREE.Group()
    this.playDecorGroup = new THREE.Group()
    this.voxelGroup = new THREE.Group()
    this.playEnvGroup.add(this.playDecorGroup, this.voxelGroup)

    this.craftPivot = new THREE.Group()
    this.craftVisual = new THREE.Group()
    this.craftPivot.add(this.craftVisual)
    this.explorerMesh = createEditChickPilot(this.matCache)
    this.explorerMesh.scale.set(2.2, 2.2, 2.2)
    this.explorerMesh.visible = false

    this.ringsGroup = new THREE.Group()
    this.townGroup = new THREE.Group()
    this.particleGroup = new THREE.Group()

    this.scene.add(
      this.buildEnvGroup,
      this.playEnvGroup,
      this.craftPivot,
      this.explorerMesh,
      this.ringsGroup,
      this.townGroup,
      this.particleGroup
    )

    // Build mode raycast targets & hover ghost
    this.groundHitMesh = null
    this.craftHitMeshes = []
    this.ghostGroup = new THREE.Group()
    this.ghostGroup.visible = false
    this.scene.add(this.ghostGroup)

    this.eraseHighlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.06, 1.06, 1.06)),
      new THREE.LineBasicMaterial({ color: 0xf43f5e })
    )
    this.eraseHighlight.visible = false
    this.scene.add(this.eraseHighlight)

    // Play mode Minecraft wireframe block highlight + placement ghost
    this.voxelHighlightMat = new THREE.LineBasicMaterial({ color: 0x0f172a })
    this.voxelHighlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(VOXEL_SIZE + 0.08, VOXEL_SIZE + 0.08, VOXEL_SIZE + 0.08)),
      this.voxelHighlightMat
    )
    this.voxelHighlight.raycast = () => {}
    this.voxelHighlight.visible = false
    this.scene.add(this.voxelHighlight)

    this.voxelPlaceGhostMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
    this.voxelPlaceGhost = new THREE.Mesh(this.voxelBoxGeo, this.voxelPlaceGhostMat)
    this.voxelPlaceGhost.raycast = () => {}
    this.voxelPlaceGhost.visible = false
    this.scene.add(this.voxelPlaceGhost)

    this.ringMeshes = new Map()
    this.ringSharedRimMat = null
    this.ringSharedInnerMat = null
    this.studioDisposableMats = []
    this.studioDisposableGeos = []

    this._buildStudioEnvironment()
    this._rebuildGhostMesh()

    // Resize & input handling
    this._handleResize = this._handleResize.bind(this)
    this._onPointerDown = this._onPointerDown.bind(this)
    this._onPointerMove = this._onPointerMove.bind(this)
    this._onPointerUp = this._onPointerUp.bind(this)
    this._onWheel = this._onWheel.bind(this)
    this._onContextMenu = this._onContextMenu.bind(this)

    canvas.addEventListener('pointerdown', this._onPointerDown)
    canvas.addEventListener('pointermove', this._onPointerMove)
    canvas.addEventListener('pointerup', this._onPointerUp)
    canvas.addEventListener('pointercancel', this._onPointerUp)
    canvas.addEventListener('wheel', this._onWheel, { passive: false })
    canvas.addEventListener('contextmenu', this._onContextMenu)

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this._handleResize)
      this.resizeObserver.observe(canvas.parentElement || canvas)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._handleResize)
    }
    this._handleResize()

    // Start render loop
    this.clock = new THREE.Clock()
    this.simRef = null
    this.rafId = null
    this._loop = this._loop.bind(this)
    this.rafId = requestAnimationFrame(this._loop)
  }

  _handleResize() {
    if (this.disposed) return
    const parent = this.canvas.parentElement
    const w = Math.max(300, parent ? parent.clientWidth : this.canvas.clientWidth || 800)
    const h = Math.max(240, parent ? parent.clientHeight : this.canvas.clientHeight || 500)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  // ==========================================================================
  // Build Studio Environment (15x15 Pad + Minecraft Voxel Island Backdrop)
  // ==========================================================================
  _buildStudioEnvironment() {
    const hitGeo = new THREE.PlaneGeometry(15, 15)
    hitGeo.rotateX(-Math.PI / 2)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false })
    this.studioDisposableGeos.push(hitGeo)
    this.studioDisposableMats.push(hitMat)
    this.groundHitMesh = new THREE.Mesh(hitGeo, hitMat)
    this.groundHitMesh.position.set(0, 0.001, 0)
    this.buildEnvGroup.add(this.groundHitMesh)

    const grassLight = new THREE.MeshLambertMaterial({ color: 0x4ade80, flatShading: true })
    const grassDark = new THREE.MeshLambertMaterial({ color: 0x22c55e, flatShading: true })
    const padBorderMat = new THREE.MeshLambertMaterial({ color: 0x854d0e, flatShading: true })
    const tileGeo = new THREE.BoxGeometry(0.99, 0.4, 0.99)
    this.studioDisposableGeos.push(tileGeo)
    this.studioDisposableMats.push(grassLight, grassDark, padBorderMat)

    for (let x = GRID_MIN_X; x <= GRID_MAX_X; x++) {
      for (let z = GRID_MIN_Z; z <= GRID_MAX_Z; z++) {
        const isCenter = Math.abs(x) <= 1 && Math.abs(z) <= 1
        const mat = isCenter
          ? this.matCache.getSolid(8)
          : (x + z) % 2 === 0
            ? grassLight
            : grassDark
        const tile = new THREE.Mesh(tileGeo, mat)
        tile.position.set(x, -0.2, z)
        tile.raycast = () => {}
        this.buildEnvGroup.add(tile)
      }
    }

    const frameGeo = new THREE.BoxGeometry(16.2, 0.62, 16.2)
    this.studioDisposableGeos.push(frameGeo)
    const frame = new THREE.Mesh(frameGeo, padBorderMat)
    frame.position.set(0, -0.52, 0)
    frame.raycast = () => {}
    this.buildEnvGroup.add(frame)

    const grid = new THREE.GridHelper(15, 15, 0x0f172a, 0x15803d)
    grid.position.set(0, 0.012, 0)
    grid.material.opacity = 0.35
    grid.material.transparent = true
    grid.raycast = () => {}
    this.studioDisposableGeos.push(grid.geometry)
    if (Array.isArray(grid.material)) {
      this.studioDisposableMats.push(...grid.material)
    } else {
      this.studioDisposableMats.push(grid.material)
    }
    this.buildEnvGroup.add(grid)

    const arrowGroup = new THREE.Group()
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    const shaftGeo = new THREE.BoxGeometry(0.7, 0.14, 1.8)
    const headGeo = new THREE.ConeGeometry(0.85, 1.3, 4)
    headGeo.rotateX(Math.PI / 2)
    headGeo.rotateZ(Math.PI / 4)
    this.studioDisposableGeos.push(shaftGeo, headGeo)
    this.studioDisposableMats.push(arrowMat)

    const shaft = new THREE.Mesh(shaftGeo, arrowMat)
    shaft.position.set(0, -0.74, 9.2)
    const head = new THREE.Mesh(headGeo, arrowMat)
    head.position.set(0, -0.74, 10.6)
    arrowGroup.add(shaft, head)
    arrowGroup.traverse((c) => { c.raycast = () => {} })
    this.buildEnvGroup.add(arrowGroup)

    // Surround Build Mode with the real Minecraft Land voxel island backdrop!
    const backdropWorld = createVoxelWorld('land')
    const buckets = new Map()
    for (const v of backdropWorld.voxels.values()) {
      // Leave clean cutout inside the 15x15 build pad while letting |gx|=4,|gz|=4 tuck seamlessly under the wooden rim
      if (Math.abs(v.gx) <= 3 && Math.abs(v.gz) <= 3 && v.gy <= 12) continue
      let list = buckets.get(v.type)
      if (!list) {
        list = []
        buckets.set(v.type, list)
      }
      list.push(v)
    }

    // Shift down by 3.84 so the surrounding gy=1 grass/stone plaza (top y=3.0) sits flush right under the wooden pad rim (bottom y=-0.83)
    this.buildVoxelBackdrop.position.set(0, -3.84, 0)
    for (const [type, list] of buckets.entries()) {
      const im = new THREE.InstancedMesh(
        this.voxelBoxGeo,
        this.voxelMats.getMaterial(type),
        list.length
      )
      for (let i = 0; i < list.length; i++) {
        const v = list[i]
        TEMP_MATRIX.makeTranslation(v.gx * VOXEL_SIZE, v.gy * VOXEL_SIZE, v.gz * VOXEL_SIZE)
        im.setMatrixAt(i, TEMP_MATRIX)
      }
      im.instanceMatrix.needsUpdate = true
      im.computeBoundingBox()
      im.computeBoundingSphere()
      im.raycast = () => {}
      this.buildVoxelBackdrop.add(im)
      this.buildBackdropMeshes.push(im)
    }

    // Subtle distant ocean floor plane outside the voxel island so horizon stays seamless
    const horizonSeaGeo = new THREE.PlaneGeometry(520, 520)
    horizonSeaGeo.rotateX(-Math.PI / 2)
    const horizonSeaMat = new THREE.MeshLambertMaterial({ color: 0x0284c7, flatShading: true })
    this.studioDisposableGeos.push(horizonSeaGeo)
    this.studioDisposableMats.push(horizonSeaMat)
    const horizonSea = new THREE.Mesh(horizonSeaGeo, horizonSeaMat)
    horizonSea.position.y = -3.4
    horizonSea.raycast = () => {}
    this.buildEnvGroup.add(horizonSea)
  }

  // ==========================================================================
  // Voxel World InstancedMesh Builder & Partial Type Rebuilds
  // ==========================================================================
  _clearVoxelMeshes() {
    for (const im of this.voxelMeshesByType.values()) {
      this.voxelGroup.remove(im)
      im.dispose()
    }
    this.voxelMeshesByType.clear()
    this.voxelHitMeshes = []
  }

  setVoxelWorld(voxelWorld) {
    this.voxelWorld = voxelWorld || null
    this._rebuildAllVoxelMeshes()
    this._rebuildTownBuildings()
  }

  _rebuildAllVoxelMeshes() {
    this._clearVoxelMeshes()
    if (!this.voxelWorld) return

    const buckets = new Map()
    for (const v of this.voxelWorld.voxels.values()) {
      let list = buckets.get(v.type)
      if (!list) {
        list = []
        buckets.set(v.type, list)
      }
      list.push(v)
    }

    for (const [type, list] of buckets.entries()) {
      this._createVoxelTypeMesh(type, list)
    }
    this._syncVoxelHitMeshes()
  }

  refreshVoxelTypes(dirtyTypes) {
    if (!this.voxelWorld || !Array.isArray(dirtyTypes) || dirtyTypes.length === 0) return
    const typeSet = new Set(dirtyTypes)
    const buckets = new Map()
    for (const t of typeSet) buckets.set(t, [])

    for (const v of this.voxelWorld.voxels.values()) {
      if (typeSet.has(v.type)) {
        buckets.get(v.type).push(v)
      }
    }

    for (const [type, list] of buckets.entries()) {
      const old = this.voxelMeshesByType.get(type)
      if (old) {
        this.voxelGroup.remove(old)
        old.dispose()
        this.voxelMeshesByType.delete(type)
      }
      if (list.length > 0) {
        this._createVoxelTypeMesh(type, list)
      }
    }
    this._syncVoxelHitMeshes()
  }

  _createVoxelTypeMesh(type, list) {
    const im = new THREE.InstancedMesh(
      this.voxelBoxGeo,
      this.voxelMats.getMaterial(type),
      list.length
    )
    const coords = new Array(list.length)
    for (let i = 0; i < list.length; i++) {
      const v = list[i]
      TEMP_MATRIX.makeTranslation(v.gx * VOXEL_SIZE, v.gy * VOXEL_SIZE, v.gz * VOXEL_SIZE)
      im.setMatrixAt(i, TEMP_MATRIX)
      coords[i] = [v.gx, v.gy, v.gz]
    }
    im.instanceMatrix.needsUpdate = true
    im.computeBoundingBox()
    im.computeBoundingSphere()
    im.userData = { isVoxelMesh: true, voxelType: type, coords }
    this.voxelGroup.add(im)
    this.voxelMeshesByType.set(type, im)
  }

  _syncVoxelHitMeshes() {
    this.voxelHitMeshes = Array.from(this.voxelMeshesByType.values())
  }

  // ==========================================================================
  // Live 3D Play Realm Lighting & Distant Backdrop Decor
  // ==========================================================================
  _clearGroup(group, disposeChildren = false) {
    const keepGeos = new Set([this.voxelBoxGeo, this.particleGeo, this.debrisGeo])
    while (group.children.length > 0) {
      const child = group.children[0]
      group.remove(child)
      if (disposeChildren) {
        disposeObjectSubtree(child, keepGeos)
      }
    }
  }

  _buildPlayEnvironment(realm) {
    this._clearGroup(this.playDecorGroup, true)

    if (realm === 'land' || realm === 'building') {
      this.scene.background = new THREE.Color(0x7dd3fc)
      this.scene.fog = new THREE.Fog(0xbae6fd, 85, 230)
      this.hemiLight.color.setHex(0xe0f2fe)
      this.hemiLight.groundColor.setHex(0x3f6212)
      this.hemiLight.intensity = 0.95
      this.sunLight.intensity = 1.22
      this.voxelHighlightMat.color.setHex(0x0f172a)

      // Distant sea horizon beneath outer voxel ocean rim
      const seaHorizon = new THREE.Mesh(
        new THREE.PlaneGeometry(540, 540),
        new THREE.MeshLambertMaterial({ color: 0x0284c7, flatShading: true })
      )
      seaHorizon.rotation.x = -Math.PI / 2
      seaHorizon.position.y = -0.25
      seaHorizon.raycast = () => {}
      this.playDecorGroup.add(seaHorizon)
    } else if (realm === 'sea') {
      this.scene.background = new THREE.Color(0x38bdf8)
      this.scene.fog = new THREE.Fog(0x7dd3fc, 85, 240)
      this.hemiLight.color.setHex(0xe0f2fe)
      this.hemiLight.groundColor.setHex(0x0369a1)
      this.hemiLight.intensity = 0.98
      this.sunLight.intensity = 1.25
      this.voxelHighlightMat.color.setHex(0x0f172a)

      const deepSea = new THREE.Mesh(
        new THREE.PlaneGeometry(540, 540),
        new THREE.MeshLambertMaterial({ color: 0x0369a1, flatShading: true })
      )
      deepSea.rotation.x = -Math.PI / 2
      deepSea.position.y = -0.3
      deepSea.raycast = () => {}
      this.playDecorGroup.add(deepSea)
    } else if (realm === 'air') {
      this.scene.background = new THREE.Color(0x60a5fa)
      this.scene.fog = new THREE.Fog(0xbae6fd, 95, 280)
      this.hemiLight.color.setHex(0xf8fafc)
      this.hemiLight.groundColor.setHex(0x7dd3fc)
      this.hemiLight.intensity = 1.0
      this.sunLight.intensity = 1.25
      this.voxelHighlightMat.color.setHex(0x0f172a)

      const lowerSea = new THREE.Mesh(
        new THREE.PlaneGeometry(560, 560),
        new THREE.MeshLambertMaterial({ color: 0x0ea5e9, flatShading: true })
      )
      lowerSea.rotation.x = -Math.PI / 2
      lowerSea.position.y = -1.2
      lowerSea.raycast = () => {}
      this.playDecorGroup.add(lowerSea)
    } else if (realm === 'space') {
      this.scene.background = new THREE.Color(0x070b1e)
      this.scene.fog = new THREE.Fog(0x070b1e, 140, 380)
      this.hemiLight.color.setHex(0xc4b5fd)
      this.hemiLight.groundColor.setHex(0x1e1b4b)
      this.hemiLight.intensity = 0.85
      this.sunLight.intensity = 1.38
      this.voxelHighlightMat.color.setHex(0xfacc15)

      // Twinkling 3D starfield behind the blocky voxel asteroids, moon & ringed planet
      const starCount = 900
      const starPositions = new Float32Array(starCount * 3)
      const starColors = new Float32Array(starCount * 3)
      const palette = [
        new THREE.Color(0xffffff),
        new THREE.Color(0xbae6fd),
        new THREE.Color(0xfef08a),
        new THREE.Color(0xfbcfe8),
      ]
      for (let i = 0; i < starCount; i++) {
        const theta = ((i * 1.6180339887) % 1) * Math.PI * 2
        const phi = Math.acos(1 - 2 * ((i + 0.5) / starCount))
        const r = 140 + ((i * 47) % 170)
        starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
        starPositions[i * 3 + 1] = r * Math.cos(phi)
        starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
        const c = palette[i % palette.length]
        starColors[i * 3] = c.r
        starColors[i * 3 + 1] = c.g
        starColors[i * 3 + 2] = c.b
      }
      const starGeo = new THREE.BufferGeometry()
      starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
      starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3))
      const stars = new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ size: 1.6, vertexColors: true })
      )
      stars.raycast = () => {}
      this.playDecorGroup.add(stars)
    }

    this._rebuildTownBuildings()
  }

  _rebuildTownBuildings() {
    this._clearGroup(this.townGroup)
    const showTown = this.mode === 'play' && (this.realm === 'land' || this.realm === 'building')
    this.townGroup.visible = showTown
    if (!showTown) return

    for (const tb of this.townBuildings || []) {
      if (!tb.blocks || tb.blocks.length === 0) continue
      const g = buildStaticCraftGroup(tb.blocks, this.matCache)
      const gy = this.voxelWorld
        ? getSurfaceHeight(this.voxelWorld, tb.x, tb.z)
        : sampleTerrainHeight(tb.x, tb.z, 'land')
      g.position.set(tb.x, gy, tb.z)
      g.rotation.y = tb.rotY || 0
      this.townGroup.add(g)
    }
  }

  _rebuildRings(rings) {
    this._clearGroup(this.ringsGroup, true)
    this.ringMeshes.clear()
    if (!Array.isArray(rings) || this.mode !== 'play') return

    const ringColor = this.realm === 'space' ? 0x22d3ee : 0xfacc15
    const rimMat = new THREE.MeshBasicMaterial({ color: ringColor })
    const innerMat = new THREE.MeshBasicMaterial({
      color: this.realm === 'space' ? 0xa855f7 : 0xfef08a,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    })

    for (const r of rings) {
      if (r.collected) continue
      const g = new THREE.Group()
      g.position.set(r.x, r.y, r.z)
      const torus = new THREE.Mesh(new THREE.TorusGeometry(r.radius * 0.62, 0.36, 8, 22), rimMat)
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r.radius * 0.56, 18), innerMat)
      torus.raycast = () => {}
      disc.raycast = () => {}
      g.add(torus, disc)
      this.ringsGroup.add(g)
      this.ringMeshes.set(r.id, g)
    }
  }

  // ==========================================================================
  // Public API called by EditCraftGame.svelte
  // ==========================================================================
  setMode(mode, realm, sim = null, voxelWorld = null) {
    this.mode = mode
    this.realm = realm || 'land'
    this.simRef = sim
    this.playCamYawOffset = 0
    this.playCamPitchOffset = 0

    const isBuild = mode === 'build'
    this.buildEnvGroup.visible = isBuild
    this.playEnvGroup.visible = !isBuild
    this.ghostGroup.visible = false
    this.eraseHighlight.visible = false
    this.voxelHighlight.visible = false
    this.voxelPlaceGhost.visible = false
    this.explorerMesh.visible = !isBuild && this.realm === 'building'

    if (isBuild) {
      this.scene.background = new THREE.Color(0x7dd3fc)
      this.scene.fog = new THREE.Fog(0xbae6fd, 85, 230)
      this.hemiLight.color.setHex(0xe0f2fe)
      this.hemiLight.groundColor.setHex(0x3f6212)
      this.hemiLight.intensity = 0.92
      this.sunLight.intensity = 1.18
      this.craftPivot.position.set(0, 0, 0)
      this.craftPivot.rotation.set(0, 0, 0)
      this.craftVisual.rotation.set(0, 0, 0)
      this.townGroup.visible = false
      this._clearGroup(this.ringsGroup, true)
      for (const fl of this.flameHandles) fl.visible = false
    } else {
      if (voxelWorld) {
        this.voxelWorld = voxelWorld
        this._rebuildAllVoxelMeshes()
      }
      this._buildPlayEnvironment(this.realm)
      if (sim) {
        this._rebuildRings(sim.rings)
        const backDist = this.realm === 'space' ? 19 : this.realm === 'air' ? 18 : 15
        const upDist = this.realm === 'space' ? 7 : this.realm === 'air' ? 7 : 6.8
        this.camPos.set(
          sim.x - Math.sin(sim.yaw) * backDist,
          sim.y + upDist,
          sim.z - Math.cos(sim.yaw) * backDist
        )
        this.camLook.set(sim.x, sim.y + 2.2, sim.z + 4)
      }
    }
  }

  setPlayTool(tool, placeVoxelType = 'grass') {
    this.playTool = tool || 'break'
    this.placeVoxelType = placeVoxelType || 'grass'
    if (this.playTool === 'drive') {
      this.voxelHighlight.visible = false
      this.voxelPlaceGhost.visible = false
    }
  }

  setTownBuildings(townBuildings) {
    this.townBuildings = Array.isArray(townBuildings) ? townBuildings : []
    this._rebuildTownBuildings()
  }

  setCustomTextures(customTextures) {
    this.matCache.setCustomTextures(customTextures)
    if (this.blocks.length > 0) this._rebuildCraftMeshes(false)
    if (this.townBuildings.length > 0) this._rebuildTownBuildings()
    this._rebuildGhostMesh()
  }

  setTool(shape, color, rot, texture = '') {
    const cleanTex = sanitizeTextureId(texture)
    const changed =
      this.selectedShape !== shape ||
      this.selectedColor !== color ||
      this.selectedRot !== rot ||
      this.selectedTexture !== cleanTex
    this.selectedShape = shape
    this.selectedColor = color
    this.selectedRot = rot
    this.selectedTexture = cleanTex
    if (changed) this._rebuildGhostMesh()
  }

  setBlocks(blocks, { animateDrop = false } = {}) {
    this.blocks = normalizeBlocks(blocks)
    this._rebuildCraftMeshes(animateDrop)
  }

  syncSim(sim, collectedRing = null) {
    this.simRef = sim
    if (collectedRing && this.ringMeshes.has(collectedRing.id)) {
      const mesh = this.ringMeshes.get(collectedRing.id)
      this.ringsGroup.remove(mesh)
      this.ringMeshes.delete(collectedRing.id)
      this.spawnBurst(collectedRing.x, collectedRing.y, collectedRing.z, 4, 14)
    }
  }

  spawnBurst(x, y, z, colorIdx = 4, count = 10, texture = '') {
    const mat = this.matCache.getSolid(colorIdx, texture)
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        const old = this.particles.shift()
        this.particleGroup.remove(old.mesh)
      }
      const mesh = new THREE.Mesh(this.particleGeo, mat)
      mesh.position.set(x, y, z)
      mesh.raycast = () => {}
      this.particleGroup.add(mesh)
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 9,
        vy: 2.5 + Math.random() * 6,
        vz: (Math.random() - 0.5) * 9,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        gravity: 16,
      })
    }
  }

  /**
   * Spawns pixel-textured 3D Minecraft shattering debris cubes when a voxel block breaks!
   */
  spawnVoxelDebris(gx, gy, gz, voxelType = 'dirt', count = 12) {
    const mat = this.voxelMats.getDebrisMaterial(voxelType)
    const wx = gx * VOXEL_SIZE
    const wy = gy * VOXEL_SIZE
    const wz = gz * VOXEL_SIZE
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) {
        const old = this.particles.shift()
        this.particleGroup.remove(old.mesh)
      }
      const mesh = new THREE.Mesh(this.debrisGeo, mat)
      mesh.position.set(
        wx + (Math.random() - 0.5) * 1.4,
        wy + (Math.random() - 0.5) * 1.4,
        wz + (Math.random() - 0.5) * 1.4
      )
      mesh.raycast = () => {}
      this.particleGroup.add(mesh)
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 10,
        vy: 3.5 + Math.random() * 6.5,
        vz: (Math.random() - 0.5) * 10,
        life: 0.6 + Math.random() * 0.4,
        maxLife: 1.0,
        gravity: this.realm === 'space' ? 2.5 : 22,
      })
    }
  }

  _spawnTrailParticle(x, y, z, colorIdx, vx, vy, vz, life = 0.45, scale = 0.85) {
    if (this.particles.length >= MAX_PARTICLES) {
      const old = this.particles.shift()
      this.particleGroup.remove(old.mesh)
    }
    const mesh = new THREE.Mesh(this.particleGeo, this.matCache.getSolid(colorIdx))
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(scale)
    mesh.raycast = () => {}
    this.particleGroup.add(mesh)
    this.particles.push({
      mesh,
      vx,
      vy,
      vz,
      life,
      maxLife: life,
      gravity: 0,
    })
  }

  _rebuildCraftMeshes(animateDrop = false) {
    this._clearGroup(this.craftVisual)
    this.craftHitMeshes = []
    this.wheelHandles = []
    this.propellerHandles = []
    this.flameHandles = []
    this.dropMeshes = []

    const info = measureBlocks(this.blocks)
    this.isTallRocket = info.height >= info.length + 2 && (info.counts.thruster || 0) > 0

    for (let i = 0; i < this.blocks.length; i++) {
      const blk = this.blocks[i]
      const { group, mesh, anim } = buildBlockObject(blk, this.matCache, true)
      this.craftVisual.add(group)
      this.craftHitMeshes.push(mesh)

      if (anim.wheel) this.wheelHandles.push(anim.wheel)
      if (anim.propeller) this.propellerHandles.push(anim.propeller)
      if (anim.flame) this.flameHandles.push(anim.flame)

      if (animateDrop) {
        const targetY = blk.y + 0.5
        const delay = Math.min(0.45, (blk.y * 0.05) + (i % 12) * 0.015)
        group.position.y = targetY + 8
        group.scale.setScalar(0.01)
        this.dropMeshes.push({ group, targetY, delay })
      }
    }

    this.dropAnimTime = animateDrop ? 0 : 99
    const centerY = info.count > 0 ? Math.max(1.6, (info.minY + info.maxY) * 0.45 + 0.8) : 1.6
    this.orbitTarget.set(0, centerY, 0)
  }

  _clearGhostGroup() {
    while (this.ghostGroup.children.length > 0) {
      const child = this.ghostGroup.children[0]
      this.ghostGroup.remove(child)
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material]
        for (const m of mats) m?.dispose?.()
      }
    }
  }

  _rebuildGhostMesh() {
    this._clearGhostGroup()
    if (this.selectedShape === 'erase') return

    const geo = buildShapeGeometry(THREE, this.selectedShape)
    const isGlass = this.selectedShape === 'glass'
    const ghostTex = isGlass
      ? this.matCache.getGlassTexture(this.selectedColor, this.selectedTexture)
      : this.matCache.getSolidTexture(this.selectedColor, this.selectedTexture)
    const hex = COLORS[clampColorIndex(this.selectedColor)] || '#42a5f5'
    const ghostMat = new THREE.MeshLambertMaterial({
      map: ghostTex || undefined,
      color: ghostTex ? 0xffffff : new THREE.Color(hex),
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      flatShading: true,
    })
    const m = new THREE.Mesh(geo, ghostMat)
    m.rotation.y = -(this.selectedRot || 0) * (Math.PI / 2)
    m.raycast = () => {}

    const wire = new THREE.LineSegments(
      this.matCache.getEdgeGeometry(this.selectedShape),
      new THREE.LineBasicMaterial({ color: 0xffffff })
    )
    wire.rotation.y = m.rotation.y
    wire.raycast = () => {}

    this.ghostGroup.add(m, wire)
  }

  // ==========================================================================
  // Raycasting (Build Mode + Play Mode Voxels) & Input Controls
  // ==========================================================================
  _updateNdc(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect()
    this.ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
    this.ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
  }

  _raycastBuild(clientX, clientY) {
    this._updateNdc(clientX, clientY)
    this.raycaster.setFromCamera(this.ndc, this.camera)

    const blockHits = this.raycaster.intersectObjects(this.craftHitMeshes, false)
    if (blockHits.length > 0) {
      const hit = blockHits[0]
      const blk = hit.object.userData.block
      if (this.selectedShape === 'erase') {
        return { kind: 'erase', block: blk }
      }
      const normal = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0)
      normal.transformDirection(hit.object.matrixWorld)
      const nx = blk.x + Math.round(normal.x)
      const ny = blk.y + Math.round(normal.y)
      const nz = blk.z + Math.round(normal.z)
      if (
        nx >= GRID_MIN_X && nx <= GRID_MAX_X &&
        ny >= GRID_MIN_Y && ny <= GRID_MAX_Y &&
        nz >= GRID_MIN_Z && nz <= GRID_MAX_Z
      ) {
        return { kind: 'place', x: nx, y: ny, z: nz, hitBlock: blk }
      }
      return { kind: 'blocked', hitBlock: blk }
    }

    if (this.selectedShape === 'erase') return null

    const groundHits = this.raycaster.intersectObject(this.groundHitMesh, false)
    if (groundHits.length > 0) {
      const pt = groundHits[0].point
      const gx = Math.round(pt.x)
      const gz = Math.round(pt.z)
      if (gx >= GRID_MIN_X && gx <= GRID_MAX_X && gz >= GRID_MIN_Z && gz <= GRID_MAX_Z) {
        return { kind: 'place', x: gx, y: 0, z: gz }
      }
    }
    return null
  }

  _raycastVoxel(clientX, clientY) {
    if (!this.voxelHitMeshes.length) return null
    this._updateNdc(clientX, clientY)
    this.raycaster.setFromCamera(this.ndc, this.camera)
    const hits = this.raycaster.intersectObjects(this.voxelHitMeshes, false)
    if (hits.length === 0) return null

    for (const hit of hits) {
      if (hit.instanceId == null) continue
      const coords = hit.object.userData?.coords
      if (!coords || !coords[hit.instanceId]) continue
      const [gx, gy, gz] = coords[hit.instanceId]
      const normal = hit.face ? hit.face.normal : new THREE.Vector3(0, 1, 0)
      const nx = gx + Math.round(normal.x)
      const ny = gy + Math.round(normal.y)
      const nz = gz + Math.round(normal.z)
      return {
        gx,
        gy,
        gz,
        nx,
        ny,
        nz,
        type: hit.object.userData.voxelType,
        distance: hit.distance,
      }
    }
    return null
  }

  _updateHover(clientX, clientY) {
    if (this.mode === 'build') {
      this.voxelHighlight.visible = false
      this.voxelPlaceGhost.visible = false
      const res = this._raycastBuild(clientX, clientY)
      this.hoverInfo = res
      if (!res) {
        this.ghostGroup.visible = false
        this.eraseHighlight.visible = false
        return
      }
      if (res.kind === 'erase' && res.block) {
        this.ghostGroup.visible = false
        this.eraseHighlight.visible = true
        this.eraseHighlight.position.set(res.block.x, res.block.y + 0.5, res.block.z)
      } else if (res.kind === 'place') {
        this.eraseHighlight.visible = false
        this.ghostGroup.visible = true
        this.ghostGroup.position.set(res.x, res.y + 0.5, res.z)
      } else {
        this.ghostGroup.visible = false
        this.eraseHighlight.visible = false
      }
      return
    }

    // Play Mode hover highlight
    this.ghostGroup.visible = false
    this.eraseHighlight.visible = false
    if (this.playTool === 'drive') {
      this.voxelHighlight.visible = false
      this.voxelPlaceGhost.visible = false
      return
    }

    const hit = this._raycastVoxel(clientX, clientY)
    if (!hit) {
      this.voxelHighlight.visible = false
      this.voxelPlaceGhost.visible = false
      return
    }
    this.voxelHighlight.visible = true
    this.voxelHighlight.position.set(hit.gx * VOXEL_SIZE, hit.gy * VOXEL_SIZE, hit.gz * VOXEL_SIZE)

    if (this.playTool === 'place') {
      this.voxelPlaceGhost.visible = true
      this.voxelPlaceGhost.position.set(hit.nx * VOXEL_SIZE, hit.ny * VOXEL_SIZE, hit.nz * VOXEL_SIZE)
    } else {
      this.voxelPlaceGhost.visible = false
    }
  }

  _onContextMenu(e) {
    e.preventDefault()
  }

  _onPointerDown(e) {
    // CRITICAL: ignore clicks originating from HUD / toolbar overlays
    if (e.target !== this.canvas) return
    this.canvas.setPointerCapture?.(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (this.mode === 'build' && this.pointers.size === 2) {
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

    if (this.mode === 'build' && this.pointers.size === 2) {
      const pts = Array.from(this.pointers.values())
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      if (this.pinchDist > 0) {
        const delta = (this.pinchDist - dist) * 0.04
        this.orbitDist = Math.max(7, Math.min(34, this.orbitDist + delta))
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

      if (this.dragState.moved >= 6) {
        if (this.mode === 'build') {
          this.orbitYaw -= dx * 0.0085
          this.orbitPitch = Math.max(0.14, Math.min(1.42, this.orbitPitch + dy * 0.0075))
          this.ghostGroup.visible = false
          this.eraseHighlight.visible = false
        } else {
          // Orbit / free-look around vehicle in Play Mode without breaking blocks!
          this.playCamYawOffset -= dx * 0.007
          this.playCamPitchOffset = Math.max(-0.22, Math.min(0.55, this.playCamPitchOffset + dy * 0.005))
          this.voxelHighlight.visible = false
          this.voxelPlaceGhost.visible = false
        }
      }
      return
    }

    if (e.target === this.canvas) {
      this._updateHover(e.clientX, e.clientY)
    }
  }

  _onPointerUp(e) {
    this.pointers.delete(e.pointerId)
    if (this.pointers.size < 2) this.pinchDist = 0

    if (!this.dragState || this.dragState.pointerId !== e.pointerId) return
    const drag = this.dragState
    this.dragState = null

    if (e.target !== this.canvas) return

    if (this.mode === 'build') {
      if (drag.moved <= 8) {
        if (drag.button === 2) {
          this._updateNdc(e.clientX, e.clientY)
          this.raycaster.setFromCamera(this.ndc, this.camera)
          const hits = this.raycaster.intersectObjects(this.craftHitMeshes, false)
          if (hits.length > 0) {
            const blk = hits[0].object.userData.block
            this.spawnBurst(blk.x, blk.y + 0.5, blk.z, blk.color, 10, blk.texture)
            this.callbacks.onRemoveBlock?.(blk)
          }
          return
        }

        const res = this._raycastBuild(e.clientX, e.clientY)
        if (!res) return
        if (res.kind === 'erase' && res.block) {
          this.spawnBurst(res.block.x, res.block.y + 0.5, res.block.z, res.block.color, 10, res.block.texture)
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
          })
        }
      }
      return
    }

    // Play Mode crisp tap/click (< 6px drag) -> Break or Place world voxel!
    if (drag.moved < 6) {
      const wantBreak = drag.button === 2 || (drag.button === 0 && this.playTool === 'break')
      const wantPlace = drag.button === 0 && this.playTool === 'place'
      if (!wantBreak && !wantPlace) return

      const hit = this._raycastVoxel(e.clientX, e.clientY)
      if (!hit) return

      if (wantBreak) {
        const res = this.callbacks.onVoxelBreak?.(hit.gx, hit.gy, hit.gz)
        if (res && res.ok) {
          this.spawnVoxelDebris(hit.gx, hit.gy, hit.gz, res.type, 12)
          this.refreshVoxelTypes(res.dirtyTypes)
          this._updateHover(e.clientX, e.clientY)
        }
      } else if (wantPlace) {
        const res = this.callbacks.onVoxelPlace?.(hit.nx, hit.ny, hit.nz, this.placeVoxelType)
        if (res && res.ok) {
          this.spawnVoxelDebris(hit.nx, hit.ny, hit.nz, res.type, 6)
          this.refreshVoxelTypes(res.dirtyTypes)
          this._updateHover(e.clientX, e.clientY)
        }
      }
    }
  }

  _onWheel(e) {
    if (this.mode !== 'build') return
    if (e.target !== this.canvas) return
    e.preventDefault()
    this.orbitDist = Math.max(7, Math.min(34, this.orbitDist + e.deltaY * 0.012))
  }

  resetCamera() {
    this.orbitYaw = 0.68
    this.orbitPitch = 0.54
    this.orbitDist = 17.5
    this.playCamYawOffset = 0
    this.playCamPitchOffset = 0
  }

  // ==========================================================================
  // Main Render & Animation Loop
  // ==========================================================================
  _loop() {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this._loop)

    const dt = Math.min(0.05, this.clock.getDelta() || 0.016)
    const elapsed = this.clock.elapsedTime

    if (this.mode === 'play' && this.callbacks.onFrame) {
      this.callbacks.onFrame(dt)
    }

    // Animate block drop-in effect
    if (this.dropAnimTime < 1.2 && this.dropMeshes.length > 0) {
      this.dropAnimTime += dt
      for (const item of this.dropMeshes) {
        const t = Math.max(0, Math.min(1, (this.dropAnimTime - item.delay) / 0.28))
        const ease = 1 - Math.pow(1 - t, 3)
        item.group.position.y = item.targetY + (1 - ease) * 7.5
        item.group.scale.setScalar(0.15 + ease * 0.85)
      }
    }

    // Update particles & pixel shattering debris
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      if (p.life <= 0) {
        this.particleGroup.remove(p.mesh)
        this.particles.splice(i, 1)
        continue
      }
      p.vy -= p.gravity * dt
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.x += dt * 5
      p.mesh.rotation.y += dt * 4
      const s = Math.max(0.08, p.life / p.maxLife)
      p.mesh.scale.setScalar(s)
    }

    if (this.mode === 'build') {
      const cx = this.orbitTarget.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
      const cy = this.orbitTarget.y + Math.sin(this.orbitPitch) * this.orbitDist
      const cz = this.orbitTarget.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
      this.camera.position.set(cx, Math.max(1.2, cy), cz)
      this.camera.lookAt(this.orbitTarget)

      for (const prop of this.propellerHandles) {
        prop.rotation.z += dt * 5.5
      }
    } else if (this.simRef) {
      const sim = this.simRef

      // Spin collectible rings
      for (const ringMesh of this.ringMeshes.values()) {
        ringMesh.rotation.y += dt * 1.4
      }

      if (this.realm === 'building') {
        const plazaY = this.voxelWorld ? getSurfaceHeight(this.voxelWorld, 0, 0) : 0
        this.craftPivot.position.set(0, plazaY, 0)
        this.craftPivot.rotation.set(0, 0, 0)
        this.craftVisual.rotation.set(0, 0, 0)
        this.explorerMesh.position.set(sim.x, sim.y + 0.5, sim.z)
        this.explorerMesh.rotation.set(0, sim.yaw, sim.roll)
      } else {
        this.craftPivot.position.set(sim.x, sim.y, sim.z)
        this.craftPivot.rotation.order = 'YXZ'
        this.craftPivot.rotation.set(sim.pitch, sim.yaw, sim.roll)
        if (this.realm === 'space' && this.isTallRocket) {
          this.craftVisual.rotation.x = Math.PI * 0.38
        } else {
          this.craftVisual.rotation.x = 0
        }
      }

      for (const wh of this.wheelHandles) wh.rotation.x = sim.wheelSpin
      for (const pr of this.propellerHandles) pr.rotation.z = sim.propellerSpin
      const flameOn = sim.thrustIntensity > 0.08
      for (const fl of this.flameHandles) {
        fl.visible = flameOn
        if (flameOn) {
          const pulse = 0.75 + Math.sin(elapsed * 32) * 0.25
          const s = (0.65 + sim.thrustIntensity * 0.85) * pulse
          fl.scale.set(0.85, 0.85, s)
        }
      }

      // Realm-specific motion trails
      if (this.realm === 'sea' && Math.abs(sim.speed) > 2.5 && Math.random() < 0.65) {
        const bx = sim.x - Math.sin(sim.yaw) * 3.8 + (Math.random() - 0.5) * 1.4
        const bz = sim.z - Math.cos(sim.yaw) * 3.8 + (Math.random() - 0.5) * 1.4
        this._spawnTrailParticle(bx, sim.y + 0.2, bz, 14, (Math.random() - 0.5) * 1.5, 0.4, (Math.random() - 0.5) * 1.5, 0.55, 1.1)
      } else if (this.realm === 'air' && Math.random() < 0.55) {
        const side = Math.random() < 0.5 ? -3.4 : 3.4
        const rx = sim.x + Math.cos(sim.yaw) * side
        const rz = sim.z - Math.sin(sim.yaw) * side
        this._spawnTrailParticle(rx, sim.y + 1.4, rz, 14, 0, 0, 0, 0.4, 0.65)
      } else if (this.realm === 'space' && sim.thrustIntensity > 0.2 && Math.random() < 0.8) {
        const bx = sim.x - Math.sin(sim.yaw) * 4.0 + (Math.random() - 0.5) * 0.9
        const bz = sim.z - Math.cos(sim.yaw) * 4.0 + (Math.random() - 0.5) * 0.9
        const col = Math.random() < 0.5 ? 9 : 4
        this._spawnTrailParticle(bx, sim.y + 1.2, bz, col, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.42, 1.2)
      }

      // Smooth third-person chase camera with optional manual orbit offset
      const backDist = this.realm === 'space' ? 19 : this.realm === 'air' ? 18 : this.realm === 'building' ? 13 : 15
      const upDist = (this.realm === 'space' ? 6.8 : this.realm === 'air' ? 6.8 : 6.8) + this.playCamPitchOffset * 12
      const camYaw = sim.yaw + this.playCamYawOffset
      const desiredPos = new THREE.Vector3(
        sim.x - Math.sin(camYaw) * backDist,
        sim.y + Math.max(2.6, upDist),
        sim.z - Math.cos(camYaw) * backDist
      )
      const desiredLook = new THREE.Vector3(
        sim.x + Math.sin(camYaw) * 5.5,
        sim.y + 2.2,
        sim.z + Math.cos(camYaw) * 5.5
      )
      const lerpAmt = Math.min(1, dt * 6.5)
      this.camPos.lerp(desiredPos, lerpAmt)
      this.camLook.lerp(desiredLook, lerpAmt)
      this.camera.position.copy(this.camPos)
      this.camera.lookAt(this.camLook)
    }

    this.renderer.render(this.scene, this.camera)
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
    if (this.resizeObserver) {
      this.resizeObserver.disconnect()
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._handleResize)
    }

    // Dispose all InstancedMeshes, decor, rings, textures, materials & geometries
    this._clearVoxelMeshes()
    for (const bm of this.buildBackdropMeshes) {
      this.buildVoxelBackdrop.remove(bm)
      bm.dispose()
    }
    this.buildBackdropMeshes = []
    this._clearGroup(this.playDecorGroup, true)
    this._clearGroup(this.ringsGroup, true)
    this._clearGhostGroup()

    for (const g of this.studioDisposableGeos) g.dispose()
    for (const m of this.studioDisposableMats) m.dispose()
    this.voxelBoxGeo.dispose()
    this.particleGeo.dispose()
    this.debrisGeo.dispose()
    this.eraseHighlight.geometry.dispose()
    this.eraseHighlight.material.dispose()
    this.voxelHighlight.geometry.dispose()
    this.voxelHighlightMat.dispose()
    this.voxelPlaceGhostMat.dispose()
    this.voxelMats.dispose()
    this.matCache.dispose()
    this.renderer.dispose()
  }
}
