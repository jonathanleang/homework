#!/usr/bin/env node
/**
 * EditClash 3D — Pure Node Automated Verification Suite
 * Validates:
 *  1. All 8 campaign bases (non-overlapping 16×16, open outer ring 0/15, exact 1 2×2 Town Hall)
 *     and 3-star beatable via headless scripted raids
 *  2. Deterministic replay parity (identical stars, destruction %, ticks & final state hash)
 *  3. Troop & trap/spell behaviors: Shield Giant, Wall Breaker Bot, Sky Dragon, Healer Fairy,
 *     Spring Pad, Confetti Bomb, Lightning Zap, Heal Ring
 *  4. Lossless EDITCLASH1: share-code round-trips (incl. embedded custom AI textures)
 *  5. Deterministic offline AI village generator + 3 auto-layout templates
 *  6. Repeated battle -> replay -> restart cycles with 0 leaked sim entities or 3D meshes
 *  7. Exact /api/v1/clash/* backend contract + optional --live round-trip probe
 */
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {
  GRID_SIZE,
  BUILDING_DEFS,
  TROOP_DEFS,
  DEFAULT_ARMY,
  THEMES,
} from '../src/lib/editclash/constants.js'
import {
  CAMPAIGN_BASES,
  AUTO_LAYOUTS,
  validateBaseLayout,
  normalizeBaseLayout,
  generateLocalVillage,
  encodeClashShareCode,
  decodeClashShareCode,
  createStarterVillage,
} from '../src/lib/editclash/bases.js'
import {
  ClashSim,
  runScriptedRaid,
  runReplay,
  isDeploymentPoint,
  buildingCenter,
} from '../src/lib/editclash/sim.js'
import {
  generateLocalAiTexture,
  TEXTURE_PRESETS,
} from '../src/lib/editcraft/blockTextures.js'
import {
  ClashMaterialCache,
  EditClashWorld3D,
  buildBuildingModel,
  buildTroopModel,
  facingToYawZ,
  isSolidTextureKey,
} from '../src/lib/editclash/world3d.js'
import {
  clashAuth,
  clashProfileGet,
  clashProfileSave,
  requestClashAiBuild,
  publishClashBase,
  fetchClashWorldFeed,
  submitClashWorldRaid,
  fetchClashWorldReplays,
  likeClashItem,
  unlikeClashItem,
  deleteClashItem,
  isValidUsername,
  isValidPin,
} from '../src/lib/editclash/api.js'
import {
  loadClashStore,
  authenticateOrCreate,
  playAsGuest,
  getActiveSession,
  updateActiveProfile,
  signOutPlayer,
  CLASH_STORAGE_KEY,
} from '../src/lib/editclash/accounts.js'

console.log('=== EditClash 3D Verification ===')

// ---------------------------------------------------------------------------
// 1. Campaign Base Validation & 3-Star Beatablity
// ---------------------------------------------------------------------------
assert.equal(CAMPAIGN_BASES.length, 8, 'Expected exactly 8 campaign bases')
const campaignIds = new Set()
for (const base of CAMPAIGN_BASES) {
  assert.ok(!campaignIds.has(base.id), `Duplicate campaign id ${base.id}`)
  campaignIds.add(base.id)
  const res = validateBaseLayout(base)
  assert.equal(res.valid, true, `${base.name} invalid: ${JSON.stringify(res.errors)}`)
  assert.equal(base.buildings.filter((b) => b.type === 'town_hall').length, 1)
  const th = base.buildings.find((b) => b.type === 'town_hall')
  assert.equal(BUILDING_DEFS[th.type].w, 2)
  assert.equal(BUILDING_DEFS[th.type].h, 2)
  for (const b of base.buildings) {
    assert.ok(b.gx >= 1 && b.gz >= 1 && b.gx <= 14 && b.gz <= 14, `${base.name} blocks outer ring`)
  }
  assert.ok(base.army && Object.values(base.army).every((n) => n >= 0), `${base.name} missing raid army`)

  const sim = runScriptedRaid({ base, army: base.army, seed: 42 })
  const summary = sim.getSummary()
  assert.equal(summary.stars, 3, `${base.name} must be 3-star beatable (got ${summary.stars} stars, ${summary.destructionPct}%)`)
  assert.equal(summary.destructionPct, 100, `${base.name} must reach 100% clear`)
  assert.ok(summary.troopsDeployed > 0, `${base.name} scripted raid must deploy troops`)
  console.log(`  ✔ Campaign #${base.campaignIndex} ${base.name}: 3★ 100% in ${summary.seconds}s (${summary.troopsDeployed} troops, ${summary.spellsCast} spells)`)
}
console.log('✔ All 8 campaign bases valid (non-overlapping 16×16, open outer ring 0/15, exact 1 2×2 Town Hall) & 3-star beatable')

// ---------------------------------------------------------------------------
// 2. Deterministic Replay Parity
// ---------------------------------------------------------------------------
for (const base of CAMPAIGN_BASES) {
  const live = runScriptedRaid({ base, army: base.army, seed: 777 })
  const replay = live.getReplay()
  const a = runReplay(replay, () => base)
  const b = runReplay(replay, () => base)
  assert.equal(a.tick, live.tick, `${base.name}: replay tick mismatch`)
  assert.equal(a.stats.stars, live.stats.stars, `${base.name}: replay stars mismatch`)
  assert.equal(a.stats.destructionPct, live.stats.destructionPct, `${base.name}: replay pct mismatch`)
  assert.equal(a.hashState(), live.hashState(), `${base.name}: replay final state hash mismatch`)
  assert.equal(b.hashState(), a.hashState(), `${base.name}: second replay diverged`)
}
console.log('✔ Deterministic replay parity verified across all 8 campaign bases (identical stars, %, ticks & state hash)')

