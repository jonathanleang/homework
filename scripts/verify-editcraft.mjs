#!/usr/bin/env node
/**
 * EditCraft 3D — Pure Node Automated Verification Suite
 * Validates 24 built-in 16×16 Minecraft texture presets, 14 Three.js primitive shape UVs,
 * crayon grain & AI texture compiler/fallback, 8 textured premade blueprints, transforms,
 * vehicle physics across all realms, voxel worlds, and lossless EDITCRAFT1 share codes
 * (including embedded custom AI texture definitions).
 */
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  GRID_MIN_X, GRID_MAX_X, GRID_MIN_Y, GRID_MAX_Y, GRID_MIN_Z, GRID_MAX_Z,
  SHAPE_LIST, SHAPE_IDS,
  normalizeBlock, normalizeBlocks, rotateBlocksY, mirrorBlocksX,
  suggestRealm, buildShapeGeometry, buildShapeIconSvg,
} from '../src/lib/editcraft/shapes.js'
import {
  HEX_COLOR_RE,
  TEXTURE_PRESETS,
  TEXTURE_PRESET_IDS,
  TEXTURE_PRESET_BY_ID,
  compileTextureRows,
  renderPresetGrid,
  buildCrayonTextureDef,
  normalizeCustomTexture,
  generateLocalAiTexture,
  makeTexturePreviewDataUrl,
  createThreeBlockTexture,
} from '../src/lib/editcraft/blockTextures.js'
import { PRESET_BLUEPRINTS } from '../src/lib/editcraft/presets.js'
import { DT, createSimState, stepSim } from '../src/lib/editcraft/vehiclePhysics.js'
import {
  VOXEL_SIZE,
  createVoxelWorld,
  resetVoxelWorld,
  getVoxel,
  breakVoxel,
  placeVoxel,
  getSurfaceHeight,
  exportDiffs,
  applyDiffs,
  countVoxelsByType,
} from '../src/lib/editcraft/voxelWorld.js'
import { generateLocalCraft } from '../src/lib/editcraft/aiFallback.js'
import { encodeShareCode, decodeShareCode } from '../src/lib/editcraft/storage.js'

console.log('=== EditCraft 3D Verification ===')

// 1. 24 Built-in 16×16 Minecraft Texture Presets + 14 Textured Crayon Colors
const expectedPresetIds = [
  // Natural (8)
  'grass', 'dirt', 'cobble', 'stone_brick', 'oak_log', 'oak_plank', 'leaves', 'sand',
  // Building (6)
  'red_brick', 'birch_plank', 'roof_tile', 'snow', 'ice', 'obsidian',
  // Ores & Gems (4)
  'gold_block', 'diamond_ore', 'emerald', 'magma',
  // Tech & Vehicles (6)
  'metal_plate', 'carbon', 'checker', 'space_hull', 'circuit', 'wool',
]
assert.equal(TEXTURE_PRESETS.length, 24, `Expected 24 built-in texture presets, got ${TEXTURE_PRESETS.length}`)
for (const expectedId of expectedPresetIds) {
  assert.ok(TEXTURE_PRESET_IDS.has(expectedId), `Missing expected preset texture "${expectedId}"`)
  const preset = TEXTURE_PRESET_BY_ID[expectedId]
  assert.equal(preset.rows.length, 16, `Preset ${expectedId} must have 16 rows`)
  const rendered = renderPresetGrid(expectedId)
  assert.ok(rendered && Array.isArray(rendered.grid), `renderPresetGrid failed for ${expectedId}`)
  assert.equal(rendered.grid.length, 16, `${expectedId} grid must have 16 rows`)
  assert.equal(rendered.rgba.length, 16 * 16 * 4, `${expectedId} RGBA buffer must be 1024 bytes`)

  const distinct = new Set()
  for (let y = 0; y < 16; y++) {
    assert.equal(rendered.grid[y].length, 16, `${expectedId} row ${y} must have 16 cols`)
    for (let x = 0; x < 16; x++) {
      const hex = rendered.grid[y][x]
      assert.ok(HEX_COLOR_RE.test(hex), `${expectedId} invalid hex at (${x},${y}): ${hex}`)
      distinct.add(hex.toLowerCase())
    }
  }
  assert.ok(distinct.size >= 2, `${expectedId} must have >= 2 distinct colors (got ${distinct.size})`)

  const previewUrl = makeTexturePreviewDataUrl(preset)
  assert.ok(previewUrl.startsWith('data:image/'), `Invalid preview data URL for ${expectedId}`)

  const threeTex = createThreeBlockTexture(THREE, preset)
  assert.equal(threeTex.magFilter, THREE.NearestFilter, `${expectedId} must use NearestFilter`)
  threeTex.dispose()
}

