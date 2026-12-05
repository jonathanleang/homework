import assert from 'node:assert/strict'
import { PRESET_HEROES, PRESET_STAGES, HERO_SIZE } from '../src/lib/editdash/presets.js'
import { DashSim, verifyReplay, compressReplayTicks, decompressReplayTicks } from '../src/lib/editdash/dashSim.js'
import { encodeShareCode, decodeShareCode } from '../src/lib/editdash/storage.js'
import { COUNT as PALETTE_COUNT, UI_ORDER } from '../src/lib/editdash/palette.js'

console.log('Verifying EditDash palette, heroes, stages, determinism, and share codes...')

// 1. Palette sanity
assert.equal(PALETTE_COUNT, 15, 'Palette must have 15 entries')
assert.equal(UI_ORDER.length, 15, 'UI_ORDER must include all 15 palette indices')

// 2. All 8 premade heroes are valid 12x12 drawings with non-empty pixels
assert.equal(PRESET_HEROES.length, 8, 'Expected 8 preset heroes')
for (const hero of PRESET_HEROES) {
  assert.equal(hero.grid.length, HERO_SIZE, `Hero ${hero.name} must have 12 rows`)
  let filled = 0
  for (const row of hero.grid) {
    assert.equal(row.length, HERO_SIZE, `Hero ${hero.name} rows must have 12 cols`)
    for (const cell of row) {
      assert.ok(Number.isInteger(cell) && cell >= 0 && cell < PALETTE_COUNT, `Invalid color ${cell} in ${hero.name}`)
      if (cell > 0) filled++
    }
  }
  assert.ok(filled >= 20, `Hero ${hero.name} should have substantial pixel art (got ${filled})`)
}
console.log(`  ✓ ${PRESET_HEROES.length} preset heroes validated (12x12)`)

// 3. All 7 premade stages win cleanly with embedded replayTicks, are deterministic, and crash on zero input
assert.equal(PRESET_STAGES.length, 7, 'Expected 7 preset stages')
for (const stage of PRESET_STAGES) {
  assert.ok(Array.isArray(stage.replayTicks) && stage.replayTicks.length > 0, `${stage.id} must embed replayTicks`)

  // Replay twice -> bit-for-bit identical determinism
  const run1 = verifyReplay(stage, stage.replayTicks)
  const run2 = verifyReplay(stage, stage.replayTicks)
  assert.equal(run1.won, true, `${stage.id} replay must win (got ${run1.status}, reason=${run1.crashReason}, x=${run1.x})`)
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
  const stage = PRESET_STAGES[0]
  const expectedTicks = new Set(decompressReplayTicks(stage.replayTicks))
  const rec = new DashSim(stage, { recording: true })
  while (rec.status === 'playing' && rec.tick < 1500) {
    rec.step(expectedTicks.has(rec.tick))
  }
  assert.equal(rec.status, 'won')
  const replayed = verifyReplay(stage, rec.getReplayRle())
  assert.equal(replayed.won, true)
  assert.equal(replayed.finalTick, rec.tick)
  assert.equal(replayed.stars, rec.stars)
  console.log('  ✓ Live recording -> RLE -> Replay matches bit-for-bit')
}

// 5. Share code encode/decode lossless round-trip (both stage + hero)
{
  const stage = PRESET_STAGES[3]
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
  assert.equal(verifiedDecoded.won, true, 'Decoded stage replay must still win')
  console.log(`  ✓ Share code round-trip verified (${code.length} chars)`)
}

console.log('ALL EDITDASH VERIFICATION CHECKS PASSED!')
