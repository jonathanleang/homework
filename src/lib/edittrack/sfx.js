/**
 * Web Audio API synthesizer for EditTrack SFX and optional upbeat racing chiptune loop.
 */
class TrackAudio {
  constructor() {
    this.ctx = null
    this.soundEnabled = true
    this.musicEnabled = false
    this.musicTimer = null
    this.musicStep = 0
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

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled)
    if (this.musicEnabled) this.startMusic()
    else this.stopMusic()
  }

  _tone(freq, endFreq, duration, type = 'square', gainPeak = 0.12, delay = 0) {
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
      // Ignore locked autoplay errors
    }
  }

  play(name) {
    if (!this.soundEnabled) return
    switch (name) {
      case 'boost':
        this._tone(360, 980, 0.2, 'sawtooth', 0.12)
        this._tone(540, 1240, 0.18, 'triangle', 0.1, 0.03)
        break
      case 'wall':
        this._tone(190, 75, 0.12, 'sawtooth', 0.14)
        break
      case 'checkpoint':
        this._tone(587.33, 587.33, 0.08, 'triangle', 0.13, 0)
        this._tone(880, 880, 0.12, 'triangle', 0.13, 0.06)
        break
      case 'lap':
        this._tone(523.25, 523.25, 0.09, 'square', 0.11, 0)
        this._tone(659.25, 659.25, 0.09, 'square', 0.11, 0.08)
        this._tone(783.99, 783.99, 0.16, 'triangle', 0.14, 0.16)
        break
      case 'countdown':
        this._tone(440, 440, 0.1, 'square', 0.1)
        break
      case 'go':
        this._tone(880, 1046.5, 0.24, 'square', 0.14)
        break
      case 'win':
        this._tone(523.25, 523.25, 0.1, 'square', 0.11, 0)
        this._tone(659.25, 659.25, 0.1, 'square', 0.11, 0.1)
        this._tone(783.99, 783.99, 0.1, 'square', 0.11, 0.2)
        this._tone(1046.5, 1046.5, 0.34, 'triangle', 0.16, 0.3)
        break
      case 'button':
        this._tone(480, 640, 0.055, 'triangle', 0.09)
        break
      case 'paint':
        this._tone(520, 570, 0.03, 'sine', 0.055)
        break
      default:
        break
    }
  }

  startMusic() {
    if (!this.musicEnabled || this.musicTimer || typeof window === 'undefined') return
    const bass = [146.83, 146.83, 164.81, 164.81, 196.0, 196.0, 174.61, 174.61]
    const lead = [
      587.33, 739.99, 880.0, 739.99,
      659.25, 783.99, 987.77, 783.99,
      783.99, 987.77, 1174.66, 987.77,
      698.46, 880.0, 1046.5, 880.0,
    ]
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled) return
      const ctx = this._ensureCtx()
      if (!ctx || ctx.state !== 'running') return
      const step = this.musicStep++
      const note = lead[step % lead.length]
      const bNote = bass[Math.floor((step % 16) / 2)]
      this._musicNote(ctx, note, 0.12, 'square', 0.032)
      if (step % 2 === 0) {
        this._musicNote(ctx, bNote, 0.18, 'triangle', 0.05)
      }
    }, 175)
  }

  _musicNote(ctx, freq, dur, type, peak) {
    try {
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, now)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(peak, now + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + dur + 0.02)
    } catch {
      // Ignore
    }
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer)
      this.musicTimer = null
    }
  }

  dispose() {
    this.stopMusic()
    if (this.ctx) {
      this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}

export const trackAudio = new TrackAudio()
