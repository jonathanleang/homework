<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import { muted, toggleMuted, sfx, confettiBurst } from './gameAudio.js'

  const base = import.meta.env.BASE_URL
  const HIGH_KEY = 'arcade.dig.high'

  const WIDTH = 9
  const HEIGHT = 40
  const MAX_HEARTS = 3
  const WALK_MS = 120
  const HOLD_DELAY_MS = 280
  const HOLD_REPEAT_MS = 140
  const SWIPE_PX = 24

  const CELL = {
    Dirt: 'dirt',
    Stone: 'stone',
    Cracked: 'cracked',
    Diamond: 'diamond',
    Fossil: 'fossil',
    Treasure: 'treasure',
    Lava: 'lava',
    Empty: 'empty'
  }

  const EMOJI = {
    [CELL.Stone]: '🪨',
    [CELL.Cracked]: '🪨',
    [CELL.Diamond]: '💎',
    [CELL.Fossil]: '🦴',
    [CELL.Treasure]: '💰',
    [CELL.Lava]: '🔥'
  }

  const LOOT = {
    [CELL.Diamond]: { points: 100, name: 'diamond' },
    [CELL.Fossil]: { points: 50, name: 'fossil' },
    [CELL.Treasure]: { points: 250, name: 'treasure' }
  }

  const START_MESSAGE = 'Tap where you want to dig. Find all 3 💎 — dodge the 🔥!'

  let state = 'playing'
  let grid = []
  let revealed = []
  let playerX = 0
  let playerY = 0
  let maxDepth = 0
  let hearts = MAX_HEARTS
  let steps = 0
  let score = 0
  let highScore = 0
  let newBest = false
  let found = { diamond: 0, fossil: 0, treasure: 0 }
  let message = START_MESSAGE
  let hurt = false
  let hurtTimer = null
  let artOk = true

  let walkTarget = null
  let walkTimer = null
  let holdTimer = null

  let cellSize = 36
  let viewRows = 11
  let playEl
  let boardEl
  let dpadEl
  let resizeObserver

  function randInt(min, maxExclusive) {
    return Math.floor(Math.random() * (maxExclusive - min)) + min
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v))
  }

  function inBounds(x, y) {
    return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT
  }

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

  const DIRS = [[0, 1], [-1, 0], [1, 0], [0, -1]]

  // Lava is the only thing you can't dig through, so check treasures can be reached around it.
  function reachable(g, sx, sy, tx, ty) {
    const seen = new Set([sy * WIDTH + sx])
    const queue = [[sx, sy]]
    while (queue.length) {
      const [x, y] = queue.shift()
      if (x === tx && y === ty) return true
      for (const [dx, dy] of DIRS) {
        const nx = x + dx
        const ny = y + dy
        const id = ny * WIDTH + nx
        if (!inBounds(nx, ny) || seen.has(id) || g[ny][nx] === CELL.Lava) continue
        seen.add(id)
        queue.push([nx, ny])
      }
    }
    return false
  }

  function placeLoot(g, type, count, minY, maxY) {
    const spots = []
    for (let n = 0; n < count; n += 1) {
      for (let tries = 0; tries < 60; tries += 1) {
        const x = randInt(0, WIDTH)
        const y = randInt(minY, maxY)
        if (g[y][x] === CELL.Dirt || g[y][x] === CELL.Stone) {
          g[y][x] = type
          spots.push({ x, y })
          break
        }
      }
    }
    return spots
  }

  function generate() {
    const startX = Math.floor(WIDTH / 2)
    for (;;) {
      const g = Array.from({ length: HEIGHT }, () => Array.from({ length: WIDTH }, () => CELL.Dirt))
      for (let y = 2; y < HEIGHT; y += 1) {
        for (let x = 0; x < WIDTH; x += 1) {
          const stoneChance = 0.08 + y * 0.002
          const lavaChance = 0.03 + y * 0.004
          const roll = Math.random()
          if (roll < stoneChance) g[y][x] = CELL.Stone
          else if (roll < stoneChance + lavaChance) g[y][x] = CELL.Lava
        }
      }
      g[0][startX] = CELL.Empty

      const loot = [
        ...placeLoot(g, CELL.Fossil, 2, 6, 18),
        ...placeLoot(g, CELL.Diamond, 2, 16, 30),
        ...placeLoot(g, CELL.Diamond, 1, 30, HEIGHT - 1),
        ...placeLoot(g, CELL.Treasure, 1, 32, HEIGHT - 1)
      ]
      if (loot.length < 6) continue
      if (loot.every((p) => reachable(g, startX, 0, p.x, p.y))) {
        grid = g
        revealed = Array.from({ length: HEIGHT }, () => Array.from({ length: WIDTH }, () => false))
        playerX = startX
        playerY = 0
        return
      }
    }
  }

  function newGame() {
    stopWalk()
    stopHold()
    generate()
    state = 'playing'
    hearts = MAX_HEARTS
    steps = 0
    score = 0
    maxDepth = 0
    newBest = false
    found = { diamond: 0, fossil: 0, treasure: 0 }
    message = START_MESSAGE
    revealAround()
  }

  // The detector points at the closest remaining diamond.
  function distToDiamond(px, py, g) {
    let best = Infinity
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        if (g[y][x] === CELL.Diamond) {
          best = Math.min(best, Math.abs(px - x) + Math.abs(py - y))
        }
      }
    }
    return best
  }

  // Lava radar: how close is the nearest lava (even hidden under dirt)?
  function lavaDistance(px, py, g) {
    let best = Infinity
    for (let y = Math.max(0, py - 3); y <= Math.min(HEIGHT - 1, py + 3); y += 1) {
      for (let x = Math.max(0, px - 3); x <= Math.min(WIDTH - 1, px + 3); x += 1) {
        if (g[y][x] === CELL.Lava) {
          best = Math.min(best, Math.abs(px - x) + Math.abs(py - y))
        }
      }
    }
    return best
  }

  function revealAround() {
    revealed[playerY][playerX] = true
    for (const [dx, dy] of DIRS) {
      const nx = playerX + dx
      const ny = playerY + dy
      if (inBounds(nx, ny)) revealed[ny][nx] = true
    }
    // Sensors ping any treasure you're very close to, even through dirt.
    for (let y = Math.max(0, playerY - 2); y <= Math.min(HEIGHT - 1, playerY + 2); y += 1) {
      for (let x = Math.max(0, playerX - 2); x <= Math.min(WIDTH - 1, playerX + 2); x += 1) {
        if (Math.abs(x - playerX) + Math.abs(y - playerY) <= 2 && LOOT[grid[y][x]]) revealed[y][x] = true
      }
    }
    revealed = revealed
  }

  function burstAt(x, y, opts) {
    if (!boardEl) return
    const top = clamp(playerY - Math.floor(viewRows / 2), 0, HEIGHT - viewRows)
    const row = y - top
    if (row < 0 || row >= viewRows) return
    confettiBurst(boardEl, { x: (x + 0.5) / WIDTH, y: (row + 0.5) / viewRows, spread: 0.32, size: 0.7, ...opts })
  }

  function flashHurt() {
    hurt = true
    clearTimeout(hurtTimer)
    hurtTimer = setTimeout(() => (hurt = false), 450)
  }

  function finish(won) {
    state = won ? 'won' : 'lost'
    stopWalk()
    stopHold()
    if (score > highScore) {
      highScore = score
      saveHigh(highScore)
      newBest = true
    }
    if (won) {
      sfx.fanfare()
      confettiBurst(boardEl, { count: 80, y: 0.4 })
      confettiBurst(boardEl, { count: 40, y: 0.3, emojis: ['💎', '✨', '🦴', '💰'] })
    } else {
      sfx.lose()
    }
  }

  // One action in a direction: dig dirt and move, chip stone, grab loot, or get burnt by lava.
  function step(dx, dy) {
    if (state !== 'playing') return 'end'
    const nx = playerX + dx
    const ny = playerY + dy
    if (!inBounds(nx, ny)) return 'blocked'

    const cell = grid[ny][nx]
    if (cell === CELL.Stone) {
      grid[ny][nx] = CELL.Cracked
      grid = grid
      sfx.crack()
      burstAt(nx, ny, { count: 7, colors: ['#9ca3af', '#6b7280', '#d1d5db'] })
      message = 'Crack! Hit the rock again to break it.'
      return 'dug'
    }
    if (cell === CELL.Cracked) {
      grid[ny][nx] = CELL.Empty
      grid = grid
      score += 2
      sfx.dig()
      burstAt(nx, ny, { count: 12, colors: ['#9ca3af', '#6b7280', '#e5e7eb'] })
      message = 'Smashed the rock! 💥'
      return 'dug'
    }
    if (cell === CELL.Lava) {
      hearts -= 1
      flashHurt()
      sfx.hurt()
      burstAt(nx, ny, { count: 18, colors: ['#ef4444', '#f97316', '#fbbf24'], emojis: ['🔥'] })
      if (hearts <= 0) {
        message = 'Too much lava! Game over.'
        finish(false)
      } else {
        message = `Ouch, lava! ${hearts} ${hearts === 1 ? 'life' : 'lives'} left.`
      }
      return 'hurt'
    }

    if (cell === CELL.Dirt) {
      grid[ny][nx] = CELL.Empty
      grid = grid
      score += 1
      sfx.dig()
      burstAt(nx, ny, { count: 8, colors: ['#92400e', '#78350f', '#a16207'] })
    }
    playerX = nx
    playerY = ny
    steps += 1
    maxDepth = Math.max(maxDepth, playerY)
    revealAround()

    if (LOOT[cell]) {
      const loot = LOOT[cell]
      score += loot.points
      found = { ...found, [loot.name]: found[loot.name] + 1 }
      grid[ny][nx] = CELL.Empty
      grid = grid
      const bursts = {
        diamond: { colors: ['#60a5fa', '#93c5fd', '#e0f2fe'], emojis: ['💎', '✨'] },
        fossil: { colors: ['#d6d3d1', '#a8a29e', '#f5f5f4'], emojis: ['🦴', '✨'] },
        treasure: { colors: ['#facc15', '#f59e0b', '#fde047'], emojis: ['💰', '✨'] }
      }
      sfx.sparkle()
      burstAt(nx, ny, { count: 26, ...bursts[loot.name] })
      if (loot.name === 'diamond' && found.diamond >= 3) {
        message = `All diamonds found at ${playerY}m deep! 💎`
        finish(true)
        return 'moved'
      }
      message = `You found a ${loot.name}! ${loot.name === 'diamond' ? '💎' : loot.name === 'fossil' ? '🦴' : '💰'} +${loot.points}`
    } else {
      message = detectorMessage()
    }

    // Radar beeps get scarier the closer the lava is.
    const ld = lavaDistance(playerX, playerY, grid)
    if (ld <= 1) sfx.alarm()
    else if (ld <= 2) sfx.beep()
    return 'moved'
  }

  function detectorMessage() {
    const d = distToDiamond(playerX, playerY, grid)
    if (d === Infinity) return 'All diamonds found!'
    if (d <= 2) return 'A diamond is right here! 💎'
    if (d <= 5) return 'Super hot! The detector is beeping like crazy.'
    if (d <= 9) return 'Warm... keep digging.'
    if (d <= 15) return 'Getting warmer.'
    return 'Cold. The diamond is far away.'
  }

  function manualMove(dx, dy) {
    stopWalk()
    step(dx, dy)
  }

  // Cost of stepping into a cell when auto-walking. Known lava is never walked into.
  function walkCost(x, y) {
    if (!revealed[y][x]) return 2
    const c = grid[y][x]
    if (c === CELL.Lava) return Infinity
    if (c === CELL.Stone) return 3
    if (c === CELL.Cracked) return 2
    if (c === CELL.Dirt) return 1.2
    return 1
  }

  // Dijkstra over the whole (small) grid; returns the first step toward the target.
  function nextStepToward(tx, ty) {
    const n = WIDTH * HEIGHT
    const dist = new Array(n).fill(Infinity)
    const prev = new Array(n).fill(-1)
    const done = new Array(n).fill(false)
    const start = playerY * WIDTH + playerX
    const goal = ty * WIDTH + tx
    dist[start] = 0

    for (;;) {
      let u = -1
      for (let i = 0; i < n; i += 1) {
        if (!done[i] && dist[i] < Infinity && (u === -1 || dist[i] < dist[u])) u = i
      }
      if (u === -1) return null
      if (u === goal) break
      done[u] = true
      const ux = u % WIDTH
      const uy = Math.floor(u / WIDTH)
      for (const [dx, dy] of DIRS) {
        const nx = ux + dx
        const ny = uy + dy
        if (!inBounds(nx, ny)) continue
        const v = ny * WIDTH + nx
        const alt = dist[u] + walkCost(nx, ny)
        if (alt < dist[v]) {
          dist[v] = alt
          prev[v] = u
        }
      }
    }

    let v = goal
    while (prev[v] !== start) v = prev[v]
    return { dx: (v % WIDTH) - playerX, dy: Math.floor(v / WIDTH) - playerY }
  }

  function walkTick() {
    if (state !== 'playing' || !walkTarget) return stopWalk()
    if (playerX === walkTarget.x && playerY === walkTarget.y) return stopWalk()
    const next = nextStepToward(walkTarget.x, walkTarget.y)
    if (!next) {
      message = "Can't dig there safely: there's lava in the way."
      return stopWalk()
    }
    step(next.dx, next.dy)
  }

  function startWalk(x, y) {
    walkTarget = { x, y }
    if (walkTimer) return
    walkTick()
    if (walkTarget) walkTimer = setInterval(walkTick, WALK_MS)
  }

  function stopWalk() {
    clearInterval(walkTimer)
    walkTimer = null
    walkTarget = null
  }

  function tapCell(x, y) {
    if (state !== 'playing') return
    if (x === playerX && y === playerY) return stopWalk()
    const dx = x - playerX
    const dy = y - playerY
    if (Math.abs(dx) + Math.abs(dy) === 1) return manualMove(dx, dy)
    if (revealed[y][x] && grid[y][x] === CELL.Lava) {
      message = "That's lava! Tap a safe spot instead."
      sfx.nope()
      return
    }
    startWalk(x, y)
  }

  // Board input: a short tap digs toward that cell, a swipe takes one step that way.
  let pointerStart = null

  function boardPointerDown(e) {
    if (e.button !== 0) return
    const el = e.target.closest('[data-x]')
    pointerStart = {
      id: e.pointerId,
      px: e.clientX,
      py: e.clientY,
      x: el ? Number(el.dataset.x) : null,
      y: el ? Number(el.dataset.y) : null
    }
  }

  function boardPointerUp(e) {
    const start = pointerStart
    pointerStart = null
    if (!start || start.id !== e.pointerId) return
    const mx = e.clientX - start.px
    const my = e.clientY - start.py
    if (Math.max(Math.abs(mx), Math.abs(my)) >= SWIPE_PX) {
      if (Math.abs(mx) > Math.abs(my)) manualMove(Math.sign(mx), 0)
      else manualMove(0, Math.sign(my))
      return
    }
    if (start.x !== null) tapCell(start.x, start.y)
  }

  function boardPointerCancel() {
    pointerStart = null
  }

  // D-pad: press to step, hold to keep digging.
  function holdStart(e, dx, dy) {
    e.preventDefault()
    stopHold()
    manualMove(dx, dy)
    holdTimer = setTimeout(function repeat() {
      manualMove(dx, dy)
      holdTimer = setTimeout(repeat, HOLD_REPEAT_MS)
    }, HOLD_DELAY_MS)
  }

  function stopHold() {
    clearTimeout(holdTimer)
    holdTimer = null
  }

  const KEY_DIRS = {
    ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
    ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
    ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
    ArrowUp: [0, -1], w: [0, -1], W: [0, -1]
  }

  function handleKeyDown(e) {
    const dir = KEY_DIRS[e.key]
    if (dir) {
      e.preventDefault()
      manualMove(dir[0], dir[1])
    } else if ((e.key === 'Enter' || e.key === ' ') && state !== 'playing') {
      e.preventDefault()
      newGame()
    }
  }

  // Size cells so the board and controls fit the screen without scrolling.
  function layout() {
    if (!playEl || !boardEl || !dpadEl) return
    const side = getComputedStyle(playEl).flexDirection === 'row'
    const gap = 12
    const boardChrome = 16
    const cellGap = 3
    const inFs = Boolean(playEl.closest('.game-stage.is-fullscreen'))
    const availW = playEl.clientWidth - (side ? dpadEl.offsetWidth + gap : 0)
    const rectTop = boardEl.getBoundingClientRect().top
    const boardTop = inFs ? Math.max(0, rectTop) : rectTop + window.scrollY
    const pagePad = inFs ? 12 : parseFloat(getComputedStyle(playEl.closest('main') ?? document.body).paddingBottom) || 0
    const availH = window.innerHeight - boardTop - (side ? 0 : dpadEl.offsetHeight + gap) - pagePad - 4

    const maxCell = inFs ? 76 : 60
    let size = Math.min((availW - boardChrome - cellGap * (WIDTH - 1)) / WIDTH, maxCell)
    let rows = Math.floor((availH - boardChrome + cellGap) / (size + cellGap))
    if (rows < 8) {
      rows = 8
      size = Math.min(size, (availH - boardChrome - cellGap * (rows - 1)) / rows)
    }
    viewRows = Math.min(rows, 15)
    cellSize = Math.max(22, Math.floor(size))
  }

  function buildView(g, r, px, py, top, rows, target) {
    const cells = []
    for (let y = top; y < top + rows; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        let cls = 'hidden'
        let emoji = ''
        if (x === px && y === py) {
          cls = 'player'
          emoji = '⛏️'
        } else if (r[y][x]) {
          const t = g[y][x]
          cls = t
          emoji = EMOJI[t] ?? ''
        }
        if (target && target.x === x && target.y === y) cls += ' target'
        cells.push({ x, y, cls, emoji })
      }
    }
    return cells
  }

  newGame()
  highScore = loadHigh()

  $: viewTop = clamp(playerY - Math.floor(viewRows / 2), 0, HEIGHT - viewRows)
  $: view = buildView(grid, revealed, playerX, playerY, viewTop, viewRows, walkTarget)
  $: radar = (() => {
    const d = lavaDistance(playerX, playerY, grid)
    if (d <= 1) return 3
    if (d <= 2) return 2
    return 1
  })()
  $: heat = (() => {
    const d = distToDiamond(playerX, playerY, grid)
    if (d <= 2) return 5
    if (d <= 5) return 4
    if (d <= 9) return 3
    if (d <= 15) return 2
    return 1
  })()

  onMount(async () => {
    await tick()
    layout()
    resizeObserver = new ResizeObserver(() => layout())
    resizeObserver.observe(playEl)
  })

  onDestroy(() => {
    stopWalk()
    stopHold()
    clearTimeout(hurtTimer)
    resizeObserver?.disconnect()
  })
