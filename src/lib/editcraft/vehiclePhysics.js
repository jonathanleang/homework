/**
 * EditCraft 3D — Pure Vehicle & Explorer Physics Simulation (Zero DOM / Three.js deps)
 *
 * Fixed timestep DT = 1/50s for Land, Sea, Air, Space, and Building exploration realms.
 */
import { measureBlocks } from './shapes.js'
import { getSurfaceHeight } from './voxelWorld.js'

export const DT = 1 / 50

export const REALM_INFO = {
  building: { id: 'building', label: 'Build', playLabel: 'Explore Town', emoji: '🔨', color: '#10b981' },
  land: { id: 'land', label: 'Land', playLabel: 'Drive', emoji: '🚗', color: '#f97316' },
  sea: { id: 'sea', label: 'Sea', playLabel: 'Sail', emoji: '⛵', color: '#0ea5e9' },
  air: { id: 'air', label: 'Air', playLabel: 'Fly', emoji: '✈️', color: '#38bdf8' },
  space: { id: 'space', label: 'Space', playLabel: 'Blast Off', emoji: '🚀', color: '#6366f1' },
}

export function analyzeCraftStats(blocks) {
  const info = measureBlocks(blocks)
  const c = info.counts || {}
  const wheels = c.wheel || 0
  const floats = c.float || 0
  const wings = c.wing || 0
  const propellers = c.propeller || 0
  const thrusters = c.thruster || 0
  const seats = c.seat || 0
  const blockCount = Math.max(1, info.count)

  // Gentle weight factor so big builds feel substantial yet always fun for kids
  const massFactor = Math.max(0.72, Math.min(1.18, 1.15 - blockCount * 0.0022))

  return {
    blockCount,
    wheels,
    floats,
    wings,
    propellers,
    thrusters,
    seats,
    minY: info.minY,
    height: info.height,
    // Derived performance stats
    landMaxSpeed: (18 + Math.min(wheels, 8) * 2.2 + Math.min(thrusters, 6) * 2.6) * massFactor,
    landAccel: (24 + Math.min(wheels, 8) * 2.5 + Math.min(thrusters, 6) * 3.0) * massFactor,
    landJump: 12.5 + Math.min(thrusters, 6) * 2.6,
    seaMaxSpeed: (14 + Math.min(floats, 12) * 1.1 + Math.min(thrusters, 6) * 2.4 + Math.min(propellers, 4) * 1.6) * massFactor,
    seaBuoyancy: 0.7 + Math.min(floats, 12) * 0.09,
    airCruiseSpeed: (20 + Math.min(propellers, 4) * 4.2 + Math.min(thrusters, 6) * 3.6 + Math.min(wings, 12) * 0.6) * massFactor,
    airLift: 0.85 + Math.min(wings, 12) * 0.08 + Math.min(propellers, 4) * 0.14,
    spaceMaxSpeed: (26 + Math.min(thrusters, 8) * 3.6) * massFactor,
    spaceAccel: (22 + Math.min(thrusters, 8) * 3.4) * massFactor,
  }
}

/**
 * Deterministic terrain elevation used by BOTH vehiclePhysics.js and world3d.js
 * so wheels & ramps match visual geometry seamlessly.
 */
