<script>
  import { onMount, onDestroy } from 'svelte'

  const base = import.meta.env.BASE_URL
  const BEST_KEY = 'findstar.best.v1'
  const MUTE_KEY = 'findstar.muted.v1'
  const TIMED_SECONDS = 30
  const COLORS = ['#f472b6', '#facc15', '#34d399', '#60a5fa', '#a78bfa', '#fb923c', '#f87171']

  let grid = 4
  let cells = []
  let target = 0
  let score = 0
  let combo = 0
  let bestCombo = 0
  let mode = 'zen' // zen | timed
  let timedState = 'idle' // idle | playing | done
  let timeLeft = TIMED_SECONDS
  let bests = {}
  let muted = false
  let bursts = []
  let burstId = 0
  let timer = null
  let boardEl = null
  let audioCtx = null

  $: total = grid * grid
  $: playing = mode === 'zen' || timedState === 'playing'
  $: bestKey = `${mode}-${grid}`
  $: best = bests[bestKey] || 0

  function randTarget() {
    return Math.floor(Math.random() * total)
  }

  function setup() {
    cells = Array.from({ length: total }, (_, i) => i)
    target = randTarget()
  }

  function resetRound() {
    score = 0
    combo = 0
    bestCombo = 0
    timedState = 'idle'
    stopTimer()
    setup()
  }

  function setGrid(g) {
    if (g === grid) return
    grid = g
    resetRound()
  }

  function setMode(m) {
    if (m === mode) return
    mode = m
    resetRound()
  }

  function startTimed() {
    score = 0
    combo = 0
    bestCombo = 0
    timeLeft = TIMED_SECONDS
    timedState = 'playing'
    setup()
    stopTimer()
    timer = setInterval(() => {
      timeLeft -= 1
      if (timeLeft <= 0) finishTimed()
    }, 1000)
  }

  function finishTimed() {
    stopTimer()
    timeLeft = 0
    timedState = 'done'
    if (score > 0 && score >= best) {
      saveBest(score)
      celebrate()
    }
    playWin()
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  function saveBest(value) {
    bests = { ...bests, [bestKey]: value }
    try { localStorage.setItem(BEST_KEY, JSON.stringify(bests)) } catch {}
  }

  function resetZen() {
    score = 0
    combo = 0
    bestCombo = 0
  }

  function pick(i, ev) {
    if (!playing) return
    if (i === target) {
      score += 1
      combo += 1
      bestCombo = Math.max(bestCombo, combo)
      if (mode === 'zen' && score > best) saveBest(score)
      playHit(combo)
      confettiAt(ev)
      target = randTarget()
    } else {
      combo = 0
      playMiss()
    }
  }

  /* ---------- Confetti ---------- */
  function makeBurst(x, y, count) {
    const id = ++burstId
    const pieces = Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6
      const dist = 42 + Math.random() * 58
      return {
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 14,
        rot: Math.round(Math.random() * 540 - 270),
        color: COLORS[i % COLORS.length],
        size: 6 + Math.random() * 6,
        round: Math.random() > 0.5,
      }
    })
    bursts = [...bursts, { id, x, y, pieces }]
    setTimeout(() => {
      bursts = bursts.filter((b) => b.id !== id)
    }, 800)
  }

  function confettiAt(ev) {
    if (!boardEl || !ev || !ev.currentTarget) return
    const board = boardEl.getBoundingClientRect()
    const rect = ev.currentTarget.getBoundingClientRect()
    makeBurst(rect.left - board.left + rect.width / 2, rect.top - board.top + rect.height / 2, 14)
  }

  function celebrate() {
    if (!boardEl) return
    const board = boardEl.getBoundingClientRect()
    for (let k = 0; k < 6; k++) {
      setTimeout(() => {
        makeBurst(Math.random() * board.width, Math.random() * board.height, 18)
      }, k * 120)
    }
  }

  /* ---------- Web Audio chimes ---------- */
  function ensureAudio() {
    if (muted) return null
    if (!audioCtx) {
      try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)()
      } catch {
        return null
      }
    }
    if (audioCtx.state === 'suspended') audioCtx.resume()
    return audioCtx
  }

  function tone(freq, delay, dur, type, vol) {
    const ctx = ensureAudio()
    if (!ctx) return
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  function playHit(streak) {
    const lift = Math.pow(2, Math.min(streak - 1, 8) / 24)
    tone(523.25 * lift, 0, 0.12, 'triangle', 0.16)
    tone(659.25 * lift, 0.07, 0.12, 'triangle', 0.16)
    tone(783.99 * lift, 0.14, 0.18, 'triangle', 0.18)
  }

  function playMiss() {
    tone(220, 0, 0.14, 'sawtooth', 0.07)
    tone(164.81, 0.1, 0.2, 'sawtooth', 0.07)
  }

  function playWin() {
    tone(523.25, 0, 0.14, 'triangle', 0.18)
    tone(659.25, 0.12, 0.14, 'triangle', 0.18)
    tone(783.99, 0.24, 0.14, 'triangle', 0.18)
    tone(1046.5, 0.36, 0.3, 'triangle', 0.2)
  }

  function toggleMute() {
    muted = !muted
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0') } catch {}
  }

  onMount(() => {
    try {
      const raw = localStorage.getItem(BEST_KEY)
      if (raw) bests = JSON.parse(raw) || {}
    } catch {}
    try {
      muted = localStorage.getItem(MUTE_KEY) === '1'
    } catch {}
    setup()
  })

  onDestroy(() => {
    stopTimer()
    if (audioCtx) {
      try { audioCtx.close() } catch {}
      audioCtx = null
    }
  })
</script>

<section class="findstar">
  <div class="fs-hero">
    <img class="fs-art" src={`${base}art/art-arcade.png`} alt="" />
    <div class="fs-hero-text">
      <h1>Find the Star</h1>
      <p>Tap the star hiding in the grid!</p>
    </div>
    <button class="fs-mute" on:click={toggleMute} aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}>
      {muted ? '🔇' : '🔊'}
    </button>
  </div>

  <div class="fs-controls">
    <div class="fs-group" role="group" aria-label="Grid size">
      <span class="fs-label">Grid</span>
      {#each [3, 4, 5] as g}
        <button class="fs-pill" class:active={grid === g} on:click={() => setGrid(g)}>{g}×{g}</button>
      {/each}
    </div>
    <div class="fs-group" role="group" aria-label="Game mode">
      <span class="fs-label">Mode</span>
      <button class="fs-pill" class:active={mode === 'zen'} on:click={() => setMode('zen')}>🌈 Zen</button>
      <button class="fs-pill" class:active={mode === 'timed'} on:click={() => setMode('timed')}>⏱️ Timed 30s</button>
    </div>
  </div>

  <div class="fs-stats">
    <span class="fs-stat">⭐ Score {score}</span>
    <span class="fs-stat" class:hot={combo >= 3}>🔥 Combo {combo}</span>
    <span class="fs-stat">🏆 Best {best}</span>
    {#if mode === 'timed'}
      <span class="fs-stat time" class:low={timedState === 'playing' && timeLeft <= 5}>⏱️ {timeLeft}s</span>
    {:else}
      <button class="fs-stat reset" on:click={resetZen}>Reset</button>
    {/if}
  </div>

  {#if mode === 'timed' && timedState === 'idle'}
    <button class="fs-start" on:click={startTimed}>▶ Start 30-second challenge!</button>
  {/if}
  {#if mode === 'timed' && timedState === 'done'}
    <div class="fs-done">
      <span>🎉 Time's up! You found {score} ⭐ {#if score > 0 && score >= best}<strong>New best!</strong>{/if}</span>
      <button class="fs-start small" on:click={startTimed}>Play again</button>
    </div>
  {/if}

  <div class="board" class:dim={!playing} style="--size: {grid}" bind:this={boardEl}>
    {#each cells as i}
      <button class="cell" on:click={(e) => pick(i, e)} aria-label="cell">
        {#if i === target && playing}
          <img src={`${base}star.svg`} alt="star" />
        {:else}
          <img src={`${base}circle.svg`} alt="" />
        {/if}
      </button>
    {/each}
    {#each bursts as b (b.id)}
      <div class="burst" style="left: {b.x}px; top: {b.y}px" aria-hidden="true">
        {#each b.pieces as p}
          <span
            class="piece"
            style="--dx: {p.dx}px; --dy: {p.dy}px; --rot: {p.rot}deg; background: {p.color}; width: {p.size}px; height: {p.size}px; border-radius: {p.round ? '50%' : '2px'}"
          ></span>
        {/each}
      </div>
    {/each}
  </div>
</section>

<style>
  .findstar {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    align-items: center;
    width: 100%;
  }
  .fs-hero {
    width: 100%;
    max-width: 720px;
    display: flex;
    align-items: center;
    gap: 1rem;
    text-align: left;
    padding: 0.8rem 1.2rem;
    border-radius: 1.5rem;
    border: 3px solid #ffffff;
    background: linear-gradient(120deg, #fde68a 0%, #fbcfe8 55%, #bfdbfe 100%);
    box-shadow: 0 10px 24px rgba(190, 24, 93, 0.15);
    box-sizing: border-box;
  }
  .fs-art {
    width: clamp(56px, 8vw, 84px);
    height: clamp(56px, 8vw, 84px);
    border-radius: 1.1rem;
    border: 3px solid #ffffff;
    box-shadow: 0 6px 14px rgba(30, 41, 59, 0.22);
    flex-shrink: 0;
  }
  .fs-hero-text {
    flex: 1;
    min-width: 0;
  }
  .fs-hero-text h1 {
    margin: 0;
    font-size: clamp(1.5rem, 3.4vw, 2.2rem);
    font-weight: 800;
    color: #312e81;
  }
  .fs-hero-text p {
    color: #64748b;
    font-weight: 600;
  }
  .fs-mute {
    flex-shrink: 0;
    width: 2.8rem;
    height: 2.8rem;
    border-radius: 50%;
    border: 3px solid #ffffff;
    background: linear-gradient(135deg, #8b5cf6, #ec4899);
    font-size: 1.25rem;
    cursor: pointer;
    box-shadow: 0 5px 12px rgba(139, 92, 246, 0.4);
    transition: transform 0.12s ease;
  }
  .fs-mute:active {
    transform: scale(0.9);
  }
  .fs-controls {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.7rem;
  }
  .fs-group {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    background: rgba(255, 255, 255, 0.9);
    border: 2px solid #e0e7ff;
    border-radius: 999px;
    padding: 0.3rem 0.45rem;
  }
  .fs-label {
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #818cf8;
    padding-left: 0.5rem;
  }
  .fs-pill {
    border: none;
    border-radius: 999px;
    padding: 0.45rem 0.95rem;
    font-family: inherit;
    font-weight: 700;
    font-size: 0.92rem;
    color: #4f46e5;
    background: transparent;
    cursor: pointer;
    transition: background 0.15s ease, transform 0.1s ease;
  }
  .fs-pill:hover {
    background: #eef2ff;
  }
  .fs-pill.active {
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    color: #ffffff;
    box-shadow: 0 4px 10px rgba(99, 102, 241, 0.4);
  }
  .fs-stats {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 0.55rem;
  }
  .fs-stat {
    padding: 0.45rem 0.95rem;
    border-radius: 999px;
    border: 2px solid #e0e7ff;
    background: #ffffff;
    font-weight: 800;
    font-size: 0.95rem;
    color: #312e81;
    font-family: inherit;
  }
  .fs-stat.hot {
    background: linear-gradient(135deg, #fb923c, #f43f5e);
    border-color: #ffffff;
    color: #ffffff;
    animation: wiggle 0.5s ease infinite alternate;
  }
  .fs-stat.time.low {
    background: #fee2e2;
    border-color: #fca5a5;
    color: #b91c1c;
  }
  .fs-stat.reset {
    cursor: pointer;
    color: #64748b;
  }
  @keyframes wiggle {
    from { transform: rotate(-2deg) scale(1); }
    to { transform: rotate(2deg) scale(1.06); }
  }
  .fs-start {
    border: 3px solid #ffffff;
    border-radius: 999px;
    padding: 0.75rem 1.6rem;
    font-family: inherit;
    font-weight: 800;
    font-size: 1.1rem;
    color: #ffffff;
    background: linear-gradient(135deg, #22c55e, #0ea5e9);
    cursor: pointer;
    box-shadow: 0 8px 20px rgba(34, 197, 94, 0.4);
    transition: transform 0.12s ease;
  }
  .fs-start:hover {
    transform: translateY(-2px) scale(1.03);
  }
  .fs-start.small {
    padding: 0.5rem 1.1rem;
    font-size: 0.95rem;
  }
  .fs-done {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.7rem;
    padding: 0.7rem 1.2rem;
    border-radius: 1.2rem;
    border: 3px solid #ffffff;
    background: linear-gradient(120deg, #fef08a, #bbf7d0);
    font-weight: 700;
    color: #1e293b;
    box-shadow: 0 8px 18px rgba(30, 41, 59, 0.12);
  }
  .board {
    position: relative;
    width: 100%;
    max-width: 560px;
    display: grid;
    grid-template-columns: repeat(var(--size), minmax(0, 1fr));
    gap: 12px;
    transition: opacity 0.25s ease;
  }
  .board.dim {
    opacity: 0.45;
  }
  .cell {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    background: #ffffff;
    border: 3px solid #e0e7ff;
    border-radius: 1rem;
    padding: 8px;
    transition: transform 0.1s ease, background 0.2s ease, border-color 0.2s ease;
    cursor: pointer;
    box-shadow: 0 3px 8px rgba(30, 41, 59, 0.08);
  }
  .cell:hover {
    background: #eef2ff;
    border-color: #c7d2fe;
  }
  .cell:active {
    transform: scale(0.93);
  }
  .cell img {
    width: 100%;
    height: 100%;
    max-width: 72px;
    max-height: 72px;
    object-fit: contain;
    user-select: none;
    pointer-events: none;
  }
  .burst {
    position: absolute;
    width: 0;
    height: 0;
    pointer-events: none;
    z-index: 5;
  }
  .piece {
    position: absolute;
    left: 0;
    top: 0;
    animation: fly 0.75s ease-out forwards;
  }
  @keyframes fly {
    0% {
      transform: translate(-50%, -50%) rotate(0deg) scale(1);
      opacity: 1;
    }
    100% {
      transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) rotate(var(--rot)) scale(0.6);
      opacity: 0;
    }
  }

  :global(.game-stage.is-fullscreen) .findstar,
  :global(.game-stage.fill-parent) .findstar {
    width: 100%;
    height: 100%;
    min-height: 100%;
    justify-content: center;
    padding: 0.75rem 1rem;
    gap: 0.75rem;
    box-sizing: border-box;
  }
  :global(.game-stage.is-fullscreen) .fs-hero {
    max-width: min(860px, calc(100% - 1rem));
    padding: 0.6rem 1rem;
    padding-right: 1rem;
  }
  :global(.game-stage.is-fullscreen) .board {
    max-width: min(84vw, calc(100dvh - 280px), 680px);
  }
  :global(.game-stage.is-fullscreen) .cell img {
    max-width: 72%;
    max-height: 72%;
  }
</style>
