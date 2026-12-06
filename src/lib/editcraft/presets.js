/**
 * EditCraft 3D — 8 Rich Handcrafted 3D Premade Blueprints (with 16×16 Minecraft Textures!)
 * Ready to load, edit, stamp to Island Town, or drive/sail/fly/launch immediately!
 *
 * Color indices (EditBird 2 palette):
 * 1 Red, 2 Blue, 3 Green, 4 Yellow, 5 Black, 6 Cyan, 7 Magenta,
 * 8 Gray, 9 Orange, 10 Purple, 11 Pink, 12 Brown, 13 Lime, 14 White
 */
import { normalizeBlocks } from './shapes.js'

function b(x, y, z, shape, color, rot = 0, texture = '') {
  return { x, y, z, shape, color, rot, texture }
}

function buildCozyCottage() {
  const blocks = []
  // Cobblestone foundation slab & oak porch step
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      blocks.push(b(x, 0, z, 'slab', 8, 0, 'cobble'))
    }
  }
  blocks.push(b(0, 0, 3, 'slab', 12, 0, 'oak_plank'))

  // Warm birch plank cottage walls with oak log timber corners & doorway at +Z
  for (let y = 1; y <= 3; y++) {
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        const onEdge = x === -2 || x === 2 || z === -2 || z === 2
        if (!onEdge) continue
        // Front doorway opening
        if (z === 2 && x === 0 && (y === 1 || y === 2)) continue
        // Glass windows
        if (
          y === 2 &&
          ((z === 2 && Math.abs(x) === 1) ||
            (z === -2 && Math.abs(x) <= 1) ||
            (Math.abs(x) === 2 && z === 0))
        ) {
          blocks.push(b(x, y, z, 'glass', 6))
          continue
        }
        const isCorner = Math.abs(x) === 2 && Math.abs(z) === 2
        blocks.push(
          b(x, y, z, 'box', isCorner ? 12 : 14, 0, isCorner ? 'oak_log' : 'birch_plank')
        )
      }
    }
  }
  // Leafy flower boxes by front windows
  blocks.push(b(-1, 1, 3, 'slab', 3, 0, 'leaves'))
  blocks.push(b(1, 1, 3, 'slab', 3, 0, 'leaves'))

  // Peaked terracotta roof_tile gable (layer y = 4 & 5 & oak ridge y = 6)
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-3, 4, z, 'wedge', 1, 1, 'roof_tile'))
    blocks.push(b(3, 4, z, 'wedge', 1, 3, 'roof_tile'))
    for (let x = -2; x <= 2; x++) {
      blocks.push(b(x, 4, z, 'box', 1, 0, 'roof_tile'))
    }
  }
  for (let z = -2; z <= 2; z++) {
    blocks.push(b(-2, 5, z, 'wedge', 1, 1, 'roof_tile'))
    blocks.push(b(2, 5, z, 'wedge', 1, 3, 'roof_tile'))
    for (let x = -1; x <= 1; x++) {
      blocks.push(b(x, 5, z, 'box', 1, 0, 'roof_tile'))
    }
    blocks.push(b(0, 6, z, 'slab', 12, 0, 'oak_plank'))
  }
  // Red brick chimney
  blocks.push(b(2, 5, -1, 'box', 1, 0, 'red_brick'))
  blocks.push(b(2, 6, -1, 'box', 1, 0, 'red_brick'))
  blocks.push(b(2, 7, -1, 'cylinder', 8, 0, 'cobble'))
  return normalizeBlocks(blocks)
}