export function sampleTerrainHeight(x, z, realm = 'land') {
  if (realm === 'sea') {
    return 0
  }
  if (realm === 'space') {
    return -999
  }
  const dist = Math.hypot(x, z)
  // Flat town plaza / spawn pad around center
  if (dist < 18) return 0

  // Smooth circular race road band around r = 46..56 stays gently rolling
  const roadDist = Math.abs(dist - 50)
  const hillBase =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 3.2 +
    Math.sin((x + z) * 0.025) * 1.8

  // 4 fun jump ramps placed around the race loop!
  let rampH = 0
  const ramps = [
    { cx: 0, cz: 50, axis: 'x' },
    { cx: 50, cz: 0, axis: 'z' },
    { cx: 0, cz: -50, axis: 'x' },
    { cx: -50, cz: 0, axis: 'z' },
  ]
  for (const r of ramps) {
    const dx = x - r.cx
    const dz = z - r.cz
    if (Math.abs(dx) < 5.5 && Math.abs(dz) < 5.5) {
      const along = r.axis === 'x' ? dx : dz
      const t = Math.max(0, 1 - Math.abs(along) / 5.5)
      rampH = Math.max(rampH, t * 2.8)
    }
  }

  const blend = Math.min(1, Math.max(0, (dist - 18) / 14))
  const roadFlatten = roadDist < 7 ? 0.25 : 1.0
  return Math.max(0, hillBase * blend * roadFlatten) + rampH
}

/**
 * Deterministic water wave elevation & slope for Sea realm.
 */
export function sampleWave(x, z, time) {
  const h =
    Math.sin(x * 0.14 + time * 1.9) * 0.42 +
    Math.cos(z * 0.12 - time * 1.45) * 0.34
  const pitch = Math.cos(z * 0.12 - time * 1.45) * 0.07
  const roll = Math.cos(x * 0.14 + time * 1.9) * 0.08
  return { h, pitch, roll }
}

/**
 * Creates collectible rings/hoops tailored to each realm.
 */
export function createRealmRings(realm, voxelWorld = null) {
  const rings = []
  if (realm === 'land' || realm === 'building') {
    const count = 10
    const loopR = voxelWorld ? 34 : 48
    const sampleH = (x, z) =>
      voxelWorld ? getSurfaceHeight(voxelWorld, x, z) : sampleTerrainHeight(x, z, 'land')
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.25
      const x = Math.sin(a) * loopR
      const z = Math.cos(a) * loopR
      const y = sampleH(x, z) + 3.2
      rings.push({ id: `land-ring-${i}`, x, y, z, radius: 4.8, collected: false })
    }
    // 2 close starter rings straight ahead (+Z) for instant joy!
    const z2 = voxelWorld ? 30 : 32
    rings.unshift({ id: 'land-ring-start-2', x: 0, y: sampleH(0, z2) + 3.2, z: z2, radius: 4.8, collected: false })
    rings.unshift({ id: 'land-ring-start-1', x: 0, y: sampleH(0, 16) + 3.2, z: 16, radius: 4.8, collected: false })
  } else if (realm === 'sea') {
    const seaY = voxelWorld ? 4.8 : 4.1
    const coords = voxelWorld
      ? [
          [0, seaY, 16], [6, seaY, 32], [20, seaY, 40], [38, seaY, 26],
          [42, seaY, 4], [32, seaY, -22], [12, seaY, -38], [-18, seaY, -36],
          [-38, seaY, -10], [-28, seaY, 20],
        ]
      : [
          [0, 4.1, 18], [8, 4.1, 36], [24, 4.1, 48], [46, 4.1, 34],
          [54, 4.1, 8], [40, 4.1, -24], [14, 4.1, -46], [-22, 4.1, -42],
          [-46, 4.1, -12], [-34, 4.1, 24],
        ]
    coords.forEach(([x, y, z], i) => {
      rings.push({ id: `sea-ring-${i}`, x, y, z, radius: 5.2, collected: false })
    })
  } else if (realm === 'air') {
    const coords = [
      [0, 22, 24], [12, 28, 52], [38, 34, 72], [68, 30, 42],
      [76, 38, -8], [46, 42, -52], [0, 32, -68], [-48, 36, -44],
      [-68, 28, 8], [-36, 24, 48],
    ]
    coords.forEach(([x, y, z], i) => {
      rings.push({ id: `air-ring-${i}`, x, y, z, radius: 6.8, collected: false })
    })
  } else if (realm === 'space') {
    const coords = [
      [0, 22, 26], [10, 28, 56], [34, 38, 82], [64, 24, 54],
      [78, 12, 6], [52, 30, -48], [6, 42, -74], [-44, 26, -52],
      [-72, 16, -4], [-38, 34, 42],
    ]
    coords.forEach(([x, y, z], i) => {
      rings.push({ id: `space-ring-${i}`, x, y, z, radius: 7.4, collected: false })
    })
  }
  return rings
}

