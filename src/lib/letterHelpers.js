// Shared helpers for the letter & writing homework games.
// Speech, Web Audio chimes, confetti, stroke geometry and stroke demo animation.

export const LETTER_ART_URL = `${import.meta.env.BASE_URL}art/art-letters-hero.png`

// ---------------------------------------------------------------------------
// Letter stroke data (viewBox 0 0 100 100). Each letter is a list of strokes,
// each stroke is a list of [x, y] points drawn in order.
// ---------------------------------------------------------------------------

export const UPPER_STROKES = {
  A: { strokes: [[[24, 90], [50, 10], [76, 90]], [[33, 60], [67, 60]]] },
  B: { strokes: [[[26, 10], [26, 90]], [[26, 10], [70, 25], [62, 45], [26, 45]], [[26, 45], [74, 62], [66, 90], [26, 90]]] },
  C: { strokes: [[[78, 22], [62, 12], [40, 12], [24, 28], [20, 50], [24, 72], [40, 88], [62, 88], [78, 78]]] },
  D: { strokes: [[[26, 10], [26, 90]], [[26, 10], [72, 30], [72, 70], [26, 90]]] },
  E: { strokes: [[[26, 10], [26, 90]], [[26, 10], [78, 10]], [[26, 50], [66, 50]], [[26, 90], [78, 90]]] },
  F: { strokes: [[[26, 10], [26, 90]], [[26, 10], [78, 10]], [[26, 50], [66, 50]]] },
  G: { strokes: [[[78, 22], [62, 12], [40, 12], [24, 28], [20, 50], [24, 72], [40, 88], [62, 88], [78, 78], [66, 62], [56, 62]]] },
  H: { strokes: [[[26, 10], [26, 90]], [[74, 10], [74, 90]], [[26, 50], [74, 50]]] },
  I: { strokes: [[[32, 10], [68, 10]], [[50, 10], [50, 90]], [[32, 90], [68, 90]]] },
  J: { strokes: [[[30, 10], [70, 10]], [[62, 10], [62, 74], [54, 88], [36, 84], [28, 70]]] },
  K: { strokes: [[[26, 10], [26, 90]], [[74, 10], [30, 52]], [[36, 50], [74, 90]]] },
  L: { strokes: [[[26, 10], [26, 90]], [[26, 90], [78, 90]]] },
  M: { strokes: [[[22, 90], [22, 10]], [[22, 10], [50, 55]], [[50, 55], [78, 10]], [[78, 10], [78, 90]]] },
  N: { strokes: [[[26, 90], [26, 10]], [[26, 10], [74, 90]], [[74, 90], [74, 10]]] },
  O: { strokes: [[[50, 10], [32, 18], [22, 36], [22, 64], [32, 82], [50, 90], [68, 82], [78, 64], [78, 36], [68, 18], [50, 10]]] },
  P: { strokes: [[[26, 10], [26, 90]], [[26, 10], [72, 28], [62, 46], [26, 46]]] },
  Q: { strokes: [[[50, 10], [32, 18], [22, 36], [22, 64], [32, 82], [50, 90], [68, 82], [78, 64], [78, 36], [68, 18], [50, 10]], [[58, 70], [78, 92]]] },
  R: { strokes: [[[26, 10], [26, 90]], [[26, 10], [72, 28], [62, 46], [26, 46]], [[26, 46], [78, 90]]] },
  S: { strokes: [[[76, 22], [60, 12], [40, 14], [28, 26], [44, 46], [62, 56], [76, 70], [62, 88], [40, 88], [26, 78]]] },
  T: { strokes: [[[24, 10], [76, 10]], [[50, 10], [50, 90]]] },
  U: { strokes: [[[26, 10], [26, 70], [34, 86], [66, 86], [74, 70], [74, 10]]] },
  V: { strokes: [[[24, 10], [50, 90], [76, 10]]] },
  W: { strokes: [[[22, 10], [30, 90]], [[30, 90], [50, 55]], [[50, 55], [70, 90]], [[70, 90], [78, 10]]] },
  X: { strokes: [[[26, 10], [74, 90]], [[74, 10], [26, 90]]] },
  Y: { strokes: [[[26, 10], [50, 44], [74, 10]], [[50, 44], [50, 90]]] },
  Z: { strokes: [[[26, 10], [74, 10]], [[74, 10], [26, 90]], [[26, 90], [74, 90]]] },
}

