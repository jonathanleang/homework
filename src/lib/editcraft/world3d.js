/**
 * EditCraft 3D — Three.js Scene, Build Studio & 4 Live 3D Realm Renderer
 *
 * Manages:
 * - Build Mode (15x15 grass/stone pad, FRONT arrow, raycast hover ghost, orbit/zoom, click place/break)
 * - Land, Sea, Air, Space & Building Town live 3D worlds
 * - Dynamic vehicle meshes (spinning wheels, spinning propellers, thruster flames, EditChick pilot)
 * - 3D pixel debris, foam wake, wingtip ribbons & rocket exhaust particles
 * - Clean full dispose() on destroy
 */
import * as THREE from 'three'
import { COLORS, clampColorIndex } from '../editdash/palette.js'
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
import { sampleTerrainHeight, sampleWave } from './vehiclePhysics.js'

const BLOCK_EDGE_COLOR = 0x1e293b
const MAX_PARTICLES = 120

function createEditChickPilot(materialCache) {
  const group = new THREE.Group()
  const yellowMat = materialCache.getSolid(4)
  const orangeMat = materialCache.getSolid(9)
  const blackMat = materialCache.getSolid(5)
  const whiteMat = materialCache.getSolid(14)

  // Blocky cute chick body
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.56), yellowMat)
  body.position.set(0, 0.24, 0)
  group.add(body)

  // Little crest on top
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.24), orangeMat)
  crest.position.set(0, 0.58, 0.02)
  group.add(crest)

  // Cute orange beak facing +Z
  const beak = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), orangeMat)
  beak.position.set(0, 0.22, 0.34)
  group.add(beak)

  // Eyes + glossy aviator goggle rim
  const eyeGeo = new THREE.BoxGeometry(0.1, 0.11, 0.06)
  const eyeL = new THREE.Mesh(eyeGeo, blackMat)
  eyeL.position.set(-0.15, 0.32, 0.28)
  const eyeR = new THREE.Mesh(eyeGeo, blackMat)
  eyeR.position.set(0.15, 0.32, 0.28)
  group.add(eyeL, eyeR)

  const band = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.1), whiteMat)
  band.position.set(0, 0.42, 0.24)
  group.add(band)

  // Little side wings
  const wingGeo = new THREE.BoxGeometry(0.12, 0.26, 0.32)
  const wingL = new THREE.Mesh(wingGeo, yellowMat)
  wingL.position.set(-0.33, 0.18, 0)
  const wingR = new THREE.Mesh(wingGeo, yellowMat)
  wingR.position.set(0.33, 0.18, 0)
  group.add(wingL, wingR)

  return group
}

class MaterialCache {
  constructor() {
    this.solid = new Map()
    this.glass = new Map()
    this.edges = new Map()
    this.edgeMat = new THREE.LineBasicMaterial({
      color: BLOCK_EDGE_COLOR,
      transparent: true,
      opacity: 0.38,
    })
    this.rimMat = new THREE.MeshLambertMaterial({ color: 0xdbeafe, flatShading: true })
    this.tireMat = new THREE.MeshLambertMaterial({ color: 0x1e293b, flatShading: true })
    this.bladeMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc, flatShading: true })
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
  }

  getSolid(colorIdx) {
    const idx = clampColorIndex(colorIdx)
    if (!this.solid.has(idx)) {
      const hex = COLORS[idx] || '#42a5f5'
      this.solid.set(
        idx,
        new THREE.MeshLambertMaterial({
          color: new THREE.Color(hex),
          flatShading: true,
        })
      )
    }
    return this.solid.get(idx)
  }

  getGlass(colorIdx) {
    const idx = clampColorIndex(colorIdx)
    if (!this.glass.has(idx)) {
      const hex = COLORS[idx] || '#00bcd4'
      this.glass.set(
        idx,
        new THREE.MeshPhongMaterial({
          color: new THREE.Color(hex),
          transparent: true,
          opacity: 0.56,
          shininess: 110,
          specular: new THREE.Color(0xffffff),
          depthWrite: false,
        })
      )
    }
    return this.glass.get(idx)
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
    for (const m of this.solid.values()) m.dispose()
    for (const m of this.glass.values()) m.dispose()
    for (const g of this.edges.values()) g.dispose()
    this.edgeMat.dispose()
    this.rimMat.dispose()
    this.tireMat.dispose()
    this.bladeMat.dispose()
    this.flameOuterMat.dispose()
    this.flameInnerMat.dispose()
  }
}

/**
 * Constructs a rich 3D mesh group for a single block, returning animation handles if applicable.
 */