export function createSimState(realm, blocks, voxelWorld = null) {
  const stats = analyzeCraftStats(blocks)
  const r = REALM_INFO[realm] ? realm : 'land'
  const startZ = r === 'building' ? -12 : 0
  let startY = r === 'air' ? 20 : r === 'space' ? 20 : r === 'sea' ? 0.35 : 0
  if (voxelWorld) {
    if (r === 'land' || r === 'building') {
      startY = getSurfaceHeight(voxelWorld, 0, startZ)
    } else if (r === 'sea') {
      startY = 1.25
    }
  }
  return {
    realm: r,
    stats,
    time: 0,
    x: 0,
    y: startY,
    z: startZ,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0, // 0 faces +Z
    pitch: 0,
    roll: 0,
    speed: 0,
    grounded: r === 'land' || r === 'building',
    wheelSpin: 0,
    propellerSpin: 0,
    thrustIntensity: 0,
    boostTimer: 0,
    rings: createRealmRings(r, voxelWorld),
    ringsCollected: 0,
    distanceTraveled: 0,
  }
}

/**
 * Advances simulation by `dt` seconds.
 * `input` shape: { forward, backward, left, right, up, down, boost } (booleans).
 * Optional `voxelWorld` supplies live voxel surface elevations so driving climbs
 * player-placed blocks/bridges and drops into dug trenches immediately.
 */
