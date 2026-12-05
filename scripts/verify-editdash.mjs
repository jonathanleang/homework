import assert from 'node:assert/strict'
import {
  PRESET_HEROES,
  RAINBOW_STAR_HERO,
  getAvailablePresetHeroes,
  PRESET_STAGES,
  HERO_SIZE,
} from '../src/lib/editdash/presets.js'
import {
  DashSim,
  GRID_ROWS,
  verifyReplay,
  compressReplayTicks,
  decompressReplayTicks,
} from '../src/lib/editdash/dashSim.js'
import { encodeShareCode, decodeShareCode } from '../src/lib/editdash/storage.js'
import { COUNT as PALETTE_COUNT, UI_ORDER, COLORS, NAMES, ERASER, getColor } from '../src/lib/editdash/palette.js'
import { THEMES, THEME_ORDER, getAvailableThemeOrder } from '../src/lib/editdash/scenery.js'
import {
  QUICK_HERO_PROMPTS,
  getHeroSpriteKeywords,
  synthesizeMagicHero,
  generateMagicStage,
} from '../src/lib/editdash/magicDraw.js'

console.log('Verifying EditDash v2 palette, heroes, 9 stages, portals, checkpoints, Magic Draw, and share codes...')

// 1. Palette & backward-compatible exports sanity
assert.equal(PALETTE_COUNT, 15, 'Palette must have 15 entries')
assert.equal(COLORS.length, 15, 'COLORS must have 15 entries')
assert.equal(NAMES.length, 15, 'NAMES must have 15 entries')
assert.equal(ERASER, 0, 'ERASER must be 0')
assert.equal(typeof getColor, 'function', 'getColor must be exported')
assert.equal(UI_ORDER.length, 15, 'UI_ORDER must include all 15 palette indices')

// 2. All 8 base premade heroes + Rainbow Star reward hero are valid 12x12 drawings
assert.equal(PRESET_HEROES.length, 8, 'Expected 8 base preset heroes')
const allHeroes = getAvailablePresetHeroes(['rainbow_hero'])
assert.equal(allHeroes.length, 9, 'Expected 9 heroes when rainbow_hero reward is unlocked')
assert.equal(allHeroes[8].id, RAINBOW_STAR_HERO.id, '9th hero should be Rainbow Star')
assert.equal(getAvailablePresetHeroes([]).length, 8, 'Base heroes should be 8 without unlock')

function assertValidHeroGrid(grid, label) {
  assert.equal(grid.length, HERO_SIZE, `Hero ${label} must have 12 rows`)
  let filled = 0
  for (const row of grid) {
    assert.equal(row.length, HERO_SIZE, `Hero ${label} rows must have 12 cols`)
    for (const cell of row) {
      assert.ok(Number.isInteger(cell) && cell >= 0 && cell < PALETTE_COUNT, `Invalid color ${cell} in ${label}`)
      if (cell > 0) filled++
    }
  }
  assert.ok(filled >= 20, `Hero ${label} should have substantial pixel art (got ${filled})`)
}

for (const hero of allHeroes) {
  assertValidHeroGrid(hero.grid, hero.name)
}
console.log(`  ✓ ${allHeroes.length} preset & reward heroes validated (12x12)`)

// 2b. Galaxy theme reward gating
assert.equal(THEME_ORDER.length, 5, 'Expected 5 base themes')
assert.ok(!getAvailableThemeOrder([]).includes('galaxy'), 'Galaxy theme locked without reward')
assert.ok(getAvailableThemeOrder(['galaxy_theme']).includes('galaxy'), 'Galaxy theme unlocked with reward')
assert.ok(THEMES.galaxy && THEMES.galaxy.nebula === true, 'Galaxy theme definition exists')
console.log('  ✓ Star Bank unlocks (Rainbow Star hero & Galaxy theme) verified')

