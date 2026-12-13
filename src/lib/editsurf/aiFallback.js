/**
 * EditSurf 3D — Deterministic Offline AI Creator Fallback.
 * Turns kid-friendly prompts ("pink candy cat surfer", "robot space pack",
 * "hard dino roof course") into themed runners, hoverboards, trains & fair courses
 * whenever DeepSeek is offline or returns available: false.
 */
import { strHash } from '../editcraft/blockTextures.js'
import { normalizeBlock } from '../editcraft/shapes.js'
import { THEME_IDS, THEME_BY_ID } from './constants.js'
import { makeRng } from './course.js'
import { RUNNER_GRID, BOARD_GRID, normalizeStudioBlocks, normalizeTrainConfig } from './presets.js'

export const QUICK_SURF_PROMPTS = [
  { label: '🍬 Candy Cat Pack', prompt: 'pink candy cat surfer with rainbow board', kind: 'pack', theme: 'candy' },
  { label: '🤖 Robot Surfer', prompt: 'silver robot runner with cyan circuit board', kind: 'runner', theme: 'city' },
  { label: '🦖 Dino Course', prompt: 'jungle dino course with ramp trains and coins', kind: 'course', theme: 'dino' },
  { label: '🚀 Space Board', prompt: 'golden star cruiser hoverboard with thrusters', kind: 'board', theme: 'space' },
  { label: '🦉 Owl Inspector', prompt: 'wise brown pixel owl runner', kind: 'runner', theme: 'auto' },
  { label: '🏙️ Roof Hopper Course', prompt: 'hard city course full of roof hopping trains', kind: 'course', theme: 'city' },
  { label: '🌈 Rainbow Pack', prompt: 'rainbow unicorn surfer pack', kind: 'pack', theme: 'auto' },
  { label: '🚄 Neon Train', prompt: 'neon cyber subway train style', kind: 'train', theme: 'city' },
]

const COLOR_WORDS = [
  { re: /\b(red|crimson|ruby|scarlet)\b/i, idx: 1 },
  { re: /\b(blue|ocean|navy|sapphire)\b/i, idx: 2 },
  { re: /\b(green|emerald|jungle|forest)\b/i, idx: 3 },
  { re: /\b(yellow|gold|golden|sunny)\b/i, idx: 4 },
  { re: /\b(black|shadow|dark|ninja|midnight)\b/i, idx: 5 },
  { re: /\b(cyan|aqua|ice|frost|turquoise)\b/i, idx: 6 },
  { re: /\b(magenta|hot pink)\b/i, idx: 7 },
  { re: /\b(gray|grey|silver|steel|metal|stone|robot)\b/i, idx: 8 },
  { re: /\b(orange|flame|tiger|sunset)\b/i, idx: 9 },
  { re: /\b(purple|violet|galaxy|cosmic)\b/i, idx: 10 },
  { re: /\b(pink|candy|rose|bubblegum)\b/i, idx: 11 },
  { re: /\b(brown|wood|wooden|chocolate|owl)\b/i, idx: 12 },
  { re: /\b(lime|neon|alien|slime)\b/i, idx: 13 },
  { re: /\b(white|snow|cloud|pearl)\b/i, idx: 14 },
]

const THEME_COLORS = {
  city: { primary: 2, accent: 4, skin: 4, texture: 'metal_plate', roof: 'carbon' },
  candy: { primary: 11, accent: 6, skin: 14, texture: 'wool', roof: 'snow' },
  dino: { primary: 3, accent: 9, skin: 13, texture: 'cobble', roof: 'leaves' },
  space: { primary: 14, accent: 10, skin: 4, texture: 'space_hull', roof: 'circuit' },
}

function b(x, y, z, shape, color, opts = {}) {
  const base = normalizeBlock({ x, y, z, shape, color, rot: opts.rot || 0, texture: opts.texture || '' })
  return opts.part ? { ...base, part: opts.part } : base
}