function buildCastleTower() {
  const blocks = []
  // Cobblestone & stone brick courtyard walls + oak courtyard floor
  for (let x = -3; x <= 3; x++) {
    for (let z = -3; z <= 3; z++) {
      const onWall = Math.abs(x) === 3 || Math.abs(z) === 3
      if (onWall) {
        if (z === 3 && Math.abs(x) <= 1) continue // Gate opening
        blocks.push(b(x, 0, z, 'box', 8, 0, 'cobble'))
        blocks.push(b(x, 1, z, 'box', 8, 0, 'stone_brick'))
        if ((x + z) % 2 === 0) blocks.push(b(x, 2, z, 'slab', 8, 0, 'stone_brick'))
      } else {
        blocks.push(b(x, 0, z, 'slab', 12, 0, 'oak_plank'))
      }
    }
  }
  // Oak log gate arch
  blocks.push(b(-1, 2, 3, 'box', 12, 0, 'oak_log'))
  blocks.push(b(0, 2, 3, 'box', 12, 0, 'oak_log'))
  blocks.push(b(1, 2, 3, 'box', 12, 0, 'oak_log'))

  // Central carved stone_brick keep tower
  for (let y = 1; y <= 6; y++) {
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        const edge = Math.abs(x) === 1 || Math.abs(z) === 1
        if (!edge) continue
        if (y === 4 && ((x === 0 && Math.abs(z) === 1) || (z === 0 && Math.abs(x) === 1))) {
          blocks.push(b(x, y, z, 'glass', 6))
        } else {
          const isCorner = Math.abs(x) === 1 && Math.abs(z) === 1
          blocks.push(b(x, y, z, 'box', 8, 0, isCorner ? 'cobble' : 'stone_brick'))
        }
      }
    }
  }
  // Battlements ring at y = 7
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      if (Math.abs(x) === 2 || Math.abs(z) === 2) {
        blocks.push(b(x, 7, z, 'box', 8, 0, 'stone_brick'))
        if ((Math.abs(x) + Math.abs(z)) % 2 === 0) {
          blocks.push(b(x, 8, z, 'box', 8, 0, 'cobble'))
        }
      } else {
        blocks.push(b(x, 7, z, 'slab', 12, 0, 'oak_plank'))
      }
    }
  }
  // Royal roof spire + gleaming gold_block finial & banner
  blocks.push(b(0, 8, 0, 'cylinder', 2))
  blocks.push(b(0, 9, 0, 'cone', 2))
  blocks.push(b(0, 10, 0, 'cylinder', 4, 0, 'gold_block'))
  blocks.push(b(1, 10, 0, 'slab', 1, 0, 'roof_tile'))
  return normalizeBlocks(blocks)
}

function buildTurboBuggy() {
  const blocks = []
  // 4 chunky racing wheels with metal hubs
  blocks.push(b(-2, 0, 2, 'wheel', 5, 0, 'metal_plate'))
  blocks.push(b(2, 0, 2, 'wheel', 5, 0, 'metal_plate'))
  blocks.push(b(-2, 0, -2, 'wheel', 5, 0, 'metal_plate'))
  blocks.push(b(2, 0, -2, 'wheel', 5, 0, 'metal_plate'))

  // Low carbon-fiber racing chassis
  for (let x = -1; x <= 1; x++) {
    for (let z = -3; z <= 3; z++) {
      blocks.push(b(x, 0, z, 'slab', 5, 0, 'carbon'))
    }
  }
  // Sleek red side pods + center checkered stripe & tech circuit engine bay
  for (let x = -1; x <= 1; x++) {
    for (let z = -2; z <= 2; z++) {
      if (x === 0 && z === 0) continue // seat slot
      const tex =
        x === 0 && z === -1
          ? 'circuit'
          : x === 0
            ? 'checker'
            : 'red_brick'
      blocks.push(b(x, 1, z, 'box', 1, 0, tex))
    }
  }
  // Aerodynamic wedge nose + gleaming gold headlights
  blocks.push(b(-1, 1, 3, 'wedge', 1, 0, 'red_brick'))
  blocks.push(b(0, 1, 3, 'wedge', 14, 0, 'checker'))
  blocks.push(b(1, 1, 3, 'wedge', 1, 0, 'red_brick'))
  blocks.push(b(-1, 0, 3, 'box', 4, 0, 'gold_block'))
  blocks.push(b(1, 0, 3, 'box', 4, 0, 'gold_block'))

  // Cockpit seat + glass windshield
  blocks.push(b(0, 1, 0, 'seat', 12, 0, 'carbon'))
  blocks.push(b(-1, 2, 1, 'glass', 6))
  blocks.push(b(0, 2, 1, 'glass', 6))
  blocks.push(b(1, 2, 1, 'glass', 6))

  // Rear carbon racing wing & metal booster
  blocks.push(b(-1, 2, -2, 'box', 5, 0, 'carbon'))
  blocks.push(b(1, 2, -2, 'box', 5, 0, 'carbon'))
  blocks.push(b(-1, 3, -2, 'wing', 4, 0, 'carbon'))
  blocks.push(b(0, 3, -2, 'wing', 4, 0, 'checker'))
  blocks.push(b(1, 3, -2, 'wing', 4, 0, 'carbon'))
  blocks.push(b(0, 1, -3, 'thruster', 9, 0, 'metal_plate'))
  return normalizeBlocks(blocks)
}

