/**
 * EditCraft 3D — Procedural 16x16 Minecraft-Style Pixel-Art Voxel Textures
 *
 * Generates crisp NearestFilter THREE.CanvasTexture materials for every voxel type,
 * including multi-material cubes (grass, wood, road) and textured debris materials.
 */
import * as THREE from 'three'

function pxHash(x, y, seed = 1) {
  let n = Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263) + Math.imul(seed, 1442695041)
  n = (n ^ (n >>> 13)) >>> 0
  n = Math.imul(n, 1274126177) >>> 0
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function makePixelCanvas(painter) {
  const canvas = document.createElement('canvas')
  canvas.width = 16
  canvas.height = 16
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  painter(ctx)
  const tex = new THREE.CanvasTexture(canvas)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function paintNoiseGrid(ctx, palette, seed) {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const idx = Math.floor(pxHash(x, y, seed) * palette.length)
      ctx.fillStyle = palette[idx]
      ctx.fillRect(x, y, 1, 1)
    }
  }
}

export function createVoxelMaterialSet() {
  const textures = []
  const materials = []
  const byType = {}
  const debrisByType = {}

  const trackTex = (tex) => {
    textures.push(tex)
    return tex
  }
  const trackMat = (mat) => {
    materials.push(mat)
    return mat
  }

  // 1. Dirt
  const dirtTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#7c4a24', '#8b542b', '#6d3f1d', '#965d32', '#5f3518'], 11)
      // Tiny pebbles
      ctx.fillStyle = '#a89f91'
      ctx.fillRect(3, 4, 2, 1)
      ctx.fillRect(11, 10, 2, 1)
      ctx.fillRect(6, 13, 1, 1)
    })
  )
  const dirtMat = trackMat(new THREE.MeshLambertMaterial({ map: dirtTex }))

  // 2. Grass (top + green-fringed dirt sides + dirt bottom)
  const grassTopTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#4ade80', '#22c55e', '#34d399', '#16a34a', '#5eead4'].slice(0, 4), 21)
      // Subtle bright grass tufts
      ctx.fillStyle = '#86efac'
      ctx.fillRect(2, 3, 2, 1)
      ctx.fillRect(10, 6, 2, 1)
      ctx.fillRect(5, 11, 2, 1)
      ctx.fillRect(12, 13, 2, 1)
      ctx.fillStyle = '#15803d'
      ctx.fillRect(7, 2, 1, 2)
      ctx.fillRect(13, 9, 1, 2)
    })
  )
  const grassSideTex = trackTex(
    makePixelCanvas((ctx) => {
      // Dirt base
      paintNoiseGrid(ctx, ['#7c4a24', '#8b542b', '#6d3f1d', '#965d32'], 22)
      // Jagged Minecraft green grass overhang along top 3-5 pixels
      const fringe = [4, 5, 4, 3, 4, 5, 4, 4, 3, 5, 4, 3, 4, 5, 4, 3]
      for (let x = 0; x < 16; x++) {
        const h = fringe[x]
        for (let y = 0; y < h; y++) {
          const isEdge = y === h - 1
          ctx.fillStyle = isEdge
            ? '#15803d'
            : pxHash(x, y, 29) > 0.5
              ? '#4ade80'
              : '#22c55e'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })
  )
  const grassTopMat = trackMat(new THREE.MeshLambertMaterial({ map: grassTopTex }))
  const grassSideMat = trackMat(new THREE.MeshLambertMaterial({ map: grassSideTex }))
  // BoxGeometry face order: [+x, -x, +y, -y, +z, -z]
  byType.grass = [grassSideMat, grassSideMat, grassTopMat, dirtMat, grassSideMat, grassSideMat]
  debrisByType.grass = grassSideMat

  byType.dirt = dirtMat
  debrisByType.dirt = dirtMat

  // 3. Stone
  const stoneTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#94a3b8', '#7e8ca0', '#64748b', '#a4b2c4', '#748296'], 31)
      // Horizontal mineral strata cracks
      ctx.fillStyle = '#475569'
      ctx.fillRect(1, 4, 5, 1)
      ctx.fillRect(9, 7, 6, 1)
      ctx.fillRect(2, 12, 7, 1)
      ctx.fillStyle = '#cbd5e1'
      ctx.fillRect(2, 3, 4, 1)
      ctx.fillRect(10, 6, 4, 1)
    })
  )
  const stoneMat = trackMat(new THREE.MeshLambertMaterial({ map: stoneTex }))
  byType.stone = stoneMat
  debrisByType.stone = stoneMat

  // 4. Road (asphalt with crisp yellow dashes on top + curbstone sides)
  const roadTopTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#334155', '#3b485c', '#293548', '#414f64'], 41)
      // Subtle pale road edge lines
      ctx.fillStyle = '#cbd5e1'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      // Bright yellow center dashed stripe
      ctx.fillStyle = '#facc15'
      ctx.fillRect(2, 7, 5, 2)
      ctx.fillRect(10, 7, 4, 2)
    })
  )
  const roadSideTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#475569', '#64748b', '#334155'], 42)
      ctx.fillStyle = '#94a3b8'
      ctx.fillRect(0, 0, 16, 3)
    })
  )
  const roadTopMat = trackMat(new THREE.MeshLambertMaterial({ map: roadTopTex }))
  const roadSideMat = trackMat(new THREE.MeshLambertMaterial({ map: roadSideTex }))
  byType.road = [roadSideMat, roadSideMat, roadTopMat, stoneMat, roadSideMat, roadSideMat]
  debrisByType.road = roadTopMat

  // 5. Sand
  const sandTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#f5d782', '#edd071', '#fae29c', '#e3c05f', '#f8dc8b'], 51)
      ctx.fillStyle = '#d4aa4c'
      ctx.fillRect(4, 3, 2, 1)
      ctx.fillRect(11, 11, 2, 1)
      ctx.fillRect(2, 13, 2, 1)
    })
  )
  const sandMat = trackMat(new THREE.MeshLambertMaterial({ map: sandTex }))
  byType.sand = sandMat
  debrisByType.sand = sandMat

  // 6. Wood log (bark sides + concentric growth-ring top/bottom)
  const woodBarkTex = trackTex(
    makePixelCanvas((ctx) => {
      for (let x = 0; x < 16; x++) {
        const stripe = x % 4 === 0 ? '#5c3a1e' : x % 4 === 2 ? '#855830' : '#6f4624'
        for (let y = 0; y < 16; y++) {
          const v = pxHash(x, y, 61)
          ctx.fillStyle = v > 0.78 ? '#4c2f17' : v < 0.2 ? '#926238' : stripe
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })
  )
  const woodTopTex = trackTex(
    makePixelCanvas((ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const edge = Math.min(x, y, 15 - x, 15 - y)
          if (edge === 0) {
            ctx.fillStyle = '#5c3a1e'
          } else if (edge === 1) {
            ctx.fillStyle = '#7c4e28'
          } else if (edge === 3 || edge === 5) {
            ctx.fillStyle = '#c49a6c'
          } else {
            ctx.fillStyle = pxHash(x, y, 62) > 0.5 ? '#e7cfa6' : '#d9ba88'
          }
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })
  )
  const woodBarkMat = trackMat(new THREE.MeshLambertMaterial({ map: woodBarkTex }))
  const woodTopMat = trackMat(new THREE.MeshLambertMaterial({ map: woodTopTex }))
  byType.wood = [woodBarkMat, woodBarkMat, woodTopMat, woodTopMat, woodBarkMat, woodBarkMat]
  debrisByType.wood = woodBarkMat

  // 7. Leaves
  const leavesTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#15803d', '#16a34a', '#22c55e', '#14532d', '#4ade80'], 71)
      // Leafy highlights & deep canopy shadows
      for (let i = 0; i < 18; i++) {
        const lx = Math.floor(pxHash(i, 1, 72) * 15)
        const ly = Math.floor(pxHash(i, 2, 73) * 15)
        ctx.fillStyle = i % 2 === 0 ? '#14532d' : '#86efac'
        ctx.fillRect(lx, ly, 2, 1)
      }
    })
  )
  const leavesMat = trackMat(new THREE.MeshLambertMaterial({ map: leavesTex }))
  byType.leaves = leavesMat
  debrisByType.leaves = leavesMat

  // 8. Water (semi-transparent glossy shimmering pixel blue)
  const waterTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#0284c7', '#0ea5e9', '#0369a1', '#38bdf8'], 81)
      // Shimmering wave highlights
      ctx.fillStyle = '#bae6fd'
      ctx.fillRect(2, 3, 5, 1)
      ctx.fillRect(9, 8, 5, 1)
      ctx.fillRect(3, 13, 6, 1)
      ctx.fillStyle = '#e0f2fe'
      ctx.fillRect(4, 3, 2, 1)
      ctx.fillRect(11, 8, 2, 1)
    })
  )
  const waterMat = trackMat(
    new THREE.MeshPhongMaterial({
      map: waterTex,
      transparent: true,
      opacity: 0.84,
      shininess: 95,
      specular: new THREE.Color(0xe0f2fe),
    })
  )
  byType.water = waterMat
  debrisByType.water = waterMat

  // 9. Brick (classic staggered terracotta brick + pale mortar)
  const brickTex = trackTex(
    makePixelCanvas((ctx) => {
      ctx.fillStyle = '#e2e8f0'
      ctx.fillRect(0, 0, 16, 16)
      const reds = ['#dc2626', '#b91c1c', '#ef4444', '#c2410c']
      for (let row = 0; row < 4; row++) {
        const y = row * 4
        const offset = row % 2 === 0 ? 0 : 4
        for (let b = -1; b < 3; b++) {
          const x = b * 8 + offset
          ctx.fillStyle = reds[Math.floor(pxHash(b + 5, row, 91) * reds.length)]
          ctx.fillRect(x + 1, y + 1, 7, 3)
          ctx.fillStyle = '#fca5a5'
          ctx.fillRect(x + 1, y + 1, 7, 1)
        }
      }
    })
  )
  const brickMat = trackMat(new THREE.MeshLambertMaterial({ map: brickTex }))
  byType.brick = brickMat
  debrisByType.brick = brickMat

  // 10. Cloud (fluffy pixel white with pale sky shading)
  const cloudTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#ffffff', '#f8fafc', '#f1f5f9', '#e0f2fe'], 101)
      ctx.fillStyle = '#dbeafe'
      ctx.fillRect(0, 13, 16, 3)
    })
  )
  const cloudMat = trackMat(
    new THREE.MeshLambertMaterial({
      map: cloudTex,
      emissive: new THREE.Color(0xf1f5f9),
      emissiveIntensity: 0.36,
    })
  )
  byType.cloud = cloudMat
  debrisByType.cloud = cloudMat

  // 11. Asteroid (cratered dark cosmic slate rock)
  const asteroidTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#475569', '#334155', '#52525b', '#3f3f46', '#64748b'], 111)
      // Pitted crater rings
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(3, 3, 4, 4)
      ctx.fillRect(10, 9, 4, 4)
      ctx.fillStyle = '#64748b'
      ctx.fillRect(4, 4, 2, 2)
      ctx.fillRect(11, 10, 2, 2)
    })
  )
  const asteroidMat = trackMat(new THREE.MeshLambertMaterial({ map: asteroidTex }))
  byType.asteroid = asteroidMat
  debrisByType.asteroid = asteroidMat

  // 12. Crystal (glowing cyan-violet faceted mineral block)
  const crystalTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#22d3ee', '#06b6d4', '#a855f7', '#67e8f9', '#c084fc'], 121)
      ctx.fillStyle = '#ecfeff'
      ctx.fillRect(2, 2, 4, 2)
      ctx.fillRect(10, 7, 3, 3)
      ctx.fillRect(4, 11, 3, 2)
    })
  )
  const crystalMat = trackMat(
    new THREE.MeshPhongMaterial({
      map: crystalTex,
      emissive: new THREE.Color(0x0ea5e9),
      emissiveIntensity: 0.35,
      shininess: 120,
      specular: new THREE.Color(0xffffff),
    })
  )
  byType.crystal = crystalMat
  debrisByType.crystal = crystalMat

  // 13. Gold Ore (stone embedded with sparkling golden flecks!)
  const goldTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#7e8ca0', '#64748b', '#94a3b8', '#748296'], 131)
      // Gold ore veins
      const nuggets = [
        [2, 2, 3, 2], [9, 3, 4, 2], [4, 7, 3, 3],
        [11, 9, 3, 3], [2, 12, 4, 2], [8, 13, 3, 2],
      ]
      for (const [nx, ny, nw, nh] of nuggets) {
        ctx.fillStyle = '#d97706'
        ctx.fillRect(nx, ny, nw, nh)
        ctx.fillStyle = '#facc15'
        ctx.fillRect(nx, ny, Math.max(1, nw - 1), Math.max(1, nh - 1))
        ctx.fillStyle = '#fef9c3'
        ctx.fillRect(nx, ny, 1, 1)
      }
    })
  )
  const goldMat = trackMat(
    new THREE.MeshPhongMaterial({
      map: goldTex,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.22,
      shininess: 90,
      specular: new THREE.Color(0xfef08a),
    })
  )
  byType.gold = goldMat
  debrisByType.gold = goldMat

  // 14. Bedrock (ultra-dark jagged unbreakable obsidian/charcoal strata)
  const bedrockTex = trackTex(
    makePixelCanvas((ctx) => {
      paintNoiseGrid(ctx, ['#0f172a', '#1e293b', '#020617', '#334155', '#111827'], 141)
      ctx.fillStyle = '#475569'
      ctx.fillRect(2, 3, 3, 1)
      ctx.fillRect(10, 6, 4, 1)
      ctx.fillRect(4, 11, 4, 1)
      ctx.fillStyle = '#000000'
      ctx.fillRect(6, 2, 3, 3)
      ctx.fillRect(1, 8, 3, 3)
      ctx.fillRect(11, 11, 3, 3)
    })
  )
  const bedrockMat = trackMat(new THREE.MeshLambertMaterial({ map: bedrockTex }))
  byType.bedrock = bedrockMat
  debrisByType.bedrock = bedrockMat

  // 15. Glass (crisp cyan pane frame with diagonal pixel highlights)
  const glassTex = trackTex(
    makePixelCanvas((ctx) => {
      ctx.fillStyle = 'rgba(186, 230, 253, 0.35)'
      ctx.fillRect(0, 0, 16, 16)
      // Frame border
      ctx.fillStyle = '#bae6fd'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillRect(15, 0, 1, 16)
      // Crisp diagonal sheen
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(3, 3, 2, 1)
      ctx.fillRect(4, 4, 2, 1)
      ctx.fillRect(5, 5, 1, 1)
      ctx.fillRect(10, 10, 2, 1)
      ctx.fillRect(11, 11, 2, 1)
    })
  )
  const glassMat = trackMat(
    new THREE.MeshPhongMaterial({
      map: glassTex,
      transparent: true,
      opacity: 0.62,
      shininess: 120,
      specular: new THREE.Color(0xffffff),
      depthWrite: false,
    })
  )
  byType.glass = glassMat
  debrisByType.glass = glassMat

  return {
    byType,
    debrisByType,
    getMaterial(type) {
      return byType[type] || stoneMat
    },
    getDebrisMaterial(type) {
      return debrisByType[type] || stoneMat
    },
    dispose() {
      for (const t of textures) t.dispose()
      for (const m of materials) m.dispose()
      textures.length = 0
      materials.length = 0
    },
  }
}
