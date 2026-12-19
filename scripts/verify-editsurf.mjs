#!/usr/bin/env node
/**
 * EditSurf 3D — Pure Node Automated Verification Suite
 * Validates:
 *  1. 6 premade Runners, 6 Hoverboards, 4 Train Styles & 4 Themes (clean solid materials
 *     + selective 16×16 NearestFilter Minecraft pixel-texture accents)
 *  2. 3-lane Course Fairness Validation (rejects 3-lane full-height block, roof continuity, reachability, jetpack)
 *  3. Ramp climbing, roof landing/hopping, coyote time & height-transition physics
 *  4. Stumble + Owl Inspector chaser, barriers, hoverboard shield explosion & finish gate
 *  5. Lossless EDITSURF1: share-code round-trips (incl. embedded custom AI textures)
 *  6. Deterministic offline AI pack generation + exact /api/v1/surf/* backend contract
 */
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  LANE_X,
  LANE_WIDTH,
  TRAIN_HEIGHT,
  TRAIN_LENGTH,
  RAMP_LENGTH,
  JETPACK_HEIGHT,
  THEME_LIST,
  THEME_BY_ID,
  THEME_IDS,
  SEGMENT_TYPES,
  POWERUP_TYPES,
  SURF_SHAPE_IDS,
  MAX_RUNNER_BLOCKS,
  MAX_BOARD_BLOCKS,
} from '../src/lib/editsurf/constants.js'
import {
  PRESET_COURSES,
  createEmptyCourse,
  validateCourse,
  generateEndlessSegment,
  makeRng,
} from '../src/lib/editsurf/course.js'
import {
  PRESET_RUNNERS,
  PRESET_BOARDS,
  TRAIN_STYLES,
  RUNNER_GRID,
  BOARD_GRID,
  RUNNER_PIVOTS,
  inferRunnerPart,
  normalizeStudioBlocks,
} from '../src/lib/editsurf/presets.js'
import {
  createRunnerState,
  stepRunner,
  switchLane,
  requestJump,
  requestRoll,
  activateHoverboard,
  applyPowerup,
  getCoinWorldX,
  getObstacleSurfaceAt,
  sampleTrackSurface,
  explodeNearbyObstacles,
} from '../src/lib/editsurf/physics.js'
import { createTrack } from '../src/lib/editsurf/track.js'
import { encodeSurfShareCode, decodeSurfShareCode } from '../src/lib/editsurf/share.js'
import { generateLocalSurf } from '../src/lib/editsurf/aiFallback.js'
import {
  generateLocalAiTexture,
  createThreeBlockTexture,
  TEXTURE_PRESETS,
  TEXTURE_PRESET_BY_ID,
  TINTABLE_TEXTURE_IDS,
  buildTintedTextureDef,
  buildCrayonTextureDef,
  resolveTextureDef,
  compileTextureRows,
} from '../src/lib/editcraft/blockTextures.js'
import {
  SurfMaterialCache,
  EditSurfWorld3D,
  buildRunnerRig,
  buildOwlInspector,
  isSolidTextureKey,
} from '../src/lib/editsurf/world3d.js'
import { COLORS } from '../src/lib/editdash/palette.js'
import { SHAPE_IDS } from '../src/lib/editcraft/shapes.js'
import {
  requestAiSurf,
  publishSurfPack,
  fetchSurfWorldFeed,
  likeSurfItem,
  unlikeSurfItem,
  deleteSurfItem,
  serializeWireBlocks,
  normalizeWireBlocks,
  serializeSurfPack,
  normalizeSurfPack,
  hexToCrayonIndex,
  crayonIndexToHex,
  SURF_DEVICE_STORAGE_KEY,
} from '../src/lib/editsurf/api.js'

console.log('=== EditSurf 3D Verification ===')

// ---------------------------------------------------------------------------
// 1. Premade Runners, Hoverboards, Train Styles, Themes & Textures
// ---------------------------------------------------------------------------
assert.deepEqual(
  PRESET_RUNNERS.map((r) => r.name),
  ['EditBird Surfer', 'Pixel Owl', 'Robo-Bot', 'Dino Kid', 'Space Explorer', 'Ninja Cat'],
  'Expected exact 6 premade runners'
)
assert.deepEqual(
  PRESET_BOARDS.map((b) => b.name),
  ['Rainbow Board', 'Rocket Board', 'Emerald Plank', 'Pixel Dragon', 'Candy Surf', 'Star Cruiser'],
  'Expected exact 6 premade hoverboards'
)
assert.equal(TRAIN_STYLES.length, 4, 'Expected 4 train styles')
assert.deepEqual(THEME_LIST.map((t) => t.name), ['Subway City', 'Candy Express', 'Dino Jungle', 'Space Station'])
assert.equal(SEGMENT_TYPES.length, 7)
assert.ok(POWERUP_TYPES.length >= 6)

function checkBlocks(blocks, grid, label, maxBlocks) {
  assert.ok(blocks.length >= 10, `${label} should have rich block detail (got ${blocks.length})`)
  assert.ok(blocks.length <= maxBlocks, `${label} exceeds live server cap of ${maxBlocks} blocks (got ${blocks.length})`)
  const parts = new Set()
  const seen = new Set()
  for (const b of blocks) {
    assert.ok(b.x >= grid.minX && b.x <= grid.maxX, `${label} x out of bounds: ${b.x}`)
    assert.ok(b.y >= grid.minY && b.y <= grid.maxY, `${label} y out of bounds: ${b.y}`)
    assert.ok(b.z >= grid.minZ && b.z <= grid.maxZ, `${label} z out of bounds: ${b.z}`)
    assert.ok(SHAPE_IDS.has(b.shape) && SURF_SHAPE_IDS.has(b.shape), `${label} unsupported shape for live server: ${b.shape}`)
    assert.ok(b.color >= 1 && b.color <= 14, `${label} invalid crayon color: ${b.color}`)
    const key = `${b.x},${b.y},${b.z}`
    assert.ok(!seen.has(key), `${label} duplicate block at ${key}`)
    seen.add(key)
    parts.add(inferRunnerPart(b))
  }
  return parts
}

for (const r of PRESET_RUNNERS) {
  const parts = checkBlocks(r.blocks, RUNNER_GRID, r.name, MAX_RUNNER_BLOCKS)
  for (const p of ['body', 'head', 'armL', 'armR', 'legL', 'legR']) {
    assert.ok(parts.has(p), `${r.name} missing articulated rig part ${p}`)
  }
}
for (const b of PRESET_BOARDS) checkBlocks(b.blocks, BOARD_GRID, b.name, MAX_BOARD_BLOCKS)

// Rig pivot connectivity: limbs must sit flush against torso with zero gaps.
{
  const u = RUNNER_GRID.unit
  const torsoMinX = -1.5 * u
  const torsoMaxX = 1.5 * u
  const torsoTopY = 4.5 * u
  const torsoBottomY = 1.5 * u
  // Arm block at x=-2 relative to armL pivot (-1.5, 4.5)
  const armLWorldX = (RUNNER_PIVOTS.armL.x + (-2 - RUNNER_PIVOTS.armL.x)) * u
  const armRWorldX = (RUNNER_PIVOTS.armR.x + (2 - RUNNER_PIVOTS.armR.x)) * u
  assert.ok(Math.abs(armLWorldX + 0.5 * u - torsoMinX) < 1e-9, 'Left arm inner face must touch torso left face')
  assert.ok(Math.abs(armRWorldX - 0.5 * u - torsoMaxX) < 1e-9, 'Right arm inner face must touch torso right face')
  const headBottomY = (RUNNER_PIVOTS.head.y + (5 - RUNNER_PIVOTS.head.y) - 0.5) * u
  assert.ok(Math.abs(headBottomY - torsoTopY) < 1e-9, 'Head bottom must sit flush on torso top')
  const legTopY = (RUNNER_PIVOTS.legL.y + (1 - RUNNER_PIVOTS.legL.y) + 0.5) * u
  assert.ok(Math.abs(legTopY - torsoBottomY) < 1e-9, 'Leg top must sit flush under torso bottom')
}
for (const ts of TRAIN_STYLES) {
  assert.ok(ts.primary >= 1 && ts.primary <= 14 && ts.accent >= 1 && ts.accent <= 14)
  assert.equal(ts.texture, '', `Train style ${ts.name} should default to clean solid body`)
  assert.equal(ts.roofTexture, '', `Train style ${ts.name} should default to clean solid roof`)
}

