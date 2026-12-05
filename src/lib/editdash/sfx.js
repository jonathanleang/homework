/**
 * Web Audio API synthesizer for EditDash SFX and optional chiptune chord loop.
 * Pure browser-safe (graceful no-op when AudioContext is unavailable).
 */

class DashAudio {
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
    if (this.musicEnabled) {
      this.startMusic()
    } else {
      this.stopMusic()
    }
  }

  _tone(freq, endFreq, duration, type = 'square', gainPeak = 0.14, delay = 0) {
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
      // Ignore audio errors on locked autoplay contexts
    }
  }

  play(name) {
    if (!this.soundEnabled) return
    switch (name) {
      case 'jump':
        this._tone(310, 620, 0.11, 'square', 0.11)
        break
      case 'pad':
        this._tone(280, 880, 0.19, 'triangle', 0.18)
        this._tone(420, 1080, 0.15, 'square', 0.08, 0.03)
        break
      case 'orb':
        this._tone(520, 1040, 0.14, 'sine', 0.16)
        this._tone(780, 1320, 0.12, 'triangle', 0.1, 0.02)
        break
      case 'star':
        this._tone(659, 659, 0.08, 'triangle', 0.14, 0)
        this._tone(880, 880, 0.09, 'triangle', 0.14, 0.07)
        this._tone(1318, 1318, 0.18, 'triangle', 0.14, 0.14)
        break
      case 'button':
        this._tone(480, 640, 0.06, 'triangle', 0.1)
        break
      case 'paint':
        this._tone(520, 560, 0.035, 'sine', 0.06)
        break
      case 'crash':
        this._noiseBurst(0.24, 0.18)
        this._tone(210, 55, 0.26, 'sawtooth', 0.16)
        break
      case 'win':
        this._tone(523.25, 523.25, 0.11, 'square', 0.11, 0)
        this._tone(659.25, 659.25, 0.11, 'square', 0.11, 0.11)
        this._tone(783.99, 783.99, 0.11, 'square', 0.11, 0.22)
        this._tone(1046.5, 1046.5, 0.32, 'triangle', 0.16, 0.33)
        break
      case 'portal_ship':
        this._tone(330, 880, 0.18, 'sawtooth', 0.11, 0)
        this._tone(550, 1240, 0.16, 'triangle', 0.13, 0.04)
        break
      case 'portal_cube':
        this._tone(760, 440, 0.14, 'square', 0.11, 0)
        this._tone(520, 660, 0.12, 'triangle', 0.12, 0.05)
        break
      case 'portal_grav':
        this._tone(260, 960, 0.22, 'sine', 0.15, 0)
        this._tone(960, 480, 0.18, 'triangle', 0.11, 0.07)
        break
      case 'checkpoint':
        this._tone(587.33, 587.33, 0.07, 'triangle', 0.12, 0)
        this._tone(880, 880, 0.12, 'triangle', 0.13, 0.06)
        break
      case 'magic':
        this._tone(523.25, 783.99, 0.09, 'sine', 0.12, 0)
        this._tone(659.25, 1046.5, 0.1, 'triangle', 0.12, 0.06)
        this._tone(783.99, 1318.5, 0.16, 'sine', 0.13, 0.12)
        break
      default:
        break
    }
  }

  _noiseBurst(duration, gainPeak) {
    const ctx = this._ensureCtx()
    if (!ctx) return
    try {
      const sampleRate = ctx.sampleRate
      const length = Math.floor(sampleRate * duration)
      const buffer = ctx.createBuffer(1, length, sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length)
      }
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(gainPeak, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration)
      src.connect(gain)
      gain.connect(ctx.destination)
      src.start()
    } catch {
      // Ignore
    }
  }

  startMusic() {
    if (!this.musicEnabled || this.musicTimer || typeof window === 'undefined') return
    // Upbeat kid-friendly 16-step C-major / G-major / A-minor / F-major chiptune pulse
    const bass = [130.8, 130.8, 196.0, 196.0, 146.8, 146.8, 174.6, 174.6]
    const lead = [
      523.25, 659.25, 783.99, 659.25,
      587.33, 783.99, 987.77, 783.99,
      659.25, 880.0, 1046.5, 880.0,
      587.33, 698.46, 880.0, 783.99,
    ]
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled) return
      const ctx = this._ensureCtx()
      if (!ctx || ctx.state !== 'running') return
      const step = this.musicStep++
      const note = lead[step % lead.length]
      const bNote = bass[Math.floor((step % 16) / 2)]
      this._musicNote(ctx, note, 0.14, 'triangle', 0.045)
      if (step % 2 === 0) {
        this._musicNote(ctx, bNote, 0.22, 'sine', 0.055)
      }
    }, 200)
  }

  _musicNote(ctx, freq, dur, type, peak) {
    try {
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, now)
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(peak, now + 0.015)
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

export const dashAudio = new DashAudio()