export const LOWER_STROKES = {
  a: { strokes: [[[66, 58], [56, 54], [42, 54], [34, 62], [34, 78], [42, 88], [56, 88], [66, 78], [66, 62], [66, 90]]] },
  b: { strokes: [[[36, 20], [36, 90]], [[36, 54], [56, 54], [66, 64], [66, 78], [56, 88], [36, 82]]] },
  c: { strokes: [[[66, 62], [56, 54], [42, 56], [34, 66], [34, 78], [42, 88], [56, 88], [66, 80]]] },
  d: { strokes: [[[62, 62], [54, 54], [42, 54], [34, 62], [34, 78], [42, 88], [56, 88], [66, 78], [66, 64], [62, 62]], [[66, 20], [66, 90]]] },
  e: { strokes: [[[34, 72], [66, 72], [62, 60], [50, 54], [40, 58], [36, 68], [40, 84], [56, 88], [66, 80]]] },
  f: { strokes: [[[56, 20], [48, 26], [44, 38], [44, 72], [50, 90]], [[34, 50], [66, 50]]] },
  g: { strokes: [[[54, 54], [42, 58], [36, 70], [40, 84], [54, 88], [68, 84], [72, 70], [66, 58], [54, 54]], [[66, 84], [62, 96], [44, 98], [34, 92]]] },
  h: { strokes: [[[36, 20], [36, 90]], [[36, 54], [46, 50], [60, 52], [66, 64], [66, 90]]] },
  i: { strokes: [[[50, 54], [50, 90]], [[50, 34], [50, 36]]] },
  j: { strokes: [[[54, 54], [54, 92], [46, 98], [36, 92]], [[54, 34], [54, 36]]] },
  k: { strokes: [[[36, 20], [36, 90]], [[66, 56], [40, 72]], [[44, 68], [68, 90]]] },
  l: { strokes: [[[50, 20], [50, 90]]] },
  m: { strokes: [[[22, 54], [22, 90]], [[22, 54], [34, 50], [46, 52], [50, 64], [50, 90]], [[50, 54], [62, 50], [74, 52], [78, 64], [78, 90]]] },
  n: { strokes: [[[36, 54], [36, 90]], [[36, 54], [48, 50], [60, 52], [66, 64], [66, 90]]] },
  o: { strokes: [[[54, 54], [42, 58], [36, 70], [40, 84], [54, 88], [68, 84], [72, 70], [66, 58], [54, 54]]] },
  p: { strokes: [[[36, 54], [36, 96]], [[36, 54], [56, 54], [66, 64], [66, 78], [56, 88], [36, 82]]] },
  q: { strokes: [[[54, 54], [42, 58], [36, 70], [40, 84], [54, 88], [68, 84], [72, 70], [66, 58], [54, 54]], [[66, 82], [66, 96]]] },
  r: { strokes: [[[36, 54], [36, 90]], [[36, 62], [46, 52], [60, 56]]] },
  s: { strokes: [[[66, 60], [56, 54], [44, 56], [54, 68], [68, 76], [58, 88], [44, 84]]] },
  t: { strokes: [[[50, 20], [50, 90]], [[34, 54], [66, 54]]] },
  u: { strokes: [[[36, 54], [36, 78], [42, 88], [56, 88], [62, 78], [62, 54], [62, 90]]] },
  v: { strokes: [[[36, 54], [50, 90], [64, 54]]] },
  w: { strokes: [[[26, 54], [36, 90], [50, 66], [64, 90], [74, 54]]] },
  x: { strokes: [[[36, 54], [66, 90]], [[66, 54], [36, 90]]] },
  y: { strokes: [[[36, 54], [50, 76], [64, 54]], [[50, 76], [50, 96], [40, 98]]] },
  z: { strokes: [[[36, 54], [66, 54], [36, 90], [66, 90]]] },
}

