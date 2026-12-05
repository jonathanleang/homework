/**
 * EditCraft 3D — Smart Local 3D Builder Fallback
 *
 * Generates crisp, joyful 3D primitive-shape structures and vehicles from plain-English
 * kid prompts (plus edit/add commands like "add wings", "add wheels", "add thrusters")
 * whenever offline or when DeepSeek backend returns available: false.
 */
import { normalizeBlocks, measureBlocks, suggestRealm } from './shapes.js'
import { PRESET_BLUEPRINTS } from './presets.js'

export const QUICK_AI_PROMPTS = [
  { label: '🏎️ Sport Car', prompt: 'red sport car with big spoiler', realm: 'land' },
  { label: '🏴‍☠️ Pirate Ship', prompt: 'pirate ship with white sails', realm: 'sea' },
  { label: '🚀 Space Rocket', prompt: 'giant red and white space rocket', realm: 'space' },
  { label: '🏰 Castle', prompt: 'tall stone castle with blue towers', realm: 'building' },
  { label: '✈️ Jet Fighter', prompt: 'fast blue jet fighter with thrusters', realm: 'air' },
  { label: '🤿 Submarine', prompt: 'yellow submarine with glass dome', realm: 'sea' },
  { label: '🌳 Treehouse', prompt: 'cozy green treehouse with glass windows', realm: 'building' },
  { label: '🛸 Alien UFO', prompt: 'glowing purple alien ufo saucer', realm: 'space' },
]

const COLOR_KEYWORDS = [
  { words: ['red', 'crimson', 'fire', 'ruby'], idx: 1 },
  { words: ['blue', 'ocean', 'royal', 'navy'], idx: 2 },
  { words: ['green', 'emerald', 'forest', 'jungle'], idx: 3 },
  { words: ['yellow', 'gold', 'golden', 'sunny'], idx: 4 },
  { words: ['black', 'dark', 'shadow', 'stealth', 'ninja'], idx: 5 },
  { words: ['cyan', 'aqua', 'ice', 'crystal', 'turquoise'], idx: 6 },
  { words: ['magenta', 'hot pink'], idx: 7 },
  { words: ['gray', 'grey', 'silver', 'steel', 'metal', 'stone'], idx: 8 },
  { words: ['orange', 'flame', 'tiger', 'sunset'], idx: 9 },
  { words: ['purple', 'violet', 'galaxy', 'cosmic'], idx: 10 },
  { words: ['pink', 'candy', 'rose'], idx: 11 },
  { words: ['brown', 'wood', 'wooden', 'timber', 'pirate'], idx: 12 },
  { words: ['lime', 'neon', 'alien', 'slime'], idx: 13 },
  { words: ['white', 'snow', 'cloud', 'iceberg'], idx: 14 },
]

function detectColors(text, fallbackPrimary, fallbackAccent) {
  const lower = String(text || '').toLowerCase()
  const found = []
  for (const entry of COLOR_KEYWORDS) {
    if (entry.words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
      found.push(entry.idx)
    }
  }
  const primary = found[0] ?? fallbackPrimary
  const accent = found[1] ?? (primary === fallbackAccent ? 4 : fallbackAccent)
  return { primary, accent }
}

function b(x, y, z, shape, color, rot = 0) {
  return { x, y, z, shape, color, rot }
}

function buildJetFighter(primary, accent) {
  const out = []
  for (let z = -4; z <= 4; z++) {
    out.push(b(0, 1, z, z === 0 ? 'seat' : 'box', z === 0 ? 5 : primary))
  }
  out.push(b(0, 1, 5, 'wedge', accent, 0))
  out.push(b(0, 2, 1, 'glass', 6))
  out.push(b(0, 2, 0, 'glass', 6))
  // Swept delta wings
  for (let x = 1; x <= 4; x++) {
    const zBack = -x + 1
    out.push(b(-x, 1, zBack, 'wing', primary))
    out.push(b(x, 1, zBack, 'wing', primary))
    if (x <= 3) {
      out.push(b(-x, 1, zBack - 1, 'wing', accent))
      out.push(b(x, 1, zBack - 1, 'wing', accent))
    }
  }
  // Twin vertical stabilizers & jet thrusters
  out.push(b(-1, 2, -4, 'wedge', accent, 0))
  out.push(b(1, 2, -4, 'wedge', accent, 0))
  out.push(b(-1, 1, -5, 'thruster', 9, 0))
  out.push(b(1, 1, -5, 'thruster', 9, 0))
  return out
}