function detectTheme(prompt, themeHint, seed) {
  const lower = String(prompt || '').toLowerCase()
  if (/\b(candy|sweet|sugar|gumdrop|lollipop|cupcake|chocolate)\b/.test(lower)) return 'candy'
  if (/\b(dino|dinosaur|jungle|forest|t-rex|volcano|prehistoric)\b/.test(lower)) return 'dino'
  if (/\b(space|galaxy|star|cosmic|alien|rocket|moon|nebula|astro)\b/.test(lower)) return 'space'
  if (/\b(city|subway|metro|urban|street|neon|cyber)\b/.test(lower)) return 'city'
  if (THEME_IDS.has(themeHint)) return themeHint
  const order = ['city', 'candy', 'dino', 'space']
  return order[seed % order.length]
}

function detectColors(prompt, theme) {
  const hits = []
  for (const c of COLOR_WORDS) {
    if (c.re.test(prompt)) hits.push(c.idx)
  }
  const fb = THEME_COLORS[theme] || THEME_COLORS.city
  const primary = hits[0] ?? fb.primary
  let accent = hits[1] ?? fb.accent
  if (accent === primary) accent = primary === 4 ? 2 : 4
  return { primary, accent, ...fb }
}

function pickTexture(prompt, fallback) {
  const lower = prompt.toLowerCase()
  if (/circuit|cyber|neon|robot|tech/.test(lower)) return 'circuit'
  if (/dragon|scale/.test(lower)) return 'leaves'
  if (/candy|wool|fluffy/.test(lower)) return 'wool'
  if (/brick/.test(lower)) return 'red_brick'
  if (/wood|plank/.test(lower)) return 'oak_plank'
  if (/gold/.test(lower)) return 'gold_block'
  if (/emerald/.test(lower)) return 'emerald'
  if (/diamond|ice|crystal/.test(lower)) return 'diamond_ore'
  if (/space|galaxy|star/.test(lower)) return 'space_hull'
  return fallback
}

function titleFromPrompt(prompt, kind) {
  const clean = String(prompt || '')
    .replace(/\b(with|and|the|a|an|pack|runner|board|course|train|style|surfer)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const base = (clean || `Magic ${kind}`).slice(0, 22)
  return base.replace(/\b\w/g, (c) => c.toUpperCase())
}

function makeRunner(prompt, theme, seed) {
  const { primary, accent, skin, texture } = detectColors(prompt, theme)
  const lower = prompt.toLowerCase()
  const out = []
  const bootCol = accent === 14 ? 8 : accent

  // Legs
  out.push(b(-1, 0, 0, 'box', bootCol, { part: 'legL' }), b(1, 0, 0, 'box', bootCol, { part: 'legR' }))
  out.push(b(-1, 1, 0, 'box', primary, { part: 'legL' }), b(1, 1, 0, 'box', primary, { part: 'legR' }))
  out.push(b(-1, 2, 0, 'box', primary, { part: 'legL' }), b(1, 2, 0, 'box', primary, { part: 'legR' }))

  // Torso
  for (let y = 3; y <= 5; y++) {
    for (let x = -1; x <= 1; x++) {
      out.push(b(x, y, 0, 'box', primary, { part: 'body', texture: y === 4 ? texture : '' }))
    }
    out.push(b(0, y, 1, 'slab', accent, { part: 'body' }))
  }
  // Arms
  for (let y = 3; y <= 5; y++) {
    out.push(b(-2, y, 0, 'box', y === 3 ? skin : primary, { part: 'armL' }))
    out.push(b(2, y, 0, 'box', y === 3 ? skin : primary, { part: 'armR' }))
  }
  // Head
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 0; z++) {
      out.push(b(x, 6, z, 'box', skin, { part: 'head' }))
      out.push(b(x, 7, z, 'box', /robot|space|astro/.test(lower) ? primary : skin, { part: 'head' }))
    }
  }
  // Eyes
  out.push(b(-1, 7, 1, 'slab', /robot|cyber/.test(lower) ? 6 : 5, { part: 'head' }))
  out.push(b(1, 7, 1, 'slab', /robot|cyber/.test(lower) ? 6 : 5, { part: 'head' }))

  // Accessories by keyword
  if (/cat|ninja|fox|wolf/.test(lower)) {
    out.push(b(-1, 8, 0, 'cone', primary, { part: 'head' }), b(1, 8, 0, 'cone', primary, { part: 'head' }))
    out.push(b(0, 3, -1, 'cylinder', primary, { part: 'body' }))
    out.push(b(0, 7, 1, 'slab', accent, { part: 'head' }))
  } else if (/owl|bird|chick|birdy/.test(lower)) {
    out.push(b(-1, 7, 1, 'box', 14, { part: 'head' }), b(1, 7, 1, 'box', 14, { part: 'head' }))
    out.push(b(0, 6, 1, 'cone', 9, { part: 'head' }))
    out.push(b(-1, 8, 0, 'cone', primary, { part: 'head' }), b(1, 8, 0, 'cone', primary, { part: 'head' }))
  } else if (/dino|dragon|reptile/.test(lower)) {
    out.push(b(0, 5, -1, 'cone', accent, { part: 'body' }), b(0, 4, -1, 'cone', accent, { part: 'body' }))
    out.push(b(0, 8, 0, 'cone', accent, { part: 'head' }))
    out.push(b(0, 3, -2, 'cone', primary, { part: 'body', rot: 2 }))
  } else if (/robot|cyber|mech/.test(lower)) {
    out.push(b(0, 8, 0, 'cylinder', 8, { part: 'head' }), b(0, 8, 0, 'sphere', 1, { part: 'head' }))
    out.push(b(0, 4, 1, 'slab', 6, { part: 'body', texture: 'circuit' }))
  } else if (/space|astro|alien/.test(lower)) {
    out.push(b(0, 7, 1, 'glass', 4, { part: 'head' }))
    out.push(b(-1, 4, -1, 'cylinder', accent, { part: 'body' }), b(1, 4, -1, 'cylinder', accent, { part: 'body' }))
    out.push(b(0, 8, 0, 'sphere', 6, { part: 'head' }))
  } else if (/king|queen|prince|princess|crown|royal/.test(lower)) {
    out.push(b(-1, 8, 0, 'cone', 4, { part: 'head' }), b(0, 8, 0, 'cone', 4, { part: 'head' }), b(1, 8, 0, 'cone', 4, { part: 'head' }))
  } else if (/unicorn|rainbow|magic/.test(lower)) {
    out.push(b(0, 8, 1, 'cone', 4, { part: 'head' }))
    out.push(b(-1, 5, -1, 'wing', 6, { part: 'body' }), b(1, 5, -1, 'wing', 11, { part: 'body' }))
  } else {
    out.push(b(-1, 8, 0, 'slab', accent, { part: 'head' }), b(0, 8, 0, 'slab', accent, { part: 'head' }), b(1, 8, 0, 'slab', accent, { part: 'head' }))
    out.push(b(0, 8, 1, 'slab', accent, { part: 'head' }))
  }

  return normalizeStudioBlocks(out, RUNNER_GRID)
}