// Short Year 2 practice words (all letters exist in LOWER_STROKES).
export const YEAR2_WORDS = [
  'cat', 'dog', 'sun', 'run', 'hop', 'red', 'big', 'pen', 'hat', 'box',
  'fox', 'six', 'ten', 'bus', 'cup', 'jam', 'map', 'bed', 'hen', 'pig',
  'top', 'van', 'zip', 'bee', 'moon', 'fish', 'ship', 'tree', 'star', 'rain',
]

export const PRAISES = [
  'Great job!',
  'Super work!',
  'Wow, amazing!',
  'You did it!',
  'Fantastic!',
  'Brilliant!',
  'Well done!',
]

export function randomPraise() {
  return PRAISES[Math.floor(Math.random() * PRAISES.length)]
}

// ---------------------------------------------------------------------------
// Voice packs & phonics data
// ---------------------------------------------------------------------------

export const VOICE_PACKS = [
  { id: 'maisie', label: 'Maisie (UK Kid)', icon: '👧', lang: 'en-GB' },
  { id: 'libby', label: 'Libby (UK Teacher)', icon: '👩‍🏫', lang: 'en-GB' },
  { id: 'jenny', label: 'Jenny (US Teacher)', icon: '🎓', lang: 'en-US' },
  { id: 'browser', label: 'Browser Voice', icon: '🔊', lang: 'en-GB' },
]

export const PHONICS_MAP = {
  A: { word: 'apple', emoji: '🍎', phrase: 'A is for apple!' },
  B: { word: 'bear', emoji: '🐻', phrase: 'B is for bear!' },
  C: { word: 'cat', emoji: '🐱', phrase: 'C is for cat!' },
  D: { word: 'dog', emoji: '🐶', phrase: 'D is for dog!' },
  E: { word: 'elephant', emoji: '🐘', phrase: 'E is for elephant!' },
  F: { word: 'frog', emoji: '🐸', phrase: 'F is for frog!' },
  G: { word: 'grapes', emoji: '🍇', phrase: 'G is for grapes!' },
  H: { word: 'hat', emoji: '🎩', phrase: 'H is for hat!' },
  I: { word: 'igloo', emoji: '🧊', phrase: 'I is for igloo!' },
  J: { word: 'jam', emoji: '🍓', phrase: 'J is for jam!' },
  K: { word: 'kite', emoji: '🪁', phrase: 'K is for kite!' },
  L: { word: 'lion', emoji: '🦁', phrase: 'L is for lion!' },
  M: { word: 'moon', emoji: '🌙', phrase: 'M is for moon!' },
  N: { word: 'nest', emoji: '🪺', phrase: 'N is for nest!' },
  O: { word: 'ocean', emoji: '🌊', phrase: 'O is for ocean!' },
  P: { word: 'panda', emoji: '🐼', phrase: 'P is for panda!' },
  Q: { word: 'queen', emoji: '👑', phrase: 'Q is for queen!' },
  R: { word: 'rainbow', emoji: '🌈', phrase: 'R is for rainbow!' },
  S: { word: 'sun', emoji: '☀️', phrase: 'S is for sun!' },
  T: { word: 'tree', emoji: '🌳', phrase: 'T is for tree!' },
  U: { word: 'umbrella', emoji: '☂️', phrase: 'U is for umbrella!' },
  V: { word: 'van', emoji: '🚐', phrase: 'V is for van!' },
  W: { word: 'whale', emoji: '🐳', phrase: 'W is for whale!' },
  X: { word: 'xylophone', emoji: '🎵', phrase: 'X is for xylophone!' },
  Y: { word: 'yo-yo', emoji: '🪀', phrase: 'Y is for yo-yo!' },
  Z: { word: 'zebra', emoji: '🦓', phrase: 'Z is for zebra!' },
}