// Premade runners/boards showcase crisp solid crayon blocks with selective pixel accents.
for (const p of [...PRESET_RUNNERS, ...PRESET_BOARDS]) {
  const textured = p.blocks.filter((b) => b.texture)
  assert.ok(textured.length < p.blocks.length * 0.5, `${p.name} should be mostly crisp solid blocks (${textured.length}/${p.blocks.length} textured)`)
  for (const b of textured) assert.ok(TEXTURE_PRESET_BY_ID[b.texture], `${p.name} unknown accent texture ${b.texture}`)
}
assert.ok(PRESET_RUNNERS.find((r) => r.id === 'runner-robo').blocks.some((b) => b.texture === 'circuit'), 'Robo-Bot must showcase its circuit chest accent')
assert.ok(PRESET_BOARDS.find((b) => b.id === 'board-emerald').blocks.some((b) => b.texture === 'emerald'), 'Emerald Plank must showcase its emerald core accent')
assert.ok(PRESET_RUNNERS.find((r) => r.id === 'runner-space').blocks.some((b) => b.texture === 'metal_plate'), 'Space Explorer must showcase metallic trim')
console.log(`✔ 6 premade runners (${PRESET_RUNNERS.map((r) => r.blocks.length).join('/')}), 6 hoverboards (${PRESET_BOARDS.map((b) => b.blocks.length).join('/')}), 4 solid train styles & selective pixel accents verified`)