function buildHelicopter(primary, accent) {
  const out = []
  // Landing skids
  for (let z = -2; z <= 2; z++) {
    out.push(b(-2, 0, z, 'slab', 8))
    out.push(b(2, 0, z, 'slab', 8))
  }
  // Cabin body
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 2; z++) {
      out.push(b(x, 1, z, 'box', primary))
      if (z === 2) out.push(b(x, 2, z, 'glass', 6))
      else if (x === 0 && z === 1) out.push(b(x, 2, z, 'seat', 5, 0))
      else if (Math.abs(x) === 1 && z === 1) out.push(b(x, 2, z, 'glass', 6))
      else out.push(b(x, 2, z, 'box', primary))
      out.push(b(x, 3, z, 'slab', accent))
    }
  }
  // Tail boom
  for (let z = -5; z <= -2; z++) {
    out.push(b(0, 2, z, 'box', primary))
  }
  out.push(b(0, 3, -5, 'wedge', accent, 0))
  // Top rotor mast & wide rotor blades
  out.push(b(0, 4, 0, 'cylinder', 8))
  out.push(b(0, 5, 0, 'propeller', 14, 0))
  for (let x = -4; x <= 4; x++) {
    if (x !== 0) out.push(b(x, 5, 0, 'wing', 5))
  }
  return out
}

function buildSubmarine(primary, accent) {
  const out = []
  for (let z = -4; z <= 4; z++) {
    out.push(b(0, 0, z, 'float', primary))
    if (Math.abs(z) <= 3) {
      out.push(b(-1, 0, z, 'float', primary))
      out.push(b(1, 0, z, 'float', primary))
      out.push(b(-1, 1, z, 'box', primary))
      out.push(b(1, 1, z, 'box', primary))
      out.push(b(0, 1, z, z === 0 ? 'seat' : 'box', z === 0 ? 5 : primary))
    }
  }
  out.push(b(0, 1, 4, 'sphere', 6))
  out.push(b(0, 0, 5, 'wedge', accent, 0))
  // Conning tower & glass dome + periscope
  out.push(b(0, 2, 1, 'glass', 6))
  out.push(b(0, 2, 0, 'cylinder', primary))
  out.push(b(0, 3, 0, 'cylinder', accent))
  out.push(b(0, 4, 0, 'sphere', 6))
  // Dive planes & rear propeller
  out.push(b(-2, 1, 1, 'wing', accent))
  out.push(b(2, 1, 1, 'wing', accent))
  out.push(b(0, 1, -5, 'propeller', 4, 0))
  out.push(b(0, 0, -5, 'thruster', 6, 0))
  return out
}

function buildUfo(primary, accent) {
  const out = []
  // Saucer disc ring
  for (let x = -3; x <= 3; x++) {
    for (let z = -3; z <= 3; z++) {
      const d = Math.hypot(x, z)
      if (d <= 3.3 && d >= 1.2) {
        out.push(b(x, 1, z, 'slab', d > 2.6 ? accent : primary))
      } else if (d < 1.2) {
        out.push(b(x, 1, z, x === 0 && z === 0 ? 'seat' : 'box', primary))
      }
    }
  }
  // Glowing dome cockpit
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      if (Math.abs(x) + Math.abs(z) <= 1) {
        out.push(b(x, 2, z, 'glass', 6))
      }
    }
  }
  out.push(b(0, 3, 0, 'sphere', 13))
  // 4 bottom plasma thrusters
  out.push(b(0, 0, 0, 'thruster', 13, 0))
  out.push(b(-2, 0, 0, 'thruster', 6, 0))
  out.push(b(2, 0, 0, 'thruster', 6, 0))
  out.push(b(0, 0, -2, 'thruster', 6, 0))
  out.push(b(0, 0, 2, 'thruster', 6, 0))
  return out
}

function buildTank(primary, accent) {
  const out = []
  // Treads with 6 wheels
  for (let z = -3; z <= 3; z += 2) {
    out.push(b(-2, 0, z, 'wheel', 5))
    out.push(b(2, 0, z, 'wheel', 5))
  }
  for (let x = -2; x <= 2; x++) {
    for (let z = -3; z <= 3; z++) {
      out.push(b(x, 1, z, 'box', primary))
    }
  }
  // Armored turret + barrel
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      out.push(b(x, 2, z, x === 0 && z === 0 ? 'seat' : 'box', accent))
    }
  }
  for (let z = 2; z <= 5; z++) {
    out.push(b(0, 2, z, 'cylinder', 8))
  }
  return out
}