// Words with a pre-generated `word_<word>.mp3` clip: YEAR2_WORDS plus every
// PACKS word from WordMissingLetterGame. scripts/generate-voices.py reads both
// sources, so re-run it (and update this list) if the word lists change.
export const CLIP_WORDS = [
  'apple', 'bag', 'balloon', 'banana', 'bath', 'bear', 'bed', 'bee', 'bell',
  'berry', 'big', 'bird', 'book', 'box', 'bread', 'brush', 'bus', 'cake',
  'carrot', 'cat', 'cheese', 'cherry', 'chick', 'clock', 'cloud', 'cookie',
  'crayon', 'cup', 'desk', 'dog', 'duck', 'egg', 'feet', 'fish', 'flower',
  'fox', 'frog', 'grapes', 'hat', 'hen', 'hop', 'horse', 'jam', 'leaf',
  'lion', 'lunch', 'map', 'milk', 'moon', 'moth', 'ocean', 'paint', 'pen',
  'pencil', 'pig', 'pizza', 'pool', 'rabbit', 'rain', 'rainbow', 'red',
  'rock', 'ruler', 'run', 'school', 'scissors', 'seed', 'ship', 'shoe',
  'shop', 'six', 'snail', 'snow', 'star', 'sun', 'tail', 'teeth', 'ten',
  'three', 'thumb', 'top', 'tree', 'turtle', 'van', 'zoo', 'zip',
]

const CLIP_WORD_SET = new Set(CLIP_WORDS)

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = arr[i]
    arr[i] = arr[j]
    arr[j] = t
  }
  return arr
}

export function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

export function starsForMistakes(mistakes) {
  if (mistakes <= 0) return 3
  if (mistakes <= 2) return 2
  return 1
}

// ---------------------------------------------------------------------------
// Speech: pre-generated neural voice clips with an upgraded Web Speech
// fallback. All calls are guarded — safe when speech/audio is unavailable.
// ---------------------------------------------------------------------------

const VOICE_PACK_KEY = 'letter_apps_voice_pack'
const SPEECH_STYLE_KEY = 'letter_apps_speech_style'
const VOICE_BASE_URL = `${import.meta.env.BASE_URL}audio/voice`

export function getVoicePack() {
  const id = loadJSON(VOICE_PACK_KEY, 'maisie')
  return VOICE_PACKS.some((p) => p.id === id) ? id : 'maisie'
}

export function setVoicePack(id) {
  const next = VOICE_PACKS.some((p) => p.id === id) ? id : 'maisie'
  saveJSON(VOICE_PACK_KEY, next)
  return next
}

export function getSpeechStyle() {
  return loadJSON(SPEECH_STYLE_KEY, 'phonics') === 'letter' ? 'letter' : 'phonics'
}

export function setSpeechStyle(style) {
  const next = style === 'letter' ? 'letter' : 'phonics'
  saveJSON(SPEECH_STYLE_KEY, next)
  return next
}

export function speechAvailable() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

// --- Upgraded Web Speech fallback -------------------------------------------

let voicesCache = []
let voicesHooked = false

function refreshVoices() {
  try {
    const list = window.speechSynthesis?.getVoices?.()
    if (Array.isArray(list) && list.length) voicesCache = list
  } catch {}
}

function hookVoicesChanged() {
  if (voicesHooked || !speechAvailable()) return
  voicesHooked = true
  refreshVoices()
  try {
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', refreshVoices)
    } else {
      window.speechSynthesis.onvoiceschanged = refreshVoices
    }
  } catch {}
}

const QUALITY_HINTS = ['enhanced', 'premium', 'natural', 'neural', 'google', 'siri', 'apple']
const FRIENDLY_NAMES = [
  'serena', 'daniel', 'martha', 'kate', 'samantha', 'ava', 'allison',
  'moira', 'karen', 'tessa', 'susan', 'victoria', 'kathy', 'george',
]

function scoreVoice(voice, lang) {
  const voiceLang = String(voice?.lang || '').replace('_', '-').toLowerCase()
  if (!voiceLang) return 0
  const want = String(lang || 'en-GB').toLowerCase()
  const wantBase = want.split('-')[0]
  let score = 0
  if (voiceLang === want) score += 100
  else if (voiceLang.split('-')[0] === wantBase) score += 60
  const name = `${voice?.name || ''} ${voice?.voiceURI || ''}`.toLowerCase()
  if (QUALITY_HINTS.some((h) => name.includes(h))) score += 40
  const friendlyIdx = FRIENDLY_NAMES.findIndex((n) => name.includes(n))
  if (friendlyIdx !== -1) score += 30 - friendlyIdx
  if (voice?.localService) score += 5
  if (voice?.default) score += 2
  return score
}