// ---------------------------------------------------------------------------
// 1b. Color Fidelity: Crayon Swatches, Tinted Neutral Presets & Theme Palettes
// ---------------------------------------------------------------------------
{
  const avgRgb = (def) => {
    const grid = compileTextureRows(def)
    let r = 0, g = 0, b = 0, n = 0
    for (const row of grid) {
      for (const hex of row) {
        r += parseInt(hex.slice(1, 3), 16)
        g += parseInt(hex.slice(3, 5), 16)
        b += parseInt(hex.slice(5, 7), 16)
        n++
      }
    }
    return [r / n, g / n, b / n]
  }

  for (let c = 1; c <= 14; c++) {
    const [r, g, b] = avgRgb(buildCrayonTextureDef(c))
    const tr = parseInt(COLORS[c].slice(1, 3), 16)
    const tg = parseInt(COLORS[c].slice(3, 5), 16)
    const tb = parseInt(COLORS[c].slice(5, 7), 16)
    assert.ok(Math.abs(r - tr) < 24 && Math.abs(g - tg) < 24 && Math.abs(b - tb) < 24, `Crayon ${c} (${COLORS[c]}) must stay faithful to its swatch`)
  }

  const brownWool = buildTintedTextureDef(TEXTURE_PRESET_BY_ID.wool, COLORS[12])
  const [br, bg, bb] = avgRgb(brownWool)
  assert.ok(br > bg && bg > bb && br > 110, `Brown wool (Owl Inspector) must be warm brown, got ${[br, bg, bb]}`)

  const pinkWool = buildTintedTextureDef(TEXTURE_PRESET_BY_ID.wool, COLORS[11])
  const [pr, pg, pb] = avgRgb(pinkWool)
  assert.ok(pr > 200 && pb > 120 && pr > pg + 60, `Pink wool (Candy) must be vivid pink, got ${[pr, pg, pb]}`)

  const blueMetal = buildTintedTextureDef(TEXTURE_PRESET_BY_ID.metal_plate, COLORS[2])
  const [mr, mg, mb] = avgRgb(blueMetal)
  assert.ok(mb > 170 && mb > mr + 70 && mg > mr, `Blue metal_plate (Metro train) must be vivid blue, got ${[mr, mg, mb]}`)

  const yellowBrick = buildTintedTextureDef(TEXTURE_PRESET_BY_ID.stone_brick, COLORS[4])
  const [yr, yg, yb] = avgRgb(yellowBrick)
  assert.ok(yr > 190 && yg > 160 && yb < 130, `Yellow stone_brick must be sunny yellow (not olive/grey), got ${[yr, yg, yb]}`)

  const orangeChecker = buildTintedTextureDef(TEXTURE_PRESET_BY_ID.checker, COLORS[9])
  const checkerGrid = compileTextureRows(orangeChecker)
  assert.ok(checkerGrid.flat().includes('#ffffff'), 'Orange checker must keep crisp white squares')
  const [ocr, ocg, ocb] = avgRgb(orangeChecker)
  assert.ok(ocr > ocb + 60 && ocg > ocb, 'Orange checker dark squares must be orange, not black/grey')

  for (const fixedId of ['red_brick', 'gold_block', 'emerald', 'grass', 'leaves', 'oak_plank']) {
    const fixed = TEXTURE_PRESET_BY_ID[fixedId]
    assert.equal(buildTintedTextureDef(fixed, COLORS[11]), fixed, `Fixed-color preset ${fixedId} must not be recolored`)
  }
  for (const tid of TINTABLE_TEXTURE_IDS) {
    assert.ok(TEXTURE_PRESET_BY_ID[tid], `Tintable preset ${tid} must exist`)
  }

  const lum = (hexNum) => {
    const r = (hexNum >> 16) & 255, g = (hexNum >> 8) & 255, b = hexNum & 255
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  for (const t of THEME_LIST) {
    if (t.id === 'space') {
      assert.ok(lum(t.ground) > 18 && lum(t.ground) < 45, `${t.name} deck should be deep starry indigo (#14193b), not black or noisy bright blue`)
    } else {
      assert.ok(lum(t.ground) > 65, `${t.name} ground must be bright and cheerful, not a dark charcoal void`)
    }
    assert.ok(typeof t.sidewalk === 'number', `${t.name} must define a sidewalk accent color`)
    assert.equal(t.trainTexture, '', `${t.name} trains must default to clean solid colors`)
  }
  assert.equal(THEME_BY_ID.city.ground, 0x4ade80, 'Subway City lawn must be sunlit solid green #4ade80')
  assert.equal(THEME_BY_ID.city.trackBed, 0x7b8794, 'Subway City track bed must be medium-slate #7b8794')
  assert.equal(THEME_BY_ID.city.sidewalk, 0xe5e7eb, 'Subway City sidewalks must be light concrete #e5e7eb')
  assert.equal(THEME_BY_ID.candy.ground, 0xfbcfe8, 'Candy Express ground must be creamy pastel pink #fbcfe8')
  assert.equal(THEME_BY_ID.dino.ground, 0x43b548, 'Dino Jungle grass must be rich sunlit green #43b548')
  assert.equal(THEME_BY_ID.dino.trackBed, 0xa16207, 'Dino Jungle track bed must be warm earthy #a16207')
  assert.equal(THEME_BY_ID.space.ground, 0x14193b, 'Space Station deck must be deep starry indigo #14193b')
  assert.equal(THEME_BY_ID.space.rail, 0x22d3ee, 'Space Station rails must be glowing neon cyan')
  assert.equal(THEME_LIST.find((t) => t.id === 'dino').sky, 0x7dd3fc, 'Dino Jungle must have a sunny blue sky')

  // EditCraft 3D's textured crayon definition stays untouched (still 16×16 textured grain).
  const ecCrayon = resolveTextureDef('', 1)
  assert.equal(ecCrayon.isCrayon, true, 'EditCraft resolveTextureDef must keep textured crayon grain')
  assert.equal(ecCrayon.rows.length, 16)
  assert.equal(ecCrayon.rows[0].length, 16)
}
console.log('✔ Color fidelity verified (14 crayon swatches, hue-preserved tinted presets, fixed presets, clean solid theme palettes, untouched EditCraft crayon grain)')

// ---------------------------------------------------------------------------
// 1c. EditSurf Solid vs Textured Material Cache
// ---------------------------------------------------------------------------
{
  for (const k of ['', null, undefined, 'solid', 'SOLID', 'plain', 'crayon', 'none']) {
    assert.equal(isSolidTextureKey(k), true, `${String(k)} must be treated as solid`)
  }
  for (const k of ['red_brick', 'oak_plank', 'emerald', 'circuit', 'diamond_ore', 'ai:custom']) {
    assert.equal(isSolidTextureKey(k), false, `${k} must be treated as textured`)
  }

  const cache = new SurfMaterialCache()
  for (let c = 1; c <= 14; c++) {
    const mat = cache.getMaterial(c, '')
    assert.ok(!mat.map, `Plain crayon ${c} must have NO pixel grain map`)
    assert.equal(`#${mat.color.getHexString()}`, COLORS[c], `Plain crayon ${c} material.color must match exact hex`)
    assert.equal(cache.getMaterial(c, 'solid'), mat, `'solid' alias must share the clean solid material for crayon ${c}`)
    assert.equal(cache.getTexture(c, ''), null, `Plain crayon ${c} must not allocate a noise texture`)
  }

  const hexMat = cache.getMaterial(1, '', { hex: '#12ab34' })
  assert.ok(!hexMat.map, 'Custom hex solid block must have NO pixel grain map')
  assert.equal(`#${hexMat.color.getHexString()}`, '#12ab34', 'Custom hex solid block must keep exact hex color')

  const glowMat = cache.getMaterial(6, '', { hex: '#22d3ee', emissive: 0x22d3ee, emissiveIntensity: 0.72 })
  assert.ok(!glowMat.map, 'Glowing crystal solid material must have NO pixel grain map')
  assert.equal(glowMat.emissiveIntensity, 0.72)

  assert.equal(TEXTURE_PRESETS.length, 24, 'All 24 Minecraft pixel texture presets must remain available')
  for (const preset of TEXTURE_PRESETS) {
    const mat = cache.getMaterial(2, preset.id)
    assert.ok(mat.map, `Explicit preset ${preset.id} must render with its 16×16 pixel texture`)
    assert.equal(mat.map.magFilter, THREE.NearestFilter)
    assert.equal(mat.map.minFilter, THREE.NearestFilter)
    assert.equal(mat.color.getHexString(), 'ffffff', `Textured preset ${preset.id} uses white base color so baked texels stay accurate`)
  }

  const aiTex = generateLocalAiTexture('neon cyber circuit', 'Tester')
  cache.setCustomTextures({ [aiTex.key]: aiTex })
  const aiMat = cache.getMaterial(3, aiTex.key)
  assert.ok(aiMat.map, `Shared AI texture ${aiTex.key} must render with its pixel texture`)

  cache.dispose()
  assert.equal(cache.materials.size, 0)
  assert.equal(cache.textures.size, 0)
}
console.log('✔ Solid material cache verified (zero-grain crayon/hex blocks + all 24 Minecraft presets & shared AI textures intact)')

// ---------------------------------------------------------------------------
// 2. Segment Fairness Validation
// ---------------------------------------------------------------------------
function courseWith(laneRows, powerups = {}) {
  const base = createEmptyCourse(Math.max(8, laneRows.length + 2))
  laneRows.forEach((lanes, i) => {
    base.segments[i] = { lanes, powerup: powerups[i] || 'none', powerupLane: 1 }
  })
  return base
}

const allBlocked = courseWith([
  ['empty', 'coins', 'empty'],
  ['train', 'train', 'train'],
])
const blockedRes = validateCourse(allBlocked)
assert.equal(blockedRes.valid, false, 'Must reject 3-lane full-height train block')
assert.equal(blockedRes.errors[0].code, 'all_lanes_blocked')

const allMoving = courseWith([
  ['empty', 'coins', 'empty'],
  ['moving_train', 'moving_train', 'moving_train'],
])
assert.equal(validateCourse(allMoving).valid, false, 'Must reject 3-lane moving train wall')

const validMix = courseWith([
  ['empty', 'coins', 'empty'],
  ['train', 'low_barrier', 'high_barrier'],
  ['ramp', 'moving_train', 'coins'],
])
assert.equal(validateCourse(validMix).valid, true, 'Valid mixed obstacles should pass')

const badRoofGap = courseWith([
  ['coins', 'train', 'train'],
  ['train', 'train', 'coins'],
])
assert.equal(validateCourse(badRoofGap).valid, false, 'Must reject 2-lane wall jump from lane 0 to lane 2')

const goodRoofHop = courseWith([
  ['ramp', 'empty', 'coins'],
  ['train', 'low_barrier', 'empty'],
  ['train', 'coins', 'empty'],
  ['empty', 'coins', 'empty'],
])
assert.equal(validateCourse(goodRoofHop).valid, true, 'Ramp -> train roof continuity should pass')

const jetpackWall = courseWith(
  [
    ['coins', 'coins', 'coins'],
    ['train', 'coins', 'train'],
    ['moving_train', 'empty', 'moving_train'],
    ['train', 'train', 'empty'],
  ],
  { 0: 'jetpack' }
)
assert.equal(validateCourse(jetpackWall).valid, true, 'Jetpack flight over mixed walls with non-train lanes should pass')
const allTrainEvenWithJetpack = courseWith(
  [
    ['coins', 'coins', 'coins'],
    ['train', 'train', 'train'],
  ],
  { 0: 'jetpack' }
)
assert.equal(validateCourse(allTrainEvenWithJetpack).valid, false, 'Live server requires >=1 non-train lane per segment even with jetpack')

for (const pc of PRESET_COURSES) {
  const res = validateCourse(pc)
  assert.equal(res.valid, true, `Premade course ${pc.name} must be fair: ${JSON.stringify(res.errors)}`)
}

const rng = makeRng(42)
let prev = null
for (let i = 0; i < 40; i++) {
  const seg = generateEndlessSegment(rng, prev, i / 40)
  const testCourse = courseWith([prev ? prev.lanes : ['empty', 'empty', 'empty'], seg.lanes])
  assert.equal(validateCourse(testCourse).valid, true, `Endless generated segment ${i} must be fair`)
  prev = seg
}
console.log(`✔ Segment fairness validation verified (${PRESET_COURSES.length} premade courses + 40 endless segments + unfair walls rejected)`)

// ---------------------------------------------------------------------------
// 3. Ramp / Roof Height Transitions, Landing, Falling & Coyote Time
// ---------------------------------------------------------------------------
const rampOb = { id: 'r1', type: 'ramp', lane: 1, s: 30, length: TRAIN_LENGTH }
const frontS = 30 - TRAIN_LENGTH / 2
const s0 = getObstacleSurfaceAt(rampOb, frontS)
const sMid = getObstacleSurfaceAt(rampOb, frontS + RAMP_LENGTH / 2)
const sTop = getObstacleSurfaceAt(rampOb, frontS + RAMP_LENGTH)
const sRoof = getObstacleSurfaceAt(rampOb, 30)
assert.equal(s0.height, 0, 'Ramp starts at ground height 0')
assert.ok(Math.abs(sMid.height - TRAIN_HEIGHT / 2) < 1e-6, 'Ramp midpoint must be half train height')
assert.equal(sTop.height, TRAIN_HEIGHT, 'Ramp top must equal train roof height')
assert.equal(sRoof.kind, 'roof')

function mockTrack(obstacles = [], coins = [], powerups = [], finishS = null) {
  return {
    obstacles,
    coins,
    powerups,
    finishS,
    updateMoving(dt) {
      for (const o of obstacles) if (o.type === 'moving_train' && !o.destroyed) o.s -= 7.5 * dt
    },
    getObstaclesInRange: (a, b) => obstacles.filter((o) => !o.destroyed && o.s + TRAIN_LENGTH / 2 >= a && o.s - TRAIN_LENGTH / 2 <= b),
    getCoinsInRange: (a, b) => coins.filter((c) => !c.collected && c.s >= a && c.s <= b),
    getPowerupsInRange: (a, b) => powerups.filter((p) => !p.collected && p.s >= a && p.s <= b),
  }
}

// Run straight up a ramp train onto its roof, then off the back edge.
const rampSim = createRunnerState()
const rampTrack = mockTrack([{ ...rampOb }])
let sawRamp = false
let wasOnRoof = false
let maxRampY = 0
let leftRoof = false
for (let i = 0; i < 300; i++) {
  const evs = stepRunner(rampSim, null, 1 / 60, rampTrack)
  assert.equal(evs.some((e) => e.type === 'crash' || e.type === 'stumble'), false, 'Running up a ramp must never crash or stumble')
  if (rampSim.groundType === 'ramp') sawRamp = true
  if (rampSim.onGround && rampSim.groundType === 'roof') wasOnRoof = true
  if (rampSim.y > maxRampY) maxRampY = rampSim.y
  if (wasOnRoof && rampSim.distance > 30 + TRAIN_LENGTH / 2 && !rampSim.onGround) {
    leftRoof = true
  }
  if (leftRoof && rampSim.onGround && rampSim.groundType === 'ground') break
}
assert.ok(wasOnRoof, 'Runner should stand on the train roof after the ramp')
assert.ok(sawRamp, 'Runner should transition onto ramp surface')
assert.ok(Math.abs(maxRampY - TRAIN_HEIGHT) < 0.05, `Runner should reach roof height ${TRAIN_HEIGHT}, got ${maxRampY}`)
assert.ok(leftRoof, 'Runner should run off the back roof edge and become airborne')
assert.equal(rampSim.groundType, 'ground', 'Runner should land safely back on the ground')

// Jump onto a stationary train roof using Super Sneakers.
const jumpSim = createRunnerState({ sneakersTimer: 9 })
const trainOb = { id: 't1', type: 'train', lane: 1, s: 32, length: TRAIN_LENGTH }
const jumpTrack = mockTrack([trainOb])
let roofLanded = false
let sneakersJumped = false
for (let i = 0; i < 240; i++) {
  if (!sneakersJumped && jumpSim.distance >= 22.2) {
    requestJump(jumpSim)
    sneakersJumped = true
  }
  const evs = stepRunner(jumpSim, null, 1 / 60, jumpTrack)
  if (evs.some((e) => e.type === 'land_roof')) roofLanded = true
  if (roofLanded) break
}
assert.ok(roofLanded, 'Super Sneakers jump should land on stationary train roof')
assert.ok(Math.abs(jumpSim.y - TRAIN_HEIGHT) < 0.05, 'Runner should stand at exact train roof height')

// Roof-hop across a gap onto a following train.
const hopSim = createRunnerState({ y: TRAIN_HEIGHT, onGround: true, distance: 28 })
const hopTrack = mockTrack([
  { id: 'h1', type: 'train', lane: 1, s: 30, length: TRAIN_LENGTH },
  { id: 'h2', type: 'train', lane: 1, s: 45, length: TRAIN_LENGTH },
])
let hopped = false
let hopJumped = false
for (let i = 0; i < 200; i++) {
  if (!hopJumped && hopSim.distance >= 33.2) {
    requestJump(hopSim)
    hopJumped = true
  }
  const evs = stepRunner(hopSim, null, 1 / 60, hopTrack)
  if (evs.some((e) => e.type === 'land_roof' && hopSim.distance > 40)) {
    hopped = true
    break
  }
}
assert.ok(hopped, 'Runner should roof-hop across adjacent train gap and land on following roof')
console.log('✔ Ramp climbing, roof landing, roof-hopping & fall transitions verified')

// ---------------------------------------------------------------------------
// 4. Obstacles, Stumble + Owl Inspector, Hoverboard Shield & Finish Gate
// ---------------------------------------------------------------------------
// Head-on crash into stationary train front.
const crashSim = createRunnerState()
const crashTrack = mockTrack([{ id: 'c1', type: 'train', lane: 1, s: 8, length: TRAIN_LENGTH }])
for (let i = 0; i < 90 && crashSim.status === 'running'; i++) stepRunner(crashSim, null, 1 / 60, crashTrack)
assert.equal(crashSim.status, 'gameover')
assert.equal(crashSim.endReason, 'crash')

// Hoverboard shield saves head-on crash + explodes nearby obstacles.
const shieldSim = createRunnerState({ boards: 1 })
assert.equal(activateHoverboard(shieldSim), true)
assert.equal(shieldSim.boards, 0)
const shieldTrack = mockTrack([
  { id: 's1', type: 'train', lane: 1, s: 8, length: TRAIN_LENGTH },
  { id: 's2', type: 'low_barrier', lane: 0, s: 10, length: 0.5 },
])
for (let i = 0; i < 90 && !shieldTrack.obstacles[0].destroyed; i++) stepRunner(shieldSim, null, 1 / 60, shieldTrack)
assert.equal(shieldSim.status, 'running', 'Hoverboard shield must save the run from a head-on crash')
assert.equal(shieldSim.boardActive, false, 'Shield consumes the active hoverboard')
assert.equal(shieldTrack.obstacles[0].destroyed, true, 'Crash obstacle should be destroyed')
const extraCleared = explodeNearbyObstacles(shieldTrack, shieldSim.distance, 14)
assert.ok(Array.isArray(extraCleared))

// Side-scrape stumble brings Owl Inspector close; second stumble gets caught.
const sideSim = createRunnerState()
const sideTrack = mockTrack([{ id: 'side1', type: 'train', lane: 2, s: 10, length: TRAIN_LENGTH }])
let stumbledOnce = false
for (let i = 0; i < 120; i++) {
  if (i === 28) switchLane(sideSim, 1) // attempt to move into train side while alongside
  const evs = stepRunner(sideSim, null, 1 / 60, sideTrack)
  if (evs.some((e) => e.type === 'stumble')) {
    stumbledOnce = true
    break
  }
}
assert.ok(stumbledOnce, 'Side-scraping a train must trigger a stumble')
assert.equal(sideSim.chaserClose, 1, 'First stumble must bring Owl Inspector close')
assert.equal(sideSim.status, 'running', 'First stumble must not end the run')
sideSim.invincibleTimer = 0
sideSim.stumbleTimer = 0
const second = stepRunner(sideSim, null, 1 / 60, mockTrack([{ id: 'b2', type: 'low_barrier', lane: sideSim.lane, s: sideSim.distance + 0.1, length: 0.5 }]))
assert.equal(sideSim.status, 'gameover', 'Second stumble while Owl Inspector is close must end the run')
assert.equal(sideSim.endReason, 'caught')

// Low barrier jump clears; high barrier roll ducks under.
const lowJumpSim = createRunnerState()
const lowTrack = mockTrack([{ id: 'lb', type: 'low_barrier', lane: 1, s: 6, length: 0.5 }])
let lowHit = false
for (let i = 0; i < 80; i++) {
  if (i === 18) requestJump(lowJumpSim)
  const evs = stepRunner(lowJumpSim, null, 1 / 60, lowTrack)
  if (evs.some((e) => e.type === 'stumble' || e.type === 'crash')) lowHit = true
}
assert.equal(lowHit, false, 'Jumping clears low barrier')
assert.equal(lowJumpSim.status, 'running')

const rollSim = createRunnerState()
const highTrack = mockTrack([{ id: 'hb', type: 'high_barrier', lane: 1, s: 6, length: 0.5 }])
let rollHit = false
for (let i = 0; i < 80; i++) {
  if (i === 18) requestRoll(rollSim)
  const evs = stepRunner(rollSim, null, 1 / 60, highTrack)
  if (evs.some((e) => e.type === 'stumble' || e.type === 'crash')) rollHit = true
}
assert.equal(rollHit, false, 'Rolling ducks under high barrier')
assert.equal(rollSim.status, 'running')

// Moving oncoming train approaches faster than stationary track scroll.
const movTrack = mockTrack([{ id: 'mt', type: 'moving_train', lane: 0, s: 40, length: TRAIN_LENGTH }])
const movSim = createRunnerState()
const startS = movTrack.obstacles[0].s
stepRunner(movSim, null, 0.1, movTrack)
assert.ok(movTrack.obstacles[0].s < startS - 0.3, 'Moving train must roll toward the player')

// My Course finish gate.
const finTrack = createTrack({ mode: 'course', course: PRESET_COURSES[0], seed: 7 })
const finSim = createRunnerState({ distance: finTrack.finishS - 0.1 })
stepRunner(finSim, null, 1 / 60, finTrack)
assert.equal(finSim.status, 'finished')
console.log('✔ Head-on crash, hoverboard shield save/explosion, stumble + Owl Inspector chaser, barriers & finish gate verified')

// ---------------------------------------------------------------------------
// 4b. World Lifecycle Regression: Restarts, Coin/Magnet/Jetpack Cleanup & Mode/Theme Switches
// ---------------------------------------------------------------------------
function createHeadlessWorld(themeId = 'city') {
  const world = Object.create(EditSurfWorld3D.prototype)
  world.cache = new SurfMaterialCache()
  world.themeId = themeId
  world.track = null
  world.simState = null
  world.playMode = 'endless'
  world.trackObjGroup = new THREE.Group()
  world.obstaclePools = { train: [], ramp: [], moving_train: [], low_barrier: [], high_barrier: [] }
  world.coinPool = []
  world.powerupPools = { jetpack: [], magnet: [], sneakers: [], multiplier: [], board: [] }
  world.particles = []
  world.finishGate = new THREE.Group()
  world.finishGate.visible = false
  world.clock = new THREE.Timer()
  world._prevFrameDist = 0
  world.scene = new THREE.Scene()
  world.groundMat = new THREE.MeshLambertMaterial()
  world.bedMat = new THREE.MeshLambertMaterial()
  world.railMat = new THREE.MeshLambertMaterial()
  world.sleeperMat = new THREE.MeshLambertMaterial()
  world.sidewalkMat = new THREE.MeshLambertMaterial()
  world.spaceBorderGroup = new THREE.Group()
  world.starfield = new THREE.Points()
  world.hemi = new THREE.HemisphereLight()
  world.sun = new THREE.DirectionalLight()
  world.fill = new THREE.DirectionalLight()
  world.sceneryGroup = new THREE.Group()
  world.scenerySlots = []
  world._sceneryThemeId = null
  world.setTheme(themeId)
  return world
}

function wireTrackToWorld(track, sim, world, playMode = 'endless') {
  track.onReleaseObstacle = (ob) => world._releaseObstacle(ob)
  track.onReleaseCoin = (c) => world._releaseCoin(c)
  track.onReleasePowerup = (p) => world._releasePowerup(p)
  sim.finishS = track.finishS
  world.setSimState(sim)
  world.setTrack(track, playMode)
  world.clearTrackObjects()
}

function stepGameFrame(world, sim, track, dt = 1 / 60, elapsed = 0) {
  if (sim.status === 'running') {
    track.ensureAhead?.(sim.distance, sim.jetpackTimer > 0)
    track.pruneBehind?.(sim.distance)
    stepRunner(sim, null, dt, track)
  }
  world._syncTrackObjects(sim, dt, elapsed)
}

function assertNoZombieMeshes(world, sim, label) {
  const { track } = world
  world._syncTrackObjects(sim, 0, 0)
  const expected = new Set()
  const dist = sim.distance
  for (const ob of track.obstacles) {
    if (ob.destroyed) {
      assert.equal(ob._mesh ?? null, null, `${label}: destroyed obstacle ${ob.id} must not retain a mesh`)
      continue
    }
    const z = dist - ob.s
    if (z >= -175 && z <= 24) {
      assert.ok(ob._mesh, `${label}: visible obstacle ${ob.id} missing mesh`)
      expected.add(ob._mesh)
    } else {
      assert.equal(ob._mesh ?? null, null, `${label}: off-window obstacle ${ob.id} must be pooled`)
    }
  }
  for (const c of track.coins) {
    if (c.collected) {
      assert.equal(c._mesh ?? null, null, `${label}: collected coin ${c.id} must release its mesh`)
      continue
    }
    const z = dist - c.s
    if (z >= -175 && z <= 10) {
      assert.ok(c._mesh, `${label}: visible coin ${c.id} missing mesh`)
      expected.add(c._mesh)
    } else {
      assert.equal(c._mesh ?? null, null, `${label}: off-window coin ${c.id} must be pooled`)
    }
  }
  for (const p of track.powerups) {
    if (p.collected) {
      assert.equal(p._mesh ?? null, null, `${label}: collected powerup ${p.id} must release its mesh`)
      continue
    }
    const z = dist - p.s
    if (z >= -175 && z <= 10) {
      assert.ok(p._mesh, `${label}: visible powerup ${p.id} missing mesh`)
      expected.add(p._mesh)
    } else {
      assert.equal(p._mesh ?? null, null, `${label}: off-window powerup ${p.id} must be pooled`)
    }
  }
  assert.equal(world.trackObjGroup.children.length, expected.size, `${label}: trackObjGroup child count must equal active track meshes (no zombies)`)
  for (const child of world.trackObjGroup.children) {
    assert.ok(expected.has(child), `${label}: orphaned mesh found in trackObjGroup`)
  }
  const pooled = [
    ...world.coinPool,
    ...Object.values(world.obstaclePools).flat(),
    ...Object.values(world.powerupPools).flat(),
  ]
  for (const m of pooled) {
    assert.equal(m.parent, null, `${label}: pooled mesh must not remain attached to scene`)
    assert.equal(m.visible, false, `${label}: pooled mesh must be hidden`)
  }
}

// 4b-i. Repeated crash -> Play Again restart cycles: IDs, coin motion, zero leaks, collection advances.
{
  const world = createHeadlessWorld('city')
  let prevTrack = null
  for (let run = 1; run <= 5; run++) {
    const sim = createRunnerState()
    const track = createTrack({ mode: 'endless', seed: 1000 + run })
    wireTrackToWorld(track, sim, world, 'endless')
    assertNoZombieMeshes(world, sim, `Run ${run} start`)

    const ids = new Set()
    for (const item of [...track.obstacles, ...track.coins, ...track.powerups]) {
      assert.ok(!ids.has(item.id), `Run ${run}: duplicate id ${item.id}`)
      ids.add(item.id)
    }
    if (prevTrack) {
      for (const item of [...prevTrack.obstacles, ...prevTrack.coins, ...prevTrack.powerups]) {
        assert.equal(item._mesh ?? null, null, `Run ${run}: previous run item ${item.id} still holds a mesh`)
      }
    }

    // Place a guaranteed coin line in the clear starting zone (s < 26) so collection is deterministic on every seed.
    for (let k = 0; k < 3; k++) {
      track.coins.push({ id: `restart-coin-${k}`, lane: 1, s: 8 + k * 2, y: 0.95, collected: false, magnetized: false })
    }
    let prevZ = new Map()
    for (let frame = 0; frame < 240 && sim.status === 'running'; frame++) {
      stepGameFrame(world, sim, track, 1 / 60, frame / 60)
      assertNoZombieMeshes(world, sim, `Run ${run} frame ${frame}`)
      for (const c of track.coins) {
        if (!c._mesh) continue
        const z = c._mesh.position.z
        if (prevZ.has(c.id)) {
          assert.ok(z > prevZ.get(c.id) + 0.01, `Run ${run}: coin ${c.id} froze at z=${z.toFixed(3)}`)
        }
        prevZ.set(c.id, z)
      }
    }
    assert.ok(sim.coins > 0, `Run ${run}: coin collection must advance after restart (got ${sim.coins})`)

    // Crash into a head-on train and restart.
    sim.status = 'gameover'
    sim.endReason = 'crash'
    world.triggerShake?.(0.75)
    prevTrack = track
  }
  world.cache.dispose()
}
console.log('✔ Repeated restart cycles verified (unique IDs, 100% coins moving, 0 zombie meshes, collection advancing after every restart)')

// 4b-ii. Magnet attraction in all 3 lanes, mid-flight magnet expiry, and Jetpack sky coin cleanup.
{
  const world = createHeadlessWorld('city')
  for (let lane = 0; lane < 3; lane++) {
    const sim = createRunnerState({ lane, x: LANE_X[lane], magnetTimer: 0.2 })
    const adjacent = lane === 0 ? 1 : lane - 1
    const coins = [
      { id: `m${lane}-a`, lane, s: 2.2, y: 0.95, collected: false, magnetized: false },
      { id: `m${lane}-b`, lane: adjacent, s: 3.1, y: 0.95, collected: false, magnetized: false },
      { id: `m${lane}-c`, lane: adjacent, s: -0.8, y: 1.0, collected: false, magnetized: false },
    ]
    const track = createTrack({ mode: 'endless', seed: 300 + lane })
    track.obstacles.length = 0
    track.coins.length = 0
    track.powerups.length = 0
    track.coins.push(...coins)
    wireTrackToWorld(track, sim, world, 'endless')
    let elapsed = 0
    for (let frame = 0; frame < 120; frame++) {
      elapsed += 1 / 60
      stepGameFrame(world, sim, track, 1 / 60, elapsed)
    }
    assert.equal(sim.coins, 3, `Magnet (lane ${lane}, expiring mid-flight) must collect all 3 nearby coins, got ${sim.coins}`)
    for (const c of coins) {
      assert.equal(c.collected, true, `Magnet (lane ${lane}): ${c.id} must be collected`)
      assert.ok(!track.coins.includes(c), `Magnet (lane ${lane}): collected coin ${c.id} must be pruned from track`)
    }
    assertNoZombieMeshes(world, sim, `Magnet lane ${lane}`)
    assert.equal(getCoinWorldX({ lane, magnetized: false }), LANE_X[lane])
    assert.equal(getCoinWorldX({ lane: 1, magnetized: true, x: 0.25 }), 0.25)
    assert.ok(Math.abs(LANE_WIDTH - 2.4) < 1e-9)
  }

  // Jetpack flight collects sky coins and leaves zero meshes behind after expiry & restart.
  const jetWorld = createHeadlessWorld('space')
  const jetSim = createRunnerState()
  const jetTrack = createTrack({ mode: 'endless', seed: 77 })
  wireTrackToWorld(jetTrack, jetSim, jetWorld, 'endless')
  applyPowerup(jetSim, 'jetpack')
  let jetElapsed = 0
  let sawSkyCoin = false
  for (let frame = 0; frame < 600 && jetSim.status === 'running'; frame++) {
    jetElapsed += 1 / 60
    stepGameFrame(jetWorld, jetSim, jetTrack, 1 / 60, jetElapsed)
    if (jetTrack.coins.some((c) => (c.y ?? 0) > JETPACK_HEIGHT - 0.6)) sawSkyCoin = true
    if (jetSim.jetpackTimer <= 0 && frame > 480) break
  }
  assert.ok(sawSkyCoin, 'Jetpack flight must spawn sky coins')
  assert.ok(jetSim.coins > 0, 'Jetpack flight must collect coins')
  assertNoZombieMeshes(jetWorld, jetSim, 'Jetpack flight')
  const oldJetItems = [...jetTrack.obstacles, ...jetTrack.coins, ...jetTrack.powerups]
  const nextSim = createRunnerState()
  const nextTrack = createTrack({ mode: 'endless', seed: 78 })
  wireTrackToWorld(nextTrack, nextSim, jetWorld, 'endless')
  for (const item of oldJetItems) assert.equal(item._mesh ?? null, null, 'Jetpack restart must release every old coin/obstacle/powerup mesh')
  assertNoZombieMeshes(jetWorld, nextSim, 'Post-jetpack restart')
  jetWorld.cache.dispose()
  world.cache.dispose()
}
console.log('✔ Magnet (all 3 lanes + mid-flight expiry) & Jetpack sky-coin collection/cleanup verified')

// 4b-iii. Endless <-> My Course mode switches, finish gate -> Play Again, and mid-run theme switches.
{
  const world = createHeadlessWorld('city')
  let sim = createRunnerState()
  let track = createTrack({ mode: 'endless', seed: 5 })
  wireTrackToWorld(track, sim, world, 'endless')
  assert.equal(world.finishGate.visible, false, 'Endless mode must hide finish gate')

  for (let frame = 0; frame < 90; frame++) stepGameFrame(world, sim, track, 1 / 60, frame / 60)
  const prevCoinMeshes = track.coins.filter((c) => c._mesh).map((c) => c._mesh)

  // Switch to My Course mid-run (Studio/Course -> Run My Course).
  sim = createRunnerState()
  track = createTrack({ mode: 'course', course: PRESET_COURSES[0], seed: 9 })
  wireTrackToWorld(track, sim, world, 'course')
  assert.equal(world.finishGate.visible, true, 'Course mode must show finish gate')
  for (const m of prevCoinMeshes) assert.notEqual(m.parent, world.trackObjGroup, 'Endless -> Course must detach all endless coin meshes')
  assertNoZombieMeshes(world, sim, 'Endless -> Course')

  // Mid-run theme switches: coins keep moving and zero meshes leak.
  let elapsed = 2
  for (const themeId of ['candy', 'dino', 'space', 'city']) {
    world.setTheme(themeId)
    assert.equal(world.themeId, themeId)
    const sceneryCount = world.sceneryGroup.children.length
    world.setTheme(themeId)
    assert.equal(world.sceneryGroup.children.length, sceneryCount, 'Re-applying same theme must not duplicate scenery')
    const before = new Map(track.coins.filter((c) => c._mesh).map((c) => [c.id, c._mesh.position.z]))
    for (let frame = 0; frame < 30; frame++) {
      elapsed += 1 / 60
      stepGameFrame(world, sim, track, 1 / 60, elapsed)
    }
    assertNoZombieMeshes(world, sim, `Theme switch ${themeId}`)
    for (const [id, z0] of before) {
      const c = track.coins.find((x) => x.id === id)
      if (c?._mesh) assert.ok(c._mesh.position.z > z0 + 1, `Theme ${themeId}: coin ${id} must keep moving after theme switch`)
    }
  }

  // Reach finish gate -> Course Complete -> Play Again -> Endless Mix.
  sim.distance = track.finishS - 0.05
  stepGameFrame(world, sim, track, 1 / 60, elapsed)
  assert.equal(sim.status, 'finished', 'Course run must finish at the finish gate')
  sim = createRunnerState()
  track = createTrack({ mode: 'endless', seed: 11 })
  wireTrackToWorld(track, sim, world, 'endless')
  assert.equal(world.finishGate.visible, false, 'Course -> Endless Mix must hide finish gate')
  for (let frame = 0; frame < 120; frame++) stepGameFrame(world, sim, track, 1 / 60, elapsed + frame / 60)
  assert.ok(sim.coins > 0 || sim.distance > 15, 'Endless Mix after course finish must advance cleanly')
  assertNoZombieMeshes(world, sim, 'Course -> Endless Mix')
  world.cache.dispose()
}
console.log('✔ Mode switches (Endless <-> My Course, finish -> Play Again) & mid-run theme switches verified (0 stuck/zombie meshes)')

// ---------------------------------------------------------------------------
// 5. Lossless EDITSURF1: Share Codes (incl. embedded custom AI textures)
// ---------------------------------------------------------------------------
const sortBlocks = (arr) => [...arr].sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z)