for (let c = 1; c <= 14; c++) {
  const crayonDef = buildCrayonTextureDef(c)
  const cGrid = compileTextureRows(crayonDef)
  assert.ok(cGrid && cGrid.length === 16, `Crayon ${c} texture failed to compile`)
  const distinct = new Set(cGrid.flat())
  assert.ok(distinct.size >= 2, `Crayon ${c} grain texture must have >= 2 shades`)
}
console.log('✔ All 24 built-in 16×16 Minecraft texture presets + 14 textured crayon blocks verified')

// 2. All 14 Primitive Three.js Geometries + Non-Empty Finite >= 0 UVs + SVG Icons
assert.equal(SHAPE_LIST.length, 14, 'Expected 14 primitive 3D shapes')
for (const s of SHAPE_LIST) {
  const svgPlain = buildShapeIconSvg(s.id, s.defaultColor)
  const svgTex = buildShapeIconSvg(s.id, s.defaultColor, TEXTURE_PRESET_BY_ID.diamond_ore)
  assert.ok(svgPlain.startsWith('<svg') && svgPlain.includes('</svg>'), `Invalid SVG icon for ${s.id}`)
  assert.ok(svgTex.startsWith('<svg') && svgTex.includes('</svg>'), `Invalid textured SVG icon for ${s.id}`)

  const geo = buildShapeGeometry(THREE, s.id)
  assert.ok(geo, `Missing BufferGeometry for shape ${s.id}`)
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  assert.ok(pos && pos.count > 0, `${s.id} geometry missing position attribute`)
  assert.ok(uv && uv.count === pos.count && uv.itemSize === 2, `${s.id} geometry missing matching uv attribute`)

  let minU = Infinity, maxU = -Infinity
  let minV = Infinity, maxV = -Infinity
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i)
    const v = uv.getY(i)
    assert.ok(Number.isFinite(u) && Number.isFinite(v), `${s.id} UV[${i}] is non-finite: (${u}, ${v})`)
    assert.ok(u >= 0 && v >= 0, `${s.id} UV[${i}] must be >= 0, got (${u}, ${v})`)
    minU = Math.min(minU, u)
    maxU = Math.max(maxU, u)
    minV = Math.min(minV, v)
    maxV = Math.max(maxV, v)
  }
  assert.ok(maxU - minU > 0.1 && maxV - minV > 0.1, `${s.id} has degenerate UV span`)
}
console.log('✔ All 14 primitive Three.js geometries verified with crisp finite >= 0 UVs + SVG icons')

// 3. Smart Local AI Texture Fallback & Custom Texture Validation
const sampleTexPrompts = [
  'emerald dragon scales',
  'rainbow',
  'rainbow checker',
  'lava magma cracks',
  'ice crystal',
  'diamond frost',
  'emerald',
  'swiss cheese',
  'bamboo stalks',
  'watermelon',
  'galaxy nebula stars',
  'neon cyber circuit',
  'blue stone brick',
  'jungle camo',
  'pink and gold checker',
  'cherry wood bark',
  'strawberry frosting',
  'golden pharaoh rune',
]
for (const p of sampleTexPrompts) {
  const tex = generateLocalAiTexture(p, 'KidTester')
  assert.ok(tex && tex.key.startsWith('local:'), `AI fallback failed for "${p}"`)
  const grid = compileTextureRows(tex)
  assert.ok(grid && grid.length === 16, `AI fallback grid invalid for "${p}"`)
  const colors = new Set()
  for (let y = 0; y < 16; y++) {
    assert.equal(grid[y].length, 16)
    for (let x = 0; x < 16; x++) {
      assert.ok(HEX_COLOR_RE.test(grid[y][x]), `Invalid hex in AI fallback "${p}": ${grid[y][x]}`)
      colors.add(grid[y][x])
    }
  }
  assert.ok(colors.size >= 2, `AI texture "${p}" must have >= 2 distinct colors`)
  // Determinism check
  const tex2 = generateLocalAiTexture(p, 'KidTester')
  assert.deepEqual(tex.rows, tex2.rows, `generateLocalAiTexture("${p}") must be deterministic`)
}

