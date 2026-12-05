/**
 * EditCraft 3D — 8 Rich Handcrafted 3D Premade Blueprints
 * Ready to load, edit, stamp to Island Town, or drive/sail/fly/launch immediately!
 *
 * Color indices (EditBird 2 palette):
 * 1 Red, 2 Blue, 3 Green, 4 Yellow, 5 Black, 6 Cyan, 7 Magenta,
 * 8 Gray, 9 Orange, 10 Purple, 11 Pink, 12 Brown, 13 Lime, 14 White
 */
import { normalizeBlocks } from './shapes.js'

function b(x, y, z, shape, color, rot = 0) {
  return { x, y, z, shape, color, rot }
}

function buildCozyCottage() {
  const blocks = []
  // Stone foundation slab & steps
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      blocks.push(b(x, 0, z, 'slab', 8))
    }
  }
  blocks.push(b(0, 0, 3, 'slab', 12))

  // Warm cream/white cottage walls with brown timber corners & doorway at +Z
  for (let y = 1; y <= 3; y++) {
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        const onEdge = x === -2 || x === 2 || z === -2 || z === 2
        if (!onEdge) continue
        // Front doorway opening
        if (z === 2 && x === 0 && (y === 1 || y === 2)) continue
        // Glass windows
        if (y === 2 && ((z === 2 && Math.abs(x) === 1) || (z === -2 && Math.abs(x) <= 1) || (Math.abs(x) === 2 && z === 0))) {
          blocks.push(b(x, y, z, 'glass', 6))
          continue
        }
        const isCorner = Math.abs(x) === 2 && Math.abs(z) === 2
        blocks.push(b(x, y, z, 'box', isCorner ? 12 : 14))
      }
    }
  }
  // Cute flower boxes by windows
  blocks.push(b(-1, 1, 3, 'slab', 3))
  blocks.push(b(1, 1, 3, 'slab', 11))

  // Peaked red roof (layer y = 4 & 5 & ridge y = 6)
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-3, 4, z, 'wedge', 1, 1))
    blocks.push(b(3, 4, z, 'wedge', 1, 3))
    for (let x = -2; x <= 2; x++) {
      blocks.push(b(x, 4, z, 'box', 1))
    }
  }
  for (let z = -2; z <= 2; z++) {
    blocks.push(b(-2, 5, z, 'wedge', 1, 1))
    blocks.push(b(2, 5, z, 'wedge', 1, 3))
    for (let x = -1; x <= 1; x++) {
      blocks.push(b(x, 5, z, 'box', 1))
    }
    blocks.push(b(0, 6, z, 'slab', 9))
  }
  // Chimney
  blocks.push(b(2, 5, -1, 'box', 8))
  blocks.push(b(2, 6, -1, 'box', 8))
  blocks.push(b(2, 7, -1, 'cylinder', 8))
  return normalizeBlocks(blocks)
}

function buildCastleTower() {
  const blocks = []
  // Stone courtyard base
  for (let x = -3; x <= 3; x++) {
    for (let z = -3; z <= 3; z++) {
      const onWall = Math.abs(x) === 3 || Math.abs(z) === 3
      if (onWall) {
        if (z === 3 && Math.abs(x) <= 1) continue // Gate opening
        blocks.push(b(x, 0, z, 'box', 8))
        blocks.push(b(x, 1, z, 'box', 8))
        if ((x + z) % 2 === 0) blocks.push(b(x, 2, z, 'slab', 8))
      } else {
        blocks.push(b(x, 0, z, 'slab', 12))
      }
    }
  }
  // Wooden gate arch
  blocks.push(b(-1, 2, 3, 'box', 12))
  blocks.push(b(0, 2, 3, 'box', 12))
  blocks.push(b(1, 2, 3, 'box', 12))

  // Central stone keep tower
  for (let y = 1; y <= 6; y++) {
    for (let x = -1; x <= 1; x++) {
      for (let z = -1; z <= 1; z++) {
        const edge = Math.abs(x) === 1 || Math.abs(z) === 1
        if (!edge) continue
        if (y === 4 && ((x === 0 && Math.abs(z) === 1) || (z === 0 && Math.abs(x) === 1))) {
          blocks.push(b(x, y, z, 'glass', 6))
        } else {
          blocks.push(b(x, y, z, 'box', 8))
        }
      }
    }
  }
  // Battlements ring at y = 7
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      if (Math.abs(x) === 2 || Math.abs(z) === 2) {
        blocks.push(b(x, 7, z, 'box', 8))
        if ((Math.abs(x) + Math.abs(z)) % 2 === 0) {
          blocks.push(b(x, 8, z, 'box', 8))
        }
      } else {
        blocks.push(b(x, 7, z, 'slab', 12))
      }
    }
  }
  // Royal blue roof spire + gold flag
  blocks.push(b(0, 8, 0, 'cylinder', 2))
  blocks.push(b(0, 9, 0, 'cone', 2))
  blocks.push(b(0, 10, 0, 'cylinder', 4))
  blocks.push(b(1, 10, 0, 'slab', 1))
  return normalizeBlocks(blocks)
}