for (const r of PRESET_RUNNERS) {
  const code = encodeSurfShareCode({ kind: 'runner', name: r.name, theme: 'city', runner: r.blocks })
  assert.ok(code.startsWith('EDITSURF1:'))
  const dec = decodeSurfShareCode(code)
  assert.equal(dec.ok, true, `Failed to decode runner ${r.name}`)
  assert.deepEqual(sortBlocks(dec.pack.runner), sortBlocks(r.blocks))
}
for (const b of PRESET_BOARDS) {
  const code = encodeSurfShareCode({ kind: 'board', name: b.name, theme: 'candy', board: b.blocks })
  const dec = decodeSurfShareCode(code)
  assert.equal(dec.ok, true)
  assert.deepEqual(sortBlocks(dec.pack.board), sortBlocks(b.blocks))
}
for (const c of PRESET_COURSES) {
  const code = encodeSurfShareCode({ kind: 'course', name: c.name, theme: c.theme, course: c })
  const dec = decodeSurfShareCode(code)
  assert.equal(dec.ok, true)
  assert.deepEqual(dec.pack.course.segments, c.segments)
}

const customTex = generateLocalAiTexture('emerald dragon scales', 'Tester')
const fullPack = {
  kind: 'pack',
  name: 'Dragon Surf Pack',
  theme: 'dino',
  author: 'Alice',
  runner: normalizeStudioBlocks([
    { x: 0, y: 6, z: 0, shape: 'box', color: 3, rot: 0, texture: customTex.key, part: 'head' },
    { x: 0, y: 4, z: 0, shape: 'box', color: 3, rot: 0, texture: 'leaves', part: 'body' },
    { x: -2, y: 4, z: 0, shape: 'box', color: 4, rot: 0, part: 'armL' },
    { x: 2, y: 4, z: 0, shape: 'box', color: 4, rot: 0, part: 'armR' },
    { x: -1, y: 1, z: 0, shape: 'box', color: 2, rot: 0, part: 'legL' },
    { x: 1, y: 1, z: 0, shape: 'box', color: 2, rot: 0, part: 'legR' },
  ], RUNNER_GRID),
  board: PRESET_BOARDS[0].blocks,
  train: TRAIN_STYLES[2],
  course: PRESET_COURSES[1],
  customTextures: { [customTex.key]: customTex },
}
const fullCode = encodeSurfShareCode(fullPack, fullPack.customTextures)
const importCache = {}
const fullDec = decodeSurfShareCode(fullCode, importCache)
assert.equal(fullDec.ok, true)
assert.deepEqual(sortBlocks(fullDec.pack.runner), sortBlocks(fullPack.runner))
assert.deepEqual(sortBlocks(fullDec.pack.board), sortBlocks(fullPack.board))
assert.equal(fullDec.pack.train.styleId, 'dino')
assert.deepEqual(fullDec.pack.course.segments, fullPack.course.segments)
assert.ok(importCache[customTex.key], 'Embedded custom AI texture must be imported on decode')
assert.deepEqual(importCache[customTex.key].rows, customTex.rows)
assert.equal(decodeSurfShareCode('EDITCRAFT1:abc').ok, false, 'Must reject EDITCRAFT1 prefix')
assert.equal(decodeSurfShareCode('EDITSURF1:!!!not-base64').ok, false, 'Must reject malformed payload')
console.log('✔ Lossless EDITSURF1: share-code round-trips verified (6 runners, 6 boards, 4 courses, full AI-textured pack)')

