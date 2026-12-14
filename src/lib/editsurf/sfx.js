/**
 * EditSurf 3D — Crisp Web Audio SFX + Upbeat Chiptune Runner Music.
 * Safe no-op in headless/Node/suspended-audio contexts.
 */
import { get } from 'svelte/store'
import { muted as globalMuted } from '../gameAudio.js'

class SurfAudio {
  constructor() {
    this.ctx = null
    this.soundEnabled = true
    this.musicEnabled = true
    this.musicTimer = null
    this.musicStep = 0
    this.nextNoteTime = 0
  }

  _hasUserGesture() {
    if (typeof navigator !== 'undefined' && navigator.userActivation) {
      return navigator.userActivation.hasBeenActive
    }
    return false
  }

  _ensureCtx() {
    if (typeof window === 'undefined') return null
    if (get(globalMuted)) return null
    // Creating or resuming Web Audio before a user gesture triggers browser autoplay warnings.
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

  _tone(freq, endFreq, duration, type = 'triangle', gainPeak = 0.1, delay = 0) {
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
    } catch {
      // Ignore audio errors
    }
  }

  _noise(duration = 0.1, gainPeak = 0.12, filterFreq = 1200, type = 'bandpass', delay = 0) {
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
      filter.Q.value = 1.1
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
    } catch {
      // Ignore audio errors
    }
  }

  play(name) {
    if (!this.soundEnabled) return
    switch (name) {
      case 'coin':
        this._tone(988, 988, 0.055, 'square', 0.075, 0)
        this._tone(1319, 1319, 0.12, 'square', 0.075, 0.05)
        break
      case 'jump':
        this._tone(290, 620, 0.13, 'triangle', 0.11, 0)
        break
      case 'roll':
        this._noise(0.14, 0.09, 650, 'lowpass', 0)
        this._tone(240, 120, 0.12, 'sine', 0.07, 0)
        break
      case 'fastdrop':
        this._tone(600, 140, 0.16, 'sawtooth', 0.07, 0)
        break
      case 'lane':
        this._noise(0.08, 0.06, 1800, 'highpass', 0)
        this._tone(440, 660, 0.07, 'sine', 0.06, 0)
        break
      case 'horn':
        this._tone(311, 311, 0.22, 'square', 0.08, 0)
        this._tone(370, 370, 0.22, 'square', 0.08, 0)
        this._tone(311, 311, 0.28, 'square', 0.08, 0.26)
        this._tone(370, 370, 0.28, 'square', 0.08, 0.26)
        break
      case 'stumble':
        this._noise(0.16, 0.16, 700, 'lowpass', 0)
        this._tone(320, 95, 0.26, 'sawtooth', 0.12, 0)
        this._tone(520, 260, 0.18, 'square', 0.07, 0.06)
        break
      case 'crash':
        this._noise(0.4, 0.24, 420, 'lowpass', 0)
        this._tone(180, 42, 0.42, 'sawtooth', 0.15, 0)
        break
      case 'caught':
        this._tone(392, 392, 0.14, 'square', 0.1, 0)
        this._tone(330, 330, 0.14, 'square', 0.1, 0.15)
        this._tone(262, 196, 0.32, 'square', 0.11, 0.3)
        break
      case 'board':
        this._tone(220, 660, 0.1, 'square', 0.09, 0)
        this._tone(660, 990, 0.14, 'triangle', 0.09, 0.08)
        this._noise(0.18, 0.05, 2400, 'highpass', 0.02)
        break
      case 'board_pop':
        this._tone(520, 180, 0.12, 'square', 0.1, 0)
        this._noise(0.1, 0.1, 1100, 'bandpass', 0)
        break
      case 'explode':
        this._noise(0.42, 0.26, 380, 'lowpass', 0)
        this._tone(140, 38, 0.38, 'sawtooth', 0.13, 0)
        break
      case 'powerup':
        [523, 659, 784, 1047, 1319].forEach((f, i) => this._tone(f, f, 0.11, 'triangle', 0.1, i * 0.055))
        break
      case 'finish':
        [523, 523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this._tone(f, f, 0.18, 'square', 0.09, i * 0.1))
        break
      case 'place':
        this._tone(190, 120, 0.06, 'triangle', 0.12, 0)
        this._tone(420, 560, 0.05, 'sine', 0.07, 0.015)
        break
      case 'break':
        this._noise(0.08, 0.13, 900, 'bandpass', 0)
        this._tone(180, 80, 0.08, 'square', 0.08, 0)
        break
      case 'ai':
        [440, 660, 880, 1320].forEach((f, i) => this._tone(f, f, 0.13, 'sine', 0.09, i * 0.07))
        break
      case 'click':
      case 'button':
        this._tone(520, 680, 0.05, 'triangle', 0.07, 0)
        break
      default:
        break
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
    const stepDur = 60 / 138 / 2 // 138 BPM eighth notes
    // Cheerful C-major / A-minor chiptune loop (32 eighth-note steps)
    const lead = [
      659, 0, 784, 0, 1047, 784, 880, 0,
      659, 0, 587, 659, 523, 0, 587, 659,
      698, 0, 880, 0, 1047, 880, 988, 0,
      784, 659, 587, 0, 523, 0, 392, 0,
    ]
    const bass = [131, 131, 165, 131, 175, 175, 196, 196]
    while (this.nextNoteTime < ctx.currentTime + 0.22) {
      const s = this.musicStep % 32
      const delay = Math.max(0, this.nextNoteTime - ctx.currentTime)
      const note = lead[s]
      if (note) this._tone(note, note, stepDur * 0.86, 'square', 0.032, delay)
      if (s % 4 === 0) {
        const bNote = bass[(s / 4) % bass.length]
        this._tone(bNote, bNote, stepDur * 1.7, 'triangle', 0.05, delay)
      }
      if (s % 2 === 1) {
        this._noise(0.03, 0.016, 6200, 'highpass', delay)
      }
      this.nextNoteTime += stepDur
      this.musicStep += 1
    }
  }
}

export const surfAudio = new SurfAudio()