function buildMonsterTruck() {
  const blocks = []
  // Giant raised wheels on wide axles
  const wheelCoords = [
    [-2, 0, 2], [2, 0, 2],
    [-2, 0, -2], [2, 0, -2],
    [-3, 0, 2], [3, 0, 2],
    [-3, 0, -2], [3, 0, -2],
  ]
  for (const [x, y, z] of wheelCoords) {
    blocks.push(b(x, y, z, 'wheel', 5, 0, 'gold_block'))
  }
  // Heavy metal suspension struts
  blocks.push(b(-1, 1, 2, 'cylinder', 8, 0, 'metal_plate'))
  blocks.push(b(1, 1, 2, 'cylinder', 8, 0, 'metal_plate'))
  blocks.push(b(-1, 1, -2, 'cylinder', 8, 0, 'metal_plate'))
  blocks.push(b(1, 1, -2, 'cylinder', 8, 0, 'metal_plate'))

  // Golden-armored truck deck & body at y = 2
  for (let x = -2; x <= 2; x++) {
    for (let z = -3; z <= 3; z++) {
      blocks.push(
        b(x, 2, z, 'box', 4, 0, Math.abs(x) === 2 ? 'carbon' : 'gold_block')
      )
    }
  }
  // Front steel grill & glowing magma headlights
  blocks.push(b(-2, 2, 4, 'slab', 9, 0, 'magma'))
  blocks.push(b(-1, 2, 4, 'slab', 8, 0, 'metal_plate'))
  blocks.push(b(0, 2, 4, 'slab', 8, 0, 'metal_plate'))
  blocks.push(b(1, 2, 4, 'slab', 8, 0, 'metal_plate'))
  blocks.push(b(2, 2, 4, 'slab', 9, 0, 'magma'))
  blocks.push(b(-1, 3, 3, 'wedge', 4, 0, 'gold_block'))
  blocks.push(b(0, 3, 3, 'wedge', 14, 0, 'checker'))
  blocks.push(b(1, 3, 3, 'wedge', 4, 0, 'gold_block'))

  // Tall cabin with glass windshield & carbon rollbar
  blocks.push(b(0, 3, 0, 'seat', 1, 0, 'red_brick'))
  blocks.push(b(-1, 3, 1, 'glass', 6))
  blocks.push(b(0, 3, 1, 'glass', 6))
  blocks.push(b(1, 3, 1, 'glass', 6))
  blocks.push(b(-1, 3, -1, 'box', 4, 0, 'gold_block'))
  blocks.push(b(1, 3, -1, 'box', 4, 0, 'gold_block'))
  blocks.push(b(-1, 4, 0, 'slab', 4, 0, 'gold_block'))
  blocks.push(b(0, 4, 0, 'slab', 14, 0, 'checker'))
  blocks.push(b(1, 4, 0, 'slab', 4, 0, 'gold_block'))
  // Rollbar lights
  blocks.push(b(-1, 4, -2, 'cylinder', 5, 0, 'carbon'))
  blocks.push(b(1, 4, -2, 'cylinder', 5, 0, 'carbon'))
  blocks.push(b(0, 4, -2, 'slab', 5, 0, 'carbon'))
  blocks.push(b(0, 5, -2, 'sphere', 9, 0, 'magma'))
  return normalizeBlocks(blocks)
}

