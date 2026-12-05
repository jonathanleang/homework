import assert from 'node:assert/strict'
import { PRESET_CLIMBERS, PRESET_TOWERS, HERO_SIZE } from '../src/lib/editclimb/presets.js'
import {
  ClimbSim,
  verifyReplay,
  compressClimbInputs,
  decompressClimbInputs,
} from '../src/lib/editclimb/climbSim.js'
import { encodeShareCode, decodeShareCode } from '../src/lib/editclimb/storage.js'
import { COUNT as PALETTE_COUNT, UI_ORDER } from '../src/lib/editdash/palette.js'

console.log('Verifying EditClimb climbers, towers, determinism, crash checks, and share codes...')

// 1. Palette sanity
assert.equal(PALETTE_COUNT, 15, 'Palette must have 15 entries')
assert.equal(UI_ORDER.length, 15, 'UI_ORDER must include all 15 palette indices')

// 2. All 6 premade climbers are valid 12x12 drawings with substantial pixel art
assert.equal(PRESET_CLIMBERS.length, 6, 'Expected 6 preset climbers')
for (const hero of PRESET_CLIMBERS) {
  assert.equal(hero.grid.length, HERO_SIZE, `Climber ${hero.name} must have 12 rows`)
  let filled = 0
  for (const row of hero.grid) {
    assert.equal(row.length, HERO_SIZE, `Climber ${hero.name} rows must have 12 cols`)
    for (const cell of row) {
      assert.ok(Number.isInteger(cell) && cell >= 0 && cell < PALETTE_COUNT, `Invalid color ${cell} in ${hero.name}`)
      if (cell > 0) filled++
    }
  }
  assert.ok(filled >= 24, `Climber ${hero.name} should have substantial pixel art (got ${filled})`)
}
console.log(`  ✓ ${PRESET_CLIMBERS.length} preset climbers validated (12x12)`)

// 3. All 5 premade towers reach summit with 3/3 stars, are deterministic, and fail with zero input
assert.equal(PRESET_TOWERS.length, 5, 'Expected 5 preset towers')
for (const tower of PRESET_TOWERS) {
  assert.ok(Array.isArray(tower.replayInputs) && tower.replayInputs.length > 0, `${tower.id} must embed replayInputs`)

  const run1 = verifyReplay(tower, tower.replayInputs)
  const run2 = verifyReplay(tower, tower.replayInputs)
  assert.equal(run1.won, true, `${tower.id} replay must reach summit (got status=${run1.status}, reason=${run1.crashReason}, maxY=${run1.maxY})`)
  assert.equal(run1.stars, 3, `${tower.id} replay must collect 3/3 stars (got ${run1.stars}/${run1.totalStars})`)
  assert.equal(run1.totalStars, 3, `${tower.id} must have 3 stars`)
  assert.deepEqual(run1, run2, `${tower.id} replay must be bit-for-bit deterministic`)

  // RLE round-trip check
  const flat = decompressClimbInputs(tower.replayInputs)
  const rle = compressClimbInputs(flat)
  const run3 = verifyReplay(tower, rle)
  assert.deepEqual(run1, run3, `${tower.id} RLE round-trip must match bit-for-bit`)

  // Zero-input must NOT summit
  const zeroRun = verifyReplay(tower, [], 1000)
  assert.equal(zeroRun.won, false, `${tower.id} zero-input run must not reach summit`)

  console.log(`  ✓ Tower "${tower.name}" (${tower.difficulty}, ${tower.theme}, goal R${tower.goalRow}): won in ${run1.finalTime}s, stars ${run1.stars}/${run1.totalStars}, tick ${run1.finalTick}`)
}

// 4. Crash checks (both monster touch and high-altitude fall)
{
  const monsterTower = {
    id: 'test-monster',
    name: 'Monster Test',
    height: 40,
    goalRow: 36,
    tiles: [[5, 3, 'monster', 1], [6, 3, 'monster', 1]],
  }
  const mRun = verifyReplay(monsterTower, [], 300)
  assert.equal(mRun.crashed, true, 'Monster collision must crash')
  assert.equal(mRun.crashReason, 'monster', 'Crash reason should be monster')

  // Fall crash: climb high with a spring, then steer off into empty air
  const fallTower = {
    id: 'test-fall',
    name: 'Fall Test',
    height: 44,
    goalRow: 40,
    tiles: [[6, 2, 'spring', 4]],
  }
  const fRun = verifyReplay(fallTower, [[0, 60], [1, 40], [0, 300]], 400)
  assert.equal(fRun.crashed, true, 'Falling below scrolled camera must crash')
  assert.equal(fRun.crashReason, 'fall', 'Crash reason should be fall')
  console.log('  ✓ Crash checks passed (monster collision + fall below camera)')
}

// 5. Live recording -> RLE -> Replay matches bit-for-bit
{
  const tower = PRESET_TOWERS[2]
  const flat = decompressClimbInputs(tower.replayInputs)
  const rec = new ClimbSim(tower, { recording: true })
  while (rec.status === 'playing' && rec.tick < 2000) {
    rec.step(flat[rec.tick] ?? 0)
  }
  assert.equal(rec.status, 'won')
  const replayed = verifyReplay(tower, rec.getReplayRle())
  assert.equal(replayed.won, true)
  assert.equal(replayed.stars, 3)
  assert.equal(replayed.finalTick, rec.tick)
  console.log('  ✓ Live recording -> RLE -> Replay matches bit-for-bit')
}

// 6. Share code encode/decode lossless round-trip (both tower + hero)
{
  const tower = PRESET_TOWERS[4]
  const hero = PRESET_CLIMBERS[3]
  const code = encodeShareCode({ tower, hero })
  assert.ok(code.startsWith('EDITCLIMB1:'), 'Share code must start with EDITCLIMB1:')
  const decoded = decodeShareCode(code)
  assert.equal(decoded.tower.name, tower.name)
  assert.equal(decoded.tower.theme, tower.theme)
  assert.equal(decoded.tower.height, tower.height)
  assert.equal(decoded.tower.goalRow, tower.goalRow)
  assert.deepEqual(decoded.tower.settings, tower.settings)
  assert.deepEqual(decoded.tower.tiles, tower.tiles)
  assert.deepEqual(decoded.tower.replayInputs, tower.replayInputs)
  assert.deepEqual(decoded.hero.grid, hero.grid)
  assert.equal(decoded.hero.name, hero.name)
  const verifiedDecoded = verifyReplay(decoded.tower, decoded.tower.replayInputs)
  assert.equal(verifiedDecoded.won, true, 'Decoded tower replay must still win')
  assert.equal(verifiedDecoded.stars, 3, 'Decoded tower replay must still collect 3/3 stars')
  console.log(`  ✓ EDITCLIMB1 share code round-trip verified (${code.length} chars)`)
}

console.log('ALL EDITCLIMB VERIFICATION CHECKS PASSED!')