// ---------------------------------------------------------------------------
// 3. Individual Troop, Trap & Spell Behaviors
// ---------------------------------------------------------------------------
function makeTestBase(buildings, theme = 'sunny') {
  return normalizeBaseLayout({ id: 'test', name: 'Test Arena', theme, buildings })
}

// 3a. Shield Giant prioritizes defensive towers over closer Town Hall / Gold Mine
{
  const base = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'mine', type: 'gold_mine', gx: 7, gz: 5 },
    { id: 'cannon', type: 'cannon', gx: 7, gz: 10 },
  ])
  const sim = new ClashSim({ base, army: { giant: 1 }, seed: 5 })
  sim.deployTroop('giant', 0, 7.5)
  sim.step()
  assert.equal(sim.troops[0].targetId, sim.buildings.find((b) => b.type === 'cannon').id, 'Shield Giant must target nearest defensive tower')
}
console.log('✔ Shield Giant defense-priority targeting verified')

// 3b. Wall Breaker Bot targets walls & explodes with wall splash
{
  const base = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'w1', type: 'wall', gx: 7, gz: 5 },
    { id: 'w2', type: 'wall', gx: 8, gz: 5 },
    { id: 'w3', type: 'wall', gx: 9, gz: 5 },
  ])
  const sim = new ClashSim({ base, army: { wallbreaker: 1 }, seed: 5 })
  sim.deployTroop('wallbreaker', -0.5, -7.5)
  sim.step()
  assert.equal(sim.troops[0].targetId, sim.buildings.find((b) => b.gx === 7 && b.gz === 5).id, 'Wall Breaker Bot must target nearest wall')
  let exploded = false
  for (let i = 0; i < 300 && sim.status === 'fighting'; i++) {
    const evs = sim.step()
    if (evs.some((e) => e.type === 'wallbreaker_boom')) exploded = true
  }
  assert.ok(exploded, 'Wall Breaker Bot must explode on wall contact')
  assert.ok(sim.buildings.find((b) => b.gx === 7 && b.gz === 5).destroyed, 'Target wall destroyed')
  const adjWall = sim.buildings.find((b) => b.gx === 8 && b.gz === 5)
  assert.ok(adjWall.hp < adjWall.maxHp, 'Adjacent wall takes splash damage')
}
console.log('✔ Wall Breaker Bot wall targeting, contact explosion & splash verified')

// 3c. Sky Dragon flies over walls & cannons, ignores spring pads
{
  const base = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'cannon', type: 'cannon', gx: 7, gz: 5 },
    { id: 'pad', type: 'spring_pad', gx: 7, gz: 6 },
    { id: 'mine', type: 'gold_mine', gx: 7, gz: 10 },
  ])
  for (let x = 4; x <= 10; x++) base.buildings.push({ id: `w${x}`, type: 'wall', gx: x, gz: 6 })
  const sim = new ClashSim({ base, army: { dragon: 2 }, seed: 5 })
  sim.deployTroop('dragon', -0.5, -7.5)
  sim.deployTroop('dragon', 0.5, -7.5)
  let flewDeep = false
  for (let i = 0; i < 1500 && sim.status === 'fighting'; i++) {
    const evs = sim.step()
    assert.ok(!evs.some((e) => e.type === 'spring_pad'), 'Sky Dragon must never trigger spring pads')
    const d = sim.troops[0]
    if (d && !d.dead && d.z > -2) flewDeep = true
  }
  assert.ok(flewDeep, 'Sky Dragon must fly over walls into the base')
  assert.ok(sim.buildings.find((b) => b.type === 'gold_mine').destroyed, 'Sky Dragon must destroy non-wall buildings')
}
console.log('✔ Sky Dragon flight over walls, cannon/pad avoidance & non-wall targeting verified')

// 3d. Healer Fairy heals damaged ground allies
{
  const base = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'cannon', type: 'cannon', gx: 7, gz: 9 },
  ])
  const sim = new ClashSim({ base, army: { brawler: 1, healer: 1 }, seed: 5 })
  sim.deployTroop('brawler', -0.5, 7.5)
  sim.deployTroop('healer', -0.5, 7.4)
  let healed = false
  for (let i = 0; i < 300 && sim.status === 'fighting'; i++) {
    const evs = sim.step()
    if (evs.some((e) => e.type === 'heal_pulse')) healed = true
  }
  assert.ok(healed, 'Healer Fairy must emit heal pulses on damaged ground allies')
}
console.log('✔ Healer Fairy ally tracking & healing verified')

// 3e. Spring Pad flings & stuns ground troops, then rearms
{
  const base = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'pad', type: 'spring_pad', gx: 7, gz: 5 },
  ])
  const sim = new ClashSim({ base, army: { brawler: 2 }, seed: 5 })
  sim.deployTroop('brawler', -0.5, -7.5)
  sim.deployTroop('brawler', -0.3, -7.5)
  let sprung = false
  let sawAir = false
  for (let i = 0; i < 240 && sim.status === 'fighting'; i++) {
    const evs = sim.step()
    if (evs.some((e) => e.type === 'spring_pad')) sprung = true
    if (sim.troops.some((t) => !t.dead && t.launchedTicks > 0)) sawAir = true
  }
  assert.ok(sprung && sawAir, 'Spring Pad must fling ground troops into the air')
  assert.ok(sim.buildings.find((b) => b.type === 'spring_pad').revealed, 'Spring Pad must reveal when triggered')
}
console.log('✔ Spring Pad trigger, launch & reveal verified')