function buildSunnySpeedboat() {
  const blocks = []
  // Buoyant ice/blue & space_hull pontoons at y = 0
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-1, 0, z, 'float', 2, 0, 'ice'))
    blocks.push(b(0, 0, z, 'float', 14, 0, 'space_hull'))
    blocks.push(b(1, 0, z, 'float', 2, 0, 'ice'))
  }
  blocks.push(b(0, 0, 4, 'wedge', 2, 0, 'space_hull'))

  // Crisp birch_plank & oak_plank marine deck at y = 1
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-1, 1, z, 'box', 14, 0, 'space_hull'))
    blocks.push(b(1, 1, z, 'box', 14, 0, 'space_hull'))
  }
  blocks.push(b(0, 1, 3, 'wedge', 14, 0, 'space_hull'))
  blocks.push(b(0, 1, 2, 'box', 4, 0, 'birch_plank'))
  blocks.push(b(0, 1, 1, 'slab', 4, 0, 'birch_plank'))
  blocks.push(b(0, 1, 0, 'seat', 1, 0, 'wool'))
  blocks.push(b(0, 1, -1, 'slab', 14, 0, 'birch_plank'))
  blocks.push(b(0, 1, -2, 'box', 14, 0, 'birch_plank'))
  blocks.push(b(0, 1, -3, 'box', 2, 0, 'circuit'))

  // Glass cabin windshield
  blocks.push(b(-1, 2, 1, 'glass', 6))
  blocks.push(b(0, 2, 1, 'glass', 6))
  blocks.push(b(1, 2, 1, 'glass', 6))
  blocks.push(b(-1, 2, 0, 'glass', 6))
  blocks.push(b(1, 2, 0, 'glass', 6))
  blocks.push(b(0, 3, 0, 'slab', 14, 0, 'space_hull'))

  // Stern flag mast & hydro jet
  blocks.push(b(0, 2, -3, 'cylinder', 8, 0, 'metal_plate'))
  blocks.push(b(0, 3, -3, 'cylinder', 8, 0, 'metal_plate'))
  blocks.push(b(0, 3, -4, 'slab', 1, 0, 'checker'))
  blocks.push(b(0, 0, -4, 'thruster', 6, 0, 'metal_plate'))
  return normalizeBlocks(blocks)
}

function buildPirateGalleon() {
  const blocks = []
  // Deep oak_log wooden float hull
  for (let z = -4; z <= 4; z++) {
    const halfW = Math.abs(z) >= 4 ? 0 : Math.abs(z) >= 3 ? 1 : 2
    for (let x = -halfW; x <= halfW; x++) {
      blocks.push(b(x, 0, z, 'float', 12, 0, 'oak_log'))
    }
  }
  // Oak plank gunwales & birch plank deck
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-2, 1, z, 'box', 12, 0, 'oak_plank'))
    blocks.push(b(2, 1, z, 'box', 12, 0, 'oak_plank'))
    if (z <= -2) {
      blocks.push(b(-1, 1, z, 'box', 12, 0, 'oak_plank'))
      blocks.push(b(0, 1, z, 'box', 12, 0, 'oak_plank'))
      blocks.push(b(1, 1, z, 'box', 12, 0, 'oak_plank'))
    } else {
      blocks.push(b(-1, 1, z, 'slab', 12, 0, 'birch_plank'))
      blocks.push(b(0, 1, z, 'slab', 12, 0, 'birch_plank'))
      blocks.push(b(1, 1, z, 'slab', 12, 0, 'birch_plank'))
    }
  }
  // Bowsprit & gleaming gold_block figurehead
  blocks.push(b(0, 1, 4, 'wedge', 12, 0, 'oak_log'))
  blocks.push(b(0, 2, 5, 'slab', 4, 0, 'gold_block'))
  // Captain seat on raised poop deck
  blocks.push(b(0, 2, -3, 'seat', 1, 0, 'roof_tile'))
  blocks.push(b(-1, 2, -3, 'slab', 4, 0, 'gold_block'))
  blocks.push(b(1, 2, -3, 'slab', 4, 0, 'gold_block'))

  // Tall oak_log main mast + billowing woven wool sails
  for (let y = 1; y <= 7; y++) {
    blocks.push(b(0, y, 0, 'cylinder', 12, 0, 'oak_log'))
  }
  for (let y = 3; y <= 5; y++) {
    for (let x = -2; x <= 2; x++) {
      if (x === 0) continue
      blocks.push(b(x, y, 1, 'box', 14, 0, 'wool'))
    }
    blocks.push(b(0, y, 1, 'box', y === 4 ? 5 : 14, 0, y === 4 ? 'obsidian' : 'wool'))
  }
  // Crow's nest + pirate flag
  blocks.push(b(0, 7, 0, 'box', 12, 0, 'oak_plank'))
  blocks.push(b(0, 8, 0, 'cylinder', 5, 0, 'carbon'))
  blocks.push(b(1, 8, 0, 'slab', 5, 0, 'checker'))
  return normalizeBlocks(blocks)
}