function makeBoard(prompt, theme, seed) {
  const { primary, accent, texture } = detectColors(prompt, theme)
  const lower = prompt.toLowerCase()
  const out = []
  for (let z = -4; z <= 4; z++) {
    for (let x = -1; x <= 1; x++) {
      out.push(b(x, 0, z, Math.abs(z) === 4 ? 'slab' : 'box', (x + z) % 2 === 0 ? primary : accent, { texture }))
    }
    out.push(b(-2, 0, z, 'slab', accent), b(2, 0, z, 'slab', accent))
  }
  if (/rocket|jet|thruster|space/.test(lower)) {
    out.push(b(-1, 0, -4, 'thruster', 9), b(1, 0, -4, 'thruster', 9))
    out.push(b(-2, 1, -2, 'wing', primary), b(2, 1, -2, 'wing', primary))
  } else if (/dragon|dino/.test(lower)) {
    out.push(b(-1, 1, 3, 'cone', accent), b(1, 1, 3, 'cone', accent))
    out.push(b(-2, 1, -1, 'wing', primary), b(2, 1, -1, 'wing', primary))
  } else {
    out.push(b(0, 1, 0, 'sphere', accent, { texture: theme === 'candy' ? 'wool' : 'gold_block' }))
    out.push(b(0, 1, -4, 'wedge', primary))
  }
  return normalizeStudioBlocks(out, BOARD_GRID)
}

function makeTrain(prompt, theme) {
  const { primary, accent, texture, roof } = detectColors(prompt, theme)
  const styleId = theme === 'candy' ? 'candy' : theme === 'dino' ? 'dino' : theme === 'space' ? 'astro' : 'metro'
  return normalizeTrainConfig({
    styleId,
    primary,
    accent,
    texture: pickTexture(prompt, texture),
    roofTexture: roof,
  })
}