function buildBlockObject(block, matCache, includePilot = true) {
  const geo = buildShapeGeometry(THREE, block.shape)
  const group = new THREE.Group()
  group.position.set(block.x, block.y + 0.5, block.z)
  group.rotation.y = -(block.rot || 0) * (Math.PI / 2)

  let mainMat = block.shape === 'glass' ? matCache.getGlass(block.color) : matCache.getSolid(block.color)
  if (block.shape === 'wheel') {
    mainMat = matCache.tireMat
  }

  const mesh = new THREE.Mesh(geo, mainMat)
  mesh.userData = { isCraftBlock: true, blockKey: blockKey(block.x, block.y, block.z), block }
  group.add(mesh)

  // Subtle crisp outline edges so every primitive reads cleanly
  if (block.shape !== 'sphere') {
    const edges = new THREE.LineSegments(matCache.getEdgeGeometry(block.shape), matCache.edgeMat)
    edges.raycast = () => {}
    mesh.add(edges)
  }

  const anim = { wheel: null, propeller: null, flame: null }

  if (block.shape === 'wheel') {
    // Hubcap rim & spoke cross so wheel spin is unmistakable!
    const wheelSpinGroup = new THREE.Group()
    const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.6, 10)
    rimGeo.rotateZ(Math.PI / 2)
    const rim = new THREE.Mesh(rimGeo, matCache.rimMat)
    rim.raycast = () => {}
    wheelSpinGroup.add(rim)

    const spokeGeo = new THREE.BoxGeometry(0.64, 0.1, 0.44)
    const spokeA = new THREE.Mesh(spokeGeo, matCache.getSolid(block.color === 5 ? 4 : block.color))
    spokeA.raycast = () => {}
    const spokeB = new THREE.Mesh(spokeGeo, matCache.getSolid(block.color === 5 ? 4 : block.color))
    spokeB.rotation.x = Math.PI / 2
    spokeB.raycast = () => {}
    wheelSpinGroup.add(spokeA, spokeB)
    group.add(wheelSpinGroup)
    anim.wheel = wheelSpinGroup
  } else if (block.shape === 'propeller') {
    const spinGroup = new THREE.Group()
    spinGroup.position.set(0, 0, 0.24)
    const bladeGeo = new THREE.BoxGeometry(0.18, 1.38, 0.08)
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(bladeGeo, matCache.bladeMat)
      blade.rotation.z = (i * Math.PI) / 3
      blade.raycast = () => {}
      spinGroup.add(blade)
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), matCache.getSolid(4))
    cap.raycast = () => {}
    spinGroup.add(cap)
    group.add(spinGroup)
    anim.propeller = spinGroup
  } else if (block.shape === 'thruster') {
    // Glowing animated exhaust cone behind nozzle (-Z)
    const flameGroup = new THREE.Group()
    flameGroup.position.set(0, 0, -0.52)
    const outerGeo = new THREE.ConeGeometry(0.32, 1.15, 8)
    outerGeo.rotateX(-Math.PI / 2)
    outerGeo.translate(0, 0, -0.52)
    const outer = new THREE.Mesh(outerGeo, matCache.flameOuterMat)
    outer.raycast = () => {}

    const innerGeo = new THREE.ConeGeometry(0.18, 0.72, 8)
    innerGeo.rotateX(-Math.PI / 2)
    innerGeo.translate(0, 0, -0.32)
    const inner = new THREE.Mesh(innerGeo, matCache.flameInnerMat)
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

/**
 * Builds a static 3D structure group (used for stamped Island Town buildings).
 */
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

export class EditCraftWorld3D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas
    this.callbacks = callbacks
    this.disposed = false
    this.mode = 'build' // 'build' | 'play'
    this.realm = 'land' // 'building' | 'land' | 'sea' | 'air' | 'space'

    // Tool state for build mode
    this.selectedShape = 'box'
    this.selectedColor = 1
    this.selectedRot = 0
    this.blocks = []
    this.townBuildings = []

    // Orbit camera state (Build Mode)
    this.orbitYaw = 0.66
    this.orbitPitch = 0.41
    this.orbitDist = 16.2
    this.orbitTarget = new THREE.Vector3(0, 2.0, 0)

    // Smooth play camera state
    this.camPos = new THREE.Vector3(0, 8, -16)
    this.camLook = new THREE.Vector3(0, 2, 0)

    // Pointer / Touch tracking
    this.pointers = new Map()
    this.dragState = null
    this.pinchDist = 0
    this.hoverInfo = null
    this.raycaster = new THREE.Raycaster()
    this.ndc = new THREE.Vector2()

    // Drop-in animation state for presets / AI builds
    this.dropAnimTime = 99
    this.dropMeshes = []

    // Dynamic vehicle anim handles
    this.wheelHandles = []
    this.propellerHandles = []
    this.flameHandles = []
    this.isTallRocket = false

    // Particles
    this.particles = []
    this.particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32)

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
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.85)
    this.scene.add(this.hemiLight)

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.15)
    this.sunLight.position.set(36, 62, 44)
    this.scene.add(this.sunLight)

    this.fillLight = new THREE.DirectionalLight(0x93c5fd, 0.38)
    this.fillLight.position.set(-34, 24, -36)
    this.scene.add(this.fillLight)

    // Scene containers
    this.buildEnvGroup = new THREE.Group()
    this.playEnvGroup = new THREE.Group()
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

    // Animated environment references
    this.oceanGeo = null
    this.oceanBaseY = null
    this.cloudGroup = null
    this.asteroidGroup = null
    this.ringMeshes = new Map()

    this._buildStudioEnvironment()
    this._rebuildGhostMesh()

    // Resize handling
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
    } else {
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
  // Build Studio Environment (15x15 Grass/Stone Pad + FRONT -> Arrow)
  // ==========================================================================
  _buildStudioEnvironment() {
    // Invisible flat plane for ground cell raycasting (y = 0)
    const hitGeo = new THREE.PlaneGeometry(15, 15)
    hitGeo.rotateX(-Math.PI / 2)
    this.groundHitMesh = new THREE.Mesh(
      hitGeo,
      new THREE.MeshBasicMaterial({ visible: false })
    )
    this.groundHitMesh.position.set(0, 0.001, 0)
    this.buildEnvGroup.add(this.groundHitMesh)

    // Chunky 15x15 checkerboard grass/meadow build pad
    const grassLight = new THREE.MeshLambertMaterial({ color: 0x4ade80, flatShading: true })
    const grassDark = new THREE.MeshLambertMaterial({ color: 0x22c55e, flatShading: true })
    const padBorderMat = new THREE.MeshLambertMaterial({ color: 0x854d0e, flatShading: true })
    const tileGeo = new THREE.BoxGeometry(0.99, 0.4, 0.99)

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

    // Thick wooden frame around the 15x15 build pad
    const frameGeo = new THREE.BoxGeometry(16.2, 0.62, 16.2)
    const frame = new THREE.Mesh(frameGeo, padBorderMat)
    frame.position.set(0, -0.52, 0)
    frame.raycast = () => {}
    this.buildEnvGroup.add(frame)

    // Crisp grid lines on top of pad
    const grid = new THREE.GridHelper(15, 15, 0x0f172a, 0x15803d)
    grid.position.set(0, 0.012, 0)
    grid.material.opacity = 0.35
    grid.material.transparent = true
    grid.raycast = () => {}
    this.buildEnvGroup.add(grid)

    // Bright glowing FRONT -> arrow along +Z
    const arrowGroup = new THREE.Group()
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 1.8), arrowMat)
    shaft.position.set(0, 0.08, 8.8)
    const headGeo = new THREE.ConeGeometry(0.85, 1.3, 4)
    headGeo.rotateX(Math.PI / 2)
    headGeo.rotateZ(Math.PI / 4)
    const head = new THREE.Mesh(headGeo, arrowMat)
    head.position.set(0, 0.08, 10.2)
    arrowGroup.add(shaft, head)
    arrowGroup.traverse((c) => { c.raycast = () => {} })
    this.buildEnvGroup.add(arrowGroup)

    // Scenic meadow floor & floating voxel clouds in the distance
    const meadow = new THREE.Mesh(
      new THREE.CylinderGeometry(58, 62, 2, 24),
      new THREE.MeshLambertMaterial({ color: 0x86efac, flatShading: true })
    )
    meadow.position.set(0, -2.0, 0)
    meadow.raycast = () => {}
    this.buildEnvGroup.add(meadow)

    const studioClouds = this._createVoxelClouds(12, 12, 26, 36, 72)
    this.buildEnvGroup.add(studioClouds)
  }

  _createVoxelClouds(count, minY, maxY, minR, maxR) {
    const group = new THREE.Group()
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })
    const boxGeo = new THREE.BoxGeometry(4.5, 2.2, 3.8)
    for (let i = 0; i < count; i++) {
      const cloud = new THREE.Group()
      const a = (i / count) * Math.PI * 2 + 0.3
      const r = minR + ((i * 19) % 100) / 100 * (maxR - minR)
      const y = minY + ((i * 37) % 100) / 100 * (maxY - minY)
      cloud.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
      const p1 = new THREE.Mesh(boxGeo, mat)
      const p2 = new THREE.Mesh(boxGeo, mat)
      p2.position.set(3.2, -0.4, 0.5)
      p2.scale.set(0.8, 0.75, 0.85)
      const p3 = new THREE.Mesh(boxGeo, mat)
      p3.position.set(-3.1, -0.3, -0.4)
      p3.scale.set(0.75, 0.7, 0.8)
      cloud.add(p1, p2, p3)
      cloud.traverse((c) => { c.raycast = () => {} })
      group.add(cloud)
    }
    return group
  }

  _createVoxelTree(x, y, z, isPalm = false) {
    const tree = new THREE.Group()
    tree.position.set(x, y, z)
    const trunkMat = this.matCache.getSolid(12)
    if (isPalm) {
      const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.9, 5.2, 0.9), trunkMat)
      trunk.position.y = 2.6
      trunk.rotation.z = 0.14
      tree.add(trunk)
      const leafMat = this.matCache.getSolid(13)
      for (let i = 0; i < 4; i++) {
        const frond = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 1.0), leafMat)
        frond.position.set(0.35, 5.1, 0)
        frond.rotation.y = (i * Math.PI) / 2
        frond.rotation.z = -0.25
        tree.add(frond)
      }
    } else {
      const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, 1.1), trunkMat)
      trunk.position.y = 1.6
      const crown1 = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.6, 3.6), this.matCache.getSolid(3))
      crown1.position.y = 4.2
      const crown2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.2), this.matCache.getSolid(13))
      crown2.position.y = 6.0
      tree.add(trunk, crown1, crown2)
    }
    tree.traverse((c) => { c.raycast = () => {} })
    return tree
  }

  // ==========================================================================
  // Live 3D Play Realm Builders
  // ==========================================================================
  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0]
      group.remove(child)
    }
  }

  _buildPlayEnvironment(realm) {
    this._clearGroup(this.playEnvGroup)
    this.oceanGeo = null
    this.oceanBaseY = null
    this.cloudGroup = null
    this.asteroidGroup = null

    if (realm === 'land' || realm === 'building') {
      this.scene.background = new THREE.Color(0x7dd3fc)
      this.scene.fog = new THREE.Fog(0xbae6fd, 85, 230)
      this.hemiLight.color.setHex(0xe0f2fe)
      this.hemiLight.groundColor.setHex(0x3f6212)
      this.hemiLight.intensity = 0.9
      this.sunLight.intensity = 1.2

      // Rolling blocky terrain with vertex colors (grass, grey circular race road, ramps, beach)
      const size = 250
      const segs = 72
      const terrainGeo = new THREE.PlaneGeometry(size, size, segs, segs)
      terrainGeo.rotateX(-Math.PI / 2)
      const pos = terrainGeo.attributes.position
      const colors = new Float32Array(pos.count * 3)
      const cGrass1 = new THREE.Color(0x4ade80)
      const cGrass2 = new THREE.Color(0x22c55e)
      const cRoad = new THREE.Color(0x475569)
      const cStripe = new THREE.Color(0xfef08a)
      const cPlaza = new THREE.Color(0xcbd5e1)
      const cRamp = new THREE.Color(0xf97316)

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i)
        const vz = pos.getZ(i)
        const h = sampleTerrainHeight(vx, vz, 'land')
        pos.setY(i, h)

        const dist = Math.hypot(vx, vz)
        let col = ((Math.floor(vx / 6) + Math.floor(vz / 6)) & 1) === 0 ? cGrass1 : cGrass2
        if (dist < 14) {
          col = cPlaza
        } else if (Math.abs(dist - 50) < 5.2) {
          col = Math.abs(dist - 50) < 0.85 ? cStripe : cRoad
        }
        // Highlight jump ramps in bright orange
        if (
          (Math.abs(vx) < 5.5 && Math.abs(Math.abs(vz) - 50) < 5.5) ||
          (Math.abs(vz) < 5.5 && Math.abs(Math.abs(vx) - 50) < 5.5)
        ) {
          col = cRamp
        }
        colors[i * 3] = col.r
        colors[i * 3 + 1] = col.g
        colors[i * 3 + 2] = col.b
      }
      terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      terrainGeo.computeVertexNormals()
      const terrainMat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
      })
      const terrain = new THREE.Mesh(terrainGeo, terrainMat)
      this.playEnvGroup.add(terrain)

      // Sparkling shoreline ocean surrounding the island
      const seaRing = new THREE.Mesh(
        new THREE.PlaneGeometry(520, 520),
        new THREE.MeshLambertMaterial({ color: 0x0ea5e9, flatShading: true })
      )
      seaRing.rotation.x = -Math.PI / 2
      seaRing.position.y = -0.35
      this.playEnvGroup.add(seaRing)

      // Lake cove on the East side
      const lake = new THREE.Mesh(
        new THREE.CylinderGeometry(20, 20, 0.4, 16),
        new THREE.MeshLambertMaterial({ color: 0x38bdf8, flatShading: true })
      )
      lake.position.set(78, 0.25, 34)
      this.playEnvGroup.add(lake)

      // Blocky voxel trees scattered nicely away from the plaza & race road
      const treeSpots = [
        [-24, -26], [-32, 32], [28, 30], [34, -30],
        [-70, -20], [-68, 28], [70, -28], [18, 72],
        [-22, 74], [24, -74], [-28, -72], [68, -62],
        [-64, -58], [-74, 56], [64, 68],
      ]
      for (const [tx, tz] of treeSpots) {
        const ty = sampleTerrainHeight(tx, tz, 'land')
        this.playEnvGroup.add(this._createVoxelTree(tx, ty, tz, false))
      }

      this.cloudGroup = this._createVoxelClouds(14, 34, 58, 35, 115)
      this.playEnvGroup.add(this.cloudGroup)
    } else if (realm === 'sea') {
      this.scene.background = new THREE.Color(0x38bdf8)
      this.scene.fog = new THREE.Fog(0x7dd3fc, 85, 240)
      this.hemiLight.color.setHex(0xe0f2fe)
      this.hemiLight.groundColor.setHex(0x0369a1)
      this.hemiLight.intensity = 0.95
      this.sunLight.intensity = 1.25

      // Animated rippling ocean grid
      const oceanGeo = new THREE.PlaneGeometry(340, 340, 48, 48)
      oceanGeo.rotateX(-Math.PI / 2)
      this.oceanGeo = oceanGeo
      const oceanMat = new THREE.MeshLambertMaterial({
        color: 0x0284c7,
        flatShading: true,
      })
      const ocean = new THREE.Mesh(oceanGeo, oceanMat)
      this.playEnvGroup.add(ocean)

      // Tropical voxel islands with sandy beaches & palm trees
      const islands = [
        { x: -25, z: 42, r: 14, h: 4.5, lighthouse: true },
        { x: 42, z: 48, r: 16, h: 5.2, lighthouse: false },
        { x: 48, z: -34, r: 17, h: 5.5, lighthouse: false },
        { x: -56, z: -42, r: 14, h: 4.0, lighthouse: false },
      ]
      for (const isl of islands) {
        const g = new THREE.Group()
        g.position.set(isl.x, 0, isl.z)
        const sand = new THREE.Mesh(
          new THREE.CylinderGeometry(isl.r * 0.85, isl.r, 2.4, 8),
          this.matCache.getSolid(4)
        )
        sand.position.y = 0.6
        const grass = new THREE.Mesh(
          new THREE.CylinderGeometry(isl.r * 0.55, isl.r * 0.72, isl.h, 8),
          this.matCache.getSolid(3)
        )
        grass.position.y = isl.h * 0.5 + 1.2
        g.add(sand, grass)
        g.add(this._createVoxelTree(isl.r * 0.25, isl.h + 1.0, 2, true))
        g.add(this._createVoxelTree(-isl.r * 0.25, isl.h + 1.0, -3, true))

        if (isl.lighthouse) {
          // Iconic tall red & white striped lighthouse
          for (let s = 0; s < 6; s++) {
            const stripe = new THREE.Mesh(
              new THREE.CylinderGeometry(2.0 - s * 0.14, 2.15 - s * 0.14, 2.2, 8),
              this.matCache.getSolid(s % 2 === 0 ? 14 : 1)
            )
            stripe.position.y = isl.h + 2.2 + s * 2.2
            g.add(stripe)
          }
          const lamp = new THREE.Mesh(
            new THREE.CylinderGeometry(1.4, 1.4, 1.8, 8),
            new THREE.MeshBasicMaterial({ color: 0xfef08a })
          )
          lamp.position.y = isl.h + 15.6
          const roof = new THREE.Mesh(
            new THREE.ConeGeometry(1.85, 2.4, 8),
            this.matCache.getSolid(1)
          )
          roof.position.y = isl.h + 17.6
          g.add(lamp, roof)
        }
        this.playEnvGroup.add(g)
      }

      this.cloudGroup = this._createVoxelClouds(14, 28, 48, 45, 130)
      this.playEnvGroup.add(this.cloudGroup)
    } else if (realm === 'air') {
      this.scene.background = new THREE.Color(0x60a5fa)
      this.scene.fog = new THREE.Fog(0xbae6fd, 100, 290)
      this.hemiLight.color.setHex(0xf0f9ff)
      this.hemiLight.groundColor.setHex(0x22c55e)
      this.hemiLight.intensity = 1.0
      this.sunLight.intensity = 1.25

      // Sparkling ocean & emerald islands below
      const sea = new THREE.Mesh(
        new THREE.PlaneGeometry(540, 540),
        new THREE.MeshLambertMaterial({ color: 0x0ea5e9, flatShading: true })
      )
      sea.rotation.x = -Math.PI / 2
      sea.position.y = -1
      this.playEnvGroup.add(sea)

      const islands = [
        [0, 0, 34, 4.5], [-68, 45, 28, 6], [72, -38, 30, 7],
        [45, 76, 24, 5], [-52, -74, 26, 6],
      ]
      for (const [ix, iz, ir, ih] of islands) {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(ir * 0.82, ir, ih, 8),
          this.matCache.getSolid(3)
        )
        base.position.set(ix, ih * 0.5 - 1, iz)
        this.playEnvGroup.add(base)
        this.playEnvGroup.add(this._createVoxelTree(ix + 5, ih - 1, iz + 4, false))
        this.playEnvGroup.add(this._createVoxelTree(ix - 6, ih - 1, iz - 5, false))
      }

      // Lush 3D blocky cloud layers well clear of starter spawn lane
      this.cloudGroup = this._createVoxelClouds(22, 26, 64, 46, 140)
      this.playEnvGroup.add(this.cloudGroup)
    } else if (realm === 'space') {
      this.scene.background = new THREE.Color(0x070b1e)
      this.scene.fog = new THREE.Fog(0x070b1e, 140, 380)
      this.hemiLight.color.setHex(0xc4b5fd)
      this.hemiLight.groundColor.setHex(0x1e1b4b)
      this.hemiLight.intensity = 0.78
      this.sunLight.intensity = 1.35

      // Twinkling 3D starfield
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
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)
        const r = 140 + Math.random() * 190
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
      this.playEnvGroup.add(stars)

      // Giant ringed pastel Saturn planet prominently visible in the cosmic vista
      const saturn = new THREE.Group()
      saturn.position.set(52, 34, 118)
      const planet = new THREE.Mesh(
        new THREE.IcosahedronGeometry(22, 2),
        new THREE.MeshLambertMaterial({ color: 0xfde68a, flatShading: true })
      )
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(35, 3.6, 6, 28),
        new THREE.MeshLambertMaterial({ color: 0xf472b6, flatShading: true })
      )
      ring.rotation.x = Math.PI * 0.42
      ring.rotation.y = 0.25
      saturn.add(planet, ring)
      this.playEnvGroup.add(saturn)

      // Cratered pastel moon
      const moon = new THREE.Mesh(
        new THREE.IcosahedronGeometry(18, 1),
        new THREE.MeshLambertMaterial({ color: 0x94a3b8, flatShading: true })
      )
      moon.position.set(-96, 42, -84)
      this.playEnvGroup.add(moon)

      // Drifting blocky voxel asteroids
      this.asteroidGroup = new THREE.Group()
      const astMat = new THREE.MeshLambertMaterial({ color: 0x64748b, flatShading: true })
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2
        const r = 42 + ((i * 29) % 88)
        const y = -8 + ((i * 17) % 64)
        const size = 2.2 + (i % 4) * 1.1
        const ast = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), astMat)
        ast.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
        ast.userData = { rotSpd: 0.25 + (i % 5) * 0.12 }
        this.asteroidGroup.add(ast)
      }
      this.playEnvGroup.add(this.asteroidGroup)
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
      const gy = sampleTerrainHeight(tb.x, tb.z, 'land')
      g.position.set(tb.x, gy, tb.z)
      g.rotation.y = tb.rotY || 0
      this.townGroup.add(g)
    }
  }

  _rebuildRings(rings) {
    this._clearGroup(this.ringsGroup)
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
      g.add(torus, disc)
      this.ringsGroup.add(g)
      this.ringMeshes.set(r.id, g)
    }
  }

  // ==========================================================================
  // Public API called by EditCraftGame.svelte
  // ==========================================================================
  setMode(mode, realm, sim = null) {
    this.mode = mode
    this.realm = realm || 'land'
    this.simRef = sim

    const isBuild = mode === 'build'
    this.buildEnvGroup.visible = isBuild
    this.playEnvGroup.visible = !isBuild
    this.ghostGroup.visible = false
    this.eraseHighlight.visible = false
    this.explorerMesh.visible = !isBuild && this.realm === 'building'

    if (isBuild) {
      this.scene.background = new THREE.Color(0x7dd3fc)
      this.scene.fog = new THREE.Fog(0xbae6fd, 85, 230)
      this.hemiLight.color.setHex(0xe0f2fe)
      this.hemiLight.groundColor.setHex(0x3f6212)
      this.hemiLight.intensity = 0.85
      this.sunLight.intensity = 1.15
      this.craftPivot.position.set(0, 0, 0)
      this.craftPivot.rotation.set(0, 0, 0)
      this.craftVisual.rotation.set(0, 0, 0)
      this.townGroup.visible = false
      this._clearGroup(this.ringsGroup)
      // Reset build flames off
      for (const fl of this.flameHandles) fl.visible = false
    } else {
      this._buildPlayEnvironment(this.realm)
      if (sim) {
        this._rebuildRings(sim.rings)
        // Snap camera immediately behind vehicle so first frame is cleanly framed!
        const backDist = this.realm === 'space' ? 19 : this.realm === 'air' ? 18 : 15
        const upDist = this.realm === 'space' ? 7 : this.realm === 'air' ? 7 : 6.5
        this.camPos.set(
          sim.x - Math.sin(sim.yaw) * backDist,
          sim.y + upDist,
          sim.z - Math.cos(sim.yaw) * backDist
        )
        this.camLook.set(sim.x, sim.y + 2.2, sim.z + 4)
      }
    }
  }

  setTownBuildings(townBuildings) {
    this.townBuildings = Array.isArray(townBuildings) ? townBuildings : []
    this._rebuildTownBuildings()
  }

  setTool(shape, color, rot) {
    const changed =
      this.selectedShape !== shape ||
      this.selectedColor !== color ||
      this.selectedRot !== rot
    this.selectedShape = shape
    this.selectedColor = color
    this.selectedRot = rot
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

  spawnBurst(x, y, z, colorIdx = 4, count = 10) {
    const mat = this.matCache.getSolid(colorIdx)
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

    // Center craft horizontally around its visual center in play mode, keep exact grid coords in build mode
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

    if (animateDrop) {
      this.dropAnimTime = 0
    } else {
      this.dropAnimTime = 99
    }

    // Center orbit target smoothly to craft height
    const centerY = info.count > 0 ? Math.max(1.6, (info.minY + info.maxY) * 0.45 + 0.8) : 1.6
    this.orbitTarget.set(0, centerY, 0)
  }

  _rebuildGhostMesh() {
    this._clearGroup(this.ghostGroup)
    if (this.selectedShape === 'erase') return

    const geo = buildShapeGeometry(THREE, this.selectedShape)
    const hex = COLORS[clampColorIndex(this.selectedColor)] || '#42a5f5'
    const ghostMat = new THREE.MeshLambertMaterial({
      color: new THREE.Color(hex),
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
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
  // Build Mode Raycasting & Orbit/Zoom Controls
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
      // Compute world normal of clicked face to snap adjacent voxel cleanly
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

  _updateHover(clientX, clientY) {
    if (this.mode !== 'build') {
      this.ghostGroup.visible = false
      this.eraseHighlight.visible = false
      return
    }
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
  }

  _onContextMenu(e) {
    e.preventDefault()
  }

  _onPointerDown(e) {
    if (this.mode !== 'build') return
    this.canvas.setPointerCapture?.(e.pointerId)
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

    if (this.pointers.size === 2) {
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
    if (this.mode !== 'build') return
    if (this.pointers.has(e.pointerId)) {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }

    if (this.pointers.size === 2) {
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

      if (this.dragState.moved > 6) {
        this.orbitYaw -= dx * 0.0085
        this.orbitPitch = Math.max(0.14, Math.min(1.42, this.orbitPitch + dy * 0.0075))
        this.ghostGroup.visible = false
        this.eraseHighlight.visible = false
      }
      return
    }

    this._updateHover(e.clientX, e.clientY)
  }

  _onPointerUp(e) {
    this.pointers.delete(e.pointerId)
    if (this.pointers.size < 2) this.pinchDist = 0

    if (!this.dragState || this.dragState.pointerId !== e.pointerId) return
    const drag = this.dragState
    this.dragState = null

    if (this.mode !== 'build') return

    // Short click/tap without dragging -> place or erase block!
    if (drag.moved <= 8) {
      // Right-click always removes block
      if (drag.button === 2) {
        this._updateNdc(e.clientX, e.clientY)
        this.raycaster.setFromCamera(this.ndc, this.camera)
        const hits = this.raycaster.intersectObjects(this.craftHitMeshes, false)
        if (hits.length > 0) {
          const blk = hits[0].object.userData.block
          this.spawnBurst(blk.x, blk.y + 0.5, blk.z, blk.color, 10)
          this.callbacks.onRemoveBlock?.(blk)
        }
        return
      }

      const res = this._raycastBuild(e.clientX, e.clientY)
      if (!res) return
      if (res.kind === 'erase' && res.block) {
        this.spawnBurst(res.block.x, res.block.y + 0.5, res.block.z, res.block.color, 10)
        this.callbacks.onRemoveBlock?.(res.block)
      } else if (res.kind === 'place') {
        this.callbacks.onPlaceBlock?.({
          x: res.x,
          y: res.y,
          z: res.z,
          shape: this.selectedShape,
          color: this.selectedColor,
          rot: this.selectedRot,
        })
      }
    }
  }

  _onWheel(e) {
    if (this.mode !== 'build') return
    e.preventDefault()
    this.orbitDist = Math.max(7, Math.min(34, this.orbitDist + e.deltaY * 0.012))
  }

  resetCamera() {
    this.orbitYaw = 0.68
    this.orbitPitch = 0.54
    this.orbitDist = 17.5
  }

  // ==========================================================================
  // Main Render & Animation Loop
  // ==========================================================================
  _loop() {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this._loop)

    const dt = Math.min(0.05, this.clock.getDelta() || 0.016)
    const elapsed = this.clock.elapsedTime

    // Let parent step fixed physics if in Play mode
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

    // Update particles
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
      p.mesh.rotation.x += dt * 4
      p.mesh.rotation.y += dt * 3
      const s = Math.max(0.05, p.life / p.maxLife)
      p.mesh.scale.setScalar(s)
    }

    if (this.mode === 'build') {
      // Orbit camera around build pad
      const cx = this.orbitTarget.x + Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
      const cy = this.orbitTarget.y + Math.sin(this.orbitPitch) * this.orbitDist
      const cz = this.orbitTarget.z + Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist
      this.camera.position.set(cx, Math.max(1.2, cy), cz)
      this.camera.lookAt(this.orbitTarget)

      // Gentle idle spin on propellers in build preview so kids see them live!
      for (const prop of this.propellerHandles) {
        prop.rotation.z += dt * 5.5
      }
    } else if (this.simRef) {
      const sim = this.simRef

      // Animate world scenery
      if (this.oceanGeo) {
        const pos = this.oceanGeo.attributes.position
        for (let i = 0; i < pos.count; i++) {
          const ox = pos.getX(i)
          const oz = pos.getZ(i)
          const w = sampleWave(ox, oz, sim.time)
          pos.setY(i, w.h)
        }
        pos.needsUpdate = true
      }
      if (this.cloudGroup) {
        this.cloudGroup.rotation.y += dt * 0.012
      }
      if (this.asteroidGroup) {
        for (const ast of this.asteroidGroup.children) {
          ast.rotation.x += dt * (ast.userData.rotSpd || 0.3)
          ast.rotation.y += dt * (ast.userData.rotSpd || 0.25)
        }
      }
      // Spin collectible rings
      for (const ringMesh of this.ringMeshes.values()) {
        ringMesh.rotation.y += dt * 1.4
      }

      if (this.realm === 'building') {
        // Creation stands proudly at center plaza; EditChick Explorer walks around it!
        this.craftPivot.position.set(0, 0, 0)
        this.craftPivot.rotation.set(0, 0, 0)
        this.craftVisual.rotation.set(0, 0, 0)
        this.explorerMesh.position.set(sim.x, sim.y + 0.5, sim.z)
        this.explorerMesh.rotation.set(0, sim.yaw, sim.roll)
      } else {
        this.craftPivot.position.set(sim.x, sim.y, sim.z)
        this.craftPivot.rotation.order = 'YXZ'
        this.craftPivot.rotation.set(sim.pitch, sim.yaw, sim.roll)
        // Tilt tall vertical rockets forward into their flight vector in Space!
        if (this.realm === 'space' && this.isTallRocket) {
          this.craftVisual.rotation.x = Math.PI * 0.38
        } else {
          this.craftVisual.rotation.x = 0
        }
      }

      // Dynamic craft parts (wheels, propellers, thruster flames)
      for (const wh of this.wheelHandles) {
        wh.rotation.x = sim.wheelSpin
      }
      for (const pr of this.propellerHandles) {
        pr.rotation.z = sim.propellerSpin
      }
      const flameOn = sim.thrustIntensity > 0.08
      for (const fl of this.flameHandles) {
        fl.visible = flameOn
        if (flameOn) {
          const pulse = 0.75 + Math.sin(elapsed * 32) * 0.25
          const s = (0.65 + sim.thrustIntensity * 0.85) * pulse
          fl.scale.set(0.85, 0.85, s)
        }
      }

      // Fun realm-specific motion particles (wake foam, wingtip trails, rocket fire)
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

      // Smooth third-person chase camera
      const backDist = this.realm === 'space' ? 19 : this.realm === 'air' ? 18 : this.realm === 'building' ? 13 : 15
      const upDist = this.realm === 'space' ? 6.8 : this.realm === 'air' ? 6.8 : 6.4
      const desiredPos = new THREE.Vector3(
        sim.x - Math.sin(sim.yaw) * backDist,
        sim.y + upDist,
        sim.z - Math.cos(sim.yaw) * backDist
      )
      const desiredLook = new THREE.Vector3(
        sim.x + Math.sin(sim.yaw) * 5.5,
        sim.y + 2.2,
        sim.z + Math.cos(sim.yaw) * 5.5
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
    } else {
      window.removeEventListener('resize', this._handleResize)
    }
    this.particleGeo.dispose()
    this.eraseHighlight.geometry.dispose()
    this.eraseHighlight.material.dispose()
    this.matCache.dispose()
    this.renderer.dispose()
  }
}
