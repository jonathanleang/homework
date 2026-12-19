<script>
  import { onMount, onDestroy } from 'svelte'
  import { muted, toggleMuted, sfx, confettiBurst } from './gameAudio.js'

  const base = import.meta.env.BASE_URL
  const MIN_SEG = 1
  const maxLabels = 20

  const REWARDS = [
    'Extra story 📖',
    'Ice cream 🍦',
    'Movie night 🎬',
    '10 stars ⭐',
    'Pick dinner 🍕',
    'No chores 🎉',
    'Sticker ✨',
    'Park trip 🛝',
    'Game time 🎮',
    'Surprise 🎁'
  ]

  let preset = '1-10' // '1-10' | '1-20' | 'rewards' | 'custom'
  let segments = 8
  let rotate = 0
  let spinning = false
  let result = null
  let sayWinner = true
  let artOk = true
  let kickCount = 0
  let wheelWrapEl

  let omega = 0
  let rafId = null
  let lastT = 0
  let lastWedge = -1
  let lastTickT = 0

  $: seg =
    preset === '1-10'
      ? 10
      : preset === '1-20'
        ? 20
        : preset === 'rewards'
          ? REWARDS.length
          : Math.max(MIN_SEG, Math.floor(segments || MIN_SEG))
  $: labels = preset === 'rewards' ? REWARDS : Array.from({ length: seg }, (_, i) => String(i + 1))
  $: step = 360 / seg
  $: wheelBg = buildWheelBg(seg, step)
  $: labelIndices = (() => {
    if (seg <= maxLabels) return Array.from({ length: seg }, (_, i) => i)
    const s = Math.max(1, Math.ceil((seg - 1) / (maxLabels - 1)))
    const set = new Set()
    for (let i = 0; i < seg; i += s) set.add(i)
    set.add(seg - 1)
    return Array.from(set).sort((a, b) => a - b)
  })()

  function buildWheelBg(n, degPer) {
    if (n > 72) {
      return `repeating-conic-gradient(from 90deg, #fde68a 0deg ${degPer}deg, #fca5a5 ${degPer}deg ${degPer * 2}deg)`
    }
    const stops = []
    for (let i = 0; i < n; i += 1) {
      const hue = Math.round((i * 360) / n)
      const light = i % 2 ? 64 : 76
      stops.push(`hsl(${hue}, 85%, ${light}%) ${i * degPer}deg ${(i + 1) * degPer}deg`)
    }
    return `conic-gradient(from 90deg, ${stops.join(', ')})`
  }

  function numberToWords(n) {
    const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
    const teens = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
    const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
    if (!Number.isFinite(n)) return ''
    n = Math.floor(n)
    if (n === 0) return 'zero'
    if (n < 0) return `minus ${numberToWords(-n)}`
    if (n > 10000) return String(n)
    if (n === 10000) return 'ten thousand'
    const parts = []
    const thousands = Math.floor(n / 1000)
    const hundreds = Math.floor((n % 1000) / 100)
    const rem = n % 100
    if (thousands) parts.push(`${ones[thousands]} thousand`)
    if (hundreds) parts.push(`${ones[hundreds]} hundred`)
    if (rem) {
      if (rem < 10) {
        parts.push(ones[rem])
      } else if (rem < 20) {
        parts.push(teens[rem - 10])
      } else {
        const t = Math.floor(rem / 10)
        const o = rem % 10
        parts.push(o ? `${tens[t]}-${ones[o]}` : tens[t])
      }
    }
    return parts.join(' ')
  }

  function speak(text) {
    if (!sayWinner || $muted) return
    if (!text) return
    if (typeof window === 'undefined') return
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.rate = 1
    window.speechSynthesis.speak(u)
  }

  // The pointer sits at the top (270° in label space, where 0° = right, clockwise).
  function wedgeAt(rot) {
    const rel = (((270 - rot) % 360) + 360) % 360
    return Math.min(seg - 1, Math.floor(rel / step))
  }

  function spin() {
    if (spinning) return
    sfx.click()
    result = null
    // Exponential decay: ω(t) = ω0·e^(−kt), so total rotation = ω0/k.
    const k = 1.05
    const totalSpin = (5 + Math.random() * 4) * 360
    omega = totalSpin * k
    spinning = true
    lastWedge = wedgeAt(rotate)
    lastT = performance.now()
    if (rafId) cancelAnimationFrame(rafId)
    rafId = requestAnimationFrame(tickFrame)
  }

  function tickFrame(t) {
    const dt = Math.min(0.05, (t - lastT) / 1000) || 0.016
    lastT = t
    omega *= Math.exp(-1.05 * dt)
    rotate += omega * dt

    const w = wedgeAt(rotate)
    if (w !== lastWedge) {
      lastWedge = w
      // At full speed wedges fly by — cap tick sounds/DOM kicks at ~25/s.
      if (t - lastTickT > 40) {
        lastTickT = t
        sfx.tick()
        kickCount += 1
      }
    }

    if (omega < 14) {
      finishSpin()
      return
    }
    rafId = requestAnimationFrame(tickFrame)
  }

  function finishSpin() {
    spinning = false
    rotate = ((rotate % 360) + 360) % 360
    const idx = wedgeAt(rotate)
    const label = labels[idx]
    result = label
    sfx.win()
    confettiBurst(wheelWrapEl, { count: 70, y: 0.4, emojis: ['🎉', '⭐', '🏆'] })
    const asNumber = parseInt(label, 10)
    speak(Number.isFinite(asNumber) && String(asNumber) === label ? numberToWords(asNumber) : label)
  }

  function pickPreset(p) {
    if (spinning) return
    preset = p
    result = null
    sfx.click()
  }

  function onSegmentsInput(e) {
    const v = parseInt(e.currentTarget.value || '')
    if (Number.isNaN(v)) {
      segments = MIN_SEG
      e.currentTarget.value = String(MIN_SEG)
    } else {
      segments = Math.max(MIN_SEG, v)
      if (segments !== v) e.currentTarget.value = String(segments)
    }
    result = null
  }

  function handleKeydown(e) {
    if ((e.key === 'Enter' || e.key === ' ') && !spinning) {
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'SELECT') return
      e.preventDefault()
      spin()
    }
  }

  onMount(() => {
    rotate = 0
    window.addEventListener('keydown', handleKeydown)
  })

  onDestroy(() => {
    window.removeEventListener('keydown', handleKeydown)
    if (rafId) cancelAnimationFrame(rafId)
  })