// Reject invalid custom textures (< 2 colors or wrong dimensions)
assert.equal(
  normalizeCustomTexture({
    name: 'Mono',
    palette: ['#ff0000'],
    rows: Array(16).fill('0'.repeat(16)),
  }),
  null,
  'normalizeCustomTexture must reject single-color grids'
)
assert.equal(
  normalizeCustomTexture({
    name: 'Short',
    palette: ['#ff0000', '#00ff00'],
    rows: Array(8).fill('01'.repeat(8)),
  }),
  null,
  'normalizeCustomTexture must reject non-16x16 grids'
)
console.log(`✔ Smart local AI texture fallback & strict custom texture validator verified (${sampleTexPrompts.length} prompts)`)

// 4. Block texture normalization & All 8 Premade 3D Blueprints
const normTexBlk = normalizeBlock({ x: 1, y: 2, z: -1, shape: 'wedge', color: 1, rot: 2, t: 'Red_Brick!' })
assert.equal(normTexBlk.texture, 'red_brick', 'normalizeBlock should sanitize and preserve t -> texture')
const normPlainBlk = normalizeBlock({ x: 0, y: 0, z: 0, shape: 'box', color: 3 })
assert.equal(normPlainBlk.texture, '', 'Plain crayon block should normalize texture to ""')

assert.equal(PRESET_BLUEPRINTS.length, 8, 'Expected 8 handcrafted premade blueprints')
const expectedRealms = {
  'preset-cottage': 'building',
  'preset-castle': 'building',
  'preset-buggy': 'land',
  'preset-monster': 'land',
  'preset-speedboat': 'sea',
  'preset-galleon': 'sea',
  'preset-biplane': 'air',
  'preset-rocket': 'space',
}

for (const bp of PRESET_BLUEPRINTS) {
  assert.ok(bp.blocks.length >= 15, `${bp.name} should have rich block detail (got ${bp.blocks.length})`)
  let texturedCount = 0
  for (const blk of bp.blocks) {
    assert.ok(blk.x >= GRID_MIN_X && blk.x <= GRID_MAX_X, `${bp.name} x out of bounds: ${blk.x}`)
    assert.ok(blk.y >= GRID_MIN_Y && blk.y <= GRID_MAX_Y, `${bp.name} y out of bounds: ${blk.y}`)
    assert.ok(blk.z >= GRID_MIN_Z && blk.z <= GRID_MAX_Z, `${bp.name} z out of bounds: ${blk.z}`)
    assert.ok(SHAPE_IDS.has(blk.shape), `${bp.name} invalid shape: ${blk.shape}`)
    assert.ok(blk.color >= 1 && blk.color <= 14, `${bp.name} invalid color: ${blk.color}`)
    if (blk.texture) {
      assert.ok(
        TEXTURE_PRESET_IDS.has(blk.texture),
        `${bp.name} references unknown preset texture "${blk.texture}"`
      )
      texturedCount++
    }
  }
  assert.ok(texturedCount >= 10, `${bp.name} should carry rich Minecraft preset textures (got ${texturedCount})`)
  const suggested = suggestRealm(bp.blocks)
  assert.equal(
    suggested,
    expectedRealms[bp.id],
    `${bp.name} suggestRealm expected ${expectedRealms[bp.id]}, got ${suggested}`
  )
}
console.log(`✔ All 8 textured premade 3D blueprints valid (${PRESET_BLUEPRINTS.map((b) => `${b.name}:${b.blocks.length}`).join(', ')})`)