function buildTreehouse(primary, accent) {
  const out = []
  // Thick brown trunk
  for (let y = 0; y <= 3; y++) {
    out.push(b(0, y, 0, 'cylinder', 12))
    out.push(b(1, y, 0, 'cylinder', 12))
    out.push(b(0, y, 1, 'cylinder', 12))
    out.push(b(1, y, 1, 'cylinder', 12))
  }
  // Wooden platform deck at y = 4
  for (let x = -2; x <= 3; x++) {
    for (let z = -2; z <= 3; z++) {
      out.push(b(x, 4, z, 'slab', 12))
    }
  }
  // Cozy cabin walls at y = 5..6
  for (let y = 5; y <= 6; y++) {
    for (let x = -1; x <= 2; x++) {
      for (let z = -1; z <= 2; z++) {
        const edge = x === -1 || x === 2 || z === -1 || z === 2
        if (!edge) continue
        if (z === 2 && x === 0 && y === 5) continue
        if (y === 6 && (x === 1 || z === 0)) out.push(b(x, y, z, 'glass', 6))
        else out.push(b(x, y, z, 'box', accent))
      }
    }
  }
  // Lush blocky green tree canopy at y = 7..9
  for (let x = -3; x <= 4; x++) {
    for (let z = -3; z <= 4; z++) {
      if (Math.hypot(x - 0.5, z - 0.5) <= 3.6) {
        out.push(b(x, 7, z, 'box', primary))
      }
    }
  }
  for (let x = -2; x <= 3; x++) {
    for (let z = -2; z <= 3; z++) {
      if (Math.hypot(x - 0.5, z - 0.5) <= 2.4) {
        out.push(b(x, 8, z, 'box', 13))
      }
    }
  }
  out.push(b(0, 9, 0, 'sphere', primary))
  out.push(b(1, 9, 1, 'sphere', 13))
  return out
}

function buildDragon(primary, accent) {
  const out = []
  // Body & tail
  for (let z = -4; z <= 3; z++) {
    out.push(b(0, 2, z, z === 0 ? 'seat' : 'box', primary))
    if (z >= -2 && z <= 2) {
      out.push(b(0, 1, z, 'box', accent))
    }
  }
  // Neck & head
  out.push(b(0, 3, 4, 'box', primary))
  out.push(b(0, 4, 5, 'box', primary))
  out.push(b(0, 4, 6, 'wedge', accent, 0))
  out.push(b(-1, 5, 5, 'cone', 4))
  out.push(b(1, 5, 5, 'cone', 4))
  // Mighty wings
  for (let x = 1; x <= 5; x++) {
    out.push(b(-x, 3, 1, 'wing', primary))
    out.push(b(x, 3, 1, 'wing', primary))
    if (x <= 4) {
      out.push(b(-x, 3, 0, 'wing', accent))
      out.push(b(x, 3, 0, 'wing', accent))
    }
  }
  // Fire breath thruster at tail/wings
  out.push(b(0, 2, -5, 'thruster', 9, 0))
  return out
}

function buildRobot(primary, accent) {
  const out = []
  // Legs
  for (let y = 0; y <= 2; y++) {
    out.push(b(-1, y, 0, 'box', 8))
    out.push(b(1, y, 0, 'box', 8))
  }
  // Torso
  for (let y = 3; y <= 6; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(b(x, y, 0, 'box', primary))
    }
  }
  out.push(b(0, 5, 1, 'glass', 6))
  // Arms
  for (let y = 3; y <= 5; y++) {
    out.push(b(-2, y, 0, 'cylinder', accent))
    out.push(b(2, y, 0, 'cylinder', accent))
  }
  // Head + antenna
  out.push(b(-1, 7, 0, 'box', primary))
  out.push(b(0, 7, 0, 'glass', 4))
  out.push(b(1, 7, 0, 'box', primary))
  out.push(b(0, 8, 0, 'cone', accent))
  return out
}