// 3f. Confetti Bomb AoE burst
{
  const base = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'bomb', type: 'confetti_bomb', gx: 7, gz: 5 },
  ])
  const sim = new ClashSim({ base, army: { brawler: 3 }, seed: 5 })
  sim.deployTroop('brawler', -0.5, -7.5)
  sim.deployTroop('brawler', -0.3, -7.5)
  sim.deployTroop('brawler', -0.7, -7.5)
  let burst = false
  for (let i = 0; i < 300 && sim.status === 'fighting'; i++) {
    const evs = sim.step()
    if (evs.some((e) => e.type === 'confetti_bomb')) burst = true
  }
  assert.ok(burst, 'Confetti Bomb must trigger when troops approach')
  assert.ok(sim.buildings.find((b) => b.type === 'confetti_bomb').destroyed, 'Confetti Bomb consumed after burst')
  assert.ok(sim.troops.some((t) => t.hp < t.maxHp || t.dead), 'Confetti Bomb deals AoE damage')
}
console.log('✔ Confetti Bomb proximity trigger & AoE damage verified')

// 3g. Lightning Zap & Heal Ring spells
{
  const base = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'cannon', type: 'cannon', gx: 6, gz: 6 },
  ])
  const sim = new ClashSim({ base, army: { brawler: 1, zap: 1, heal: 1 }, seed: 5 })
  const cannonHp = sim.buildings.find((b) => b.type === 'cannon').hp
  const zapRes = sim.castSpell('zap', -1.5, -1.5)
  assert.equal(zapRes.ok, true)
  assert.ok(sim.buildings.find((b) => b.type === 'cannon').hp < cannonHp, 'Lightning Zap damages buildings in radius')

  sim.deployTroop('brawler', -0.5, 7.5)
  const brawler = sim.troops[0]
  brawler.hp = 40
  sim.castSpell('heal', brawler.x, brawler.z)
  assert.equal(sim.healZones.length, 1)
  for (let i = 0; i < 60; i++) sim.step()
  assert.ok(brawler.hp > 60, `Heal Ring must heal allies inside (got ${brawler.hp})`)
}
console.log('✔ Lightning Zap area damage & Heal Ring aura healing verified')

// 3h. Deployment border validation
{
  assert.equal(isDeploymentPoint(0, -7.5), true)
  assert.equal(isDeploymentPoint(-7.5, 0), true)
  assert.equal(isDeploymentPoint(0, 0), false)
  assert.equal(isDeploymentPoint(6.5, 6.5), false)
  assert.equal(isDeploymentPoint(0, 9), false)
}
console.log('✔ Outer grass deployment border validation verified')

// ---------------------------------------------------------------------------
// 4. Lossless EDITCLASH1: Share Codes
// ---------------------------------------------------------------------------
const customTex = generateLocalAiTexture('emerald dragon scales', 'Tester')
const customMap = { [customTex.key]: customTex }
for (const base of [...CAMPAIGN_BASES, ...AUTO_LAYOUTS.map((t) => t.build('candy'))]) {
  const code = encodeClashShareCode(base, customMap)
  assert.ok(code.startsWith('EDITCLASH1:'))
  const dec = decodeClashShareCode(code)
  assert.equal(dec.ok, true, `Failed to decode ${base.name}`)
  assert.deepEqual(dec.base.buildings, base.buildings, `Buildings mismatch for ${base.name}`)
  assert.equal(dec.base.theme, base.theme)
}
const texVillage = normalizeBaseLayout({
  name: 'Dragon Keep',
  theme: 'dino',
  wallTexture: customTex.key,
  buildings: [
    { type: 'town_hall', gx: 7, gz: 7 },
    { type: 'wall', gx: 5, gz: 5 },
    { type: 'cannon', gx: 9, gz: 5 },
  ],
})
const texCode = encodeClashShareCode(texVillage, customMap)
const imported = {}
const texDec = decodeClashShareCode(texCode, imported)
assert.equal(texDec.ok, true)
assert.equal(texDec.base.wallTexture, customTex.key)
assert.ok(imported[customTex.key], 'Embedded custom texture imported on decode')
assert.deepEqual(imported[customTex.key].rows, customTex.rows)
assert.equal(decodeClashShareCode('EDITSURF1:abc').ok, false)
assert.equal(decodeClashShareCode('EDITCLASH1:!!!bad').ok, false)
console.log('✔ Lossless EDITCLASH1: share-code round-trips verified (all bases, auto-layouts & embedded custom AI textures)')

// ---------------------------------------------------------------------------
// 5. Offline AI Generator & Auto-Layouts
// ---------------------------------------------------------------------------
const prompts = [
  'cozy sunny kingdom with trees',
  'pink candy maze fortress',
  'dino diamond den with lots of walls',
  'neon space dragon air defense',
  'compact turtle ring base',
  'random village',
]
for (const prompt of prompts) {
  for (const theme of ['auto', 'sunny', 'candy', 'dino', 'space']) {
    const a = generateLocalVillage({ prompt, theme })
    const b = generateLocalVillage({ prompt, theme })
    assert.deepEqual(a, b, `Offline AI must be deterministic (${prompt}/${theme})`)
    const check = validateBaseLayout(a)
    assert.equal(check.valid, true, `Offline AI invalid (${prompt}/${theme}): ${JSON.stringify(check.errors)}`)
    assert.ok(a.buildings.length >= 12, 'Offline AI village should be rich')
  }
}
for (const tpl of AUTO_LAYOUTS) {
  const v = tpl.build('sunny')
  assert.equal(validateBaseLayout(v).valid, true, `Auto-layout ${tpl.name} must be valid`)
}
assert.equal(TEXTURE_PRESETS.length, 24, 'EditCraft 24 pixel presets must be shared')
console.log('✔ Offline AI generator (30 prompt×theme combos) & 3 auto-layouts verified (deterministic, valid 16×16)')