// 5. Transform round-trips (rotate 4x, mirror 2x — including texture preservation!)
const buggy = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-buggy')
const sortBlocks = (arr) =>
  [...arr].sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z)
const rot4 = rotateBlocksY(rotateBlocksY(rotateBlocksY(rotateBlocksY(buggy.blocks, 1), 1), 1), 1)
assert.deepEqual(sortBlocks(rot4), sortBlocks(buggy.blocks), '4x Y-rotation must be identity')
const mir2 = mirrorBlocksX(mirrorBlocksX(buggy.blocks))
assert.deepEqual(sortBlocks(mir2), sortBlocks(buggy.blocks), '2x X-mirror must be identity')
console.log('✔ Rotate & Mirror transform round-trips verified (preserving block textures)')

// 6. Vehicle physics simulation across Land, Sea, Air, Space, Building
function testRealmPhysics(realm, presetId, inputSteps) {
  const bp = PRESET_BLUEPRINTS.find((p) => p.id === presetId)
  const sim = createSimState(realm, bp.blocks)
  const startX = sim.x
  const startY = sim.y
  const startZ = sim.z
  let collected = 0

  for (let i = 0; i < inputSteps.length; i++) {
    const res = stepSim(sim, inputSteps[i], DT)
    if (res.collectedRing) collected += 1
  }
  assert.ok(Number.isFinite(sim.x) && Number.isFinite(sim.y) && Number.isFinite(sim.z), `${realm} produced NaN`)
  assert.ok(sim.distanceTraveled > 10, `${realm} should move significantly (got ${sim.distanceTraveled.toFixed(1)})`)
  return { sim, startX, startY, startZ, collected }
}

const landInputs = Array.from({ length: 160 }, (_, i) => ({
  forward: true,
  left: i > 110 && i < 140,
  up: i === 60,
}))
const landRes = testRealmPhysics('land', 'preset-buggy', landInputs)
assert.ok(landRes.sim.wheelSpin > 5, 'Land wheels should spin forward')
assert.ok(landRes.collected >= 1, `Land buggy should collect starter ring (got ${landRes.collected})`)
assert.ok(Math.abs(landRes.sim.yaw) > 0.1, 'Land steering should change yaw')

const seaInputs = Array.from({ length: 180 }, (_, i) => ({
  forward: true,
  right: i > 120,
}))
const seaRes = testRealmPhysics('sea', 'preset-speedboat', seaInputs)
assert.ok(seaRes.collected >= 1, `Sea boat should collect starter buoy ring (got ${seaRes.collected})`)

const airInputs = Array.from({ length: 180 }, (_, i) => ({
  forward: true,
  up: i > 90 && i < 140,
  left: i > 140,
}))
const airRes = testRealmPhysics('air', 'preset-biplane', airInputs)
assert.ok(airRes.sim.propellerSpin > 30, 'Biplane propeller should spin fast')
assert.ok(airRes.sim.y > airRes.startY + 2, 'Biplane should climb when pitching up')
assert.ok(airRes.collected >= 1, `Air biplane should collect sky ring (got ${airRes.collected})`)

const spaceInputs = Array.from({ length: 180 }, (_, i) => ({
  forward: true,
  boost: i < 80,
  up: i > 100 && i < 140,
}))
const spaceRes = testRealmPhysics('space', 'preset-rocket', spaceInputs)
assert.ok(spaceRes.collected >= 1, `Space rocket should collect warp hoop (got ${spaceRes.collected})`)
assert.ok(spaceRes.sim.thrustIntensity > 0.5, 'Space rocket should show active thruster output')

const walkInputs = Array.from({ length: 80 }, () => ({ forward: true }))
const walkRes = testRealmPhysics('building', 'preset-cottage', walkInputs)
assert.ok(walkRes.sim.z > walkRes.startZ + 8, 'Building explorer should walk smoothly')

console.log('✔ Vehicle physics verified across Land, Sea, Air, Space & Building (incl. ring collection)')