// ---------------------------------------------------------------------------
// 6. Deterministic Offline AI Generator + Exact Backend API Contract
// ---------------------------------------------------------------------------
for (const kind of ['pack', 'runner', 'board', 'train', 'course']) {
  for (const theme of ['auto', 'city', 'candy', 'dino', 'space']) {
    const a = generateLocalSurf('pink candy cat surfer with rainbow rocket board', kind, theme, 'Kid')
    const b = generateLocalSurf('pink candy cat surfer with rainbow rocket board', kind, theme, 'Kid')
    assert.deepEqual(a, b, `Offline AI (${kind}/${theme}) must be deterministic`)
    assert.ok(THEME_IDS.has(a.theme))
    if (a.runner) {
      assert.ok(a.runner.length >= 20 && a.runner.length <= MAX_RUNNER_BLOCKS)
      assert.ok(a.runner.every((b) => b.y >= 0 && b.y <= 6 && SURF_SHAPE_IDS.has(b.shape)))
    }
    if (a.board) {
      assert.ok(a.board.length >= 10 && a.board.length <= MAX_BOARD_BLOCKS)
      assert.ok(a.board.every((b) => b.z >= -5 && b.z <= 5 && SURF_SHAPE_IDS.has(b.shape)))
    }
    if (a.train) assert.ok(a.train.primary >= 1 && a.train.primary <= 14)
    if (a.course) assert.equal(validateCourse(a.course).valid, true, `AI course (${theme}) must be fair`)
  }
}

