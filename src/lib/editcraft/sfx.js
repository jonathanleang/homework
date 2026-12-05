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

  play(name) {
    if (!this.soundEnabled) return
    switch (name) {
      case 'place':
        this._tone(340, 520, 0.07, 'triangle', 0.14)
        this._tone(680, 760, 0.05, 'sine', 0.07, 0.02)
        break
      case 'break':
        this._tone(240, 110, 0.09, 'square', 0.1)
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