// 7. AI Local Fallback prompts & edit mode
const aiCases = [
  { prompt: 'tall blue castle', realm: 'auto', expectRealm: 'building' },
  { prompt: 'green battle tank', realm: 'auto', expectRealm: 'land' },
  { prompt: 'yellow submarine', realm: 'auto', expectRealm: 'sea' },
  { prompt: 'red jet fighter', realm: 'auto', expectRealm: 'air' },
  { prompt: 'purple alien ufo', realm: 'auto', expectRealm: 'space' },
  { prompt: 'cozy treehouse', realm: 'auto', expectRealm: 'building' },
]
for (const c of aiCases) {
  const res = generateLocalCraft(c.prompt, c.realm, [], 'replace')
  assert.ok(res.blocks.length >= 12, `AI fallback "${c.prompt}" produced too few blocks`)
  assert.equal(res.realm, c.expectRealm, `AI fallback "${c.prompt}" expected realm ${c.expectRealm}, got ${res.realm}`)
}

const editWings = generateLocalCraft('add wings and thrusters', 'auto', buggy.blocks, 'edit')
assert.ok(
  editWings.blocks.some((b) => b.shape === 'wing') &&
    editWings.blocks.filter((b) => b.shape === 'thruster').length >= 2,
  'AI edit prompt should add wings and thrusters'
)
console.log('✔ AI local fallback generation & edit prompts verified')

// 8. Lossless EDITCRAFT1 share-code round-trip (all 8 presets + embedded AI textures!)
for (const bp of PRESET_BLUEPRINTS) {
  const code = encodeShareCode(bp)
  assert.ok(code.startsWith('EDITCRAFT1:'), 'Share code prefix mismatch')
  const decoded = decodeShareCode(code)
  assert.equal(decoded.ok, true, `Failed to decode share code for ${bp.name}`)
  assert.equal(decoded.build.name, bp.name)
  assert.equal(decoded.build.realm, bp.realm)
  assert.deepEqual(sortBlocks(decoded.build.blocks), sortBlocks(normalizeBlocks(bp.blocks)))
}

// Custom AI texture embedded inside EDITCRAFT1 share code
const dragonTex = generateLocalAiTexture('emerald dragon scales', 'Alice')
const serverStyleTex = normalizeCustomTexture({
  key: 'ai:nebula_99',
  id: 'nebula_99',
  name: 'Cosmic Nebula',
  prompt: 'galaxy nebula',
  author: 'Bob',
  palette: ['#090418', '#9333ea', '#ec4899', '#fef08a'],
  rows: Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => String((x + y) % 4)).join('')
  ),
})
const customBuild = {
  name: 'Dragon Shrine',
  realm: 'building',
  author: 'Alice',
  blocks: normalizeBlocks([
    { x: 0, y: 0, z: 0, shape: 'box', color: 3, rot: 0, texture: dragonTex.key },
    { x: 1, y: 0, z: 0, shape: 'wedge', color: 10, rot: 1, texture: serverStyleTex.key },
    { x: 0, y: 1, z: 0, shape: 'pyramid', color: 4, rot: 0, texture: 'gold_block' },
    { x: -1, y: 0, z: 0, shape: 'cylinder', color: 1, rot: 0, texture: '' },
  ]),
}
const sourceCustomMap = {
  [dragonTex.key]: dragonTex,
  [serverStyleTex.key]: serverStyleTex,
}
const aiShareCode = encodeShareCode(customBuild, sourceCustomMap)
const importedTarget = {}
const aiDecoded = decodeShareCode(aiShareCode, importedTarget)
assert.equal(aiDecoded.ok, true, 'Failed to decode custom AI-textured share code')
assert.deepEqual(sortBlocks(aiDecoded.build.blocks), sortBlocks(customBuild.blocks))
assert.ok(importedTarget[dragonTex.key], 'Decoded share code must import local AI texture into cache')
assert.ok(importedTarget[serverStyleTex.key], 'Decoded share code must import server AI texture into cache')
assert.deepEqual(importedTarget[dragonTex.key].palette, dragonTex.palette)
assert.deepEqual(importedTarget[dragonTex.key].rows, dragonTex.rows)
assert.deepEqual(importedTarget[serverStyleTex.key].rows, serverStyleTex.rows)