function applyEditPrompt(prompt, existingBlocks) {
  const lower = String(prompt || '').toLowerCase()
  const base = normalizeBlocks(existingBlocks)
  if (base.length === 0) return null
  const info = measureBlocks(base)
  const { primary } = detectColors(lower, 4, 1)
  const next = base.map((blk) => ({ ...blk }))
  const changes = []

  if (/\bwing(s)?\b/.test(lower)) {
    const midY = Math.max(1, Math.round((info.minY + info.maxY) * 0.5))
    const midZ = Math.round((info.minZ + info.maxZ) * 0.5)
    for (let dx = 1; dx <= 3; dx++) {
      next.push(b(info.minX - dx, midY, midZ, 'wing', primary))
      next.push(b(info.maxX + dx, midY, midZ, 'wing', primary))
    }
    changes.push('added aero wings')
  }
  if (/\bwheel(s)?|tire(s)?\b/.test(lower)) {
    const zF = Math.min(6, Math.max(1, info.maxZ))
    const zB = Math.max(-6, Math.min(-1, info.minZ))
    const xL = Math.max(-7, info.minX - 1)
    const xR = Math.min(7, info.maxX + 1)
    next.push(b(xL, 0, zF, 'wheel', 5))
    next.push(b(xR, 0, zF, 'wheel', 5))
    next.push(b(xL, 0, zB, 'wheel', 5))
    next.push(b(xR, 0, zB, 'wheel', 5))
    changes.push('added 4 wheels')
  }
  if (/\bthruster(s)?|rocket(s)?|boost(er)?|jet\b/.test(lower)) {
    const backZ = Math.max(-7, info.minZ - 1)
    const midY = Math.max(0, info.minY + 1)
    next.push(b(-1, midY, backZ, 'thruster', 9, 0))
    next.push(b(1, midY, backZ, 'thruster', 9, 0))
    changes.push('added rocket thrusters')
  }
  if (/\bprop(eller)?|rotor\b/.test(lower)) {
    next.push(b(0, Math.min(14, info.maxY + 1), Math.round((info.minZ + info.maxZ) / 2), 'propeller', 14, 0))
    changes.push('added spinning propeller')
  }
  if (/\bfloat(s)?|pontoon|hull\b/.test(lower)) {
    for (let z = info.minZ; z <= info.maxZ; z++) {
      next.push(b(Math.max(-7, info.minX - 1), 0, z, 'float', 2))
      next.push(b(Math.min(7, info.maxX + 1), 0, z, 'float', 2))
    }
    changes.push('added float pontoons')
  }
  if (/\bglass|window(s)?|windshield\b/.test(lower)) {
    next.push(b(0, Math.min(14, info.maxY + 1), Math.min(7, info.maxZ), 'glass', 6))
    changes.push('added glass canopy')
  }
  if (/\bseat|pilot|cockpit\b/.test(lower)) {
    next.push(b(0, Math.min(14, info.maxY + 1), 0, 'seat', 12, 0))
    changes.push('added pilot seat')
  }
  if (/\broof|tower|spire|hat\b/.test(lower)) {
    next.push(b(0, Math.min(14, info.maxY + 1), 0, 'pyramid', primary))
    changes.push('added roof spire')
  }
  if (/\bpaint|recolor|make it\b/.test(lower) && COLOR_KEYWORDS.some((c) => c.words.some((w) => lower.includes(w)))) {
    for (const blk of next) {
      if (blk.shape === 'box' || blk.shape === 'wedge' || blk.shape === 'cylinder') {
        blk.color = primary
      }
    }
    changes.push('repainted hull')
  }

  if (changes.length === 0) {
    // Default edit: add a cool roof ornament / booster
    next.push(b(0, Math.min(14, info.maxY + 1), 0, 'cone', primary))
    changes.push('added custom crest')
  }

  const normalized = normalizeBlocks(next)
  return {
    name: `Upgraded Build`,
    realm: suggestRealm(normalized),
    blocks: normalized,
    source: 'local',
    summary: `Smart Builder ${changes.join(' & ')}!`,
  }
}

function recolorPreset(preset, primary, accent) {
  const blocks = preset.blocks.map((blk) => {
    if (blk.shape === 'wheel' || blk.shape === 'glass' || blk.shape === 'seat') return { ...blk }
    if (blk.color === 1 || blk.color === 4 || blk.color === 2 || blk.color === 12) {
      return { ...blk, color: primary }
    }
    if (blk.color === 9 || blk.color === 14) {
      return { ...blk, color: accent }
    }
    return { ...blk }
  })
  return normalizeBlocks(blocks)
}

/**
 * Generates a 3D craft locally from prompt + optional realm hint & edit mode.
 */