// ---------------------------------------------------------------------------
// 6. Material Cache & Repeated Battle -> Replay -> Restart Lifecycle (0 Leaks)
// ---------------------------------------------------------------------------
{
  for (const k of ['', null, 'solid', 'none', 'plain']) assert.equal(isSolidTextureKey(k), true)
  assert.equal(isSolidTextureKey('stone_brick'), false)
  const cache = new ClashMaterialCache()
  const solid = cache.getMaterial(2, '')
  assert.equal(solid.map, null, 'Solid material must have no pixel map')
  assert.equal(solid.type, 'MeshLambertMaterial')
  for (const p of TEXTURE_PRESETS) {
    const m = cache.getMaterial(8, p.id)
    assert.ok(m.map, `Preset ${p.id} must have 16×16 map`)
    assert.equal(m.map.magFilter, THREE.NearestFilter)
  }
  const assertFiniteGeometry = (obj, label) => {
    obj.traverse((m) => {
      const pos = m.geometry?.attributes?.position
      if (!pos) return
      for (let i = 0; i < pos.array.length; i++) {
        assert.ok(Number.isFinite(pos.array[i]), `${label} has non-finite vertex at ${i}`)
      }
      m.geometry.computeBoundingSphere()
      assert.ok(Number.isFinite(m.geometry.boundingSphere.radius), `${label} boundingSphere radius must be finite`)
    })
  }
  for (const type of Object.keys(BUILDING_DEFS)) {
    const model = buildBuildingModel(type, cache, { castleColor: 1 }, { n: true, e: true, s: false, w: true })
    assert.ok(model.children.length > 0, `Building model ${type} must have meshes`)
    assertFiniteGeometry(model, `Building ${type}`)
  }
  for (const kind of Object.keys(TROOP_DEFS)) {
    const rig = buildTroopModel(kind, cache, 4)
    assert.ok(rig.userData.parts.body, `Troop rig ${kind} must have animated body`)
    assertFiniteGeometry(rig, `Troop ${kind}`)
  }
  cache.dispose()
  assert.equal(cache.materials.size, 0)
  assert.equal(cache.textures.size, 0)
}
console.log('✔ ClashMaterialCache & all 12 building / 6 troop model builders verified')

