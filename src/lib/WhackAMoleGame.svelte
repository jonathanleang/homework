<script>
  import { onMount, onDestroy } from 'svelte'
  import { muted, toggleMuted, sfx, confettiBurst } from './gameAudio.js'

  const base = import.meta.env.BASE_URL

  let gameState = 'start' // start, playing, gameover
  let score = 0
  let duration = 30
  let timeLeft = 30
  let combo = 0
  let bestCombo = 0
  let newBest = false
  let highs = { 30: 0, 60: 0 }
  let artOk = true
  let wrapperEl

  let timerInterval = null
  let spawnTimer = null

  // Weapons: Hammer (single target), Bomb (cross AoE), Nuke (clears board)
  const weapons = [
    { id: 'hammer', emoji: '🔨', name: 'Hammer' },
    { id: 'bomb', emoji: '💣', name: 'Bomb' },
    { id: 'nuke', emoji: '🚀', name: 'Nuke' }
  ]
  let selectedWeapon = weapons[0]

  const pests = [
    { id: 'rat', emoji: '🐀', name: 'Rat' },
    { id: 'cockroach', emoji: '🪳', name: 'Cockroach' },
    { id: 'snake', emoji: '🐍', name: 'Snake' },
    { id: 'lizard', emoji: '🦎', name: 'Lizard' }
  ]
  const golden = { id: 'golden', emoji: '🌟', name: 'Golden Star' }
  const bunny = { id: 'bunny', emoji: '🐰', name: 'Bunny (friendly!)' }

  // Grid (3x3)
  let holes = Array(9).fill(null)

  // Hit feedback effects
  let hitEffects = []
  let effectIdCounter = 0

  $: multiplier = Math.min(5, 1 + Math.floor(combo / 4))

  function highKey(d) {
    return `arcade.whack.high${d}`
  }

  function loadHighs() {
    const out = { 30: 0, 60: 0 }
    for (const d of [30, 60]) {
      try {
        out[d] = parseInt(localStorage.getItem(highKey(d)), 10) || 0
      } catch {
        out[d] = 0
      }
    }
    return out
  }

  function saveHigh(d, v) {
    try {
      localStorage.setItem(highKey(d), String(v))
    } catch {
      /* ignore */
    }
  }

  function pickDuration(d) {
    duration = d
    sfx.click()
  }

  function startGame() {
    sfx.click()
    gameState = 'playing'
    score = 0
    combo = 0
    bestCombo = 0
    newBest = false
    timeLeft = duration
    holes = Array(9).fill(null)
    hitEffects = []
    selectedWeapon = weapons[0]

    if (timerInterval) clearInterval(timerInterval)
    if (spawnTimer) clearTimeout(spawnTimer)

    timerInterval = setInterval(() => {
      timeLeft -= 1
      if (timeLeft <= 5 && timeLeft > 0) sfx.beep()
      if (timeLeft <= 0) endGame()
    }, 1000)

    scheduleSpawn()
  }

  function endGame() {
    gameState = 'gameover'
    clearInterval(timerInterval)
    clearTimeout(spawnTimer)
    holes.forEach((h) => h && clearTimeout(h.timeoutId))
    holes = Array(9).fill(null)
    if (score > (highs[duration] || 0)) {
      highs = { ...highs, [duration]: score }
      saveHigh(duration, score)
      newBest = true
      sfx.fanfare()
      confettiBurst(wrapperEl, { count: 90, y: 0.3 })
      confettiBurst(wrapperEl, { count: 30, y: 0.2, emojis: ['🔨', '⭐', '🎉'] })
    } else {
      sfx.lose()
    }
  }

  // Spawns speed up as the round goes on.
  function spawnDelay() {
    const elapsed = duration - timeLeft
    return Math.max(380, 850 - elapsed * 14)
  }

  function scheduleSpawn() {
    if (gameState !== 'playing') return
    spawnTimer = setTimeout(() => {
      spawnEnemy()
      // Later in the round, sometimes two pop at once.
      if (duration - timeLeft > 12 && Math.random() < 0.35) spawnEnemy()
      scheduleSpawn()
    }, spawnDelay())
  }

  function spawnEnemy() {
    if (gameState !== 'playing') return
    const emptyIndices = holes.map((h, i) => (h === null ? i : null)).filter((i) => i !== null)
    if (emptyIndices.length === 0) return

    const targetIndex = emptyIndices[Math.floor(Math.random() * emptyIndices.length)]

    const roll = Math.random()
    let enemy
    let kind
    if (roll < 0.12) {
      enemy = bunny
      kind = 'bunny'
    } else if (roll < 0.26) {
      enemy = golden
      kind = 'golden'
    } else {
      enemy = pests[Math.floor(Math.random() * pests.length)]
      kind = 'pest'
    }

    const elapsed = duration - timeLeft
    let stayTime = Math.max(550, 1450 - elapsed * 22)
    if (kind === 'golden') stayTime *= 0.65
    if (kind === 'bunny') stayTime *= 1.2

    const holeObj = {
      enemy,
      kind,
      timeoutId: setTimeout(() => {
        if (holes[targetIndex] === holeObj) {
          holes[targetIndex] = null
          holes = [...holes]
        }
      }, stayTime)
    }

    holes[targetIndex] = holeObj
    holes = [...holes]
  }

  function selectWeapon(w) {
    selectedWeapon = w
    sfx.click()
  }

  function addHitEffect(index, emoji, scoreText) {
    const effect = { id: effectIdCounter++, index, emoji, scoreText }
    hitEffects = [...hitEffects, effect]
    setTimeout(() => {
      hitEffects = hitEffects.filter((e) => e.id !== effect.id)
    }, 600)
  }

  function burstAt(index, opts) {
    confettiBurst(wrapperEl, {
      x: ((index % 3) + 0.5) / 3,
      y: 0.35 + Math.floor(index / 3) * 0.2,
      spread: 0.4,
      count: 10,
      ...opts
    })
  }

  // Whack one occupant (or the empty hole). Returns points scored (negative for the bunny).
  function whack(index, basePoints) {
    const h = holes[index]
    if (!h) {
      combo = 0
      sfx.nope()
      addHitEffect(index, '💨', 'miss')
      return 0
    }
    clearTimeout(h.timeoutId)
    holes[index] = null
    if (h.kind === 'bunny') {
      combo = 0
      sfx.boing()
      addHitEffect(index, '🐰', '-5 ouch!')
      burstAt(index, { colors: ['#fda4af', '#fecdd3'], emojis: ['💢'], count: 8 })
      return -5
    }
    combo += 1
    bestCombo = Math.max(bestCombo, combo)
    const mult = Math.min(5, 1 + Math.floor(combo / 4))
    const pts = basePoints * mult
    if (h.kind === 'golden') {
      sfx.coin()
      addHitEffect(index, '🌟', `+${pts * 5}`)
      burstAt(index, { colors: ['#facc15', '#fde047', '#f59e0b'], emojis: ['⭐', '✨'], count: 18 })
      return pts * 5
    }
    sfx.pop()
    addHitEffect(index, '💥', `+${pts}`)
    burstAt(index, { colors: ['#a8a29e', '#d6d3d1', '#84cc16'], count: 8 })
    return pts
  }

  function hitHole(index) {
    if (gameState !== 'playing') return

    if (selectedWeapon.id === 'nuke') {
      let total = 0
      let any = false
      holes.forEach((h, i) => {
        if (h !== null) {
          any = true
          total += whack(i, 5)
        }
      })
      if (any) {
        sfx.explode()
        score = Math.max(0, score + total)
      } else {
        sfx.nope()
      }
      selectedWeapon = weapons[0]
      holes = [...holes]
      return
    }

    if (selectedWeapon.id === 'bomb') {
      const col = index % 3
      const toHit = [index, index - 3, index + 3, col > 0 ? index - 1 : -1, col < 2 ? index + 1 : -1].filter(
        (i) => i >= 0 && i < 9
      )
      const any = toHit.some((i) => holes[i] !== null)
      let total = 0
      toHit.forEach((i) => {
        if (holes[i] !== null) total += whack(i, 2)
      })
      if (any) {
        sfx.explode()
        score = Math.max(0, score + total)
      } else {
        whack(index, 2) // whiffed bomb still shows a miss
      }
      selectedWeapon = weapons[0]
      holes = [...holes]
      return
    }

    score = Math.max(0, score + whack(index, 1))
    holes = [...holes]
  }

  function handleKeydown(e) {
    if (gameState === 'playing') {
      const n = parseInt(e.key, 10)
      if (n >= 1 && n <= 9) {
        e.preventDefault()
        hitHole(n - 1)
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      startGame()
    }
  }

  onMount(() => {
    highs = loadHighs()
    window.addEventListener('keydown', handleKeydown)
  })

  onDestroy(() => {
    window.removeEventListener('keydown', handleKeydown)
    if (timerInterval) clearInterval(timerInterval)
    if (spawnTimer) clearTimeout(spawnTimer)
    holes.forEach((hole) => {
      if (hole && hole.timeoutId) clearTimeout(hole.timeoutId)
    })
  })
</script>

<div class="game-wrapper" bind:this={wrapperEl}>
  {#if gameState === 'start'}
    <div class="overlay">
      <div class="art">
        <div class="art-fallback">🔨🐹🌟🐰</div>
        {#if artOk}
          <img src="{base}art/art-whack.png" alt="" on:error={() => (artOk = false)} />
        {/if}
      </div>
      <h2>Whack-A-Pest</h2>
      <p>Whack pests 🐀🪳🐍🦎 and golden stars 🌟 (+5)!</p>
      <p class="warn">Don't whack the friendly bunny 🐰 — it costs 5 points!</p>
      <p>Chain hits to grow your combo multiplier 🔥</p>
      <div class="duration-pick" role="group" aria-label="round length">
        <button class="dur" class:on={duration === 30} on:click={() => pickDuration(30)}>30s</button>
        <button class="dur" class:on={duration === 60} on:click={() => pickDuration(60)}>60s</button>
      </div>
      <p class="hi">Best 30s: {highs[30]} · Best 60s: {highs[60]}</p>
      <button class="start-btn" on:click={startGame}>Start Game</button>
      <p class="keys">Tip: keys 1–9 whack the holes</p>
    </div>
  {:else if gameState === 'gameover'}
    <div class="overlay">
      <h2>{newBest ? '🎉 New Best! 🎉' : "Time's Up!"}</h2>
      <p class="final">Score: {score}</p>
      <p>Best {duration}s combo: x{Math.min(5, 1 + Math.floor(bestCombo / 4))} · Best score: {highs[duration]}</p>
      <button class="start-btn" on:click={startGame}>Play Again</button>
    </div>
  {/if}

  <header class="game-header">
    <div class="stats">
      <div class="stat-box">Score: {score}</div>
      <div class="stat-box combo" class:hot={multiplier > 1}>
        {multiplier > 1 ? `🔥 x${multiplier}` : `combo ${combo}`}
      </div>
      <div class="stat-box time" class:low-time={timeLeft <= 10}>{timeLeft}s</div>
      <button class="mute" on:click={toggleMuted} aria-label="toggle sound">{$muted ? '🔇' : '🔊'}</button>
    </div>

    <div class="weapon-selector">
      {#each weapons as w (w.id)}
        <button
          class="weapon-btn"
          class:selected={selectedWeapon.id === w.id}
          on:click={() => selectWeapon(w)}
          aria-label={w.name}
        >
          {w.emoji}
        </button>
      {/each}
    </div>
    <div class="weapon-info"><strong>{selectedWeapon.name}</strong>{selectedWeapon.id !== 'hammer' ? ' (one use)' : ''}</div>
  </header>

  <div class="board-container">
    <div class="board">
      {#each holes as hole, index (index)}
        <button class="hole-container" on:pointerdown|preventDefault={() => hitHole(index)} aria-label="hole {index + 1}">
          <span class="key-hint">{index + 1}</span>
          <span class="hole"></span>
          {#if hole !== null}
            <span class="enemy" class:golden={hole.kind === 'golden'} class:bunny={hole.kind === 'bunny'}>
              {hole.enemy.emoji}
            </span>
          {/if}

          {#each hitEffects.filter((e) => e.index === index) as effect (effect.id)}
            <span class="hit-effect">
              <span class="hit-emoji">{effect.emoji}</span>
              <span class="hit-score">{effect.scoreText}</span>
            </span>
          {/each}
        </button>
      {/each}
    </div>
  </div>
</div>

<style>
  .game-wrapper {
    position: relative;
    width: 100%;
    max-width: 600px;
    margin: 0 auto;
    background: linear-gradient(180deg, #4ade80, #22c55e);
    border-radius: 16px;
    padding: 1rem;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
    min-height: 80dvh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
  }

  .overlay {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.87);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 30;
    color: white;
    text-align: center;
    border-radius: 16px;
    padding: 1rem;
  }

  .overlay h2 {
    font-size: 2.6rem;
    margin: 0.4rem 0 0.4rem;
    color: #fca5a5;
    text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);
  }

  .overlay p {
    font-size: 1.05rem;
    margin: 0.25rem 0;
  }
  .overlay .warn {
    color: #fda4af;
  }
  .overlay .hi {
    color: #fde047;
    font-weight: 700;
  }
  .overlay .final {
    font-size: 1.6rem;
    font-weight: 800;
    color: #fde047;
  }
  .keys {
    margin-top: 0.8rem;
    font-size: 0.85rem;
    opacity: 0.7;
  }

  .duration-pick {
    display: flex;
    gap: 0.6rem;
    margin: 0.7rem 0 0.3rem;
  }
  .dur {
    padding: 0.5rem 1.2rem;
    font-size: 1.1rem;
    font-weight: 700;
    border-radius: 999px;
    border: 2px solid #64748b;
    background: #1e293b;
    color: #cbd5e1;
    cursor: pointer;
  }
  .dur.on {
    border-color: #fde047;
    background: #fde047;
    color: #713f12;
  }

  .start-btn {
    margin-top: 1rem;
    padding: 1rem 2.5rem;
    font-size: 1.5rem;
    background: #ef4444;
    color: white;
    border: none;
    border-radius: 50px;
    cursor: pointer;
    font-weight: bold;
    box-shadow: 0 6px 0 #b91c1c;
    transition: transform 0.1s, box-shadow 0.1s;
    touch-action: manipulation;
  }

  .start-btn:active {
    transform: translateY(6px);
    box-shadow: 0 0 0 #b91c1c;
  }

  .game-header {
    background: #166534;
    padding: 0.8rem;
    border-radius: 12px;
    margin-bottom: 0.8rem;
    box-shadow: inset 0 4px 6px rgba(0, 0, 0, 0.3);
  }

  .stats {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.7rem;
  }

  .stat-box {
    background: #0f172a;
    color: #fde047;
    padding: 0.45rem 0.8rem;
    border-radius: 8px;
    font-size: 1.25rem;
    font-weight: bold;
    font-family: monospace;
    border: 2px solid #334155;
    white-space: nowrap;
  }

  .stat-box.combo {
    color: #94a3b8;
    font-size: 1.05rem;
  }
  .stat-box.combo.hot {
    color: #fb923c;
    border-color: #fb923c;
    animation: pulse 0.6s infinite;
  }

  .time.low-time {
    color: #ef4444;
    animation: pulse 1s infinite;
  }

  @keyframes pulse {
    0% { transform: scale(1); }
    50% { transform: scale(1.05); }
    100% { transform: scale(1); }
  }

  .mute {
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: 8px;
    font-size: 1rem;
    padding: 4px 8px;
    cursor: pointer;
  }

  .weapon-selector {
    display: flex;
    justify-content: center;
    gap: 1rem;
    margin-bottom: 0.4rem;
  }

  .weapon-btn {
    font-size: 2.2rem;
    width: 3.6rem;
    height: 3.6rem;
    border-radius: 50%;
    border: 3px solid #334155;
    background: #1e293b;
    cursor: pointer;
    transition: transform 0.1s;
    display: grid;
    place-items: center;
    padding: 0;
  }

  .weapon-btn.selected {
    border-color: #fde047;
    background: #475569;
    transform: scale(1.12);
    box-shadow: 0 0 15px rgba(253, 224, 71, 0.5);
  }

  .weapon-info {
    text-align: center;
    color: #bbf7d0;
    font-size: 1rem;
  }

  .board-container {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .board {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.9rem;
    width: 100%;
    max-width: 420px;
    aspect-ratio: 1 / 1;
  }

  .hole-container {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    overflow: visible;
    background: transparent;
    border: none;
    padding: 0;
    cursor: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='48' viewport='0 0 100 100' style='fill:black;font-size:40px;'><text y='50%'>🔨</text></svg>") 16 16, pointer;
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
  }

  .key-hint {
    position: absolute;
    top: 0;
    left: 6px;
    font-size: 0.75rem;
    color: rgba(0, 0, 0, 0.35);
    font-weight: 700;
  }

  .hole {
    position: absolute;
    bottom: 10%;
    width: 80%;
    height: 40%;
    background: #78350f;
    border-radius: 50%;
    box-shadow: inset 0 10px 20px rgba(0, 0, 0, 0.8), 0 5px 0 #451a03;
    z-index: 1;
  }

  .enemy {
    position: absolute;
    bottom: 25%;
    font-size: 4rem;
    z-index: 2;
    animation: popup 0.28s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
    pointer-events: none;
    filter: drop-shadow(0 4px 3px rgba(0, 0, 0, 0.3));
  }

  .enemy.golden {
    animation: popup 0.28s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards, goldGlow 0.4s ease-in-out 0.28s infinite alternate;
    filter: drop-shadow(0 0 10px rgba(250, 204, 21, 0.9));
  }

  .enemy.bunny {
    animation: popup 0.28s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards, hop 0.5s ease-in-out 0.28s infinite;
  }

  @keyframes popup {
    0% { transform: translateY(100%) scale(0.4) rotate(-8deg); opacity: 0; }
    60% { transform: translateY(-12%) scale(1.08) rotate(3deg); opacity: 1; }
    100% { transform: translateY(0) scale(1) rotate(0deg); opacity: 1; }
  }
  @keyframes goldGlow {
    to { filter: drop-shadow(0 0 18px rgba(250, 204, 21, 1)); }
  }
  @keyframes hop {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-8%); }
  }

  .hit-effect {
    position: absolute;
    bottom: 40%;
    z-index: 10;
    pointer-events: none;
    animation: floatUp 0.6s ease-out forwards;
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .hit-emoji {
    font-size: 2.6rem;
  }

  .hit-score {
    font-size: 1.3rem;
    font-weight: bold;
    color: white;
    white-space: nowrap;
    text-shadow: 2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000;
  }

  @keyframes floatUp {
    0% { transform: translateY(0) scale(0.5); opacity: 1; }
    100% { transform: translateY(-56px) scale(1.2); opacity: 0; }
  }

  .art {
    position: relative;
    width: min(70%, 300px);
    aspect-ratio: 2 / 1;
    border-radius: 14px;
    overflow: hidden;
    background: linear-gradient(135deg, #166534, #ca8a04);
    display: grid;
    place-items: center;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.4);
  }
  .art-fallback {
    font-size: 2.6rem;
  }
  .art img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  :global(.game-stage.is-fullscreen) .game-wrapper,
  :global(.game-stage.fill-parent) .game-wrapper {
    width: 100%;
    max-width: none;
    height: 100%;
    min-height: 100%;
    margin: 0;
    border-radius: 0;
    box-shadow: none;
    padding: 0.85rem 1.25rem;
  }
  :global(.game-stage.is-fullscreen) .overlay {
    border-radius: 0;
  }
  :global(.game-stage.is-fullscreen) .game-header {
    width: min(100%, 720px);
    margin: 0 auto 0.65rem;
    padding-right: 1rem;
  }
  :global(.game-stage.is-fullscreen) .board {
    width: min(76vw, calc(100dvh - 230px), 600px);
    max-width: none;
  }
</style>
