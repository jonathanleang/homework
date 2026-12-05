import assert from 'node:assert/strict'
import { PRESET_CARS, PRESET_TRACKS, CAR_SIZE } from '../src/lib/edittrack/presets.js'
import {
  TrackSim,
  verifyReplay,
  compressSteerInputs,
  decompressSteerInputs,
} from '../src/lib/edittrack/trackSim.js'
import { encodeShareCode, decodeShareCode } from '../src/lib/edittrack/storage.js'
import { COUNT as PALETTE_COUNT, UI_ORDER } from '../src/lib/editdash/palette.js'

console.log('Verifying EditTrack cars, tracks, determinism, zero-input failure, and share codes...')

// 1. Palette sanity
assert.equal(PALETTE_COUNT, 15, 'Palette must have 15 entries')
assert.equal(UI_ORDER.length, 15, 'UI_ORDER must include all 15 palette indices')

// 2. All 6 premade cars are valid 12x12 drawings with substantial pixel art
assert.equal(PRESET_CARS.length, 6, 'Expected 6 preset cars')
for (const car of PRESET_CARS) {
  assert.equal(car.grid.length, CAR_SIZE, `Car ${car.name} must have 12 rows`)
  let filled = 0
  for (const row of car.grid) {
    assert.equal(row.length, CAR_SIZE, `Car ${car.name} rows must have 12 cols`)
    for (const cell of row) {
      assert.ok(Number.isInteger(cell) && cell >= 0 && cell < PALETTE_COUNT, `Invalid color ${cell} in ${car.name}`)
      if (cell > 0) filled++
    }
  }
  assert.ok(filled >= 30, `Car ${car.name} should have substantial pixel art (got ${filled})`)
}
console.log(`  ✓ ${PRESET_CARS.length} preset cars validated (12x12)`)

// 3. All 5 premade tracks win cleanly with embedded replayInputs, are deterministic, and fail with zero input
assert.equal(PRESET_TRACKS.length, 5, 'Expected 5 preset tracks')
for (const track of PRESET_TRACKS) {
  assert.ok(Array.isArray(track.replayInputs) && track.replayInputs.length > 0, `${track.id} must embed replayInputs`)

  const run1 = verifyReplay(track, track.replayInputs)
  const run2 = verifyReplay(track, track.replayInputs)
  assert.equal(run1.won, true, `${track.id} replay must win (got status=${run1.status}, lap=${run1.lap})`)
  assert.equal(run1.lapTimes.length, track.settings.laps, `${track.id} must complete all ${track.settings.laps} laps`)
  assert.deepEqual(run1, run2, `${track.id} replay must be bit-for-bit deterministic`)

  // RLE round-trip check
  const flat = decompressSteerInputs(track.replayInputs)
  const rle = compressSteerInputs(flat)
  const run3 = verifyReplay(track, rle)
  assert.deepEqual(run1, run3, `${track.id} RLE round-trip must match bit-for-bit`)

  // Zero-input run must NOT win on non-trivial turned tracks
  const zeroRun = verifyReplay(track, [], 1500)
  assert.equal(zeroRun.won, false, `${track.id} zero-input run must not win`)

  console.log(`  ✓ Track "${track.name}" (${track.difficulty}, ${track.theme}, ${track.settings.laps} laps): won in ${run1.finalTime}s (best lap ${run1.bestLapTime}s, tick ${run1.finalTick}), zero-input won=${zeroRun.won}`)
}

// 4. Live recording -> RLE -> Replay matches bit-for-bit
{
  const track = PRESET_TRACKS[0]
  const flat = decompressSteerInputs(track.replayInputs)
  const rec = new TrackSim(track, { recording: true })
  while (rec.status === 'playing' && rec.tick < 2000) {
    rec.step(flat[rec.tick] ?? 0)
  }
  assert.equal(rec.status, 'won')
  const replayed = verifyReplay(track, rec.getReplayRle())
  assert.equal(replayed.won, true)
  assert.equal(replayed.finalTick, rec.tick)
  assert.equal(replayed.finalTime, rec.finalTime)
  console.log('  ✓ Live recording -> RLE -> Replay matches bit-for-bit')
}

// 5. Share code encode/decode lossless round-trip (both track + car)
{
  const track = PRESET_TRACKS[3]
  const car = PRESET_CARS[2]
  const code = encodeShareCode({ track, car })
  assert.ok(code.startsWith('EDITTRACK1:'), 'Share code must start with EDITTRACK1:')
  const decoded = decodeShareCode(code)
  assert.equal(decoded.track.name, track.name)
  assert.equal(decoded.track.theme, track.theme)
  assert.equal(decoded.track.startDir, track.startDir)
  assert.deepEqual(decoded.track.settings, track.settings)
  assert.deepEqual(decoded.track.tiles, track.tiles)
  assert.deepEqual(decoded.track.replayInputs, track.replayInputs)
  assert.deepEqual(decoded.car.grid, car.grid)
  assert.equal(decoded.car.name, car.name)
  const verifiedDecoded = verifyReplay(decoded.track, decoded.track.replayInputs)
  assert.equal(verifiedDecoded.won, true, 'Decoded track replay must still win')
  console.log(`  ✓ EDITTRACK1 share code round-trip verified (${code.length} chars)`)
}

console.log('ALL EDITTRACK VERIFICATION CHECKS PASSED!')