// ---------------------------------------------------------------------------
// 6b. Geometry & World-Space Facing Regression Tests (All 6 Troops + Defenses)
// ---------------------------------------------------------------------------
{
  const cache = new ClashMaterialCache()
  const localCenter = (mesh, root) => {
    root.updateMatrixWorld(true)
    const invRoot = root.matrixWorld.clone().invert()
    const box = new THREE.Box3().setFromObject(mesh)
    const c = box.getCenter(new THREE.Vector3())
    return c.applyMatrix4(invRoot)
  }

  const assertFrontFacingGeometry = (rig, label) => {
    let headMesh = null
    const eyes = []
    const pupils = []
    const faceFeatures = []
    rig.traverse((obj) => {
      if (!obj.isMesh) return
      const f = obj.userData?.feature
      if (f === 'head') headMesh = obj
      else if (f === 'eye') { eyes.push(obj); faceFeatures.push(obj) }
      else if (f === 'pupil') { pupils.push(obj); faceFeatures.push(obj) }
      else if (f === 'beak' || f === 'face' || f === 'snout') faceFeatures.push(obj)
    })
    assert.ok(headMesh, `${label} must tag its head mesh`)
    assert.ok(eyes.length >= 2, `${label} must have at least 2 eye/visor meshes (got ${eyes.length})`)
    const headC = localCenter(headMesh, rig)
    for (const feat of faceFeatures) {
      const fc = localCenter(feat, rig)
      assert.ok(
        fc.z > headC.z + 0.05,
        `${label} ${feat.userData.feature} (z=${fc.z.toFixed(3)}) must be strictly in front (+Z) of head center (z=${headC.z.toFixed(3)})`
      )
    }
    if (pupils.length > 0) {
      const eyeAvgZ = eyes.reduce((s, m) => s + localCenter(m, rig).z, 0) / eyes.length
      const pupilAvgZ = pupils.reduce((s, m) => s + localCenter(m, rig).z, 0) / pupils.length
      assert.ok(
        pupilAvgZ > eyeAvgZ,
        `${label} pupils (z=${pupilAvgZ.toFixed(3)}) must protrude forward (+Z) past eye sclera (z=${eyeAvgZ.toFixed(3)})`
      )
    }
  }

  for (const kind of Object.keys(TROOP_DEFS)) {
    const rig = buildTroopModel(kind, cache, 4)
    assertFrontFacingGeometry(rig, `Troop ${kind}`)
  }
  const towerModel = buildBuildingModel('archer_tower', cache, { castleColor: 1 })
  assert.ok(towerModel.userData.parts.owl, 'archer_tower must expose owl rig')
  assertFrontFacingGeometry(towerModel.userData.parts.owl, 'archer_tower owl')

  // Verify world-space forward alignment across all 8 cardinal + diagonal directions
  const testDirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ]

  const world = createHeadlessWorld()
  const arenaBase = makeTestBase([
    { id: 'th', type: 'town_hall', gx: 7, gz: 7 },
    { id: 'at', type: 'archer_tower', gx: 5, gz: 7 },
    { id: 'cn', type: 'cannon', gx: 10, gz: 7 },
    { id: 'ar', type: 'air_rocket', gx: 7, gz: 10 },
  ])
  const sim = new ClashSim({
    base: arenaBase,
    army: { brawler: 1, archer: 1, giant: 1, wallbreaker: 1, dragon: 1, healer: 1 },
    seed: 11,
  })
  world.setBase(arenaBase)
  world.setSim(sim)

  const troopKinds = Object.keys(TROOP_DEFS)
  troopKinds.forEach((kind, idx) => {
    sim.deployTroop(kind, -7.5, -3 + idx)
  })
  world.syncFromSim(1 / 60, 0)

  for (const [dx, dz] of testDirs) {
    const len = Math.hypot(dx, dz)
    const nx = dx / len
    const nz = dz / len
    const ang = Math.atan2(dz, dx)

    for (const t of sim.troops) {
      t.facing = ang
    }
    for (const b of sim.buildings) {
      if (['archer_tower', 'cannon', 'air_rocket'].includes(b.type)) {
        b.aimAngle = ang
      }
    }
    // Sync enough frames for smooth turret lerp to converge
    for (let f = 0; f < 60; f++) world.syncFromSim(1 / 20, f / 20)

    for (const t of sim.troops) {
      const entry = world.troopMeshes.get(t.id)
      assert.ok(entry, `Missing troop mesh for ${t.kind}`)
      entry.root.updateMatrixWorld(true)
      const worldFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(entry.root.quaternion)
      const dot = worldFwd.x * nx + worldFwd.z * nz
      assert.ok(dot > 0.99, `Troop ${t.kind} world forward dot=${dot.toFixed(4)} for dir [${dx},${dz}]`)

      // End-to-end check: transformed world (eyes - head) vector must also align with target dir
      let headC = null
      const eyePts = []
      entry.root.traverse((obj) => {
        if (!obj.isMesh) return
        if (obj.userData?.feature === 'head') headC = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3())
        if (obj.userData?.feature === 'eye') eyePts.push(new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()))
      })
      const eyeC = eyePts.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(eyePts.length)
      const faceDir = new THREE.Vector2(eyeC.x - headC.x, eyeC.z - headC.z).normalize()
      const eyeDot = faceDir.x * nx + faceDir.y * nz
      assert.ok(eyeDot > 0.99, `Troop ${t.kind} world eyes-to-head dot=${eyeDot.toFixed(4)} for dir [${dx},${dz}]`)
    }

    // Archer tower owl aim check
    const atBuilding = sim.buildings.find((b) => b.type === 'archer_tower')
    const atOwl = world.buildingMeshes.get(atBuilding.id).userData.model.userData.parts.owl
    atOwl.updateMatrixWorld(true)
    const owlQuat = atOwl.getWorldQuaternion(new THREE.Quaternion())
    const owlFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(owlQuat)
    assert.ok(owlFwd.x * nx + owlFwd.z * nz > 0.99, `Archer Tower owl world forward mismatch for dir [${dx},${dz}]`)

    // Cannon barrel (+X local) aim check
    const cnBuilding = sim.buildings.find((b) => b.type === 'cannon')
    const cnTurret = world.buildingMeshes.get(cnBuilding.id).userData.model.userData.parts.turret
    cnTurret.updateMatrixWorld(true)
    const cnFwd = new THREE.Vector3(1, 0, 0).applyQuaternion(cnTurret.getWorldQuaternion(new THREE.Quaternion()))
    assert.ok(cnFwd.x * nx + cnFwd.z * nz > 0.99, `Cannon turret world forward mismatch for dir [${dx},${dz}]`)

    // Air rocket rack (-Z local tilt) aim check
    const arBuilding = sim.buildings.find((b) => b.type === 'air_rocket')
    const arRack = world.buildingMeshes.get(arBuilding.id).userData.model.userData.parts.rack
    arRack.updateMatrixWorld(true)
    const arFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(arRack.getWorldQuaternion(new THREE.Quaternion()))
    assert.ok(arFwd.x * nx + arFwd.z * nz > 0.99, `Air Rocket rack world forward mismatch for dir [${dx},${dz}]`)
  }

  // Real sim marching & attacking toward center from all 4 cardinal borders
  for (const [sx, sz, ex, ez] of [
    [-7.5, -0.5, 1, 0],
    [7.5, -0.5, -1, 0],
    [-0.5, -7.5, 0, 1],
    [-0.5, 7.5, 0, -1],
  ]) {
    const marchSim = new ClashSim({
      base: makeTestBase([{ id: 'th', type: 'town_hall', gx: 7, gz: 7 }]),
      army: { brawler: 1 },
      seed: 19,
    })
    marchSim.deployTroop('brawler', sx, sz)
    for (let i = 0; i < 6; i++) marchSim.step()
    const t = marchSim.troops[0]
    const px = t.x
    const pz = t.z
    marchSim.step()
    const vx = t.x - px
    const vz = t.z - pz
    const vLen = Math.hypot(vx, vz)
    assert.ok(vLen > 0.01, `Troop from (${sx},${sz}) must be marching`)
    const yaw = facingToYawZ(t.facing)
    const fwdX = Math.sin(yaw)
    const fwdZ = Math.cos(yaw)
    const velDot = (fwdX * vx + fwdZ * vz) / vLen
    assert.ok(velDot > 0.99, `Marching troop from (${sx},${sz}) world forward must match velocity, got dot=${velDot.toFixed(4)}`)
    assert.ok(fwdX * ex + fwdZ * ez > 0.95, `Marching troop from (${sx},${sz}) must head toward (${ex},${ez})`)
  }

  world.particleGeo.dispose()
  world.cache.dispose()
  cache.dispose()
}
console.log('✔ Geometry & world-space facing regression tests passed for all 6 troops + Archer Tower, Cannon & Air Rocket across 8 directions')