function pickBrowserVoice(lang) {
  hookVoicesChanged()
  refreshVoices()
  let best = null
  let bestScore = 0
  for (const v of voicesCache) {
    const s = scoreVoice(v, lang)
    if (s > bestScore) {
      bestScore = s
      best = v
    }
  }
  return best
}

// Bare single letters confuse speech engines ("A" -> "uh"); nudge them.
function pronounceableText(text) {
  const t = String(text).trim()
  if (/^a$/i.test(t)) return 'Ay'
  if (/^i$/i.test(t)) return 'Eye'
  return String(text)
}

export function speakBrowser(text, { lang = 'en-GB', rate = 0.88, pitch = 1.05 } = {}) {
  if (!text || !speechAvailable()) return
  try {
    hookVoicesChanged()
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(pronounceableText(text))
    const voice = pickBrowserVoice(lang)
    if (voice) u.voice = voice
    u.lang = lang
    u.rate = rate
    u.pitch = pitch
    window.speechSynthesis.speak(u)
  } catch {}
}

// --- Neural clip playback -----------------------------------------------------

let activeAudio = null
let pendingDelayTimer = null

export function stopSpeech() {
  if (pendingDelayTimer) {
    clearTimeout(pendingDelayTimer)
    pendingDelayTimer = null
  }
  if (activeAudio) {
    try {
      activeAudio.pause()
      activeAudio.currentTime = 0
    } catch {}
    activeAudio = null
  }
  try {
    window.speechSynthesis?.cancel()
  } catch {}
}

function voicePackLang(voiceId) {
  return VOICE_PACKS.find((p) => p.id === voiceId)?.lang || 'en-GB'
}

function playClip(voiceId, clipName, { delayMs = 0, onFallback } = {}) {
  if (typeof window === 'undefined' || typeof Audio !== 'function') {
    onFallback?.()
    return
  }
  const start = () => {
    pendingDelayTimer = null
    const audio = new Audio(`${VOICE_BASE_URL}/${voiceId}/${clipName}.mp3`)
    activeAudio = audio
    audio.addEventListener('error', () => {
      // Clip missing or undecodable -> fall back cleanly to the browser voice.
      if (activeAudio !== audio) return
      activeAudio = null
      onFallback?.()
    }, { once: true })
    audio.addEventListener('ended', () => {
      if (activeAudio === audio) activeAudio = null
    }, { once: true })
    try {
      const p = audio.play()
      // Mobile/Safari autoplay policies may reject; never surface that.
      if (p && typeof p.catch === 'function') p.catch(() => {})
    } catch {}
  }
  if (delayMs > 0) {
    pendingDelayTimer = setTimeout(start, delayMs)
  } else {
    start()
  }
}

function speakWithPack(clipName, fallbackText, { enabled = true, delayMs = 0, rate } = {}) {
  if (!enabled || !fallbackText || isMuted()) return
  const voiceId = getVoicePack()
  const lang = voicePackLang(voiceId)
  stopSpeech()
  if (!clipName || voiceId === 'browser') {
    if (delayMs > 0) {
      pendingDelayTimer = setTimeout(() => {
        pendingDelayTimer = null
        speakBrowser(fallbackText, { lang, rate })
      }, delayMs)
    } else {
      speakBrowser(fallbackText, { lang, rate })
    }
    return
  }
  playClip(voiceId, clipName, {
    delayMs,
    onFallback: () => speakBrowser(fallbackText, { lang, rate }),
  })
}

// --- Friendly helpers -----------------------------------------------------------

export function speakLetter(ch, { enabled = true, style, delayMs = 0 } = {}) {
  const letter = String(ch || '').trim().charAt(0).toUpperCase()
  if (!/^[A-Z]$/.test(letter)) return
  const usePhonics = (style || getSpeechStyle()) === 'phonics'
  const key = letter.toLowerCase()
  const fallback = usePhonics ? PHONICS_MAP[letter]?.phrase || letter : letter
  speakWithPack(usePhonics ? `phonics_${key}` : `letter_${key}`, fallback, { enabled, delayMs })
}

export function speakWord(word, { enabled = true, delayMs = 0 } = {}) {
  const w = String(word || '').trim().toLowerCase()
  if (!w) return
  const clip = CLIP_WORD_SET.has(w) ? `word_${w}` : null
  speakWithPack(clip, w, { enabled, delayMs })
}