function buildTurboBuggy() {
  const blocks = []
  // 4 chunky black racing wheels
  blocks.push(b(-2, 0, 2, 'wheel', 5))
  blocks.push(b(2, 0, 2, 'wheel', 5))
  blocks.push(b(-2, 0, -2, 'wheel', 5))
  blocks.push(b(2, 0, -2, 'wheel', 5))

  // Low sleek red chassis
  for (let x = -1; x <= 1; x++) {
    for (let z = -3; z <= 3; z++) {
      blocks.push(b(x, 0, z, 'slab', 8))
    }
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -2; z <= 2; z++) {
      if (x === 0 && z === 0) continue // seat slot
      blocks.push(b(x, 1, z, 'box', 1))
    }
  }
  // Aerodynamic wedge nose + yellow headlights
  blocks.push(b(-1, 1, 3, 'wedge', 1, 0))
  blocks.push(b(0, 1, 3, 'wedge', 1, 0))
  blocks.push(b(1, 1, 3, 'wedge', 1, 0))
  blocks.push(b(-1, 0, 3, 'box', 4))
  blocks.push(b(1, 0, 3, 'box', 4))

  // Cockpit seat + glass windshield + spoiler wing
  blocks.push(b(0, 1, 0, 'seat', 12, 0))
  blocks.push(b(-1, 2, 1, 'glass', 6))
  blocks.push(b(0, 2, 1, 'glass', 6))
  blocks.push(b(1, 2, 1, 'glass', 6))

  // Rear racing wing & exhaust booster
  blocks.push(b(-1, 2, -2, 'box', 5))
  blocks.push(b(1, 2, -2, 'box', 5))
  blocks.push(b(-1, 3, -2, 'wing', 4))
  blocks.push(b(0, 3, -2, 'wing', 4))
  blocks.push(b(1, 3, -2, 'wing', 4))
  blocks.push(b(0, 1, -3, 'thruster', 9, 0))
  return normalizeBlocks(blocks)
}