// ---------------------------------------------------------------------------
// 6b. Live Wire Block & Pack Serialization (hex c, shape s, caps, segments)
// ---------------------------------------------------------------------------
{
  const rampBlk = { x: 1, y: 0, z: -2, shape: 'wedge', color: 2, rot: 0, texture: 'metal_plate' }
  const wire = serializeWireBlocks([rampBlk, { x: 0, y: 0, z: 0, shape: 'glass', color: 4 }], RUNNER_GRID)
  assert.deepEqual(wire[0], { x: 1, y: 0, z: -2, s: 'ramp', c: '#42a5f5', t: 'metal_plate' })
  assert.equal(wire[1].s, 'box', 'Unsupported shapes must map to box on wire')
  const back = normalizeWireBlocks(wire, RUNNER_GRID)
  assert.equal(back[0].shape, 'wedge')
  assert.equal(back[0].hexColor, '#42a5f5')
  assert.equal(back[0].color, 2)
  assert.equal(hexToCrayonIndex('#42a5f5'), 2)
  assert.equal(crayonIndexToHex(2), '#42a5f5')

  // Oversized input must be capped to 48 runner / 32 board blocks.
  const oversized = serializeSurfPack({
    kind: 'pack',
    name: 'Cap Test',
    theme: 'city',
    runner: Array.from({ length: 80 }, (_, i) => ({ x: (i % 7) - 3, y: Math.floor(i / 7) % 9, z: 0, shape: 'box', color: 1 })),
    board: Array.from({ length: 60 }, (_, i) => ({ x: (i % 7) - 3, y: 0, z: (Math.floor(i / 7) % 11) - 5, shape: 'box', color: 2 })),
    train: TRAIN_STYLES[0],
    course: PRESET_COURSES[0],
  })
  assert.equal(oversized.v, 1)
  assert.ok(HEX_RE_TEST(oversized.sky) && HEX_RE_TEST(oversized.ground))
  assert.ok(oversized.runner.blocks.length <= MAX_RUNNER_BLOCKS && oversized.runner.blocks.length > 0)
  assert.ok(oversized.board.blocks.length <= MAX_BOARD_BLOCKS && oversized.board.blocks.length > 0)
  assert.ok(oversized.runner.blocks.every((b) => b.y >= 0 && b.y <= 6 && typeof b.c === 'string'))
  assert.equal(oversized.train.primaryColor, '#42a5f5')
  assert.equal(oversized.train.accentColor, '#fdd835')
  assert.equal(oversized.segments[0].powerup, null)
  assert.ok(Array.isArray(oversized.segments[0].lanes) && oversized.segments[0].lanes.length === 3)
}
function HEX_RE_TEST(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v) }