export function stepSim(sim, input = {}, dt = DT, voxelWorld = null) {
  const prevX = sim.x
  const prevY = sim.y
  const prevZ = sim.z

  const queryGround = (x, z) =>
    voxelWorld ? getSurfaceHeight(voxelWorld, x, z) : sampleTerrainHeight(x, z, 'land')

  const fwd = input.forward ? 1 : 0
  const back = input.backward ? 1 : 0
  const left = input.left ? 1 : 0
  const right = input.right ? 1 : 0
  const up = input.up ? 1 : 0
  const down = input.down ? 1 : 0
  const boost = Boolean(input.boost)

  sim.time += dt
  const st = sim.stats

  if (sim.realm === 'building') {
    // Free-walk explorer around Island Town
    const turnRate = 2.4
    sim.yaw += (left - right) * turnRate * dt
    const targetSpeed = (fwd - back) * 14
    sim.speed += (targetSpeed - sim.speed) * Math.min(1, dt * 10)
    sim.vx = Math.sin(sim.yaw) * sim.speed
    sim.vz = Math.cos(sim.yaw) * sim.speed
    sim.x += sim.vx * dt
    sim.z += sim.vz * dt
    let groundY = queryGround(sim.x, sim.z)
    if (voxelWorld && sim.grounded && groundY - sim.y > 4.5) {
      sim.x = prevX
      sim.z = prevZ
      sim.speed *= 0.25
      groundY = queryGround(sim.x, sim.z)
    }
    if ((up || boost) && sim.grounded) {
      sim.vy = 11.5
      sim.grounded = false
    }
    if (voxelWorld && sim.grounded && groundY > sim.y) {
      const stepDelta = groundY - sim.y
      sim.y = stepDelta < 0.08 ? groundY : Math.min(groundY, sim.y + Math.max(20 * dt, stepDelta * 18 * dt))
      sim.vy = 0
      sim.grounded = true
    } else {
      sim.vy -= 28 * dt
      sim.y += sim.vy * dt
      if (sim.y <= groundY) {
        sim.y = groundY
        sim.vy = 0
        sim.grounded = true
      } else {
        sim.grounded = false
      }
    }
    sim.pitch = 0
    sim.roll = (right - left) * 0.08
    sim.thrustIntensity = 0
  } else if (sim.realm === 'land') {
    const throttle = fwd - back
    const steer = left - right
    const boostMult = boost ? 1.32 : 1.0
    const maxSpd = st.landMaxSpeed * boostMult

    if (throttle !== 0) {
      sim.speed += throttle * st.landAccel * boostMult * dt
    } else {
      sim.speed *= Math.pow(0.08, dt)
      if (Math.abs(sim.speed) < 0.08) sim.speed = 0
    }
    sim.speed = Math.max(-maxSpd * 0.55, Math.min(maxSpd, sim.speed))

    // Responsive steering even at low speed so kids never feel stuck
    const steerDir = sim.speed >= -0.4 ? 1 : -1
    const steerFactor = Math.min(1, Math.abs(sim.speed) / 4.5 + 0.35)
    sim.yaw += steer * steerDir * 2.25 * steerFactor * dt

    sim.vx = Math.sin(sim.yaw) * sim.speed
    sim.vz = Math.cos(sim.yaw) * sim.speed
    sim.x += sim.vx * dt
    sim.z += sim.vz * dt

    // Keep inside island boundary radius
    const maxR = voxelWorld ? 54 : 115
    const dist = Math.hypot(sim.x, sim.z)
    if (dist > maxR) {
      sim.x = (sim.x / dist) * maxR
      sim.z = (sim.z / dist) * maxR
      sim.speed *= 0.65
    }

    let groundY = queryGround(sim.x, sim.z)
    if (voxelWorld && sim.grounded && groundY - sim.y > 4.5) {
      sim.x = prevX
      sim.z = prevZ
      sim.speed *= 0.25
      groundY = queryGround(sim.x, sim.z)
    }

    // Jump & thruster hop
    if ((up || boost) && sim.grounded) {
      sim.vy = st.landJump
      sim.grounded = false
    }

    if (voxelWorld && sim.grounded && groundY > sim.y) {
      // Smoothly step up onto voxel hills, ramps, or player-placed stairs/bridges!
      const stepDelta = groundY - sim.y
      sim.y = stepDelta < 0.08 ? groundY : Math.min(groundY, sim.y + Math.max(22 * dt, stepDelta * 18 * dt))
      sim.vy = 0
      sim.grounded = true
    } else {
      sim.vy -= 30 * dt
      sim.y += sim.vy * dt
      if (sim.y <= groundY) {
        sim.y = groundY
        sim.vy = 0
        sim.grounded = true
      } else {
        sim.grounded = false
      }
    }

    // Gentle slope pitch & cornering roll
    const aheadY = queryGround(sim.x + Math.sin(sim.yaw) * 2.2, sim.z + Math.cos(sim.yaw) * 2.2)
    const clampedDiff = Math.max(-2.6, Math.min(2.6, groundY - aheadY))
    const targetPitch = sim.grounded ? Math.atan2(clampedDiff, 2.2) : Math.max(-0.35, Math.min(0.35, -sim.vy * 0.025))
    sim.pitch += (targetPitch - sim.pitch) * Math.min(1, dt * 8)
    const targetRoll = -steer * Math.min(1, Math.abs(sim.speed) / 14) * 0.18
    sim.roll += (targetRoll - sim.roll) * Math.min(1, dt * 9)

    sim.wheelSpin += sim.speed * dt * 2.4
    sim.propellerSpin += (4 + Math.abs(sim.speed) * 0.9) * dt
    sim.thrustIntensity = (boost || fwd > 0) && st.thrusters > 0 ? (boost ? 1.0 : 0.55) : 0
  } else if (sim.realm === 'sea') {
    const throttle = fwd - back
    const steer = left - right
    const boostMult = boost ? 1.35 : 1.0
    const maxSpd = st.seaMaxSpeed * boostMult

    if (throttle !== 0) {
      sim.speed += throttle * (16 + st.floats * 0.8 + st.thrusters * 2.0) * boostMult * dt
    } else {
      sim.speed *= Math.pow(0.22, dt)
      if (Math.abs(sim.speed) < 0.05) sim.speed = 0
    }
    sim.speed = Math.max(-maxSpd * 0.45, Math.min(maxSpd, sim.speed))

    const turnScale = 1.85 * Math.min(1.15, Math.abs(sim.speed) / 6 + 0.45)
    sim.yaw += steer * (sim.speed >= -0.3 ? 1 : -1) * turnScale * dt

    sim.vx = Math.sin(sim.yaw) * sim.speed
    sim.vz = Math.cos(sim.yaw) * sim.speed
    sim.x += sim.vx * dt
    sim.z += sim.vz * dt

    const maxR = voxelWorld ? 50 : 135
    const dist = Math.hypot(sim.x, sim.z)
    if (dist > maxR) {
      sim.x = (sim.x / dist) * maxR
      sim.z = (sim.z / dist) * maxR
      sim.speed *= 0.6
    }

    if (voxelWorld) {
      const islandH = getSurfaceHeight(voxelWorld, sim.x, sim.z)
      if (islandH > 2.2) {
        sim.x = prevX
        sim.z = prevZ
        sim.speed *= 0.25
      }
    }

    const wave = sampleWave(sim.x, sim.z, sim.time)
    const buoyOffset = 0.25 * st.seaBuoyancy
    const targetY = voxelWorld ? 1.0 + wave.h * 0.45 + buoyOffset : wave.h + buoyOffset
    sim.y += (targetY - sim.y) * Math.min(1, dt * 7)
    sim.vy = 0
    sim.grounded = true

    const targetPitch = wave.pitch - Math.min(0.18, sim.speed * 0.008)
    const targetRoll = wave.roll - steer * Math.min(1, Math.abs(sim.speed) / 12) * 0.22
    sim.pitch += (targetPitch - sim.pitch) * Math.min(1, dt * 6)
    sim.roll += (targetRoll - sim.roll) * Math.min(1, dt * 6)

    sim.propellerSpin += (6 + Math.abs(sim.speed) * 1.4) * dt
    sim.thrustIntensity = (boost || fwd > 0) ? (boost ? 1.0 : 0.45) : 0.1
  } else if (sim.realm === 'air') {
    const steer = left - right
    const climb = up - down
    const boostMult = boost ? 1.38 : 1.0

    // Planes maintain gentle forward cruise lift so kids can steer smoothly!
    const baseCruise = st.airCruiseSpeed * 0.58
    const targetSpeed = fwd
      ? st.airCruiseSpeed * boostMult
      : back
        ? Math.max(8, baseCruise * 0.55)
        : baseCruise * boostMult
    sim.speed += (targetSpeed - sim.speed) * Math.min(1, dt * 3.5)

    sim.yaw += steer * 1.85 * dt

    const targetPitch = Math.max(-0.55, Math.min(0.55, -climb * 0.46))
    sim.pitch += (targetPitch - sim.pitch) * Math.min(1, dt * 5.5)

    const targetRoll = -steer * 0.48
    sim.roll += (targetRoll - sim.roll) * Math.min(1, dt * 6.0)

    const horiz = Math.cos(sim.pitch) * sim.speed
    sim.vx = Math.sin(sim.yaw) * horiz
    sim.vz = Math.cos(sim.yaw) * horiz
    // Climb proportional to pitch & wing/propeller lift
    sim.vy = -Math.sin(sim.pitch) * sim.speed * Math.min(1.35, st.airLift)

    sim.x += sim.vx * dt
    sim.y += sim.vy * dt
    sim.z += sim.vz * dt

    // Safe sky ceiling & island floor bounce-safety
    const floorY = (voxelWorld ? Math.max(1.5, getSurfaceHeight(voxelWorld, sim.x, sim.z)) : sampleTerrainHeight(sim.x, sim.z, 'land')) + 3.0
    if (sim.y < floorY) {
      sim.y = floorY
      if (sim.pitch > 0) sim.pitch *= 0.4
      sim.vy = Math.max(0, sim.vy)
    } else if (sim.y > 76) {
      sim.y = 76
      if (sim.pitch < 0) sim.pitch *= 0.4
    }

    const maxR = 145
    const dist = Math.hypot(sim.x, sim.z)
    if (dist > maxR) {
      sim.x = (sim.x / dist) * maxR
      sim.z = (sim.z / dist) * maxR
    }

    sim.propellerSpin += (18 + sim.speed * 0.9) * dt
    sim.thrustIntensity = boost ? 1.0 : fwd ? 0.72 : 0.35
  } else if (sim.realm === 'space') {
    const steer = left - right
    const pitchInput = up - down
    const throttle = fwd - back
    const boostMult = boost ? 1.5 : 1.0

    sim.yaw += steer * 2.0 * dt
    const targetPitch = Math.max(-0.85, Math.min(0.85, sim.pitch - pitchInput * 1.45 * dt))
    sim.pitch = pitchInput !== 0 ? targetPitch : sim.pitch * Math.pow(0.45, dt)
    const targetRoll = -steer * 0.38
    sim.roll += (targetRoll - sim.roll) * Math.min(1, dt * 5)

    // Zero-G forward thrust + gentle cosmic damping for intuitive control
    const fx = Math.sin(sim.yaw) * Math.cos(sim.pitch)
    const fy = -Math.sin(sim.pitch)
    const fz = Math.cos(sim.yaw) * Math.cos(sim.pitch)

    if (throttle !== 0 || boost) {
      const accel = (throttle !== 0 ? throttle : 1) * st.spaceAccel * boostMult
      sim.vx += fx * accel * dt
      sim.vy += fy * accel * dt
      sim.vz += fz * accel * dt
    } else {
      // Gentle space drag so kids can line up warp hoops cleanly
      const drag = Math.pow(0.42, dt)
      sim.vx *= drag
      sim.vy *= drag
      sim.vz *= drag
    }

    // Clamp max space velocity
    const maxSpd = st.spaceMaxSpeed * boostMult
    const spd = Math.hypot(sim.vx, sim.vy, sim.vz)
    if (spd > maxSpd) {
      const scale = maxSpd / spd
      sim.vx *= scale
      sim.vy *= scale
      sim.vz *= scale
    }
    sim.speed = Math.hypot(sim.vx, sim.vy, sim.vz)

    sim.x += sim.vx * dt
    sim.y += sim.vy * dt
    sim.z += sim.vz * dt

    // Keep within cosmic play sphere
    const maxR = 160
    const dist = Math.hypot(sim.x, sim.y - 20, sim.z)
    if (dist > maxR) {
      const scale = maxR / dist
      sim.x *= scale
      sim.y = 20 + (sim.y - 20) * scale
      sim.z *= scale
    }

    sim.propellerSpin += 10 * dt
    sim.thrustIntensity = boost ? 1.0 : throttle > 0 ? 0.8 : 0.25
  }

  sim.distanceTraveled += Math.hypot(sim.x - prevX, sim.y - prevY, sim.z - prevZ)

  // Check ring collection
  let collectedRing = null
  for (const ring of sim.rings) {
    if (ring.collected) continue
    const d = Math.hypot(sim.x - ring.x, (sim.y + 1.4) - ring.y, sim.z - ring.z)
    if (d <= ring.radius + 1.8) {
      ring.collected = true
      sim.ringsCollected += 1
      collectedRing = ring
      break
    }
  }

  const allRingsCleared = sim.rings.length > 0 && sim.ringsCollected >= sim.rings.length
  return {
    collectedRing,
    ringsCollected: sim.ringsCollected,
    totalRings: sim.rings.length,
    allRingsCleared,
  }
}