function buildMonsterTruck() {
  const blocks = []
  // Giant raised wheels on wide axles (4 double-stacked/wide monster tires)
  const wheelCoords = [
    [-2, 0, 2], [2, 0, 2],
    [-2, 0, -2], [2, 0, -2],
    [-3, 0, 2], [3, 0, 2],
    [-3, 0, -2], [3, 0, -2],
  ]
  for (const [x, y, z] of wheelCoords) {
    blocks.push(b(x, y, z, 'wheel', 5))
  }
  // High suspension struts
  blocks.push(b(-1, 1, 2, 'cylinder', 8))
  blocks.push(b(1, 1, 2, 'cylinder', 8))
  blocks.push(b(-1, 1, -2, 'cylinder', 8))
  blocks.push(b(1, 1, -2, 'cylinder', 8))

  // Bright yellow truck deck & body at y = 2
  for (let x = -2; x <= 2; x++) {
    for (let z = -3; z <= 3; z++) {
      blocks.push(b(x, 2, z, 'box', 4))
    }
  }
  // Front grill & orange headlights
  blocks.push(b(-2, 2, 4, 'slab', 9))
  blocks.push(b(-1, 2, 4, 'slab', 8))
  blocks.push(b(0, 2, 4, 'slab', 8))
  blocks.push(b(1, 2, 4, 'slab', 8))
  blocks.push(b(2, 2, 4, 'slab', 9))
  blocks.push(b(-1, 3, 3, 'wedge', 4, 0))
  blocks.push(b(0, 3, 3, 'wedge', 4, 0))
  blocks.push(b(1, 3, 3, 'wedge', 4, 0))

  // Tall cabin with glass windshield & rollbar
  blocks.push(b(0, 3, 0, 'seat', 1, 0))
  blocks.push(b(-1, 3, 1, 'glass', 6))
  blocks.push(b(0, 3, 1, 'glass', 6))
  blocks.push(b(1, 3, 1, 'glass', 6))
  blocks.push(b(-1, 3, -1, 'box', 4))
  blocks.push(b(1, 3, -1, 'box', 4))
  blocks.push(b(-1, 4, 0, 'slab', 4))
  blocks.push(b(0, 4, 0, 'slab', 4))
  blocks.push(b(1, 4, 0, 'slab', 4))
  // Rollbar lights
  blocks.push(b(-1, 4, -2, 'cylinder', 5))
  blocks.push(b(1, 4, -2, 'cylinder', 5))
  blocks.push(b(0, 4, -2, 'slab', 5))
  blocks.push(b(0, 5, -2, 'sphere', 9))
  return normalizeBlocks(blocks)
}

function buildSunnySpeedboat() {
  const blocks = []
  // Buoyant blue & white pontoon hull at y = 0
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-1, 0, z, 'float', 2))
    blocks.push(b(0, 0, z, 'float', 14))
    blocks.push(b(1, 0, z, 'float', 2))
  }
  blocks.push(b(0, 0, 4, 'wedge', 2, 0))

  // Crisp white deck & yellow trim stripe at y = 1
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-1, 1, z, 'box', 14))
    blocks.push(b(1, 1, z, 'box', 14))
  }
  blocks.push(b(0, 1, 3, 'wedge', 14, 0))
  blocks.push(b(0, 1, 2, 'box', 4))
  blocks.push(b(0, 1, 1, 'slab', 4))
  blocks.push(b(0, 1, 0, 'seat', 1, 0))
  blocks.push(b(0, 1, -1, 'slab', 14))
  blocks.push(b(0, 1, -2, 'box', 14))
  blocks.push(b(0, 1, -3, 'box', 2))

  // Glass cabin windshield
  blocks.push(b(-1, 2, 1, 'glass', 6))
  blocks.push(b(0, 2, 1, 'glass', 6))
  blocks.push(b(1, 2, 1, 'glass', 6))
  blocks.push(b(-1, 2, 0, 'glass', 6))
  blocks.push(b(1, 2, 0, 'glass', 6))
  blocks.push(b(0, 3, 0, 'slab', 14))

  // Stern flag mast & water jet
  blocks.push(b(0, 2, -3, 'cylinder', 8))
  blocks.push(b(0, 3, -3, 'cylinder', 8))
  blocks.push(b(0, 3, -4, 'slab', 1))
  blocks.push(b(0, 0, -4, 'thruster', 6, 0))
  return normalizeBlocks(blocks)
}

