/**
 * Web Audio API synthesizer for EditClimb SFX and optional bouncy sky chiptune loop.
 */
class ClimbAudio {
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
      // Ignore
    }
  }

  _noiseBurst(duration, gainPeak) {
    const ctx = this._ensureCtx()
    if (!ctx) return
    try {
      const sr = ctx.sampleRate
      const len = Math.floor(sr * duration)
      const buf = ctx.createBuffer(1, len, sr)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len)
      }
      const src = ctx.createBufferSource()
      src.buffer = buf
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

  play(name) {
    if (!this.soundEnabled) return
    switch (name) {
      case 'bounce':
        this._tone(290, 580, 0.1, 'triangle', 0.14)
        break
      case 'spring':
        this._tone(260, 960, 0.22, 'triangle', 0.18)
        this._tone(440, 1240, 0.16, 'square', 0.08, 0.03)
        break
      case 'crumble':
        this._tone(340, 140, 0.13, 'sawtooth', 0.11)
        this._noiseBurst(0.11, 0.1)
        break
      case 'jetpack':
        this._noiseBurst(0.28, 0.14)
        this._tone(380, 1120, 0.28, 'sawtooth', 0.11)
        break
      case 'star':
        this._tone(659.25, 659.25, 0.08, 'triangle', 0.14, 0)
        this._tone(880, 880, 0.09, 'triangle', 0.14, 0.06)
        this._tone(1318.5, 1318.5, 0.18, 'triangle', 0.15, 0.12)
        break
      case 'crash':
        this._noiseBurst(0.24, 0.18)
        this._tone(220, 55, 0.26, 'sawtooth', 0.16)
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
        this._tone(530, 590, 0.03, 'sine', 0.055)
        break
      default:
        break
    }
  }

  startMusic() {
    if (!this.musicEnabled || this.musicTimer || typeof window === 'undefined') return
    const bass = [174.61, 174.61, 196.0, 196.0, 220.0, 220.0, 130.81, 130.81]
    const lead = [
      523.25, 659.25, 783.99, 1046.5,
      587.33, 783.99, 987.77, 783.99,
      659.25, 880.0, 1046.5, 1318.5,
      783.99, 659.25, 587.33, 523.25,
    ]
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled) return
      const ctx = this._ensureCtx()
      if (!ctx || ctx.state !== 'running') return
      const step = this.musicStep++
      const note = lead[step % lead.length]
      const bNote = bass[Math.floor((step % 16) / 2)]
      this._musicNote(ctx, note, 0.14, 'triangle', 0.042)
      if (step % 2 === 0) {
        this._musicNote(ctx, bNote, 0.2, 'sine', 0.05)
      }
    }, 190)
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

export const climbAudio = new ClimbAudio()