// Mock fetch + localStorage to verify exact /api/v1/surf/* backend contract.
const calls = []
const storeMap = new Map()
globalThis.localStorage = {
  getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
  setItem: (k, v) => storeMap.set(k, String(v)),
  removeItem: (k) => storeMap.delete(k),
}
const origFetch = globalThis.fetch
globalThis.fetch = async (url, opts = {}) => {
  const body = opts.body ? JSON.parse(opts.body) : null
  calls.push({ url, method: opts.method, headers: opts.headers, body })
  const path = String(url)
  let payload = {}
  if (path.endsWith('/auth/device')) payload = { token: 'tok_surf_123', player_id: 'p1' }
  else if (path.endsWith('/surf/ai/build')) {
    payload = {
      available: true,
      source: 'deepseek',
      name: 'Server Bot',
      kind: 'runner',
      theme: 'space',
      pack: {
        v: 1,
        name: 'Server Bot',
        theme: 'space',
        sky: '#1e1b4b',
        ground: '#334155',
        runner: { name: 'Server Bot', blocks: [{ x: 0, y: 4, z: 0, s: 'box', c: '#42a5f5' }, { x: 0, y: 6, z: 0, s: 'cone', c: '#fafafa' }] },
        board: { name: 'Deck', blocks: [{ x: 0, y: 0, z: 0, s: 'slab', c: '#00bcd4' }] },
        train: { name: 'Astro', primaryColor: '#fafafa', accentColor: '#9c27b0', texture: 'space_hull', stripeTexture: 'circuit' },
        segments: [{ lanes: ['coins', 'empty', 'low_barrier'], powerup: null, coinHeight: 'low' }],
      },
    }
  } else if (path.endsWith('/surf/world/feed')) payload = { items: [] }
  else payload = { id: 7, ok: true }
  return { ok: true, status: 200, text: async () => JSON.stringify(payload) }
}

