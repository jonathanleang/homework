#!/usr/bin/env node
/**
 * EditCraft 3D — Pure Node Automated Verification Suite
 * Validates presets, transforms, vehicle physics across all realms,
 * AI local fallback prompts & edit commands, and lossless EDITCRAFT1 share codes.
 */
import assert from 'node:assert/strict'
import {
  GRID_MIN_X, GRID_MAX_X, GRID_MIN_Y, GRID_MAX_Y, GRID_MIN_Z, GRID_MAX_Z,
  SHAPE_LIST, SHAPE_IDS,
  normalizeBlocks, rotateBlocksY, mirrorBlocksX, suggestRealm, buildShapeIconSvg,
} from '../src/lib/editcraft/shapes.js'
import { PRESET_BLUEPRINTS } from '../src/lib/editcraft/presets.js'
import { DT, createSimState, stepSim } from '../src/lib/editcraft/vehiclePhysics.js'
import { generateLocalCraft } from '../src/lib/editcraft/aiFallback.js'
import { encodeShareCode, decodeShareCode } from '../src/lib/editcraft/storage.js'

console.log('=== EditCraft 3D Verification ===')

// 1. Shape catalog & SVG icons
assert.equal(SHAPE_LIST.length, 14, 'Expected 14 primitive 3D shapes')
for (const s of SHAPE_LIST) {
  const svg = buildShapeIconSvg(s.id, s.defaultColor)
  assert.ok(svg.startsWith('<svg') && svg.includes('</svg>'), `Invalid SVG icon for ${s.id}`)
}
console.log('✔ 14 primitive shapes + isometric hotbar SVG icons verified')

// 2. All 8 premade 3D blueprints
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
  for (const blk of bp.blocks) {
    assert.ok(blk.x >= GRID_MIN_X && blk.x <= GRID_MAX_X, `${bp.name} x out of bounds: ${blk.x}`)
    assert.ok(blk.y >= GRID_MIN_Y && blk.y <= GRID_MAX_Y, `${bp.name} y out of bounds: ${blk.y}`)
    assert.ok(blk.z >= GRID_MIN_Z && blk.z <= GRID_MAX_Z, `${bp.name} z out of bounds: ${blk.z}`)
    assert.ok(SHAPE_IDS.has(blk.shape), `${bp.name} invalid shape: ${blk.shape}`)
    assert.ok(blk.color >= 1 && blk.color <= 14, `${bp.name} invalid color: ${blk.color}`)
  }
  const suggested = suggestRealm(bp.blocks)
  assert.equal(
    suggested,
    expectedRealms[bp.id],
    `${bp.name} suggestRealm expected ${expectedRealms[bp.id]}, got ${suggested}`
  )
}
console.log(`✔ All 8 premade 3D blueprints valid (${PRESET_BLUEPRINTS.map((b) => `${b.name}:${b.blocks.length}`).join(', ')})`)

// 3. Transform round-trips (rotate 4x, mirror 2x)
const buggy = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-buggy')
const sortBlocks = (arr) =>
  [...arr].sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z)
const rot4 = rotateBlocksY(rotateBlocksY(rotateBlocksY(rotateBlocksY(buggy.blocks, 1), 1), 1), 1)
assert.deepEqual(sortBlocks(rot4), sortBlocks(buggy.blocks), '4x Y-rotation must be identity')
const mir2 = mirrorBlocksX(mirrorBlocksX(buggy.blocks))
assert.deepEqual(sortBlocks(mir2), sortBlocks(buggy.blocks), '2x X-mirror must be identity')
console.log('✔ Rotate & Mirror transform round-trips verified')

// 4. Vehicle physics simulation across Land, Sea, Air, Space, Building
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

// Land: drive forward straight into starter ring at z=16, steer & jump!
const landInputs = Array.from({ length: 160 }, (_, i) => ({
  forward: true,
  left: i > 110 && i < 140,
  up: i === 60,
}))
const landRes = testRealmPhysics('land', 'preset-buggy', landInputs)
assert.ok(landRes.sim.wheelSpin > 5, 'Land wheels should spin forward')
assert.ok(landRes.collected >= 1, `Land buggy should collect starter ring (got ${landRes.collected})`)
assert.ok(Math.abs(landRes.sim.yaw) > 0.1, 'Land steering should change yaw')

// Sea: throttle forward into sea ring at z=18 & bob on waves
const seaInputs = Array.from({ length: 180 }, (_, i) => ({
  forward: true,
  right: i > 120,
}))
const seaRes = testRealmPhysics('sea', 'preset-speedboat', seaInputs)
assert.ok(seaRes.collected >= 1, `Sea boat should collect starter buoy ring (got ${seaRes.collected})`)

// Air: fly forward into air ring at (0, 22, 24) and climb
const airInputs = Array.from({ length: 180 }, (_, i) => ({
  forward: true,
  up: i > 90 && i < 140,
  left: i > 140,
}))
const airRes = testRealmPhysics('air', 'preset-biplane', airInputs)
assert.ok(airRes.sim.propellerSpin > 30, 'Biplane propeller should spin fast')
assert.ok(airRes.sim.y > airRes.startY + 2, 'Biplane should climb when pitching up')
assert.ok(airRes.collected >= 1, `Air biplane should collect sky ring (got ${airRes.collected})`)

// Space: rocket thrust forward into warp hoop at (0, 22, 26) & boost
const spaceInputs = Array.from({ length: 180 }, (_, i) => ({
  forward: true,
  boost: i < 80,
  up: i > 100 && i < 140,
}))
const spaceRes = testRealmPhysics('space', 'preset-rocket', spaceInputs)
assert.ok(spaceRes.collected >= 1, `Space rocket should collect warp hoop (got ${spaceRes.collected})`)
assert.ok(spaceRes.sim.thrustIntensity > 0.5, 'Space rocket should show active thruster output')

// Building free-walk
const walkInputs = Array.from({ length: 80 }, () => ({ forward: true }))
const walkRes = testRealmPhysics('building', 'preset-cottage', walkInputs)
assert.ok(walkRes.sim.z > walkRes.startZ + 8, 'Building explorer should walk smoothly')

console.log('✔ Vehicle physics verified across Land, Sea, Air, Space & Building (incl. ring collection)')

// 5. AI Local Fallback prompts & edit mode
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

// 6. Lossless EDITCRAFT1 share-code round-trip for every preset
for (const bp of PRESET_BLUEPRINTS) {
  const code = encodeShareCode(bp)
  assert.ok(code.startsWith('EDITCRAFT1:'), 'Share code prefix mismatch')
  const decoded = decodeShareCode(code)
  assert.equal(decoded.ok, true, `Failed to decode share code for ${bp.name}`)
  assert.equal(decoded.build.name, bp.name)
  assert.equal(decoded.build.realm, bp.realm)
  assert.deepEqual(sortBlocks(decoded.build.blocks), sortBlocks(normalizeBlocks(bp.blocks)))
}
const badCode = decodeShareCode('NOT_A_CODE')
assert.equal(badCode.ok, false, 'Invalid share code should fail gracefully')
console.log('✔ Lossless EDITCRAFT1 share-code round-trip verified for all 8 blueprints')

console.log('=== ALL EDITCRAFT 3D CHECKS PASSED ===')