// 3. All 9 premade stages win cleanly with 3/3 stars, are deterministic, and crash on zero input
assert.equal(PRESET_STAGES.length, 9, 'Expected 9 preset stages')
for (const stage of PRESET_STAGES) {
  assert.ok(Array.isArray(stage.replayTicks) && stage.replayTicks.length > 0, `${stage.id} must embed replayTicks`)

  const run1 = verifyReplay(stage, stage.replayTicks)
  const run2 = verifyReplay(stage, stage.replayTicks)
  assert.equal(run1.won, true, `${stage.id} replay must win (got ${run1.status}, reason=${run1.crashReason}, x=${run1.x})`)
  assert.equal(run1.stars, 3, `${stage.id} replay must collect all 3 stars (got ${run1.stars}/${run1.totalStars})`)
  assert.deepEqual(run1, run2, `${stage.id} replay must be bit-for-bit deterministic`)

  // RLE round-trip check
  const flat = decompressReplayTicks(stage.replayTicks)
  const rle = compressReplayTicks(flat)
  const run3 = verifyReplay(stage, rle)
  assert.deepEqual(run1, run3, `${stage.id} RLE round-trip must match`)

  // Zero-input run must crash (every preset has spikes/hazards)
  const zeroRun = verifyReplay(stage, [])
  assert.equal(zeroRun.crashed, true, `${stage.id} zero-input run should crash on obstacles`)
  assert.equal(zeroRun.won, false, `${stage.id} zero-input run must not win`)

  console.log(`  ✓ Stage "${stage.name}" (${stage.difficulty}, ${stage.theme}): won at tick ${run1.finalTick}, stars ${run1.stars}/${run1.totalStars}, zero-input crashed at x=${zeroRun.x}`)
}

// 4. Live recording matches deterministic replay bit-for-bit
{
  const stage = PRESET_STAGES[8] // Upside Down (exercises portals + gravity + ship!)
  const expectedTicks = new Set(decompressReplayTicks(stage.replayTicks))
  const rec = new DashSim(stage, { recording: true })
  while (rec.status === 'playing' && rec.tick < 1500) {
    rec.step(expectedTicks.has(rec.tick))
  }
  assert.equal(rec.status, 'won')
  assert.equal(rec.stars, 3)
  const replayed = verifyReplay(stage, rec.getReplayRle())
  assert.equal(replayed.won, true)
  assert.equal(replayed.finalTick, rec.tick)
  assert.equal(replayed.stars, rec.stars)
  console.log('  ✓ Live recording -> RLE -> Replay matches bit-for-bit (including portal stage)')
}

// 5. Share code encode/decode lossless round-trip (portal stage + hero)
{
  const stage = PRESET_STAGES[7] // Sky Ship with ship & cube portals
  const hero = PRESET_HEROES[4]
  const code = encodeShareCode({ stage, hero })
  assert.ok(code.startsWith('EDITDASH1:'), 'Share code must start with EDITDASH1:')
  const decoded = decodeShareCode(code)
  assert.equal(decoded.stage.name, stage.name)
  assert.equal(decoded.stage.theme, stage.theme)
  assert.deepEqual(decoded.stage.settings, stage.settings)
  assert.deepEqual(decoded.stage.tiles, stage.tiles)
  assert.deepEqual(decoded.stage.replayTicks, stage.replayTicks)
  assert.deepEqual(decoded.hero.grid, hero.grid)
  assert.equal(decoded.hero.name, hero.name)
  const verifiedDecoded = verifyReplay(decoded.stage, decoded.stage.replayTicks)
  assert.equal(verifiedDecoded.won, true, 'Decoded portal stage replay must still win')
  assert.equal(verifiedDecoded.stars, 3, 'Decoded portal stage replay must collect 3/3 stars')
  console.log(`  ✓ Share code round-trip verified (${code.length} chars, portals preserved)`)
}