const badCode = decodeShareCode('NOT_A_CODE')
assert.equal(badCode.ok, false, 'Invalid share code should fail gracefully')
console.log('✔ Lossless EDITCRAFT1 share-code round-trip verified (8 presets + embedded AI textures)')

// 9. Voxel World Engine across all 4 realms (Land, Sea, Air, Space)
const landWorld = createVoxelWorld('land')
const seaWorld = createVoxelWorld('sea')
const airWorld = createVoxelWorld('air')
const spaceWorld = createVoxelWorld('space')

const landCounts = countVoxelsByType(landWorld)
const seaCounts = countVoxelsByType(seaWorld)
const airCounts = countVoxelsByType(airWorld)
const spaceCounts = countVoxelsByType(spaceWorld)

assert.ok(landCounts.grass > 500, `Land should have rich grass terrain (got ${landCounts.grass})`)
assert.ok(landCounts.road > 100, `Land should have blocky road loop (got ${landCounts.road})`)
assert.ok(landCounts.wood > 40 && landCounts.leaves > 200, 'Land should have classic Minecraft voxel trees')
assert.ok(landCounts.sand > 80 && landCounts.water > 200, 'Land should have sandy beaches & surrounding water')
assert.ok(landCounts.gold > 0, 'Land should have minable gold blocks')

assert.ok(seaCounts.water > 1000, `Sea should have voxel ocean tiles (got ${seaCounts.water})`)
assert.ok(seaCounts.sand > 40 && seaCounts.grass > 20, 'Sea should have tropical voxel islands')
assert.ok(seaCounts.brick > 20 && seaCounts.wood > 10 && seaCounts.leaves > 20, 'Sea should have voxel lighthouse & palm trees')

assert.ok(airCounts.grass > 100 && airCounts.stone > 100 && airCounts.cloud > 100, 'Air should have floating voxel islands & breakable clouds')
assert.ok(airCounts.wood > 10 && airCounts.leaves > 50, 'Air sky islands should have voxel trees')

assert.ok(spaceCounts.asteroid > 100 && spaceCounts.crystal > 20 && spaceCounts.gold > 20, 'Space should have voxel asteroids, crystal & gold')
assert.ok(spaceCounts.stone > 40 && spaceCounts.sand > 40, 'Space should have voxel moon & ringed planet')
assert.equal(getSurfaceHeight(spaceWorld, 0, 0), -999, 'Space surface height must be -999')
console.log(
  `✔ All 4 voxel realms generated (land:${landWorld.voxels.size}, sea:${seaWorld.voxels.size}, air:${airWorld.voxels.size}, space:${spaceWorld.voxels.size})`
)

// 10. Subsurface lazy exposure (grass -> dirt -> stone/gold -> bedrock) & bedrock protection
let hillVoxel = null
for (const v of landWorld.voxels.values()) {
  if (v.type === 'grass' && v.gy >= 4) {
    hillVoxel = v
    break
  }
}
assert.ok(hillVoxel, 'Expected a terraced hill grass voxel with gy >= 4 in Land realm')
const { gx: hx, gy: hy, gz: hz } = hillVoxel
const hBefore = getSurfaceHeight(landWorld, hx * VOXEL_SIZE, hz * VOXEL_SIZE)
assert.equal(hBefore, (hy + 0.5) * VOXEL_SIZE, 'Surface height must match top voxel')

const b1 = breakVoxel(landWorld, hx, hy, hz)
assert.equal(b1.ok, true, 'Breaking surface grass must succeed')
assert.equal(b1.type, 'grass')
const under1 = getVoxel(landWorld, hx, hy - 1, hz)
assert.ok(under1 && under1.type === 'dirt', `Breaking grass must expose subsurface dirt (got ${under1?.type})`)

const b2 = breakVoxel(landWorld, hx, hy - 1, hz)
assert.equal(b2.ok, true, 'Breaking exposed dirt must succeed')
const under2 = getVoxel(landWorld, hx, hy - 2, hz)
assert.ok(
  under2 && (under2.type === 'stone' || under2.type === 'gold'),
  `Breaking dirt must expose stone or gold ore (got ${under2?.type})`
)