// Headless 3D lifecycle harness (same pattern as EditSurf verification)
function createHeadlessWorld() {
  const world = Object.create(EditClashWorld3D.prototype)
  world.cache = new ClashMaterialCache()
  world.mode = 'raid'
  world.themeId = 'sunny'
  world.style = { castleColor: 1, troopColor: 4, wallTexture: '', towerTexture: '' }
  world.base = null
  world.sim = null
  world.buildingGroup = new THREE.Group()
  world.rubbleGroup = new THREE.Group()
  world.unitGroup = new THREE.Group()
  world.projectileGroup = new THREE.Group()
  world.spellGroup = new THREE.Group()
  world.particleGroup = new THREE.Group()
  world.popupGroup = new THREE.Group()
  world.previewGroup = new THREE.Group()
  world.buildingMeshes = new Map()
  world.troopMeshes = new Map()
  world.projectileMeshes = new Map()
  world.healZoneMeshes = new Map()
  world.lightningBolts = []
  world.rubbleMeshes = []
  world.ghostGroup = null
  world.spellCursor = null
  world.particles = []
  world.particleCursor = 0
  world.popups = []
  world.popupCursor = 0
  world.camera = new THREE.PerspectiveCamera()
  world.scene = new THREE.Scene()
  world.clock = { reset() {} }
  world.shake = 0
  world.targetYaw = 0
  world.targetPitch = 0.86
  world.targetDist = 25
  world.targetPan = new THREE.Vector3()
  world.defaultView = { yaw: Math.PI * 0.25, pitch: 0.86, dist: 25 }
  world.setTheme = (id) => { world.themeId = id }
  world.particleGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1)
  world._initParticlePool(60)
  world._initPopupPool(8)
  return world
}

{
  const world = createHeadlessWorld()
  let prevSim = null
  for (let cycle = 1; cycle <= 6; cycle++) {
    const base = CAMPAIGN_BASES[(cycle - 1) % CAMPAIGN_BASES.length]
    const sim = new ClashSim({ base, army: base.army, seed: 100 + cycle })
    world.setBase(base)
    world.setSim(sim)
    assert.equal(world.buildingMeshes.size, base.buildings.length)

    // Deploy every troop & cast both spells
    const kinds = Object.keys(TROOP_DEFS)
    for (let i = 0; i < kinds.length; i++) {
      sim.deployTroop(kinds[i], -3 + i * 1.1, -7.5)
    }
    sim.castSpell('zap', 0, 0)
    sim.castSpell('heal', 0, -5)

    for (let frame = 0; frame < 1200 && sim.status === 'fighting'; frame++) {
      const evs = sim.step()
      world.handleSimEvents(evs)
      world.syncFromSim(1 / 60, frame / 60)
      if (frame % 30 === 0) {
        const stats = world.getSceneStats()
        assert.ok(stats.troops <= sim.troops.length, 'No extra troop meshes')
        assert.ok(stats.projectiles <= sim.projectiles.length, 'No extra projectile meshes')
      }
    }
    sim.runUntilEnd()
    const summary = sim.getSummary()
    const replay = sim.getReplay()
    const replaySim = runReplay(replay, () => base)
    assert.equal(replaySim.hashState(), sim.hashState(), `Cycle ${cycle} replay parity`)

    // Restart / switch: clearBattleObjects + setBase must leave 0 battle zombies
    world.reset()
    const afterClear = world.getSceneStats()
    assert.equal(afterClear.troops, 0, `Cycle ${cycle}: 0 troop meshes after reset`)
    assert.equal(afterClear.projectiles, 0, `Cycle ${cycle}: 0 projectile meshes after reset`)
    assert.equal(afterClear.healZones, 0, `Cycle ${cycle}: 0 heal zones after reset`)
    assert.equal(afterClear.lightningBolts, 0, `Cycle ${cycle}: 0 lightning bolts after reset`)
    assert.equal(afterClear.rubble, 0, `Cycle ${cycle}: 0 rubble after reset`)
    assert.equal(afterClear.activeParticles, 0, `Cycle ${cycle}: 0 active particles after reset`)
    assert.equal(afterClear.activePopups, 0, `Cycle ${cycle}: 0 active popups after reset`)
    assert.equal(afterClear.unitGroupChildren, 0, `Cycle ${cycle}: unitGroup empty`)
    assert.equal(afterClear.projectileGroupChildren, 0, `Cycle ${cycle}: projectileGroup empty`)
    assert.equal(afterClear.spellGroupChildren, 0, `Cycle ${cycle}: spellGroup empty`)
    assert.equal(afterClear.rubbleGroupChildren, 0, `Cycle ${cycle}: rubbleGroup empty`)

    world.clearBuildings()
    assert.equal(world.getSceneStats().buildingEntries, 0, `Cycle ${cycle}: 0 building meshes after clearBuildings`)
    if (prevSim) {
      assert.ok(prevSim.troops.every((t) => !world.troopMeshes.has(t.id)), 'Old sim troops never retained')
    }
    prevSim = sim
    void summary
  }
  world.particleGeo.dispose()
  world.cache.dispose()
}
console.log('✔ 6 repeated battle -> replay -> reset cycles verified (0 zombie meshes, 0 leaked entities)')

