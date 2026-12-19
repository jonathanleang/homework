<script>
  import { onMount, onDestroy } from 'svelte'
  import { muted, toggleMuted, sfx, confettiBurst } from './gameAudio.js'

  const base = import.meta.env.BASE_URL
  const HIGH_KEY = 'arcade.rocket.high'

  let containerWidth = 300
  let containerHeight = 500

  let gameState = 'start' // start, playing, gameover
  let score = 0
  let coins = 0
  let lives = 3
  let highScore = 0
  let newBest = false
  let artOk = true

  let rocketLane = 1
  let rocketX = 1 // smooth lane position (0..2)
  let rocketY = 0
  let rocketVy = 0

  const BASE_SPEED = 130 // px/s constant climb
  const MAX_SPEED = 330
  const FUEL_BOOST = 95 // px/s gained per fuel
  const ROCK_HIT = 190 // px/s lost per rock
  const RECOVER = 70 // px/s^2 drift back toward BASE_SPEED
  const FALL_LIMIT = -170

  const OBJECT_DISTANCE = 135

  let cameraY = 0
  let objects = []
  let nextSpawnY = 300
  let animationFrame
  let objectIdCounter = 0
  let lastTime = 0
  let stepCount = 0

  let shield = false
  let invulnUntil = 0
  let shake = false
  let shakeTimer = null
  let fx = []
  let fxId = 0
  let wrapperEl

  // Three parallax star layers, tiled 256px and scrolled by the camera.
  const starLayers = [
    { f: 0.15, dur: '3.4s', img: 'radial-gradient(1.5px 1.5px at 20px 40px, rgba(255,255,255,.8), transparent 60%), radial-gradient(1.5px 1.5px at 120px 90px, rgba(255,255,255,.7), transparent 60%), radial-gradient(1px 1px at 200px 180px, rgba(255,255,255,.7), transparent 60%), radial-gradient(1.5px 1.5px at 70px 220px, rgba(255,255,255,.6), transparent 60%), radial-gradient(1px 1px at 160px 10px, rgba(255,255,255,.6), transparent 60%)' },
    { f: 0.4, dur: '2.6s', img: 'radial-gradient(2px 2px at 50px 70px, #fff, transparent 60%), radial-gradient(2px 2px at 180px 150px, rgba(255,255,255,.9), transparent 60%), radial-gradient(1.5px 1.5px at 90px 200px, rgba(255,255,255,.8), transparent 60%), radial-gradient(2px 2px at 230px 30px, rgba(255,255,255,.85), transparent 60%)' },
    { f: 0.75, dur: '1.9s', img: 'radial-gradient(2.5px 2.5px at 40px 120px, #fff, transparent 60%), radial-gradient(2.5px 2.5px at 150px 40px, #fff, transparent 60%), radial-gradient(2px 2px at 210px 210px, rgba(255,255,255,.95), transparent 60%)' }
  ]

  function loadHigh() {
    try {
      return parseInt(localStorage.getItem(HIGH_KEY), 10) || 0
    } catch {
      return 0
    }
  }

  function saveHigh(v) {
    try {
      localStorage.setItem(HIGH_KEY, String(v))
    } catch {
      /* ignore */
    }
  }

  function startGame() {
    sfx.click()
    gameState = 'playing'
    score = 0
    coins = 0
    lives = 3
    newBest = false
    shield = false
    invulnUntil = 0
    rocketLane = 1
    rocketX = 1
    rocketY = 200
    rocketVy = BASE_SPEED
    cameraY = 0
    objects = []
    fx = []
    nextSpawnY = 350
    stepCount = 0

    if (animationFrame) cancelAnimationFrame(animationFrame)
    lastTime = performance.now()
    animationFrame = requestAnimationFrame(update)
  }

  function endGame() {
    gameState = 'gameover'
    if (score > highScore) {
      highScore = score
      saveHigh(highScore)
      newBest = true
      sfx.fanfare()
      confettiBurst(wrapperEl, { count: 90, y: 0.3 })
      confettiBurst(wrapperEl, { count: 40, y: 0.2, emojis: ['⭐', '🚀', '✨'] })
    } else {
      sfx.lose()
    }
  }

  function update(time) {
    if (gameState !== 'playing') return
    const dt = Math.min(0.05, (time - lastTime) / 1000) || 0.016
    lastTime = time

    // Drift back toward the base climb speed.
    if (rocketVy < BASE_SPEED) rocketVy = Math.min(BASE_SPEED, rocketVy + RECOVER * dt)
    else if (rocketVy > BASE_SPEED) rocketVy = Math.max(BASE_SPEED, rocketVy - RECOVER * 0.6 * dt)

    rocketY += rocketVy * dt
    if (rocketVy < FALL_LIMIT) rocketVy = FALL_LIMIT

    // Smooth sideways glide toward the chosen lane.
    rocketX += (rocketLane - rocketX) * Math.min(1, dt * 12)

    // Camera chases the rocket upward.
    const targetCameraY = rocketY - containerHeight * 0.38
    if (targetCameraY > cameraY) cameraY += (targetCameraY - cameraY) * Math.min(1, dt * 8)

    score = Math.floor(Math.max(0, cameraY) / 10) + coins * 25

    // Fell off the bottom of the screen.
    if (rocketY < cameraY - 120) {
      endGame()
      return
    }

    // Spawn pattern: always something helpful, sometimes a rock, rarely a power-up.
    while (nextSpawnY < cameraY + containerHeight + 320) {
      stepCount += 1
      const fuelLane = Math.floor(Math.random() * 3)
      if (stepCount % 9 === 4) {
        // Coin trail: three coins in a row in one lane.
        for (let k = 0; k < 3; k += 1) {
          objects.push({ id: objectIdCounter++, type: 'coin', lane: fuelLane, y: nextSpawnY + k * 70, hit: false })
        }
      } else {
        objects.push({
          id: objectIdCounter++,
          type: Math.random() < 0.72 ? 'fuel' : 'coin',
          lane: fuelLane,
          y: nextSpawnY,
          hit: false
        })
      }
      if (Math.random() < 0.38) {
        const rockLane = Math.floor(Math.random() * 3)
        if (rockLane !== fuelLane) {
          objects.push({ id: objectIdCounter++, type: 'rock', lane: rockLane, y: nextSpawnY + 20, hit: false })
        }
      }
      if (Math.random() < 0.06 && !shield) {
        objects.push({ id: objectIdCounter++, type: 'shield', lane: Math.floor(Math.random() * 3), y: nextSpawnY + 60, hit: false })
      } else if (Math.random() < 0.05 && lives < 3) {
        objects.push({ id: objectIdCounter++, type: 'heart', lane: Math.floor(Math.random() * 3), y: nextSpawnY + 60, hit: false })
      }
      nextSpawnY += OBJECT_DISTANCE
    }

    const now = performance.now()
    for (const obj of objects) {
      if (obj.hit || obj.lane !== rocketLane) continue
      if (Math.abs(obj.y - rocketY) >= 62) continue
      obj.hit = true
      const fxX = (obj.lane + 0.5) / 3
      if (obj.type === 'fuel') {
        rocketVy = Math.min(MAX_SPEED, rocketVy + FUEL_BOOST)
        sfx.boost()
        addFx(fxX, obj.y, '🚀 +speed', 'good')
      } else if (obj.type === 'coin') {
        coins += 1
        sfx.coin()
        addFx(fxX, obj.y, '+25 ⭐', 'coin')
        confettiBurst(wrapperEl, { count: 10, x: fxX, y: 0.55, spread: 0.4, colors: ['#facc15', '#fde047', '#f59e0b'] })
      } else if (obj.type === 'shield') {
        shield = true
        sfx.sparkle()
        addFx(fxX, obj.y, '🛡️ shield!', 'good')
      } else if (obj.type === 'heart') {
        lives = Math.min(3, lives + 1)
        sfx.sparkle()
        addFx(fxX, obj.y, '❤️ +1', 'good')
      } else if (obj.type === 'rock') {
        if (shield) {
          shield = false
          invulnUntil = now + 800
          sfx.hit()
          addFx(fxX, obj.y, '🛡️ blocked!', 'good')
          doShake()
        } else if (now >= invulnUntil) {
          lives -= 1
          rocketVy -= ROCK_HIT
          invulnUntil = now + 1200
          sfx.explode()
          addFx(fxX, obj.y, '💥 ouch!', 'bad')
          doShake()
          if (lives <= 0) {
            lives = 0
            endGame()
            return
          }
        }
      }
    }

    objects = objects.filter((o) => o.y > cameraY - 220 && !o.hit)
    objects = objects

    if (gameState === 'playing') animationFrame = requestAnimationFrame(update)
  }

  function addFx(xPct, worldY, text, kind) {
    const item = { id: fxId++, xPct, yPx: worldY, text, kind }
    fx = [...fx, item]
    setTimeout(() => {
      fx = fx.filter((f) => f.id !== item.id)
    }, 800)
  }

  function doShake() {
    shake = true
    clearTimeout(shakeTimer)
    shakeTimer = setTimeout(() => (shake = false), 350)
  }

  function moveLeft() {
    if (gameState === 'playing' && rocketLane > 0) {
      rocketLane -= 1
      sfx.tick()
    }
  }

  function moveRight() {
    if (gameState === 'playing' && rocketLane < 2) {
      rocketLane += 1
      sfx.tick()
    }
  }

  function handleKeydown(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
      e.preventDefault()
      moveLeft()
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
      e.preventDefault()
      moveRight()
    } else if ((e.key === 'Enter' || e.key === ' ') && gameState !== 'playing') {
      e.preventDefault()
      startGame()
    }
  }

  $: boosting = rocketVy > BASE_SPEED + 25

  onMount(() => {
    highScore = loadHigh()
    window.addEventListener('keydown', handleKeydown)
  })

  onDestroy(() => {
    window.removeEventListener('keydown', handleKeydown)
    clearTimeout(shakeTimer)
    if (animationFrame) cancelAnimationFrame(animationFrame)
  })