// 6. Ship mode unit test (portal switch, thrust up, glide down, safe ceiling y=11, switch back to cube)
{
  const shipTestStage = {
    id: 'test-ship',
    length: 60,
    goalCol: 55,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles: [
      [4, 0, 'ship', 7],
      [30, 5, 'cube', 3],
      [55, 0, 'goal', 5],
    ],
  }
  const sim = new DashSim(shipTestStage)
  assert.equal(sim.mode, 'cube')
  // Advance into ship portal
  for (let i = 0; i < 25; i++) sim.step(false)
  assert.equal(sim.mode, 'ship', 'Ship portal must switch mode to ship')

  // Hold jump -> rises smoothly and clamps cleanly at ceiling y = 11
  const yBefore = sim.y
  for (let i = 0; i < 80; i++) {
    sim.step(true)
    assert.ok(sim.y <= GRID_ROWS - 1, `Ship must stay <= ceiling y=${GRID_ROWS - 1} (got ${sim.y})`)
    assert.ok(sim.y >= 0, `Ship must stay >= floor y=0 (got ${sim.y})`)
  }
  assert.ok(sim.y > yBefore + 2, 'Holding jump in Ship mode must thrust upward')
  assert.equal(sim.thrusting, true, 'Holding jump in Ship mode sets thrusting=true')

  // Release jump -> glides downward gently
  const yPeak = sim.y
  for (let i = 0; i < 30; i++) sim.step(false)
  assert.ok(sim.y < yPeak, 'Releasing jump in Ship mode must glide downward')
  assert.equal(sim.thrusting, false, 'Releasing jump clears thrusting')

  // Fly into Cube portal at col 30, row 5
  while (sim.status === 'playing' && sim.x < 32) {
    sim.step(sim.y < 5.0)
  }
  assert.equal(sim.mode, 'cube', 'Cube portal must switch mode back to cube')
  console.log('  ✓ Ship & Cube portal physics + ceiling boundary unit tests passed')
}

// 7. Gravity-flip mode unit test (grav_up -> ceiling y=11, inverted jump & block underside landing, grav_down)
{
  const gravTestStage = {
    id: 'test-grav',
    length: 60,
    goalCol: 55,
    settings: { speed: 5, gravity: 5, jump: 5 },
    tiles: [
      [4, 0, 'grav_up', 4],
      [18, 11, 'block', 6],
      [19, 11, 'block', 6],
      [20, 11, 'block', 6],
      [26, 10, 'grav_down', 6],
      [55, 0, 'goal', 5],
    ],
  }
  const sim = new DashSim(gravTestStage)
  assert.equal(sim.gravityDir, 1)

  // Step through grav_up portal and reach ceiling y = 11
  for (let i = 0; i < 65; i++) {
    sim.step(false)
    assert.ok(sim.y <= GRID_ROWS - 1 && sim.y >= 0, 'Inverted hero stays within [0, 11]')
  }
  assert.equal(sim.gravityDir, -1, 'grav_up portal must set gravityDir = -1')
  assert.equal(sim.y, GRID_ROWS - 1, 'Inverted hero must run cleanly along ceiling y = 11')
  assert.equal(sim.onGround, true, 'Inverted hero on ceiling must report onGround = true')

  // Inverted jump pushes downward (vy < 0) and lands back on ceiling/block underside
  sim.step(true)
  assert.ok(sim.vy < 0, 'Jumping while inverted must push downward (vy < 0)')
  assert.equal(sim.onGround, false)

  // Continue into grav_down portal and return to normal floor
  while (sim.status === 'playing' && sim.x < 35) {
    sim.step(false)
  }
  assert.equal(sim.gravityDir, 1, 'grav_down portal must restore gravityDir = +1')
  assert.equal(sim.y, 0, 'Hero must return cleanly to floor y = 0 after grav_down')
  console.log('  ✓ Gravity-flip (grav_up / grav_down) & ceiling physics unit tests passed')
}