function buildSkyBiplane() {
  const blocks = []
  // Sleek fuselage along Z
  for (let z = -3; z <= 3; z++) {
    if (z === 0) {
      blocks.push(b(0, 1, z, 'seat', 12, 0, 'oak_plank'))
      blocks.push(b(0, 0, z, 'box', 1, 0, 'metal_plate'))
    } else {
      const even = z % 2 === 0
      blocks.push(b(0, 1, z, 'box', even ? 1 : 4, 0, even ? 'roof_tile' : 'gold_block'))
    }
  }
  // Nose radial metal engine + spinning wooden/white propeller!
  blocks.push(b(0, 1, 4, 'cylinder', 8, 0, 'metal_plate'))
  blocks.push(b(0, 1, 5, 'propeller', 14, 0, 'oak_plank'))
  // Glass windscreen
  blocks.push(b(0, 2, 1, 'glass', 6))

  // Lower birch_plank wings (x = -4..4, z = 1..2)
  for (let x = -4; x <= 4; x++) {
    if (x === 0) continue
    blocks.push(b(x, 1, 1, 'wing', 4, 0, 'birch_plank'))
    blocks.push(b(x, 1, 2, 'wing', 4, 0, 'birch_plank'))
  }
  // Upper red roof_tile / fabric biplane wings (x = -4..4, y = 3)
  for (let x = -4; x <= 4; x++) {
    blocks.push(b(x, 3, 1, 'wing', 1, 0, Math.abs(x) === 4 ? 'checker' : 'roof_tile'))
  }
  // Wing struts
  blocks.push(b(-3, 2, 1, 'cylinder', 14, 0, 'oak_plank'))
  blocks.push(b(3, 2, 1, 'cylinder', 14, 0, 'oak_plank'))
  blocks.push(b(-1, 2, 1, 'cylinder', 14, 0, 'oak_plank'))
  blocks.push(b(1, 2, 1, 'cylinder', 14, 0, 'oak_plank'))

  // Tail stabilizer & checkered rudder fin
  blocks.push(b(-2, 1, -3, 'wing', 4, 0, 'birch_plank'))
  blocks.push(b(-1, 1, -3, 'wing', 4, 0, 'birch_plank'))
  blocks.push(b(1, 1, -3, 'wing', 4, 0, 'birch_plank'))
  blocks.push(b(2, 1, -3, 'wing', 4, 0, 'birch_plank'))
  blocks.push(b(0, 2, -3, 'wedge', 1, 0, 'checker'))
  blocks.push(b(0, 3, -3, 'pyramid', 1, 0, 'roof_tile'))
  return normalizeBlocks(blocks)
}