// ---------------------------------------------------------------------------
// 7. Exact Backend API Contract + Offline Account Fallback
// ---------------------------------------------------------------------------
assert.equal(isValidUsername('Leo'), true)
assert.equal(isValidUsername('A'), false)
assert.equal(isValidUsername('Bad!Name'), false)
assert.equal(isValidPin('1234'), true)
assert.equal(isValidPin('12'), false)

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
  if (path.endsWith('/clash/auth')) {
    payload = {
      created: true,
      token: 'clash_tok_123',
      player: { id: 42, username: body.username, createdAt: 1760000000 },
      profile: null,
    }
  } else if (path.endsWith('/clash/profile/get')) {
    payload = { profile: { coins: 900, campaignStars: { 1: 3 }, updatedAt: 1760000100 } }
  } else if (path.endsWith('/clash/profile/save')) {
    payload = { ok: true, updatedAt: 1760000200 }
  } else if (path.endsWith('/clash/ai/build')) {
    payload = {
      available: true,
      source: 'deepseek',
      name: 'Server Keep',
      theme: 'candy',
      base: {
        name: 'Server Keep',
        theme: 'candy',
        buildings: [
          { type: 'town_hall', gx: 7, gz: 7 },
          { type: 'cannon', gx: 5, gz: 5 },
          { type: 'wall', gx: 4, gz: 4 },
        ],
      },
    }
  } else if (path.endsWith('/clash/world/feed')) {
    payload = {
      items: [{
        id: 7,
        name: 'Cloud Base',
        authorName: 'Leo',
        theme: 'space',
        likes: 3,
        raids: 5,
        createdAt: 1760000000,
        base: { name: 'Cloud Base', theme: 'space', buildings: [{ type: 'town_hall', gx: 7, gz: 7 }] },
      }],
    }
  } else if (path.endsWith('/clash/world/replays')) {
    payload = {
      raids: [{
        id: 99,
        stars: 3,
        destruction: 100,
        attackerName: 'Owl Pro',
        createdAt: 1760000100,
        replay: [{ tick: 0, kind: 'giant', x: 0, z: 7.5 }],
      }],
    }
  } else if (path.endsWith('/clash/world/publish')) {
    payload = { id: 7, ok: true }
  } else {
    payload = { ok: true, id: 7 }
  }
  return { ok: true, status: 200, text: async () => JSON.stringify(payload) }
}

try {
  const auth = await clashAuth({ username: 'Leo', pin: '1234' })
  assert.equal(auth.ok, true)
  assert.equal(auth.token, 'clash_tok_123')
  assert.equal(auth.player.createdAt, 1760000000)

  const sess = await authenticateOrCreate({ username: 'Leo', pin: '1234' })
  assert.equal(sess.ok, true)
  updateActiveProfile({ coins: 750 })
  const cloudSave = await clashProfileSave(sess.token, getActiveSession().profile)
  assert.equal(cloudSave.ok, true)
  const cloudGet = await clashProfileGet(sess.token)
  assert.equal(cloudGet.ok, true)
  assert.equal(cloudGet.profile.coins, 900)

  const ai = await requestClashAiBuild({ prompt: 'candy keep', theme: 'candy', token: sess.token })
  assert.equal(ai.ok, true)
  assert.equal(ai.base.buildings.length, 3)

  const starter = createStarterVillage('sunny', 'Leo')
  const pub = await publishClashBase({ base: starter, token: sess.token, authorName: 'Leo' })
  assert.equal(pub.ok, true)
  assert.equal(pub.id, 7)

  const feed = await fetchClashWorldFeed({ sort: 'likes', theme: 'space', limit: 12, offset: 0, token: sess.token })
  assert.equal(feed.ok, true)
  assert.equal(feed.items[0].id, 7)
  assert.equal(feed.items[0].createdAt, 1760000000)

  const raid = await submitClashWorldRaid({ id: 7, stars: 3, destructionPct: 100, replay: { v: 1, actions: [] }, token: sess.token })
  assert.equal(raid.ok, true)
  const replays = await fetchClashWorldReplays({ id: 7, token: sess.token })
  assert.equal(replays.replays.length, 1)
  assert.equal(replays.replays[0].id, 99)

  await likeClashItem(7, sess.token)
  await unlikeClashItem(7, sess.token)
  await deleteClashItem(7, sess.token)

  const byPath = (suffix) => calls.find((c) => c.url.endsWith(suffix))
  assert.deepEqual(byPath('/api/v1/clash/auth').body, { username: 'Leo', pin: '1234' })
  assert.equal(byPath('/api/v1/clash/auth').headers.Authorization, undefined)
  assert.deepEqual(byPath('/api/v1/clash/profile/get').body, {})
  assert.equal(byPath('/api/v1/clash/profile/get').headers.Authorization, 'Bearer clash_tok_123')
  assert.ok(byPath('/api/v1/clash/profile/save').body.profile)
  assert.equal(byPath('/api/v1/clash/profile/save').headers.Authorization, 'Bearer clash_tok_123')
  assert.deepEqual(byPath('/api/v1/clash/ai/build').body, { prompt: 'candy keep', theme: 'candy' })
  assert.equal(byPath('/api/v1/clash/world/publish').headers.Authorization, 'Bearer clash_tok_123')
  assert.equal(byPath('/api/v1/clash/world/publish').body.base.v, 1)
  assert.deepEqual(byPath('/api/v1/clash/world/feed').body, { sort: 'likes', theme: 'space', limit: 12, offset: 0 })
  assert.equal(byPath('/api/v1/clash/world/raid').body.id, 7)
  assert.equal(byPath('/api/v1/clash/world/raid').body.villageId, 7)
  assert.deepEqual(byPath('/api/v1/clash/world/replays').body, { villageId: 7, id: 7 })
  assert.deepEqual(byPath('/api/v1/clash/world/like').body, { id: 7 })
  assert.deepEqual(byPath('/api/v1/clash/world/unlike').body, { id: 7 })
  assert.deepEqual(byPath('/api/v1/clash/world/delete').body, { id: 7 })
  assert.ok(storeMap.has(CLASH_STORAGE_KEY))

  // Offline fallback when server returns 404
  globalThis.fetch = async () => ({ ok: false, status: 404, text: async () => JSON.stringify({ error: 'Not found' }) })
  const offNew = await authenticateOrCreate({ username: 'Offline Kid', pin: '4321' })
  assert.equal(offNew.ok, true)
  assert.equal(offNew.offline, true)
  signOutPlayer()
  const offWrong = await authenticateOrCreate({ username: 'Offline Kid', pin: '9999' })
  assert.equal(offWrong.ok, false, 'Wrong offline PIN must be rejected')
  const offRight = await authenticateOrCreate({ username: 'Offline Kid', pin: '4321' })
  assert.equal(offRight.ok, true, 'Correct offline PIN must succeed')
  const guest = playAsGuest('candy')
  assert.equal(guest.ok, true)
  assert.equal(getActiveSession().isGuest, true)
  assert.equal(loadClashStore().players.__guest__.profile.village.theme, 'candy')
} finally {
  globalThis.fetch = origFetch
  delete globalThis.localStorage
}
console.log('✔ Exact /api/v1/clash/* contract (integer IDs, Unix-second timestamps) & offline/guest account fallback verified')