function buildPirateGalleon() {
  const blocks = []
  // Deep brown wooden float hull
  for (let z = -4; z <= 4; z++) {
    const halfW = Math.abs(z) >= 4 ? 0 : Math.abs(z) >= 3 ? 1 : 2
    for (let x = -halfW; x <= halfW; x++) {
      blocks.push(b(x, 0, z, 'float', 12))
    }
  }
  // Wooden gunwales & raised stern deck
  for (let z = -3; z <= 3; z++) {
    blocks.push(b(-2, 1, z, 'box', 12))
    blocks.push(b(2, 1, z, 'box', 12))
    if (z <= -2) {
      blocks.push(b(-1, 1, z, 'box', 12))
      blocks.push(b(0, 1, z, 'box', 12))
      blocks.push(b(1, 1, z, 'box', 12))
    } else {
      blocks.push(b(-1, 1, z, 'slab', 12))
      blocks.push(b(0, 1, z, 'slab', 12))
      blocks.push(b(1, 1, z, 'slab', 12))
    }
  }
  // Bowsprit & golden prow
  blocks.push(b(0, 1, 4, 'wedge', 12, 0))
  blocks.push(b(0, 2, 5, 'slab', 4))
  // Captain seat on raised poop deck
  blocks.push(b(0, 2, -3, 'seat', 1, 0))
  blocks.push(b(-1, 2, -3, 'slab', 4))
  blocks.push(b(1, 2, -3, 'slab', 4))

  // Tall wooden main mast + billowing white sails
  for (let y = 1; y <= 7; y++) {
    blocks.push(b(0, y, 0, 'cylinder', 12))
  }
  for (let y = 3; y <= 5; y++) {
    for (let x = -2; x <= 2; x++) {
      if (x === 0) continue
      blocks.push(b(x, y, 1, 'box', 14))
    }
    blocks.push(b(0, y, 1, 'box', y === 4 ? 5 : 14))
  }
  // Crow's nest + pirate flag
  blocks.push(b(0, 7, 0, 'box', 12))
  blocks.push(b(0, 8, 0, 'cylinder', 5))
  blocks.push(b(1, 8, 0, 'slab', 5))
  return normalizeBlocks(blocks)
}

function buildSkyBiplane() {
  const blocks = []
  // Sleek red & yellow fuselage along Z
  for (let z = -3; z <= 3; z++) {
    if (z === 0) {
      blocks.push(b(0, 1, z, 'seat', 12, 0))
      blocks.push(b(0, 0, z, 'box', 1))
    } else {
      blocks.push(b(0, 1, z, 'box', z % 2 === 0 ? 1 : 4))
    }
  }
  // Nose engine + spinning front propeller!
  blocks.push(b(0, 1, 4, 'cylinder', 8))
  blocks.push(b(0, 1, 5, 'propeller', 14, 0))
  // Glass windscreen
  blocks.push(b(0, 2, 1, 'glass', 6))

  // Lower yellow wings (x = -4..4, z = 1)
  for (let x = -4; x <= 4; x++) {
    if (x === 0) continue
    blocks.push(b(x, 1, 1, 'wing', 4))
    blocks.push(b(x, 1, 2, 'wing', 4))
  }
  // Upper red biplane wings (x = -4..4, y = 3)
  for (let x = -4; x <= 4; x++) {
    blocks.push(b(x, 3, 1, 'wing', 1))
  }
  // Wing struts
  blocks.push(b(-3, 2, 1, 'cylinder', 14))
  blocks.push(b(3, 2, 1, 'cylinder', 14))
  blocks.push(b(-1, 2, 1, 'cylinder', 14))
  blocks.push(b(1, 2, 1, 'cylinder', 14))

  // Tail stabilizer & red vertical fin
  blocks.push(b(-2, 1, -3, 'wing', 4))
  blocks.push(b(-1, 1, -3, 'wing', 4))
  blocks.push(b(1, 1, -3, 'wing', 4))
  blocks.push(b(2, 1, -3, 'wing', 4))
  blocks.push(b(0, 2, -3, 'wedge', 1, 0))
  blocks.push(b(0, 3, -3, 'pyramid', 1))
  return normalizeBlocks(blocks)
}