export function speakPraise(textOrIndex = 0, { enabled = true, delayMs = 0 } = {}) {
  let clip = null
  let text = ''
  if (typeof textOrIndex === 'number' && Number.isFinite(textOrIndex)) {
    const i = Math.abs(Math.floor(textOrIndex)) % PRAISES.length
    clip = `praise_${i}`
    text = PRAISES[i]
  } else {
    const t = String(textOrIndex || '').trim()
    if (!t) return
    const idx = PRAISES.findIndex((p) => p.toLowerCase() === t.toLowerCase())
    if (idx !== -1) {
      clip = `praise_${idx}`
      text = PRAISES[idx]
    } else if (/new best time/i.test(t)) {
      clip = 'praise_best'
      text = 'New best time! Amazing!'
    } else {
      text = t
    }
  }
  speakWithPack(clip, text, { enabled, delayMs })
}

export const SPEECH_CUES = {
  watch: 'Watch how to draw!',
  start: 'Start at the blue dot!',
  try: 'Nice try! Follow the blue dot.',
  new_word: "Let's write a new word!",
}

export function speakCue(cueId, { enabled = true, delayMs = 0 } = {}) {
  const key = String(cueId || '').toLowerCase()
  const text = SPEECH_CUES[key]
  if (!text) return
  speakWithPack(`cue_${key}`, text, { enabled, delayMs })
}

// Backwards-compatible entry point: routes known letters, words and praises
// to the active neural voice pack, everything else to the browser voice.
export function speakText(text, { enabled = true, rate = 0.9, lang, delayMs = 0 } = {}) {
  if (!enabled || !text || isMuted()) return
  const t = String(text).trim()
  if (!t) return
  if (/^[a-z]$/i.test(t)) {
    speakLetter(t, { enabled, delayMs })
    return
  }
  const lower = t.toLowerCase()
  if (CLIP_WORD_SET.has(lower)) {
    speakWord(lower, { enabled, delayMs })
    return
  }
  if (PRAISES.some((p) => p.toLowerCase() === lower) || /new best time/i.test(t)) {
    speakPraise(t, { enabled, delayMs })
    return
  }
  stopSpeech()
  if (delayMs > 0) {
    pendingDelayTimer = setTimeout(() => {
      pendingDelayTimer = null
      speakBrowser(t, { lang: lang || voicePackLang(getVoicePack()), rate })
    }, delayMs)
  } else {
    speakBrowser(t, { lang: lang || voicePackLang(getVoicePack()), rate })
  }
}

// ---------------------------------------------------------------------------
// Web Audio chimes with a shared mute flag (persisted in localStorage)
// ---------------------------------------------------------------------------

const MUTE_KEY = 'letter_apps_muted'
let mutedCache = null
let audioCtx = null

export function isMuted() {
  if (mutedCache !== null) return mutedCache
  mutedCache = loadJSON(MUTE_KEY, false) === true
  return mutedCache
}

export function setMuted(next) {
  mutedCache = !!next
  saveJSON(MUTE_KEY, mutedCache)
  return mutedCache
}

function getAudioCtx() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  try {
    if (!audioCtx) audioCtx = new AC()
    if (audioCtx.state === 'suspended') audioCtx.resume?.()
    return audioCtx
  } catch {
    return null
  }
}

function note(ctx, freq, start, dur, type = 'sine', vol = 0.08) {
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(vol, start + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  o.connect(g)
  g.connect(ctx.destination)
  o.start(start)
  o.stop(start + dur + 0.05)
}

// kind: 'correct' | 'wrong' | 'win' | 'star' | 'pop'
export function playChime(kind = 'correct') {
  if (isMuted()) return
  const ctx = getAudioCtx()
  if (!ctx) return
  try {
    const t = ctx.currentTime
    if (kind === 'correct') {
      note(ctx, 523.25, t, 0.12)
      note(ctx, 783.99, t + 0.1, 0.18)
    } else if (kind === 'wrong') {
      note(ctx, 196, t, 0.2, 'triangle', 0.06)
    } else if (kind === 'win') {
      ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(ctx, f, t + i * 0.09, 0.16))
    } else if (kind === 'star') {
      note(ctx, 1318.51, t, 0.1)
      note(ctx, 1567.98, t + 0.08, 0.16)
    } else if (kind === 'pop') {
      note(ctx, 880, t, 0.06, 'square', 0.04)
    }
  } catch {}
}

