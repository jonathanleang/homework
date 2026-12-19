import { get } from 'svelte/store'
import { muted as globalMuted } from '../gameAudio.js'

class ClashAudio {
  constructor() {
    this.ctx = null
    this.soundEnabled = true
    this.musicEnabled = true
    this.musicTimer = null
    this.musicStep = 0
    this.nextNoteTime = 0
    this.lastPlayed = new Map()
  }

  _hasUserGesture() {
    if (typeof navigator !== 'undefined' && navigator.userActivation) {
      return Boolean(navigator.userActivation.hasBeenActive)
    }
    return false
  }

  _ensureCtx() {
    if (typeof window === 'undefined') return null
    if (get(globalMuted)) return null
    if (!this._hasUserGesture()) return null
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
    if (!this.soundEnabled) this.stopMusic()
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = Boolean(enabled)
    if (!this.musicEnabled) this.stopMusic()
  }

  _throttle(key, ms = 60) {
    const now = Date.now()
    if (now - (this.lastPlayed.get(key) || 0) < ms) return false
    this.lastPlayed.set(key, now)
    return true
  }

  _tone(freq, endFreq, duration, type = 'triangle', gainPeak = 0.09, delay = 0) {
    if (!this.soundEnabled || get(globalMuted)) return
    const ctx = this._ensureCtx()
    if (!ctx) return
    try {
      const now = ctx.currentTime + delay
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(Math.max(20, freq), now)
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration)
      }
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + duration + 0.02)
    } catch {}
  }

  _noise(duration = 0.1, gainPeak = 0.1, filterFreq = 1200, type = 'bandpass', delay = 0) {
    if (!this.soundEnabled || get(globalMuted)) return
    const ctx = this._ensureCtx()
    if (!ctx) return
    try {
      const sr = ctx.sampleRate || 44100
      const len = Math.max(1, Math.floor(sr * duration))
      const buf = ctx.createBuffer(1, len, sr)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
      const src = ctx.createBufferSource()
      src.buffer = buf
      const filter = ctx.createBiquadFilter()
      filter.type = type
      filter.frequency.value = filterFreq
      filter.Q.value = 1.0
      const gain = ctx.createGain()
      const now = ctx.currentTime + delay
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(now)
      src.stop(now + duration + 0.02)
    } catch {}
  }

  play(name) {
    if (!this.soundEnabled) return
    switch (name) {
      case 'click':
        this._tone(520, 700, 0.05, 'triangle', 0.07)
        break
      case 'place':
        this._tone(200, 120, 0.07, 'triangle', 0.12)
        this._tone(440, 620, 0.06, 'sine', 0.08, 0.02)
        break
      case 'delete':
        this._noise(0.09, 0.11, 900, 'bandpass')
        this._tone(240, 110, 0.09, 'square', 0.06)
        break
      case 'deploy':
        if (!this._throttle('deploy', 45)) return
        this._tone(330, 660, 0.11, 'triangle', 0.1)
        this._noise(0.06, 0.04, 2200, 'highpass')
        break
      case 'invalid':
        this._tone(220, 150, 0.12, 'sawtooth', 0.07)
        break
      case 'cannon':
        if (!this._throttle('cannon', 70)) return
        this._noise(0.18, 0.16, 420, 'lowpass')
        this._tone(130, 55, 0.16, 'square', 0.08)
        break
      case 'arrow':
        if (!this._throttle('arrow', 60)) return
        this._noise(0.06, 0.05, 2800, 'highpass')
        this._tone(680, 980, 0.05, 'triangle', 0.04)
        break
      case 'zap_tower':
        if (!this._throttle('zap_tower', 90)) return
        this._tone(880, 220, 0.16, 'sawtooth', 0.07)
        this._tone(1320, 660, 0.1, 'square', 0.04)
        break
      case 'rocket':
        if (!this._throttle('rocket', 80)) return
        this._noise(0.14, 0.09, 1600, 'bandpass')
        this._tone(360, 920, 0.12, 'sawtooth', 0.05)
        break
      case 'hit':
        if (!this._throttle('hit', 55)) return
        this._noise(0.07, 0.08, 1100, 'bandpass')
        break
      case 'explode':
      case 'wallbreaker_boom':
        if (!this._throttle('explode', 70)) return
        this._noise(0.34, 0.22, 420, 'lowpass')
        this._tone(150, 42, 0.3, 'sawtooth', 0.12)
        break
      case 'spring':
        this._tone(260, 980, 0.22, 'sine', 0.13)
        this._tone(520, 1240, 0.18, 'triangle', 0.08, 0.05)
        break
      case 'confetti':
        this._noise(0.2, 0.16, 2400, 'highpass')
        [660, 880, 1100].forEach((f, i) => this._tone(f, f * 1.2, 0.08, 'square', 0.06, i * 0.04))
        break
      case 'zap':
        this._noise(0.28, 0.2, 3200, 'highpass')
        this._tone(1200, 90, 0.3, 'sawtooth', 0.13)
        this._tone(1800, 240, 0.2, 'square', 0.07, 0.04)
        break
      case 'heal':
        [523, 659, 784, 1047].forEach((f, i) => this._tone(f, f * 1.04, 0.14, 'sine', 0.07, i * 0.06))
        break
      case 'star':
        [784, 988, 1175, 1568].forEach((f, i) => this._tone(f, f, 0.14, 'square', 0.08, i * 0.07))
        break
      case 'victory':
        [523, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this._tone(f, f, 0.2, 'square', 0.09, i * 0.1))
        break
      case 'defeat':
        [392, 349, 330, 262].forEach((f, i) => this._tone(f, f * 0.96, 0.24, 'triangle', 0.1, i * 0.16))
        break
      case 'ai':
        [440, 660, 880, 1320].forEach((f, i) => this._tone(f, f, 0.13, 'sine', 0.08, i * 0.07))
        break
      default:
        break
    }
  }

  playEvent(ev) {
    switch (ev.type) {
      case 'deploy': this.play('deploy'); break
      case 'defense_fire':
        if (ev.kind === 'cannon') this.play('cannon')
        else if (ev.kind === 'archer_tower') this.play('arrow')
        else if (ev.kind === 'wizard_tower') this.play('zap_tower')
        else if (ev.kind === 'air_rocket') this.play('rocket')
        break
      case 'building_destroyed':
        if (ev.trap) break
        this.play('explode')
        break
      case 'wallbreaker_boom': this.play('wallbreaker_boom'); break
      case 'spring_pad': this.play('spring'); break
      case 'confetti_bomb': this.play('confetti'); break
      case 'zap': this.play('zap'); break
      case 'heal_spell': this.play('heal'); break
      case 'star_earned': this.play('star'); break
      case 'melee_hit': this.play('hit'); break
      default: break
    }
  }

  startMusic() {
    if (!this.musicEnabled || !this.soundEnabled || this.musicTimer) return
    const ctx = this._ensureCtx()
    if (!ctx) return
    this.musicStep = 0
    this.nextNoteTime = ctx.currentTime + 0.08
    this.musicTimer = setInterval(() => this._scheduleMusic(), 90)
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer)
      this.musicTimer = null
    }
  }

  _scheduleMusic() {
    const ctx = this.ctx
    if (!ctx || !this.musicEnabled || !this.soundEnabled || get(globalMuted)) return
    const stepDur = 60 / 126 / 2
    const lead = [
      523, 0, 659, 784, 880, 0, 784, 659,
      587, 0, 698, 880, 1047, 0, 880, 698,
      659, 0, 784, 988, 1175, 988, 880, 784,
      659, 587, 523, 0, 392, 0, 523, 0,
    ]
    const bass = [131, 165, 175, 196, 131, 165, 147, 196]
    while (this.nextNoteTime < ctx.currentTime + 0.22) {
      const s = this.musicStep % 32
      const delay = Math.max(0, this.nextNoteTime - ctx.currentTime)
      const note = lead[s]
      if (note) this._tone(note, note, stepDur * 0.85, 'square', 0.028, delay)
      if (s % 4 === 0) {
        const b = bass[(s / 4) % bass.length]
        this._tone(b, b, stepDur * 1.7, 'triangle', 0.045, delay)
      }
      if (s % 2 === 1) this._noise(0.025, 0.012, 6400, 'highpass', delay)
      this.nextNoteTime += stepDur
      this.musicStep += 1
    }
  }
}

export const clashAudio = new ClashAudio()
