// Shared helpers for the Year 2 maths games: cheerful Web Audio chimes
// (muteable), confetti bursts, localStorage persistence and praise words.

export function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

export function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = arr[i]
    arr[i] = arr[j]
    arr[j] = t
  }
  return arr
}

export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    const v = JSON.parse(raw)
    return v == null ? fallback : v
  } catch {
    return fallback
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {}
}

// ---- Cheerful chimes (Web Audio, muteable) ----
const MUTE_KEY = 'math_sound_muted'
let audioCtx = null
let muted = loadJSON(MUTE_KEY, false)

export function isMuted() {
  return muted
}

export function setMuted(m) {
  muted = !!m
  saveJSON(MUTE_KEY, muted)
}

function ac() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!audioCtx) audioCtx = new AC()
  if (audioCtx.state === 'suspended') audioCtx.resume()
  return audioCtx
}

function tone(freq, start, dur, type = 'triangle', gain = 0.11) {
  const c = ac()
  if (!c || muted) return
  const t0 = c.currentTime + start
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = type
  osc.frequency.value = freq
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.linearRampToValueAtTime(gain, t0 + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g)
  g.connect(c.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.05)
}

export const sfx = {
  click() {
    tone(660, 0, 0.07, 'triangle', 0.07)
  },
  correct() {
    tone(523.25, 0, 0.12) // C5
    tone(659.25, 0.09, 0.12) // E5
    tone(783.99, 0.18, 0.22) // G5
  },
  wrong() {
    // soft, gentle "oops" — never harsh
    tone(329.63, 0, 0.16, 'sine', 0.07) // E4
    tone(261.63, 0.13, 0.22, 'sine', 0.07) // C4
  },
  star() {
    tone(1046.5, 0, 0.1, 'sine', 0.09) // C6
    tone(1318.51, 0.08, 0.18, 'sine', 0.09) // E6
  },
  levelUp() {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.11, 0.17, 'triangle', 0.12))
  },
}

// ---- Confetti ----
const CONFETTI_COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#facc15', '#fb7185', '#2dd4bf']

export function confettiBurst(count = 90) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  const w = window.innerWidth
  const h = window.innerHeight
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div')
    const size = 6 + Math.random() * 8
    const startX = w / 2 + (Math.random() - 0.5) * w * 0.35
    const startY = h * 0.22 + (Math.random() - 0.5) * 40
    el.style.cssText =
      `position:fixed;left:${startX}px;top:${startY}px;width:${size}px;` +
      `height:${size * (Math.random() < 0.5 ? 1 : 0.45)}px;` +
      `background:${CONFETTI_COLORS[i % CONFETTI_COLORS.length]};` +
      `border-radius:${Math.random() < 0.4 ? '50%' : '2px'};` +
      'pointer-events:none;z-index:9999;'
    document.body.appendChild(el)
    const dx = (Math.random() - 0.5) * w * 0.75
    const dy = h * (0.45 + Math.random() * 0.5)
    const rot = (Math.random() - 0.5) * 720
    const anim = el.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg)`, opacity: 0.85 },
      ],
      { duration: 1200 + Math.random() * 900, easing: 'cubic-bezier(.15,.6,.4,1)' }
    )
    anim.onfinish = () => el.remove()
  }
}

// ---- Words of encouragement ----
const PRAISE = [
  'Brilliant!',
  'You superstar! ⭐',
  'Amazing work!',
  'Woohoo — correct!',
  'Super smart! 🧠',
  'High five! 🙌',
  'Maths hero! 🦸',
  'Fantastic!',
  'Wow, so fast! ⚡',
  'You did it!',
]
const GENTLE = [
  'Almost! Have another go 💪',
  'Good try! Count the picture and try again 🌈',
  'Nearly there — you can do it!',
  'Oops-a-daisy! One more try 😊',
  'Keep going — mistakes help our brains grow! 🌱',
  'So close! Peek at the hint if you like 👀',
]

export function praise() {
  return PRAISE[Math.floor(Math.random() * PRAISE.length)]
}

export function gentle() {
  return GENTLE[Math.floor(Math.random() * GENTLE.length)]
}