// 8. Practice Mode checkpoint snapshot & crash-respawn unit test
{
  const stage = PRESET_STAGES[8] // Upside Down
  const sim = new DashSim(stage, { recording: false })
  const ticks = new Set(decompressReplayTicks(stage.replayTicks))
  // Run until past grav_up portal and 1st star collected
  while (sim.status === 'playing' && sim.tick < 155) {
    sim.step(ticks.has(sim.tick))
  }
  assert.equal(sim.gravityDir, -1, 'Should be inverted before checkpoint')
  assert.equal(sim.stars, 1, 'Should have collected 1 star before checkpoint')
  const cp = sim.createCheckpoint()

  // Deliberately stop jumping to trigger a crash
  while (sim.status === 'playing' && sim.tick < 300) {
    sim.step(false)
  }
  assert.equal(sim.status, 'crashed', 'Should crash without input')

  // Restore checkpoint and verify clean respawn preserving x, y, mode, gravityDir, stars
  sim.restoreCheckpoint(cp)
  assert.equal(sim.status, 'playing', 'Checkpoint restore must resume playing state')
  assert.equal(sim.crashReason, null, 'Checkpoint restore must clear crashReason')
  assert.equal(sim.x, cp.x)
  assert.equal(sim.y, cp.y)
  assert.equal(sim.mode, cp.mode)
  assert.equal(sim.gravityDir, -1)
  assert.equal(sim.stars, 1)
  console.log('  ✓ Practice Mode checkpoint snapshot & crash-respawn verified')
}

// 9. AI / Magic Draw hero synthesizer & guaranteed-beatable Magic Stage generator tests
{
  const keywords = getHeroSpriteKeywords()
  assert.ok(keywords.length >= 16, `Expected >= 16 built-in Magic Draw sprites (got ${keywords.length})`)
  for (const kw of [...QUICK_HERO_PROMPTS, ...keywords, 'Purple Dragon', 'Pink Ghost', 'Golden Shark']) {
    const res = synthesizeMagicHero(kw)
    assertValidHeroGrid(res.grid, `Magic:${kw}`)
  }
  // Arbitrary prompts (symmetric cute-creature fallback) + determinism check
  const arbitrary = ['fuzzy cosmic waffle', 'banana wizard', 'cyber frog 9000', 'sparkle marshmallow']
  for (const prompt of arbitrary) {
    const a = synthesizeMagicHero(prompt)
    const b = synthesizeMagicHero(prompt)
    assertValidHeroGrid(a.grid, `Arbitrary:${prompt}`)
    assert.deepEqual(a.grid, b.grid, `Magic Draw must be deterministic for "${prompt}"`)
  }
  console.log(`  ✓ Magic Draw hero synthesizer verified (${keywords.length} handcrafted sprites + arbitrary prompts)`)

  // Magic Stage generator: guaranteed-beatable stages with & without portals
  for (const opts of [
    { length: 60, theme: 'sunny', difficulty: 'Easy', includePortals: false, seed: 101 },
    { length: 80, theme: 'neon', difficulty: 'Medium', includePortals: true, seed: 202 },
    { length: 100, theme: 'galaxy', difficulty: 'Hard', includePortals: true, seed: 303 },
  ]) {
    const gen = generateMagicStage(opts)
    assert.equal(gen.verified, true, `Magic Stage (${opts.difficulty}) must self-verify`)
    assert.ok(Array.isArray(gen.replayTicks) && gen.replayTicks.length > 0, 'Magic Stage must return winning replay')
    const check = verifyReplay(gen.stage, gen.replayTicks)
    assert.equal(check.won, true, `Magic Stage (${opts.difficulty}) replay must win cleanly`)
  }
  console.log('  ✓ Magic Stage generator verified (Easy/Medium/Hard, with & without portals)')
}

console.log('ALL EDITDASH V2 VERIFICATION CHECKS PASSED!')
