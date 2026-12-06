/**
 * EditCraft 3D — Crisp Web Audio API Sound Effects
 * Safe no-op in headless/Node/locked-audio contexts.
 */
class CraftAudio {
  constructor() {
    this.ctx = null
    this.soundEnabled = true
  }

  _ensureCtx() {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      try {
        this.ctx = new AC()
      } catch {
        return null
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled)
  }

  _tone(freq, endFreq, duration, type = 'triangle', gainPeak = 0.12, delay = 0) {
    if (!this.soundEnabled) return
    const ctx = this._ensureCtx()
    if (!ctx) return
    try {
      const now = ctx.currentTime + delay
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, now)
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration)
      }
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + duration + 0.02)
    } catch {
      // Ignore audio errors
    }
  }

  _noiseBurst(duration = 0.08, gainPeak = 0.14, filterFreq = 950, delay = 0) {
    if (!this.soundEnabled) return
    const ctx = this._ensureCtx()
    if (!ctx) return
    try {
      const sampleRate = ctx.sampleRate || 44100
      const length = Math.max(1, Math.floor(sampleRate * duration))
      const buffer = ctx.createBuffer(1, length, sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length)
      }
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.value = filterFreq
      filter.Q.value = 1.2
      const gain = ctx.createGain()
      const now = ctx.currentTime + delay
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(now)
      src.stop(now + duration + 0.02)
    } catch {
      // Ignore audio errors
    }
  }

  playBreak() {
    if (!this.soundEnabled) return
    this._noiseBurst(0.095, 0.18, 820, 0)
    this._noiseBurst(0.065, 0.12, 1450, 0.025)
    this._tone(195, 78, 0.09, 'square', 0.11, 0)
  }

  playPlace() {
    if (!this.soundEnabled) return
    this._tone(175, 115, 0.075, 'triangle', 0.16, 0)
    this._tone(360, 520, 0.055, 'sine', 0.09, 0.015)
    this._noiseBurst(0.04, 0.07, 620, 0)
  }

  play(name) {
    if (!this.soundEnabled) return
    switch (name) {
      case 'place':
        this.playPlace()
        break
      case 'break':
        this.playBreak()
        break
      case 'rotate':
        this._tone(520, 660, 0.05, 'sine', 0.09)
        break
      case 'button':
        this._tone(460, 580, 0.05, 'triangle', 0.08)
        break
      case 'ring':
        this._tone(659, 659, 0.08, 'triangle', 0.14, 0)
        this._tone(880, 880, 0.09, 'triangle', 0.14, 0.07)
        this._tone(1318, 1318, 0.18, 'triangle', 0.14, 0.14)
        break
      case 'ai':
        this._tone(440, 660, 0.1, 'sine', 0.12, 0)
        this._tone(660, 880, 0.12, 'triangle', 0.12, 0.08)
        this._tone(880, 1320, 0.2, 'sine', 0.13, 0.16)
        break
      case 'stamp':
        this._tone(220, 440, 0.12, 'triangle', 0.15, 0)
        this._tone(440, 660, 0.14, 'triangle', 0.13, 0.09)
        break
      case 'launch':
        this._tone(180, 620, 0.25, 'sawtooth', 0.1, 0)
        this._tone(360, 920, 0.22, 'triangle', 0.11, 0.06)
        break
      case 'jump':
        this._tone(280, 560, 0.12, 'triangle', 0.11)
        break
      default:
        break
    }
  }
}

export const craftAudio = new CraftAudio()
export const playBreak = () => craftAudio.playBreak()
export const playPlace = () => craftAudio.playPlace()