</script>

<div class="game-wrapper" class:shake bind:this={wrapperEl} bind:clientWidth={containerWidth} bind:clientHeight={containerHeight}>
  <!-- Parallax twinkling starfield -->
  {#each starLayers as layer, i (i)}
    <div
      class="stars"
      style="background-image: {layer.img}; transform: translateY({(cameraY * layer.f) % 256}px); animation-duration: {layer.dur};"
    ></div>
  {/each}

  <div class="ui">
    <div class="ui-left">
      <div class="score">⭐ {score}</div>
      <div class="best">Best: {highScore}</div>
    </div>
    <div class="ui-right">
      <div class="lives">
        {#each [1, 2, 3].slice(0, lives) as n (n)}❤️{/each}
        {#if shield}<span class="shield-on">🛡️</span>{/if}
      </div>
      <button class="mute" on:click={toggleMuted} aria-label="toggle sound">{$muted ? '🔇' : '🔊'}</button>
    </div>
  </div>

  <div class="game-area">
    <div class="lane" style="left: 33.33%"></div>
    <div class="lane" style="left: 66.66%"></div>

    {#each objects as obj (obj.id)}
      <div
        class="object"
        class:spin={obj.type === 'coin'}
        class:pulse={obj.type === 'shield' || obj.type === 'heart'}
        style="left: {obj.lane * 33.33 + 16.66}%; bottom: {obj.y - cameraY}px;"
      >
        {obj.type === 'fuel' ? '⚡' : obj.type === 'rock' ? '🪨' : obj.type === 'coin' ? '⭐' : obj.type === 'shield' ? '🛡️' : '❤️'}
      </div>
    {/each}

    {#each fx as f (f.id)}
      <div class="fx {f.kind}" style="left: {f.xPct * 100}%; bottom: {f.yPx - cameraY + 40}px;">{f.text}</div>
    {/each}

    <div
      class="rocket"
      class:falling={rocketVy < 0}
      style="left: {(rocketX + 0.5) * 33.33}%; bottom: {rocketY - cameraY}px; --tilt: {(rocketLane - rocketX) * 18}deg;"
    >
      {#if shield}<div class="bubble"></div>{/if}
      <div class="flame-wrap" style="transform: scaleY({boosting ? 1.6 : rocketVy < 0 ? 0.25 : 1});">
        <div class="flame"></div>
      </div>
      {#key invulnUntil}
        <span class="rocket-emoji" class:invuln={invulnUntil > 0}>🚀</span>
      {/key}
    </div>
  </div>

  {#if gameState === 'playing'}
    <div class="touch-controls">
      <button class="half" on:pointerdown|preventDefault={moveLeft} aria-label="Move left"><span class="hint">◀</span></button>
      <button class="half" on:pointerdown|preventDefault={moveRight} aria-label="Move right"><span class="hint">▶</span></button>
    </div>
  {/if}

  {#if gameState === 'start'}
    <div class="overlay">
      <div class="art">
        <div class="art-fallback">🚀✨</div>
        {#if artOk}
          <img src="{base}art/art-rocket.png" alt="" on:error={() => (artOk = false)} />
        {/if}
      </div>
      <h2>Rocket Jump</h2>
      <p>⚡ Fuel makes you faster · ⭐ stars give points</p>
      <p>🛡️ Shields block one rock · ❤️ extra life</p>
      <p>Tap the sides or use ← → keys</p>
      {#if highScore > 0}<p class="hi">Best score: {highScore}</p>{/if}
      <button class="big-btn" on:click={startGame}>Start Game</button>
    </div>
  {:else if gameState === 'gameover'}
    <div class="overlay">
      <h2>{newBest ? '🎉 New Best! 🎉' : 'Game Over'}</h2>
      <p class="final">Score: {score}</p>
      <p>Stars collected: {coins} ⭐</p>
      <p>Best: {highScore}</p>
      <button class="big-btn" on:click={startGame}>Play Again</button>
    </div>
  {/if}
</div>

<style>
  .game-wrapper {
    position: relative;
    width: 100%;
    max-width: 500px;
    height: 80dvh;
    min-height: 400px;
    margin: 0 auto;
    background: linear-gradient(180deg, #020617, #0f172a 60%, #1e1b4b);
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 10px 25px rgba(0, 0, 0, 0.5);
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
  }
  .game-wrapper.shake {
    animation: shake 0.3s;
  }
  @keyframes shake {
    25% { transform: translateX(-5px); }
    50% { transform: translateX(4px); }
    75% { transform: translateX(-3px); }
  }

  .stars {
    position: absolute;
    left: 0;
    right: 0;
    top: -256px;
    bottom: 0;
    background-repeat: repeat;
    background-size: 256px 256px;
    pointer-events: none;
    animation: twinkle 3s ease-in-out infinite alternate;
  }
  @keyframes twinkle {
    from { opacity: 0.45; }
    to { opacity: 1; }
  }

  .ui {
    position: absolute;
    top: 10px;
    left: 10px;
    right: 10px;
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    z-index: 25;
    color: white;
    font-weight: bold;
    pointer-events: none;
  }
  .ui-left,
  .ui-right {
    display: grid;
    gap: 2px;
    justify-items: start;
  }
  .ui-right {
    justify-items: end;
  }
  .score {
    font-size: 1.25rem;
    text-shadow: 0 2px 4px rgba(0, 0, 0, 0.6);
  }
  .best {
    font-size: 0.85rem;
    opacity: 0.8;
  }
  .lives {
    font-size: 1.05rem;
    min-height: 1.4em;
  }
  .shield-on {
    margin-left: 4px;
    animation: shieldPulse 1s ease-in-out infinite alternate;
    display: inline-block;
  }
  @keyframes shieldPulse {
    to { transform: scale(1.2); }
  }
  .mute {
    pointer-events: auto;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid rgba(255, 255, 255, 0.25);
    border-radius: 10px;
    font-size: 1rem;
    padding: 2px 8px;
    cursor: pointer;
  }

  .game-area {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }
  .lane {
    position: absolute;
    top: 0;
    bottom: 0;
    border-right: 1px dashed rgba(255, 255, 255, 0.08);
  }

  .object {
    position: absolute;
    font-size: 2.4rem;
    transform: translateX(-50%);
    z-index: 5;
    filter: drop-shadow(0 0 6px rgba(255, 255, 255, 0.25));
  }
  .object.spin {
    animation: coinSpin 1.2s linear infinite;
  }
  @keyframes coinSpin {
    0% { transform: translateX(-50%) scaleX(1); }
    50% { transform: translateX(-50%) scaleX(0.35); }
    100% { transform: translateX(-50%) scaleX(1); }
  }
  .object.pulse {
    animation: objPulse 0.9s ease-in-out infinite alternate;
  }
  @keyframes objPulse {
    to { transform: translateX(-50%) scale(1.18); }
  }

  .fx {
    position: absolute;
    transform: translateX(-50%);
    z-index: 8;
    font-weight: 800;
    font-size: 1rem;
    color: #fff;
    text-shadow: 0 2px 3px rgba(0, 0, 0, 0.7);
    animation: floatUp 0.8s ease-out forwards;
    pointer-events: none;
    white-space: nowrap;
  }
  .fx.coin { color: #fde047; }
  .fx.bad { color: #fca5a5; }
  .fx.good { color: #86efac; }
  @keyframes floatUp {
    to { transform: translate(-50%, -46px); opacity: 0; }
  }

  .rocket {
    position: absolute;
    z-index: 6;
    transform: translateX(-50%) rotate(var(--tilt));
    display: grid;
    justify-items: center;
  }
  .rocket-emoji {
    font-size: 3rem;
    line-height: 1;
    filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.5));
  }
  .rocket.falling .rocket-emoji {
    display: inline-block;
    transform: rotate(180deg);
  }
  .rocket-emoji.invuln {
    animation: blink 0.16s linear 8;
  }
  @keyframes blink {
    50% { opacity: 0.25; }
  }
  .flame-wrap {
    position: absolute;
    top: 88%;
    transform-origin: top center;
    transition: transform 0.15s ease;
  }
  .flame {
    width: 20px;
    height: 38px;
    background: radial-gradient(ellipse at 50% 15%, #fef08a 0%, #fb923c 45%, #ef4444 75%, transparent 100%);
    border-radius: 50% 50% 50% 50% / 30% 30% 70% 70%;
    filter: blur(1.5px);
    animation: flick 0.12s ease-in-out infinite alternate;
  }
  @keyframes flick {
    from { transform: scaleY(0.85) scaleX(1); }
    to { transform: scaleY(1.12) scaleX(0.9); }
  }
  .bubble {
    position: absolute;
    inset: -14px;
    border-radius: 50%;
    border: 3px solid rgba(96, 165, 250, 0.85);
    background: radial-gradient(circle at 35% 30%, rgba(191, 219, 254, 0.35), rgba(59, 130, 246, 0.12));
    animation: bubblePulse 1s ease-in-out infinite alternate;
    pointer-events: none;
  }
  @keyframes bubblePulse {
    to { transform: scale(1.08); }
  }

  .touch-controls {
    position: absolute;
    inset: 0;
    display: flex;
    z-index: 20;
  }
  .half {
    flex: 1;
    background: transparent;
    border: none;
    outline: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding-bottom: 18px;
  }
  .hint {
    font-size: 1.6rem;
    color: rgba(255, 255, 255, 0.25);
  }

  .overlay {
    position: absolute;
    inset: 0;
    background: rgba(2, 6, 23, 0.85);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 30;
    color: white;
    text-align: center;
    padding: 1rem;
  }
  .overlay h2 {
    font-size: 2.4rem;
    margin: 0.4rem 0 0.6rem;
    color: #38bdf8;
  }
  .overlay p {
    font-size: 1.05rem;
    margin: 0.3rem 0;
  }
  .overlay .hi {
    color: #fde047;
    font-weight: 700;
  }
  .overlay .final {
    font-size: 1.5rem;
    font-weight: 800;
    color: #fde047;
  }
  .big-btn {
    margin-top: 1.4rem;
    padding: 0.9rem 2rem;
    font-size: 1.4rem;
    background: linear-gradient(180deg, #38bdf8, #0ea5e9);
    color: #082f49;
    border: none;
    border-radius: 999px;
    cursor: pointer;
    font-weight: 800;
    box-shadow: 0 6px 0 #0369a1;
    touch-action: manipulation;
  }
  .big-btn:active {
    transform: translateY(4px);
    box-shadow: 0 2px 0 #0369a1;
  }

  .art {
    position: relative;
    width: min(70%, 300px);
    aspect-ratio: 2 / 1;
    border-radius: 14px;
    overflow: hidden;
    background: linear-gradient(135deg, #1d4ed8, #7c3aed);
    display: grid;
    place-items: center;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.4);
  }
  .art-fallback {
    font-size: 3rem;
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
    min-height: 0;
    margin: 0;
    border-radius: 0;
    box-shadow: none;
  }
  :global(.game-stage.is-fullscreen) .ui-right {
    margin-right: 192px;
  }
  @media (max-width: 560px) {
    :global(.game-stage.is-fullscreen) .ui-right {
      margin-right: 0;
      margin-top: 2.9rem;
    }
  }
</style>