function buildStarRocket() {
  const blocks = []
  // 4 fiery orange thrusters at the base (y = 0)
  blocks.push(b(0, 0, 0, 'thruster', 9, 0))
  blocks.push(b(-1, 0, 0, 'thruster', 9, 0))
  blocks.push(b(1, 0, 0, 'thruster', 9, 0))
  blocks.push(b(0, 0, -1, 'thruster', 9, 0))
  blocks.push(b(0, 0, 1, 'thruster', 9, 0))

  // Tall white & red cylindrical shuttle body (y = 1..7)
  for (let y = 1; y <= 7; y++) {
    const color = y === 1 || y === 6 ? 1 : 14
    blocks.push(b(0, y, 0, 'cylinder', color))
    if (y >= 1 && y <= 5) {
      blocks.push(b(-1, y, 0, 'box', color))
      blocks.push(b(1, y, 0, 'box', color))
      blocks.push(b(0, y, -1, 'box', color))
      // Front glass porthole at y = 4, pilot seat inside at y = 3
      if (y === 4) {
        blocks.push(b(0, y, 1, 'glass', 6))
      } else if (y === 3) {
        blocks.push(b(0, y, 1, 'seat', 2, 0))
      } else {
        blocks.push(b(0, y, 1, 'box', color))
      }
    }
  }
  // 4 red rocket stabilizer fins (y = 1..2)
  blocks.push(b(-2, 1, 0, 'wing', 1))
  blocks.push(b(2, 1, 0, 'wing', 1))
  blocks.push(b(0, 1, -2, 'wing', 1))
  blocks.push(b(0, 1, 2, 'wing', 1))
  blocks.push(b(-2, 2, 0, 'wedge', 1, 3))
  blocks.push(b(2, 2, 0, 'wedge', 1, 1))

  // Red cone nose spire at y = 8..9
  blocks.push(b(0, 8, 0, 'cone', 1))
  blocks.push(b(0, 9, 0, 'sphere', 4))
  return normalizeBlocks(blocks)
}

export const PRESET_BLUEPRINTS = [
  {
    id: 'preset-cottage',
    name: 'Cozy Cottage',
    realm: 'building',
    emoji: '🏡',
    author: 'EditCraft',
    description: 'Warm timber house with glass windows & peaked red roof',
    blocks: buildCozyCottage(),
  },
  {
    id: 'preset-castle',
    name: 'Castle Tower',
    realm: 'building',
    emoji: '🏰',
    author: 'EditCraft',
    description: 'Stone battlements, wooden gate & royal spire',
    blocks: buildCastleTower(),
  },
  {
    id: 'preset-buggy',
    name: 'Turbo Buggy',
    realm: 'land',
    emoji: '🏎️',
    author: 'EditCraft',
    description: 'Bright red racer with 4 wheels, rear wing & boost',
    blocks: buildTurboBuggy(),
  },
  {
    id: 'preset-monster',
    name: 'Monster Truck',
    realm: 'land',
    emoji: '🛻',
    author: 'EditCraft',
    description: 'Tall yellow stunt truck on giant wheels & rollbar',
    blocks: buildMonsterTruck(),
  },
  {
    id: 'preset-speedboat',
    name: 'Sunny Speedboat',
    realm: 'sea',
    emoji: '🚤',
    author: 'EditCraft',
    description: 'Zippy blue & white hydro speedboat with glass cabin',
    blocks: buildSunnySpeedboat(),
  },
  {
    id: 'preset-galleon',
    name: 'Pirate Galleon',
    realm: 'sea',
    emoji: '🏴‍☠️',
    author: 'EditCraft',
    description: 'Wooden sailing ship with mast, sails & crow’s nest',
    blocks: buildPirateGalleon(),
  },
  {
    id: 'preset-biplane',
    name: 'Sky Biplane',
    realm: 'air',
    emoji: '✈️',
    author: 'EditCraft',
    description: 'Double-winged stunt plane with spinning front propeller',
    blocks: buildSkyBiplane(),
  },
  {
    id: 'preset-rocket',
    name: 'Star Rocket',
    realm: 'space',
    emoji: '🚀',
    author: 'EditCraft',
    description: 'Tall shuttle with 4 rocket thrusters & glass porthole',
    blocks: buildStarRocket(),
  },
]

export function getPresetById(id) {
  return PRESET_BLUEPRINTS.find((p) => p.id === id) || PRESET_BLUEPRINTS[0]
}