try {
  const aiRes = await requestAiSurf({ prompt: 'space robot', kind: 'runner', theme: 'space', displayName: 'Tester' })
  assert.equal(aiRes.ok, true)
  assert.equal(aiRes.available, true)
  assert.equal(aiRes.pack.runner.length, 2)
  assert.equal(aiRes.pack.runner[0].hexColor, '#42a5f5')
  assert.equal(aiRes.pack.runner[1].shape, 'cone')
  assert.equal(aiRes.pack.board.length, 1)

  await publishSurfPack({ name: 'My Pack', authorName: 'Tester', theme: 'city', kind: 'pack', pack: fullPack })
  await fetchSurfWorldFeed({ sort: 'likes', theme: 'candy', limit: 12, offset: 4 })
  await likeSurfItem(7)
  await unlikeSurfItem(7)
  await deleteSurfItem(7)

  const byPath = (suffix) => calls.find((c) => c.url.endsWith(suffix))
  assert.equal(byPath('/api/v1/auth/device').body.game, 'editsurf')
  assert.deepEqual(byPath('/api/v1/surf/ai/build').body, { prompt: 'space robot', kind: 'runner', theme: 'space' })
  assert.equal(byPath('/api/v1/surf/ai/build').headers.Authorization, 'Bearer tok_surf_123')
  const pub = byPath('/api/v1/surf/world/publish').body
  assert.equal(pub.name, 'My Pack')
  assert.equal(pub.authorName, 'Tester')
  assert.equal(pub.theme, 'city')
  assert.equal(pub.kind, 'pack')
  assert.equal(pub.pack.v, 1)
  assert.ok(HEX_RE_TEST(pub.pack.sky) && HEX_RE_TEST(pub.pack.ground))
  assert.ok(Array.isArray(pub.pack.runner.blocks) && Array.isArray(pub.pack.board.blocks))
  assert.ok(Array.isArray(pub.pack.segments))
  assert.deepEqual(byPath('/api/v1/surf/world/feed').body, { sort: 'likes', theme: 'candy', limit: 12, offset: 4 })
  assert.deepEqual(byPath('/api/v1/surf/world/like').body, { id: 7 })
  assert.deepEqual(byPath('/api/v1/surf/world/unlike').body, { id: 7 })
  assert.deepEqual(byPath('/api/v1/surf/world/delete').body, { id: 7 })
  assert.ok(storeMap.has(SURF_DEVICE_STORAGE_KEY))
} finally {
  globalThis.fetch = origFetch
  delete globalThis.localStorage
}
console.log('✔ Deterministic offline AI (25 kind×theme combos), wire serialization & exact /api/v1/surf/* contract verified')

// ---------------------------------------------------------------------------
// 6b. Runner & Owl Inspector Chaser Geometry & Facing Regression Tests
// ---------------------------------------------------------------------------
{
  const cache = new SurfMaterialCache()
  // All 6 preset runners: facial blocks (z > 0) sit on local +Z (Studio front),
  // and Play rig rotation.y = Math.PI aims them forward along -Z (down the tracks).
  for (const preset of PRESET_RUNNERS) {
    const headBlocks = preset.blocks.filter((b) => inferRunnerPart(b) === 'head' && b.y === 5)
    const frontFaceBlocks = headBlocks.filter((b) => b.z > 0)
    const backHeadBlocks = headBlocks.filter((b) => b.z < 0)
    assert.ok(frontFaceBlocks.length >= 2, `${preset.name} must place eyes/face blocks on local +Z`)
    assert.ok(backHeadBlocks.length >= 1, `${preset.name} must have solid back-of-head blocks on local -Z`)

    const playRig = buildRunnerRig(preset.blocks, cache)
    playRig.updateMatrixWorld(true)
    const playFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(playRig.quaternion)
    assert.ok(playFwd.z < -0.99, `${preset.name} Play rig must face forward (-Z), got (${playFwd.x.toFixed(3)}, ${playFwd.z.toFixed(3)})`)

    // Studio mode sets rotation.y = 0 so front face (+Z) faces the Studio camera
    playRig.rotation.y = 0
    playRig.updateMatrixWorld(true)
    const studioFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(playRig.quaternion)
    assert.ok(studioFwd.z > 0.99, `${preset.name} Studio rig must face camera (+Z)`)
  }

  // Owl Inspector chaser: belly, eyes, pupils, beak & cap visor all on local +Z;
  // when oriented in Play mode (rotation.y = Math.PI), faces forward (-Z) chasing the runner.
  const owl = buildOwlInspector(cache)
  owl.updateMatrixWorld(true)
  let headBox = null
  let belly = null
  const faceMeshes = []
  owl.traverse((obj) => {
    if (!obj.isMesh) return
    const f = obj.userData?.feature
    if (f === 'head') headBox = obj
    else if (f === 'belly') belly = obj
    else if (['eye', 'pupil', 'beak', 'visor', 'face'].includes(f)) faceMeshes.push(obj)
  })
  assert.ok(headBox, 'Owl Inspector must tag head mesh')
  assert.ok(belly, 'Owl Inspector must tag belly mesh')
  assert.ok(faceMeshes.length >= 6, 'Owl Inspector must tag eyes, pupils, brows, beak & cap visor')

  const headCenter = new THREE.Box3().setFromObject(headBox).getCenter(new THREE.Vector3())
  const bellyCenter = new THREE.Box3().setFromObject(belly).getCenter(new THREE.Vector3())
  assert.ok(bellyCenter.z > 0.2, `Owl Inspector belly must be on front (+Z), got z=${bellyCenter.z.toFixed(3)}`)
  for (const m of faceMeshes) {
    const mc = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3())
    assert.ok(
      mc.z > headCenter.z + 0.1,
      `Owl Inspector ${m.userData.feature} (z=${mc.z.toFixed(3)}) must be strictly on front (+Z) of head (z=${headCenter.z.toFixed(3)})`
    )
  }

  // Play-mode chaser orientation (rotated by PI so it chases toward -Z, NOT staring backward at camera)
  owl.rotation.y = Math.PI
  owl.updateMatrixWorld(true)
  const owlPlayFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(owl.quaternion)
  assert.ok(owlPlayFwd.z < -0.99, `Owl Inspector Play forward must align with -Z (chasing runner), got z=${owlPlayFwd.z.toFixed(3)}`)
  const worldHeadC = new THREE.Box3().setFromObject(headBox).getCenter(new THREE.Vector3())
  const worldEyes = faceMeshes.filter((m) => m.userData.feature === 'eye')
  for (const eye of worldEyes) {
    const ec = new THREE.Box3().setFromObject(eye).getCenter(new THREE.Vector3())
    assert.ok(ec.z < worldHeadC.z - 0.1, 'In Play mode, Owl Inspector eyes must face forward (-Z) toward runner, NOT backward toward camera (+Z)')
  }

  cache.dispose()
}
console.log('✔ EditSurf runner (all 6 presets) & Owl Inspector chaser front-facing geometry & Play/Studio alignment verified')

// ---------------------------------------------------------------------------
// 7. Optional --live round-trip against the deployed EditSurf backend
// ---------------------------------------------------------------------------
if (process.argv.includes('--live')) {
  const livePrompt = `verify bot ${Date.now().toString(36)}`
  const ai = await requestAiSurf({ prompt: livePrompt, kind: 'pack', theme: 'city', displayName: 'VerifyBot' })
  assert.equal(ai.ok && ai.available, true, `Live AI build failed: ${ai.error}`)
  assert.ok(ai.pack.runner.length >= 1 && ai.pack.runner.length <= MAX_RUNNER_BLOCKS)
  assert.ok(ai.pack.board.length >= 1 && ai.pack.board.length <= MAX_BOARD_BLOCKS)
  assert.ok(ai.pack.runner.every((b) => b.y >= 0 && b.y <= 6 && SURF_SHAPE_IDS.has(b.shape)))
  assert.ok(validateCourse(ai.pack.course).valid, 'Live AI course must pass fairness validation')

  const pub = await publishSurfPack({
    name: `Verify ${Date.now().toString(36)}`,
    authorName: 'VerifyBot',
    theme: 'city',
    kind: 'pack',
    pack: {
      runnerName: ai.pack.runnerName,
      boardName: ai.pack.boardName,
      runner: ai.pack.runner,
      board: ai.pack.board,
      train: ai.pack.train,
      course: ai.pack.course,
    },
  })
  assert.equal(pub.ok, true, `Live publish failed: ${pub.error}`)
  assert.ok(Number.isInteger(pub.id), 'Live publish must return an integer id')

  const feed = await fetchSurfWorldFeed({ sort: 'newest', theme: 'all', limit: 10, offset: 0 })
  assert.equal(feed.ok, true)
  const found = feed.items.find((it) => it.id === pub.id)
  assert.ok(found, 'Published pack must appear in live world feed')
  assert.equal(found.pack.runner.length, ai.pack.runner.length)

  const liked = await likeSurfItem(pub.id)
  assert.equal(liked.ok, true, `Live like failed: ${liked.error}`)
  const unliked = await unlikeSurfItem(pub.id)
  assert.equal(unliked.ok, true, `Live unlike failed: ${unliked.error}`)
  const del = await deleteSurfItem(pub.id)
  assert.equal(del.ok, true, `Live delete failed: ${del.error}`)
  console.log(`✔ LIVE backend round-trip verified (AI build -> publish id=${pub.id} -> feed -> like -> unlike -> delete)`)
}

console.log('=== ALL EDITSURF 3D CHECKS PASSED ===')