</script>

<svelte:window on:keydown={handleKeyDown} on:resize={layout} on:pointerup={stopHold} on:blur={stopHold} />

<section class="game" style="--cell: {cellSize}px; --cols: {WIDTH}">
  <div class="art-strip">
    <div class="art-fallback">⛏️ 💎 🦴 💰 🌋</div>
    {#if artOk}
      <img src="{base}art/art-digging.png" alt="" on:error={() => (artOk = false)} />
    {/if}
  </div>

  <header class="hud">
    <div class="title">
      <h1>Digging Game</h1>
      <p class="msg" class:bad={hurt}>{message}</p>
    </div>
    <div class="stats">
      <span class="hearts" aria-label="{hearts} lives">
        {'❤️'.repeat(Math.max(0, hearts))}{'🤍'.repeat(MAX_HEARTS - Math.max(0, hearts))}
      </span>
      <span class="depth" title="depth">{playerY}m{#if maxDepth > playerY}<small> (max {maxDepth}m)</small>{/if}</span>
      <span class="score" title="score">⭐ {score}</span>
      <span class="detector" title="Diamond detector {heat} of 5" aria-label="Diamond detector {heat} of 5">
        💎
        {#each [1, 2, 3, 4, 5] as i}
          <i class:on={i <= heat}></i>
        {/each}
      </span>
      <span class="radar r{radar}" title="Lava radar" aria-label="Lava radar level {radar}">
        🌋 <b></b>
      </span>
      <button class="icon-btn" on:click={toggleMuted} aria-label="toggle sound">{$muted ? '🔇' : '🔊'}</button>
      <button class="restart" on:click={newGame}>↻ New</button>
    </div>
    <div class="loot">
      <span class:got={found.diamond >= 3}>💎 {found.diamond}/3</span>
      <span>🦴 {found.fossil}/2</span>
      <span>💰 {found.treasure}/1</span>
      <span class="best">Best: {highScore}</span>
    </div>
  </header>

  <div class="play" bind:this={playEl}>
    <div class="board-wrap">
      <div
        class="board"
        class:hurt
        class:danger={radar === 3 && state === 'playing'}
        bind:this={boardEl}
        role="application"
        aria-label="Dig site: tap a square to dig toward it, or swipe to dig one step"
        on:pointerdown={boardPointerDown}
        on:pointerup={boardPointerUp}
        on:pointercancel={boardPointerCancel}
        on:contextmenu|preventDefault
      >
        {#each view as c}
          <div
            class="cell {c.cls}"
            style="--depth: {c.y / HEIGHT}"
            data-x={c.x}
            data-y={c.y}
          >{c.emoji}</div>
        {/each}
      </div>

      {#if state !== 'playing'}
        <div class="overlay">
          <div class="result">
            <div class="big">{state === 'won' ? '💎' : '🔥'}</div>
            <h2>{state === 'won' ? 'You found them all!' : 'Game over'}</h2>
            <p>
              {state === 'won'
                ? `${playerY}m deep in ${steps} moves`
                : 'The lava got you this time.'}
            </p>
            <p class="final-score">Score: {score}{#if newBest} — 🎉 New best!{/if}</p>
            <p>Best: {highScore} · Loot: 💎{found.diamond} 🦴{found.fossil} 💰{found.treasure}</p>
            <button class="play-again" on:click={newGame}>Play again</button>
          </div>
        </div>
      {/if}
    </div>

    <div class="dpad" bind:this={dpadEl} aria-label="controls">
      <button class="control up" on:pointerdown={(e) => holdStart(e, 0, -1)} on:pointerleave={stopHold} on:pointercancel={stopHold} on:contextmenu|preventDefault aria-label="dig up">▲</button>
      <button class="control left" on:pointerdown={(e) => holdStart(e, -1, 0)} on:pointerleave={stopHold} on:pointercancel={stopHold} on:contextmenu|preventDefault aria-label="dig left">◀</button>
      <button class="control down" on:pointerdown={(e) => holdStart(e, 0, 1)} on:pointerleave={stopHold} on:pointercancel={stopHold} on:contextmenu|preventDefault aria-label="dig down">▼</button>
      <button class="control right" on:pointerdown={(e) => holdStart(e, 1, 0)} on:pointerleave={stopHold} on:pointercancel={stopHold} on:contextmenu|preventDefault aria-label="dig right">▶</button>
    </div>
  </div>
</section>

<style>
  .game {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: .6rem;
    justify-items: center;
    width: 100%;
    max-width: 900px;
    margin: 0 auto;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }
  .art-strip {
    position: relative;
    width: 100%;
    height: clamp(56px, 11vh, 100px);
    border-radius: 14px;
    overflow: hidden;
    background: linear-gradient(90deg, #78350f, #b45309 50%, #7f1d1d);
    display: grid;
    place-items: center;
    box-shadow: 0 6px 14px rgba(0, 0, 0, 0.25);
  }
  .art-fallback {
    font-size: clamp(1.6rem, 5vw, 2.4rem);
    letter-spacing: .3em;
  }
  .art-strip img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .hud {
    width: 100%;
    box-sizing: border-box;
    /* leave room for the fixed home button */
    padding-left: 3.5rem;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: .4rem 1rem;
    text-align: left;
  }
  .title {
    display: grid;
    gap: .2rem;
    min-width: 0;
    flex: 1 1 14rem;
  }
  .title h1 {
    margin: 0;
    font-size: 1.4rem;
    line-height: 1.2;
  }
  .msg {
    margin: 0;
    min-height: 2.6em;
    font-size: .95rem;
    line-height: 1.3;
    opacity: 0.9;
  }
  .msg.bad {
    color: #ef4444;
    opacity: 1;
  }
  .stats {
    display: flex;
    align-items: center;
    gap: .6rem;
    flex-wrap: wrap;
    font-variant-numeric: tabular-nums;
  }
  .hearts {
    letter-spacing: 1px;
  }
  .depth {
    font-weight: 600;
  }
  .depth small {
    font-weight: 400;
    opacity: .7;
  }
  .score {
    font-weight: 700;
  }
  .detector {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }
  .detector i {
    display: inline-block;
    width: 6px;
    height: 14px;
    border-radius: 2px;
    background: rgba(127, 127, 127, 0.3);
  }
  .detector i.on {
    background: linear-gradient(#60a5fa, #a855f7);
  }
  .radar {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: .9rem;
  }
  .radar b {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #22c55e;
  }
  .radar.r2 b {
    background: #f59e0b;
  }
  .radar.r3 b {
    background: #ef4444;
    animation: radarBlink 0.5s steps(2, start) infinite;
  }
  @keyframes radarBlink {
    50% { opacity: 0.2; }
  }
  .loot {
    width: 100%;
    display: flex;
    gap: .9rem;
    flex-wrap: wrap;
    font-size: .95rem;
    font-weight: 600;
    color: #374151;
  }
  .loot .got {
    color: #2563eb;
  }
  .loot .best {
    margin-left: auto;
    font-weight: 700;
    color: #92400e;
  }
  .restart,
  .play-again {
    padding: .45rem .85rem;
    border-radius: .6rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    color: #111827;
    font: inherit;
    cursor: pointer;
    touch-action: manipulation;
  }
  .icon-btn {
    padding: .35rem .5rem;
    border-radius: .6rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    cursor: pointer;
    font-size: .95rem;
    line-height: 1;
  }

  .play {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    width: 100%;
  }
  @media (orientation: landscape) and (min-width: 640px) {
    .play {
      flex-direction: row;
      justify-content: center;
      align-items: center;
    }
  }
  .board-wrap {
    position: relative;
  }
  .board {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--cols), var(--cell));
    grid-auto-rows: var(--cell);
    gap: 3px;
    padding: 6px;
    border-radius: 14px;
    border: 2px solid #111827;
    background: #0b1220;
    touch-action: none;
    cursor: pointer;
    transition: box-shadow .2s;
  }
  .board.hurt {
    box-shadow: 0 0 0 4px rgba(239, 68, 68, 0.7);
    animation: shake .3s;
  }
  .board.danger {
    animation: dangerPulse 0.9s ease-in-out infinite;
  }
  @keyframes dangerPulse {
    0%, 100% { box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.25); }
    50% { box-shadow: 0 0 18px 4px rgba(239, 68, 68, 0.65); }
  }
  @keyframes shake {
    25% { transform: translateX(-4px); }
    75% { transform: translateX(4px); }
  }
  .cell {
    display: grid;
    place-items: center;
    border-radius: calc(var(--cell) * 0.2);
    font-size: calc(var(--cell) * 0.6);
    line-height: 1;
    border: 1px solid rgba(255, 255, 255, 0.08);
    box-sizing: border-box;
  }
  .cell.hidden {
    /* darker the deeper you go */
    background: hsl(28, 35%, calc(26% - var(--depth) * 14%));
    border-color: rgba(0, 0, 0, 0.25);
  }
  .cell.dirt {
    background: hsl(28, 45%, calc(38% - var(--depth) * 14%));
    border-color: rgba(255, 255, 255, 0.12);
  }
  .cell.empty {
    background: rgba(255, 255, 255, 0.03);
  }
  .cell.stone {
    background: #4b5563;
  }
  .cell.cracked {
    background: #374151;
    opacity: .7;
    border-style: dashed;
    border-color: rgba(255, 255, 255, 0.4);
  }
  .cell.lava {
    background: rgba(220, 38, 38, 0.35);
    border-color: rgba(248, 113, 113, 0.7);
    animation: lavaGlow 1s ease-in-out infinite alternate;
  }
  @keyframes lavaGlow {
    to { background: rgba(220, 38, 38, 0.55); }
  }
  .cell.diamond {
    background: rgba(59, 130, 246, 0.3);
    border-color: rgba(96, 165, 250, 0.9);
    animation: glow 1.2s ease-in-out infinite alternate;
  }
  .cell.fossil {
    background: rgba(168, 162, 158, 0.3);
    border-color: rgba(214, 211, 209, 0.8);
  }
  .cell.treasure {
    background: rgba(250, 204, 21, 0.25);
    border-color: rgba(250, 204, 21, 0.9);
    animation: glow 1.2s ease-in-out infinite alternate;
  }
  @keyframes glow {
    to { box-shadow: 0 0 calc(var(--cell) * 0.3) rgba(96, 165, 250, 0.8); }
  }
  .cell.player {
    background: rgba(34, 197, 94, 0.3);
    border-color: rgba(74, 222, 128, 0.9);
  }
  .cell.target {
    outline: 2px dashed #facc15;
    outline-offset: -3px;
  }

  .overlay {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgba(11, 18, 32, 0.75);
    border-radius: 14px;
    z-index: 5;
  }
  .result {
    display: grid;
    gap: .4rem;
    justify-items: center;
    color: #f9fafb;
    padding: 1rem;
    text-align: center;
  }
  .result h2 {
    margin: 0;
    color: #f9fafb;
  }
  .result p {
    margin: 0;
  }
  .final-score {
    font-weight: 800;
    color: #fde047;
    font-size: 1.15rem;
  }
  .big {
    font-size: 3rem;
    line-height: 1;
  }
  .play-again {
    margin-top: .4rem;
    font-size: 1.1rem;
    padding: .6rem 1.2rem;
  }

  .dpad {
    display: grid;
    grid-template-columns: repeat(3, 3.6rem);
    grid-template-rows: repeat(2, 3.6rem);
    grid-template-areas:
      ". up ."
      "left down right";
    gap: .4rem;
    flex: none;
  }
  @media (orientation: landscape) and (min-width: 640px) {
    .dpad {
      grid-template-rows: repeat(3, 3.6rem);
      grid-template-areas:
        ". up ."
        "left . right"
        ". down .";
    }
  }
  .control {
    border-radius: 999px;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    color: #111827;
    font-size: 1.4rem;
    line-height: 1;
    padding: 0;
    cursor: pointer;
    touch-action: none;
    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
  }
  .control:active {
    transform: scale(0.94);
    background: #f3f4f6;
  }
  .up { grid-area: up; }
  .left { grid-area: left; }
  .down { grid-area: down; }
  .right { grid-area: right; }

  :global(.game-stage.is-fullscreen) .game,
  :global(.game-stage.fill-parent) .game {
    width: 100%;
    max-width: none;
    height: 100%;
    min-height: 100%;
    padding: 0.5rem 1rem;
    box-sizing: border-box;
    align-content: start;
  }
  :global(.game-stage.is-fullscreen) .art-strip {
    height: 44px;
    max-width: 720px;
  }
  :global(.game-stage.is-fullscreen) .hud {
    padding-left: 0;
    padding-right: 170px;
  }
</style>