// ---------------------------------------------------------------------------
// 8. Optional --live round-trip against deployed backend
// ---------------------------------------------------------------------------
if (process.argv.includes('--live')) {
  const stamp = Date.now().toString(36)
  const username = `Verify_${stamp}`.slice(0, 20)
  const auth = await clashAuth({ username, pin: '2468' })
  if (!auth.ok && auth.offline) {
    console.log(`⚠ LIVE backend not deployed yet (${auth.status || 'unreachable'}): ${auth.error} — graceful offline fallback confirmed`)
  } else {
    assert.equal(auth.ok, true, `Live auth failed: ${auth.error}`)
    const save = await clashProfileSave(auth.token, createStarterVillage('sunny', username) && { village: createStarterVillage('sunny', username), coins: 123 })
    assert.equal(save.ok, true, `Live profile save failed: ${save.error}`)
    const get = await clashProfileGet(auth.token)
    assert.equal(get.ok, true, `Live profile get failed: ${get.error}`)

    const starter = createStarterVillage('sunny', username)
    const pub = await publishClashBase({ base: starter, token: auth.token, authorName: username })
    assert.equal(pub.ok, true, `Live publish failed: ${pub.error}`)
    assert.ok(Number.isInteger(pub.id), 'Live publish must return integer id')

    const feed = await fetchClashWorldFeed({ sort: 'newest', theme: 'all', limit: 10, offset: 0, token: auth.token })
    assert.equal(feed.ok, true, `Live feed failed: ${feed.error}`)
    assert.ok(feed.items.some((it) => it.id === pub.id), 'Published base must appear in live feed')

    const raid = await submitClashWorldRaid({ id: pub.id, stars: 3, destructionPct: 100, durationTicks: 600, replay: { v: 1, baseId: starter.id, seed: 42, army: DEFAULT_ARMY, actions: [{ tick: 0, type: 'deploy', kind: 'giant', x: 0, z: 7.5 }] }, token: auth.token })
    assert.equal(raid.ok, true, `Live raid failed: ${raid.error}`)
    const reps = await fetchClashWorldReplays({ id: pub.id, token: auth.token })
    assert.equal(reps.ok, true, `Live replays failed: ${reps.error}`)
    assert.ok(reps.replays.length >= 1, 'Live replays must include submitted raid')
    assert.equal(reps.replays[0].replay.actions[0].kind, 'giant')
    const like = await likeClashItem(pub.id, auth.token)
    assert.equal(like.ok, true, `Live like failed: ${like.error}`)
    const unlike = await unlikeClashItem(pub.id, auth.token)
    assert.equal(unlike.ok, true, `Live unlike failed: ${unlike.error}`)
    const del = await deleteClashItem(pub.id, auth.token)
    assert.equal(del.ok, true, `Live delete failed: ${del.error}`)
    console.log(`✔ LIVE backend round-trip verified (auth -> profile save/get -> publish id=${pub.id} -> feed -> raid -> replays(${reps.replays.length}) -> like -> unlike -> delete)`)
  }
}

console.log('=== ALL EDITCLASH 3D CHECKS PASSED ===')