</script>

<div class="wrap" bind:this={wheelWrapEl}>
  <div class="art-strip">
    <div class="art-fallback">🎡 🎉 🏆</div>
    {#if artOk}
      <img src="{base}art/art-arcade.png" alt="" on:error={() => (artOk = false)} />
    {/if}
  </div>

  <div class="controls">
    <div class="pill-row" role="group" aria-label="wheel presets">
      <button class="pill" class:on={preset === '1-10'} on:click={() => pickPreset('1-10')} disabled={spinning}>1–10</button>
      <button class="pill" class:on={preset === '1-20'} on:click={() => pickPreset('1-20')} disabled={spinning}>1–20</button>
      <button class="pill" class:on={preset === 'rewards'} on:click={() => pickPreset('rewards')} disabled={spinning}>🎁 Rewards</button>
      <button class="pill" class:on={preset === 'custom'} on:click={() => pickPreset('custom')} disabled={spinning}>Custom</button>
    </div>
    <div class="row2">
      {#if preset === 'custom'}
        <label class="seg-label">
          Segments
          <input
            type="number"
            bind:value={segments}
            min={MIN_SEG}
            step="1"
            inputmode="numeric"
            pattern="\d*"
            disabled={spinning}
            on:input={onSegmentsInput}
          />
        </label>
      {/if}
      <label class="check">
        <input type="checkbox" bind:checked={sayWinner} />
        <span class="check-label">Say winner</span>
      </label>
      <button class="mute" on:click={toggleMuted} aria-label="toggle sound">{$muted ? '🔇' : '🔊'}</button>
    </div>
  </div>

  <div class="stage">
    {#key kickCount}
      <div class="pointer"></div>
    {/key}
    <!-- svelte-ignore a11y-click-events-have-key-events -->
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div
      class="wheel"
      class:idle={!spinning}
      style="background: {wheelBg}; transform: rotate({rotate}deg);"
      on:click={spin}
    >
      {#each labelIndices as i (seg + '-' + i)}
        <span
          class="label"
          class:tiny={seg > 12}
          style="--angle: {i * step + step / 2}deg"
        >{preset === 'rewards' ? labels[i].split(' ').pop() : labels[i]}</span>
      {/each}
      <span class="hub">🎯</span>
    </div>
  </div>

  <button class="spin-btn" on:click={spin} disabled={spinning}>
    {spinning ? 'Spinning…' : 'SPIN!'}
  </button>

  <div class="readout" aria-live="polite">
    {#if result}
      <div class="res">🎉 {result} 🎉</div>
    {/if}
  </div>
</div>

<style>
  .wrap {
    position: relative;
    display: grid;
    gap: 0.9rem;
    justify-items: center;
    width: 100%;
    --wheel-size: min(82vw, 420px);
  }
  .art-strip {
    position: relative;
    width: min(100%, 560px);
    height: clamp(56px, 11vh, 100px);
    border-radius: 14px;
    overflow: hidden;
    background: linear-gradient(90deg, #f43f5e, #f59e0b 55%, #22c55e);
    display: grid;
    place-items: center;
    box-shadow: 0 6px 14px rgba(0, 0, 0, 0.2);
  }
  .art-fallback {
    font-size: clamp(1.5rem, 5vw, 2.2rem);
    letter-spacing: 0.25em;
  }
  .art-strip img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .controls {
    display: grid;
    gap: 0.5rem;
    justify-items: center;
  }
  .pill-row {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
    justify-content: center;
  }
  .pill {
    padding: 0.45rem 0.9rem;
    border-radius: 999px;
    border: 1.5px solid #e5e7eb;
    background: #f9fafb;
    color: #374151;
    font-weight: 600;
    font-size: 0.95rem;
    cursor: pointer;
    touch-action: manipulation;
  }
  .pill.on {
    border-color: #f59e0b;
    background: #fef3c7;
    color: #92400e;
  }
  .pill:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .row2 {
    display: flex;
    gap: 0.75rem;
    align-items: center;
    flex-wrap: wrap;
    justify-content: center;
  }
  .seg-label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: #374151;
    font-weight: 600;
    font-size: 0.9rem;
  }
  input[type="number"] {
    width: 5.5rem;
    padding: 0.4rem 0.5rem;
    border: 1px solid #d1d5db;
    border-radius: 0.5rem;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    user-select: none;
    color: var(--text-h);
  }
  .check-label {
    line-height: 1;
  }
  .mute {
    background: #f3f4f6;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    font-size: 0.95rem;
    padding: 3px 7px;
    cursor: pointer;
  }
  .stage {
    position: relative;
    width: var(--wheel-size);
    aspect-ratio: 1/1;
    display: grid;
    place-items: center;
  }
  .wheel {
    position: absolute;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    border: 6px solid #111827;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.2) inset, 0 10px 20px rgba(0, 0, 0, 0.12);
    display: grid;
    place-items: center;
    cursor: pointer;
    will-change: transform;
  }
  .wheel.idle:hover {
    filter: brightness(1.04);
  }
  .label {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: rotate(var(--angle))
      translateX(calc(var(--wheel-size) * 0.38))
      rotate(calc(-1 * var(--angle)))
      translateX(-50%);
    font-weight: 800;
    font-size: 1.05rem;
    color: #111827;
    text-shadow: 0 1px 0 rgba(255, 255, 255, 0.55);
    user-select: none;
    white-space: nowrap;
    text-align: center;
    pointer-events: none;
  }
  .label.tiny {
    font-size: 0.8rem;
  }
  .hub {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: 18%;
    aspect-ratio: 1/1;
    background: radial-gradient(circle at 35% 30%, #ffffff, #d1d5db);
    border: 4px solid #111827;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: clamp(1.2rem, 5vw, 2rem);
    pointer-events: none;
  }
  .pointer {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    top: -10px;
    width: 0;
    height: 0;
    border-left: 15px solid transparent;
    border-right: 15px solid transparent;
    border-top: 24px solid #ef4444;
    z-index: 2;
    filter: drop-shadow(0 2px 1px rgba(0, 0, 0, 0.25));
    transform-origin: top center;
    animation: kick 0.14s ease-out;
  }
  @keyframes kick {
    0% { transform: translateX(-50%) rotate(0deg); }
    40% { transform: translateX(-50%) rotate(-14deg); }
    100% { transform: translateX(-50%) rotate(0deg); }
  }
  .spin-btn {
    padding: 0.8rem 2.4rem;
    font-size: 1.35rem;
    font-weight: 900;
    letter-spacing: 0.04em;
    border-radius: 999px;
    border: none;
    background: linear-gradient(180deg, #f59e0b, #ea580c);
    color: #fff7ed;
    cursor: pointer;
    box-shadow: 0 6px 0 #9a3412;
    touch-action: manipulation;
  }
  .spin-btn:active:not(:disabled) {
    transform: translateY(4px);
    box-shadow: 0 2px 0 #9a3412;
  }
  .spin-btn:disabled {
    opacity: 0.75;
    cursor: default;
  }
  .readout {
    min-height: 2.2rem;
    font-size: 1.25rem;
  }
  .res {
    padding: 0.5rem 1.1rem;
    border-radius: 0.8rem;
    background: #fef3c7;
    border: 2px solid #fbbf24;
    color: #111827;
    font-weight: 800;
    animation: resPop 0.35s cubic-bezier(0.2, 1.6, 0.4, 1);
  }
  @keyframes resPop {
    from { transform: scale(0.6); }
    to { transform: scale(1); }
  }

  :global(.game-stage.is-fullscreen) .wrap,
  :global(.game-stage.fill-parent) .wrap {
    width: 100%;
    height: 100%;
    min-height: 100%;
    align-content: center;
    gap: 0.65rem;
    padding: 0.5rem 1rem;
    box-sizing: border-box;
    --wheel-size: clamp(240px, min(72vw, calc(100dvh - 280px)), 540px);
  }
  :global(.game-stage.is-fullscreen) .art-strip {
    height: 44px;
    max-width: 460px;
  }
</style>