// ---------------------------------------------------------------------------
// Confetti burst (DOM + Web Animations API, no dependencies)
// ---------------------------------------------------------------------------

const CONFETTI_EMOJI = ['🎉', '⭐', '✨', '🌟', '💫', '🎈']

export function burstConfetti({ count = 24, x, y, spread = 190 } = {}) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const ox = typeof x === 'number' ? x : window.innerWidth / 2
  const oy = typeof y === 'number' ? y : window.innerHeight * 0.35
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span')
    if (Math.random() < 0.5) {
      el.textContent = CONFETTI_EMOJI[i % CONFETTI_EMOJI.length]
      el.style.fontSize = `${14 + Math.random() * 14}px`
    } else {
      const size = 6 + Math.random() * 8
      el.style.width = `${size}px`
      el.style.height = `${size}px`
      el.style.background = `hsl(${Math.floor(Math.random() * 360)}, 90%, 60%)`
      el.style.borderRadius = Math.random() < 0.5 ? '50%' : '2px'
    }
    el.style.position = 'fixed'
    el.style.left = `${ox}px`
    el.style.top = `${oy}px`
    el.style.pointerEvents = 'none'
    el.style.zIndex = '9999'
    el.style.willChange = 'transform, opacity'
    document.body.appendChild(el)
    const angle = Math.random() * Math.PI * 2
    const dist = 60 + Math.random() * spread
    const dx = Math.cos(angle) * dist
    const dy = Math.sin(angle) * dist - 50
    const rot = (Math.random() - 0.5) * 540
    const anim = el.animate(
      [
        { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 130}px)) rotate(${rot}deg)`,
          opacity: 0,
        },
      ],
      { duration: 850 + Math.random() * 700, easing: 'cubic-bezier(.2,.7,.3,1)' }
    )
    anim.onfinish = () => el.remove()
  }
}

// ---------------------------------------------------------------------------
// Stroke geometry (points are [x, y] arrays in a 0–100 viewBox)
// ---------------------------------------------------------------------------

export function polylineLength(points) {
  let sum = 0
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0]
    const dy = points[i][1] - points[i - 1][1]
    sum += Math.hypot(dx, dy)
  }
  return sum
}

export function pointAtT(poly, t01) {
  const total = Math.max(1, polylineLength(poly))
  const target = Math.max(0, Math.min(1, t01)) * total
  let walked = 0
  for (let i = 1; i < poly.length; i++) {
    const [ax, ay] = poly[i - 1]
    const [bx, by] = poly[i]
    const segLen = Math.hypot(bx - ax, by - ay)
    if (walked + segLen >= target) {
      const tt = segLen === 0 ? 0 : (target - walked) / segLen
      return { x: ax + (bx - ax) * tt, y: ay + (by - ay) * tt }
    }
    walked += segLen
  }
  const last = poly[poly.length - 1]
  return { x: last[0], y: last[1] }
}

function projectPointToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax
  const vy = by - ay
  const wx = px - ax
  const wy = py - ay
  const vv = vx * vx + vy * vy
  const t = vv === 0 ? 0 : (wx * vx + wy * vy) / vv
  const tt = Math.max(0, Math.min(1, t))
  const cx = ax + tt * vx
  const cy = ay + tt * vy
  return { tt, cx, cy, dist: Math.hypot(px - cx, py - cy) }
}

export function progressOnPolyline(px, py, poly) {
  let best = { dist: Infinity, t: 0 }
  let walked = 0
  for (let i = 1; i < poly.length; i++) {
    const [ax, ay] = poly[i - 1]
    const [bx, by] = poly[i]
    const segLen = Math.hypot(bx - ax, by - ay)
    const proj = projectPointToSegment(px, py, ax, ay, bx, by)
    if (proj.dist < best.dist) {
      best = { dist: proj.dist, t: walked + proj.tt * segLen }
    }
    walked += segLen
  }
  const total = Math.max(1, polylineLength(poly))
  return { dist: best.dist, t01: Math.max(0, Math.min(1, best.t / total)) }
}

export function progressOnPolylineForward(px, py, poly, minT01) {
  let best = { dist: Infinity, t01: 0 }
  let walked = 0
  const total = Math.max(1, polylineLength(poly))
  for (let i = 1; i < poly.length; i++) {
    const [ax, ay] = poly[i - 1]
    const [bx, by] = poly[i]
    const segLen = Math.hypot(bx - ax, by - ay)
    const proj = projectPointToSegment(px, py, ax, ay, bx, by)
    const t01 = Math.max(0, Math.min(1, (walked + proj.tt * segLen) / total))
    if (t01 + 0.03 < minT01) {
      walked += segLen
      continue
    }
    if (proj.dist < best.dist) best = { dist: proj.dist, t01 }
    walked += segLen
  }
  if (best.dist !== Infinity) return best
  return progressOnPolyline(px, py, poly)
}

export function waypointTsForPoly(poly) {
  if (!Array.isArray(poly) || poly.length < 5) return []
  return [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
}

export function waypointsForPoly(poly) {
  return waypointTsForPoly(poly).map((t01) => ({ t01, ...pointAtT(poly, t01) }))
}

export function endPoint(poly) {
  if (!poly || !poly.length) return null
  const last = poly[poly.length - 1]
  return { x: last[0], y: last[1] }
}

export function arrowPath(poly, t01) {
  if (!poly || poly.length < 2) return ''
  const start = Math.max(0, Math.min(1, t01 || 0))
  const end = Math.max(0, Math.min(1, start + 0.18))
  if (end <= start + 0.001) return ''
  const steps = 6
  const points = []
  for (let i = 0; i <= steps; i++) {
    const tt = start + (end - start) * (i / steps)
    points.push(pointAtT(poly, tt))
  }
  return `M ${points.map((p) => `${p.x} ${p.y}`).join(' L ')}`
}

export function strokePath(points) {
  if (!points?.length) return ''
  return `M ${points.map((p) => `${p[0]} ${p[1]}`).join(' L ')}`
}

export function trailPath(points) {
  if (!points?.length) return ''
  return `M ${points.map((p) => `${p.x} ${p.y}`).join(' L ')}`
}

export function svgPointFromEvent(e, el) {
  const rect = el?.getBoundingClientRect()
  if (!rect) return { x: 0, y: 0 }
  const clientX = 'touches' in e ? e.touches[0]?.clientX : e.clientX
  const clientY = 'touches' in e ? e.touches[0]?.clientY : e.clientY
  const x = ((clientX - rect.left) / rect.width) * 100
  const y = ((clientY - rect.top) / rect.height) * 100
  return { x, y }
}

// ---------------------------------------------------------------------------
// Animated ghost-stroke demo: moves a dot along each stroke in order.
// onDot(x, y, strokeIndex, t01) is called every frame.
// Returns a cancel function.
// ---------------------------------------------------------------------------

export function playStrokeDemo(strokes, onDot, onDone) {
  if (typeof window === 'undefined' || !strokes?.length) {
    onDone?.()
    return () => {}
  }
  let cancelled = false
  let raf = 0
  let pauseTimer = null
  let si = 0
  let strokeLen = 0
  let segStart = 0
  const SPEED = 62 // viewBox units per second

  function startStroke() {
    strokeLen = Math.max(18, polylineLength(strokes[si]))
    segStart = performance.now()
  }

  function frame(now) {
    if (cancelled) return
    const dur = (strokeLen / SPEED) * 1000
    const t = Math.min(1, (now - segStart) / dur)
    const p = pointAtT(strokes[si], t)
    onDot?.(p.x, p.y, si, t)
    if (t >= 1) {
      si += 1
      if (si >= strokes.length) {
        onDone?.()
        return
      }
      pauseTimer = setTimeout(() => {
        if (cancelled) return
        startStroke()
        raf = requestAnimationFrame(frame)
      }, 280)
      return
    }
    raf = requestAnimationFrame(frame)
  }

  startStroke()
  raf = requestAnimationFrame(frame)
  return () => {
    cancelled = true
    cancelAnimationFrame(raf)
    if (pauseTimer) clearTimeout(pauseTimer)
  }
}