function buildStarRocket() {
  const blocks = []
  // 5 carbon/metal thrusters at the base (y = 0)
  blocks.push(b(0, 0, 0, 'thruster', 9, 0, 'carbon'))
  blocks.push(b(-1, 0, 0, 'thruster', 9, 0, 'metal_plate'))
  blocks.push(b(1, 0, 0, 'thruster', 9, 0, 'metal_plate'))
  blocks.push(b(0, 0, -1, 'thruster', 9, 0, 'metal_plate'))
  blocks.push(b(0, 0, 1, 'thruster', 9, 0, 'metal_plate'))

  // Tall space_hull & circuit shuttle body (y = 1..7)
  for (let y = 1; y <= 7; y++) {
    const isTrim = y === 1 || y === 6
    const color = isTrim ? 1 : 14
    const tex = isTrim ? 'roof_tile' : 'space_hull'
    blocks.push(b(0, y, 0, 'cylinder', color, 0, tex))
    if (y >= 1 && y <= 5) {
      blocks.push(b(-1, y, 0, 'box', color, 0, tex))
      blocks.push(b(1, y, 0, 'box', color, 0, tex))
      blocks.push(b(0, y, -1, 'box', color, 0, y === 3 ? 'circuit' : tex))
      // Front glass porthole at y = 4, pilot seat inside at y = 3
      if (y === 4) {
        blocks.push(b(0, y, 1, 'glass', 6))
      } else if (y === 3) {
        blocks.push(b(0, y, 1, 'seat', 2, 0, 'circuit'))
      } else {
        blocks.push(b(0, y, 1, 'box', color, 0, y === 2 ? 'checker' : tex))
      }
    }
  }
  // 4 stabilizer fins (y = 1..2)
  blocks.push(b(-2, 1, 0, 'wing', 1, 0, 'roof_tile'))
  blocks.push(b(2, 1, 0, 'wing', 1, 0, 'roof_tile'))
  blocks.push(b(0, 1, -2, 'wing', 1, 0, 'roof_tile'))
  blocks.push(b(0, 1, 2, 'wing', 1, 0, 'roof_tile'))
  blocks.push(b(-2, 2, 0, 'wedge', 1, 3, 'metal_plate'))
  blocks.push(b(2, 2, 0, 'wedge', 1, 1, 'metal_plate'))

  // Nose cone & gold beacon tip at y = 8..9
  blocks.push(b(0, 8, 0, 'cone', 1, 0, 'roof_tile'))
  blocks.push(b(0, 9, 0, 'sphere', 4, 0, 'gold_block'))
  return normalizeBlocks(blocks)
}

export const PRESET_BLUEPRINTS = [
  {
    id: 'preset-cottage',
    name: 'Cozy Cottage',
    realm: 'building',
    emoji: '🏡',
    author: 'EditCraft',
    description: 'Birch plank cottage with oak log beams, brick chimney & tiled roof',
    blocks: buildCozyCottage(),
  },
  {
    id: 'preset-castle',
    name: 'Castle Tower',
    realm: 'building',
    emoji: '🏰',
    author: 'EditCraft',
    description: 'Carved stone brick battlements, oak gate & golden spire',
    blocks: buildCastleTower(),
  },
  {
    id: 'preset-buggy',
    name: 'Turbo Buggy',
    realm: 'land',
    emoji: '🏎️',
    author: 'EditCraft',
    description: 'Checkered red racer with carbon chassis, circuit core & boost',
    blocks: buildTurboBuggy(),
  },
  {
    id: 'preset-monster',
    name: 'Monster Truck',
    realm: 'land',
    emoji: '🛻',
    author: 'EditCraft',
    description: 'Gold-plated stunt truck on steel struts with magma lights',
    blocks: buildMonsterTruck(),
  },
  {
    id: 'preset-speedboat',
    name: 'Sunny Speedboat',
    realm: 'sea',
    emoji: '🚤',
    author: 'EditCraft',
    description: 'Sleek space-hull & birch deck hydro boat with glass cabin',
    blocks: buildSunnySpeedboat(),
  },
  {
    id: 'preset-galleon',
    name: 'Pirate Galleon',
    realm: 'sea',
    emoji: '🏴‍☠️',
    author: 'EditCraft',
    description: 'Oak timber ship with woven wool sails, gold prow & crow’s nest',
    blocks: buildPirateGalleon(),
  },
  {
    id: 'preset-biplane',
    name: 'Sky Biplane',
    realm: 'air',
    emoji: '✈️',
    author: 'EditCraft',
    description: 'Double-winged stunt plane with radial steel nose & checkered fin',
    blocks: buildSkyBiplane(),
  },
  {
    id: 'preset-rocket',
    name: 'Star Rocket',
    realm: 'space',
    emoji: '🚀',
    author: 'EditCraft',
    description: 'Ceramic space-hull shuttle with circuit avionics & 5 thrusters',
    blocks: buildStarRocket(),
  },
]

export function getPresetById(id) {
  return PRESET_BLUEPRINTS.find((p) => p.id === id) || PRESET_BLUEPRINTS[0]
}