function makeCourse(prompt, theme, seed) {
  const rng = makeRng(seed)
  const lower = prompt.toLowerCase()
  const hard = /hard|extreme|tricky|fast|insane/.test(lower)
  const roofs = /roof|ramp|hop/.test(lower)
  const jetpack = /jetpack|sky|fly|space/.test(lower)
  const count = 12
  const segments = []
  let jetpackSeg = -1

  for (let i = 0; i < count; i++) {
    if (i === 0 || i === count - 1) {
      segments.push({ lanes: ['coins', 'coins', 'coins'], powerup: 'none', powerupLane: 1 })
      continue
    }
    if (jetpack && (i === 2 || i === 8)) {
      jetpackSeg = i
      segments.push({ lanes: ['coins', 'coins', 'coins'], powerup: 'jetpack', powerupLane: 1 })
      continue
    }
    const inJetpack = jetpackSeg >= 0 && i > jetpackSeg && i <= jetpackSeg + 5
    const lanes = ['empty', 'empty', 'empty']
    const safeLane = Math.floor(rng() * 3)
    for (let l = 0; l < 3; l++) {
      if (l === safeLane) {
        lanes[l] = rng() < 0.6 ? 'coins' : 'empty'
      } else if (inJetpack) {
        lanes[l] = rng() < 0.6 ? 'train' : 'moving_train'
      } else {
        const r = rng()
        if (r < (roofs ? 0.3 : 0.18)) lanes[l] = 'ramp'
        else if (r < (roofs ? 0.45 : 0.28)) lanes[l] = 'train'
        else if (r < (hard ? 0.42 : 0.3)) lanes[l] = 'moving_train'
        else if (r < 0.58) lanes[l] = 'low_barrier'
        else if (r < 0.74) lanes[l] = 'high_barrier'
        else lanes[l] = 'coins'
      }
    }
    // Roof continuity from previous segment
    if (!inJetpack && i > 0) {
      const prev = segments[i - 1].lanes
      for (let l = 0; l < 3; l++) {
        if (l !== safeLane && (prev[l] === 'ramp' || prev[l] === 'train') && rng() < 0.55) {
          lanes[l] = 'train'
        }
      }
    }
    let powerup = 'none'
    if (i === 5) powerup = ['magnet', 'sneakers', 'multiplier', 'board'][seed % 4]
    segments.push({ lanes, powerup, powerupLane: safeLane })
  }

  return {
    id: `ai-course-${seed.toString(36)}`,
    name: titleFromPrompt(prompt, 'Course'),
    theme,
    author: 'AI Surfer',
    segments,
  }
}

export function generateLocalSurf(prompt, kind = 'pack', theme = 'auto', author = 'Surfer') {
  const cleanPrompt = String(prompt || 'rainbow surfer').trim().slice(0, 160) || 'rainbow surfer'
  const seed = strHash(`${cleanPrompt.toLowerCase()}|${kind}|${theme}`)
  const resolvedTheme = detectTheme(cleanPrompt, theme, seed)
  const safeKind = ['pack', 'runner', 'board', 'train', 'course'].includes(kind) ? kind : 'pack'

  const result = {
    name: titleFromPrompt(cleanPrompt, safeKind),
    kind: safeKind,
    theme: resolvedTheme,
    source: 'local',
    summary: '',
  }

  if (safeKind === 'pack' || safeKind === 'runner') result.runner = makeRunner(cleanPrompt, resolvedTheme, seed)
  if (safeKind === 'pack' || safeKind === 'board') result.board = makeBoard(cleanPrompt, resolvedTheme, seed)
  if (safeKind === 'pack' || safeKind === 'train') result.train = makeTrain(cleanPrompt, resolvedTheme)
  if (safeKind === 'pack' || safeKind === 'course') result.course = makeCourse(cleanPrompt, resolvedTheme, seed)

  const themeName = THEME_BY_ID[resolvedTheme]?.name || resolvedTheme
  result.summary = `Built "${result.name}" (${themeName}) with ${result.runner?.length || 0} runner blocks, ${result.board?.length || 0} board blocks & a ${result.course?.segments.length || 0}-segment course!`
  return result
}
