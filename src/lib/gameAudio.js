// Shared sound effects and confetti for the arcade mini-games.
// Every sound is synthesized with Web Audio, so no audio files are needed.
import { writable, get } from 'svelte/store'

const MUTE_KEY = 'arcade.muted'

function loadMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

// One mute switch shared by every game; each game renders its own 🔊/🔇 button.
export const muted = writable(loadMuted())

muted.subscribe((m) => {
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0')
  } catch {
    /* private mode: mute just won't persist */
  }
})

export function toggleMuted() {
  muted.update((m) => !m)
}

let ctx = null

function audioCtx() {
  if (typeof window === 'undefined') return null
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return null
  if (!ctx) ctx = new AC()
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}

// A single tone with a fast attack and exponential decay.
function tone({ freq = 440, to = null, dur = 0.15, type = 'sine', vol = 0.18, delay = 0 }) {
  if (get(muted)) return
  const c = audioCtx()
  if (!c) return
  const t0 = c.currentTime + delay
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(Math.max(1, freq), t0)
  if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur)
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(gain)
  gain.connect(c.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.05)
}

// Filtered white-noise burst for hits, digs and explosions.
function noise({ dur = 0.2, vol = 0.2, delay = 0, freq = 1200, q = 0.8, type = 'lowpass' }) {
  if (get(muted)) return
  const c = audioCtx()
  if (!c) return
  const t0 = c.currentTime + delay
  const len = Math.max(1, Math.floor(c.sampleRate * dur))
  const buf = c.createBuffer(1, len, c.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buf
  const filter = c.createBiquadFilter()
  filter.type = type
  filter.frequency.value = freq
  filter.Q.value = q
  const gain = c.createGain()
  gain.gain.setValueAtTime(vol, t0)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(c.destination)
  src.start(t0)
  src.stop(t0 + dur + 0.05)
}

function melody(notes, { type = 'triangle', vol = 0.16, step = 0.09, dur = 0.16 } = {}) {
  notes.forEach((n, i) => tone({ freq: n, dur, type, vol, delay: i * step }))
}

export const sfx = {
  click: () => tone({ freq: 620, to: 880, dur: 0.06, type: 'triangle', vol: 0.12 }),
  pop: () => tone({ freq: 260, to: 720, dur: 0.09, type: 'square', vol: 0.1 }),
  tick: () => tone({ freq: 1500, dur: 0.025, type: 'square', vol: 0.06 }),
  flip: () => tone({ freq: 420, to: 760, dur: 0.08, type: 'triangle', vol: 0.1 }),
  coin: () => {
    tone({ freq: 990, dur: 0.06, type: 'square', vol: 0.1 })
    tone({ freq: 1320, dur: 0.14, type: 'square', vol: 0.1, delay: 0.06 })
  },
  sparkle: () => melody([1046, 1318, 1568, 2093], { type: 'sine', vol: 0.1, step: 0.05, dur: 0.12 }),
  match: () => melody([523, 784], { vol: 0.14, step: 0.08, dur: 0.14 }),
  nope: () => tone({ freq: 220, to: 140, dur: 0.18, type: 'sawtooth', vol: 0.08 }),
  hit: () => {
    noise({ dur: 0.12, vol: 0.25, freq: 900 })
    tone({ freq: 180, to: 60, dur: 0.15, type: 'square', vol: 0.12 })
  },
  dig: () => noise({ dur: 0.09, vol: 0.2, freq: 500 }),
  crack: () => noise({ dur: 0.14, vol: 0.22, freq: 1800, type: 'highpass' }),
  explode: () => {
    noise({ dur: 0.5, vol: 0.35, freq: 400 })
    tone({ freq: 120, to: 40, dur: 0.4, type: 'sawtooth', vol: 0.15 })
  },
  hurt: () => tone({ freq: 300, to: 90, dur: 0.3, type: 'sawtooth', vol: 0.16 }),
  boing: () => {
    tone({ freq: 400, to: 800, dur: 0.08, type: 'sine', vol: 0.14 })
    tone({ freq: 800, to: 300, dur: 0.12, type: 'sine', vol: 0.12, delay: 0.08 })
  },
  boost: () => tone({ freq: 300, to: 1200, dur: 0.25, type: 'sawtooth', vol: 0.1 }),
  beep: () => tone({ freq: 990, dur: 0.07, type: 'square', vol: 0.09 }),
  alarm: () => {
    tone({ freq: 880, dur: 0.09, type: 'square', vol: 0.09 })
    tone({ freq: 880, dur: 0.09, type: 'square', vol: 0.09, delay: 0.14 })
  },
  win: () => melody([523, 659, 784, 1046], { vol: 0.16, step: 0.11, dur: 0.22 }),
  fanfare: () => melody([523, 523, 659, 784, 1046, 1318], { vol: 0.16, step: 0.1, dur: 0.2 }),
  lose: () => melody([392, 330, 262, 196], { type: 'triangle', vol: 0.14, step: 0.16, dur: 0.24 })
}

const CONFETTI_COLORS = ['#f43f5e', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ec4899']

// Sprays confetti pieces from a point inside `host` (host needs position:relative).
// Pieces are inline-styled and animated with WAAPI, so no CSS is needed in the caller.
export function confettiBurst(host, { count = 60, x = 0.5, y = 0.35, spread = 1, colors = CONFETTI_COLORS, emojis = null, size = 1 } = {}) {
  if (!host || typeof document === 'undefined' || !document.createElement) return
  const rect = host.getBoundingClientRect()
  const ox = rect.width * x
  const oy = rect.height * y
  for (let i = 0; i < count; i += 1) {
    const p = document.createElement('span')
    const s = (5 + Math.random() * 7) * size
    const useEmoji = emojis && emojis.length && Math.random() < 0.5
    p.style.cssText = `position:absolute;left:${ox}px;top:${oy}px;z-index:60;pointer-events:none;will-change:transform,opacity;line-height:1;margin:0;padding:0;`
    if (useEmoji) {
      p.textContent = emojis[Math.floor(Math.random() * emojis.length)]
      p.style.fontSize = `${Math.round((12 + Math.random() * 14) * size)}px`
    } else {
      p.style.width = `${s}px`
      p.style.height = `${s * (Math.random() < 0.5 ? 0.5 : 1)}px`
      p.style.background = colors[Math.floor(Math.random() * colors.length)]
      p.style.borderRadius = Math.random() < 0.35 ? '50%' : '2px'
    }
    host.appendChild(p)
    const angle = Math.random() * Math.PI * 2
    const dist = (40 + Math.random() * 120) * spread
    const dx = Math.cos(angle) * dist
    const dy = Math.sin(angle) * dist * 0.7 - 50 * spread
    const fall = (130 + Math.random() * 170) * Math.max(0.35, spread)
    const rot = (Math.random() - 0.5) * 720
    const anim = p.animate(
      [
        { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1, offset: 0 },
        {
          transform: `translate(calc(-50% + ${dx * 0.85}px), calc(-50% + ${dy}px)) rotate(${rot * 0.6}deg)`,
          opacity: 1,
          offset: 0.35
        },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + fall}px)) rotate(${rot}deg)`,
          opacity: 0,
          offset: 1
        }
      ],
      { duration: 900 + Math.random() * 700, easing: 'cubic-bezier(.2,.7,.3,1)' }
    )
    anim.onfinish = () => p.remove()
  }
}