for (let y = hy - 2; y >= 1; y--) {
  const stepRes = breakVoxel(landWorld, hx, y, hz)
  assert.equal(stepRes.ok, true, `Digging at gy=${y} must succeed`)
}
const bedrockBlock = getVoxel(landWorld, hx, 0, hz)
assert.ok(bedrockBlock && bedrockBlock.type === 'bedrock', 'gy = 0 must expose unbreakable bedrock')
const bedRes = breakVoxel(landWorld, hx, 0, hz)
assert.equal(bedRes.ok, false, 'Bedrock must refuse to break')
assert.equal(bedRes.reason, 'bedrock')
console.log('✔ Subsurface lazy exposure (grass -> dirt -> stone/gold -> bedrock) & unbreakable bedrock verified')

// 11. placeVoxel updates getSurfaceHeight & exportDiffs/applyDiffs round-trips losslessly
const px = 2
const pz = 2
const plazaBefore = getSurfaceHeight(landWorld, px * VOXEL_SIZE, pz * VOXEL_SIZE)
assert.equal(plazaBefore, 3.0, 'Flat central plaza at gy=1 should have top Y = 3.0')
const place1 = placeVoxel(landWorld, px, 2, pz, 'brick')
assert.equal(place1.ok, true, 'placeVoxel must succeed')
assert.equal(getSurfaceHeight(landWorld, px * VOXEL_SIZE, pz * VOXEL_SIZE), 5.0, 'Placing at gy=2 must raise surface height to 5.0')

const exported = exportDiffs(landWorld)
const restored = resetVoxelWorld('land')
applyDiffs(restored, exported)
assert.equal(getVoxel(restored, hx, hy, hz), null, 'Restored world must keep broken hill block removed')
assert.equal(getVoxel(restored, hx, 0, hz)?.type, 'bedrock', 'Restored world must keep exposed bedrock')
assert.equal(getVoxel(restored, px, 2, pz)?.type, 'brick', 'Restored world must keep placed brick')
assert.equal(getSurfaceHeight(restored, px * VOXEL_SIZE, pz * VOXEL_SIZE), 5.0, 'Restored surface height must match')
console.log('✔ placeVoxel surface height update & exportDiffs/applyDiffs lossless round-trip verified')

// 12. Physics integration with live voxelWorld: climbing placed blocks & falling into dug trenches!
const physWorld = createVoxelWorld('land')
for (let gz = 3; gz <= 5; gz++) {
  placeVoxel(physWorld, 0, 2, gz, 'stone')
}
const vSim = createSimState('land', buggy.blocks, physWorld)
assert.equal(vSim.y, 3.0, 'Vehicle should spawn cleanly on voxel plaza top (y = 3.0)')

let maxClimbedY = vSim.y
for (let i = 0; i < 60; i++) {
  stepSim(vSim, { forward: true }, DT, physWorld)
  if (vSim.y > maxClimbedY) maxClimbedY = vSim.y
}
assert.ok(maxClimbedY >= 4.7, `Vehicle should climb onto placed gy=2 voxel bridge (maxY=${maxClimbedY.toFixed(2)})`)

const trenchWorld = createVoxelWorld('land')
for (let gz = 2; gz <= 7; gz++) {
  breakVoxel(trenchWorld, 0, 1, gz)
}
const tSim = createSimState('land', buggy.blocks, trenchWorld)
let minTrenchY = tSim.y
for (let i = 0; i < 75; i++) {
  stepSim(tSim, { forward: i < 20 }, DT, trenchWorld)
  if (tSim.y < minTrenchY) minTrenchY = tSim.y
}
assert.ok(minTrenchY <= 1.2, `Vehicle should drop into broken trench (minY=${minTrenchY.toFixed(2)})`)
console.log(`✔ Voxel physics verified: climbed bridge to y=${maxClimbedY.toFixed(2)}, dropped into trench to y=${minTrenchY.toFixed(2)}`)

console.log('=== ALL EDITCRAFT 3D CHECKS PASSED ===')