export function generateLocalCraft(prompt, realmHint = 'auto', existingBlocks = [], mode = 'replace') {
  const cleanPrompt = String(prompt || '').trim()
  const lower = cleanPrompt.toLowerCase()

  const looksLikeEdit =
    mode === 'edit' ||
    (existingBlocks.length > 0 && /^(add|put|attach|give|paint|recolor|upgrade|make it)\b/i.test(lower))

  if (looksLikeEdit && existingBlocks.length > 0) {
    const edited = applyEditPrompt(cleanPrompt, existingBlocks)
    if (edited) return edited
  }

  const hasExplicitColor = COLOR_KEYWORDS.some((c) =>
    c.words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))
  )

  let blocks = null
  let title = cleanPrompt ? cleanPrompt.slice(0, 22) : 'Magic Craft'
  let realm = realmHint && realmHint !== 'auto' ? realmHint : 'building'

  if (/\b(ufo|saucer|alien|flying saucer)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 10, 13)
    blocks = buildUfo(primary, accent)
    title = 'Alien UFO'
    realm = 'space'
  } else if (/\b(rocket|shuttle|spaceship|starship|moon|mars)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-rocket')
    const { primary, accent } = detectColors(lower, 1, 14)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Star Rocket'
    realm = 'space'
  } else if (/\b(helicopter|copter|chopper)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 2, 4)
    blocks = buildHelicopter(primary, accent)
    title = 'Sky Copter'
    realm = 'air'
  } else if (/\b(jet|fighter|supersonic)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 2, 14)
    blocks = buildJetFighter(primary, accent)
    title = 'Jet Fighter'
    realm = 'air'
  } else if (/\b(dragon|wyvern|phoenix)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 1, 9)
    blocks = buildDragon(primary, accent)
    title = 'Sky Dragon'
    realm = 'air'
  } else if (/\b(plane|airplane|biplane|glider|flyer)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-biplane')
    const { primary, accent } = detectColors(lower, 4, 1)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Sky Plane'
    realm = 'air'
  } else if (/\b(sub|submarine|underwater)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 4, 9)
    blocks = buildSubmarine(primary, accent)
    title = 'Submarine'
    realm = 'sea'
  } else if (/\b(pirate|galleon|sailing|ship)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-galleon')
    const { primary, accent } = detectColors(lower, 12, 14)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Pirate Ship'
    realm = 'sea'
  } else if (/\b(boat|speedboat|yacht|raft|kayak)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-speedboat')
    const { primary, accent } = detectColors(lower, 2, 14)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Speedboat'
    realm = 'sea'
  } else if (/\b(tank|armored|bulldozer)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 3, 8)
    blocks = buildTank(primary, accent)
    title = 'Battle Tank'
    realm = 'land'
  } else if (/\b(truck|monster|bus|tractor|van)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-monster')
    const { primary, accent } = detectColors(lower, 4, 9)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Monster Truck'
    realm = 'land'
  } else if (/\b(car|buggy|racer|sport|kart|jeep|taxi|police)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-buggy')
    const { primary, accent } = detectColors(lower, 1, 4)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Sport Car'
    realm = 'land'
  } else if (/\b(treehouse|tree house|forest)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 3, 12)
    blocks = buildTreehouse(primary, accent)
    title = 'Treehouse'
    realm = 'building'
  } else if (/\b(castle|tower|fort|palace|kingdom)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-castle')
    const { primary, accent } = detectColors(lower, 8, 2)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Castle Tower'
    realm = 'building'
  } else if (/\b(robot|mech|bot|cyborg)\b/.test(lower)) {
    const { primary, accent } = detectColors(lower, 2, 4)
    blocks = buildRobot(primary, accent)
    title = 'Mega Robot'
    realm = 'building'
  } else if (/\b(house|cottage|home|cabin|shop|barn|villa)\b/.test(lower)) {
    const base = PRESET_BLUEPRINTS.find((p) => p.id === 'preset-cottage')
    const { primary, accent } = detectColors(lower, 1, 14)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = 'Cozy House'
    realm = 'building'
  } else {
    // Fallback based on realmHint
    const byRealm = {
      land: 'preset-buggy',
      sea: 'preset-speedboat',
      air: 'preset-biplane',
      space: 'preset-rocket',
      building: 'preset-cottage',
    }
    const presetId = byRealm[realmHint] || 'preset-buggy'
    const base = PRESET_BLUEPRINTS.find((p) => p.id === presetId) || PRESET_BLUEPRINTS[0]
    const { primary, accent } = detectColors(lower, 1, 4)
    blocks = hasExplicitColor ? recolorPreset(base, primary, accent) : base.blocks.map((x) => ({ ...x }))
    title = cleanPrompt ? cleanPrompt.slice(0, 22) : base.name
    realm = base.realm
  }

  const normalized = normalizeBlocks(blocks)
  const finalRealm = realmHint && realmHint !== 'auto' ? realmHint : suggestRealm(normalized) || realm
  return {
    name: title,
    realm: finalRealm,
    blocks: normalized,
    source: 'local',
    summary: `Built "${title}" (${normalized.length} blocks)!`,
  }
}
