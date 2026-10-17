<script>
  import { onMount, onDestroy, tick } from 'svelte'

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
    Lava: 'lava',
    Empty: 'empty'
  }

  const EMOJI = {
    [CELL.Stone]: '🪨',
    [CELL.Cracked]: '🪨',
    [CELL.Diamond]: '💎',
    [CELL.Lava]: '🔥'
  }

  const START_MESSAGE = 'Tap where you want to dig. Find the 💎 and dodge the 🔥!'

  let state = 'playing'
  let grid = []
  let revealed = []
  let playerX = 0
  let playerY = 0
  let diamondPos = { x: 0, y: 0 }
  let hearts = MAX_HEARTS
  let steps = 0
  let message = START_MESSAGE
  let hurt = false
  let hurtTimer = null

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

  const DIRS = [[0, 1], [-1, 0], [1, 0], [0, -1]]

  // Lava is the only thing you can't dig through, so check the diamond can be reached around it.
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

  function generate() {
    const startX = Math.floor(WIDTH / 2)
    for (;;) {
      const g = Array.from({ length: HEIGHT }, () => Array.from({ length: WIDTH }, () => CELL.Dirt))
      const dy = randInt(Math.floor(HEIGHT * 0.4), HEIGHT - 1)
      const dx = randInt(0, WIDTH)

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
      g[dy][dx] = CELL.Diamond

      if (reachable(g, startX, 0, dx, dy)) {
        grid = g
        revealed = Array.from({ length: HEIGHT }, () => Array.from({ length: WIDTH }, () => false))
        diamondPos = { x: dx, y: dy }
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
    message = START_MESSAGE
    revealAround()
  }

  function revealAround() {
    revealed[playerY][playerX] = true
    for (const [dx, dy] of DIRS) {
      const nx = playerX + dx
      const ny = playerY + dy
      if (inBounds(nx, ny)) revealed[ny][nx] = true
    }
    // The detector pings the diamond once you're very close.
    if (distToDiamond() <= 2) revealed[diamondPos.y][diamondPos.x] = true
    revealed = revealed
  }

  function distToDiamond() {
    return Math.abs(playerX - diamondPos.x) + Math.abs(playerY - diamondPos.y)
  }

  function flashHurt() {
    hurt = true
    clearTimeout(hurtTimer)
    hurtTimer = setTimeout(() => (hurt = false), 450)
  }

  // One action in a direction: dig dirt and move, chip stone, or get burnt by lava.
  function step(dx, dy) {
    if (state !== 'playing') return 'end'
    const nx = playerX + dx
    const ny = playerY + dy
    if (!inBounds(nx, ny)) return 'blocked'

    const cell = grid[ny][nx]
    if (cell === CELL.Stone) {
      grid[ny][nx] = CELL.Cracked
      grid = grid
      message = 'Crack! Hit the rock again to break it.'
      return 'dug'
    }
    if (cell === CELL.Cracked) {
      grid[ny][nx] = CELL.Empty
      grid = grid
      message = 'Smashed the rock! 💥'
      return 'dug'
    }
    if (cell === CELL.Lava) {
      hearts -= 1
      flashHurt()
      if (hearts <= 0) {
        state = 'lost'
        message = 'Too much lava! Game over.'
        stopWalk()
        stopHold()
      } else {
        message = `Ouch, lava! ${hearts} ${hearts === 1 ? 'life' : 'lives'} left.`
      }
      return 'hurt'
    }

    if (cell === CELL.Dirt) {
      grid[ny][nx] = CELL.Empty
      grid = grid
    }
    playerX = nx
    playerY = ny
    steps += 1
    revealAround()

    if (cell === CELL.Diamond) {
      state = 'won'
      message = `You found the diamond at ${playerY}m deep! 💎`
      stopWalk()
      stopHold()
    } else {
      message = detectorMessage()
    }
    return 'moved'
  }

  function detectorMessage() {
    const d = distToDiamond()
    if (d <= 2) return 'The diamond is right here! 💎'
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
    const availW = playEl.clientWidth - (side ? dpadEl.offsetWidth + gap : 0)
    const boardTop = boardEl.getBoundingClientRect().top + window.scrollY
    const pagePad = parseFloat(getComputedStyle(playEl.closest('main') ?? document.body).paddingBottom) || 0
    const availH = window.innerHeight - boardTop - (side ? 0 : dpadEl.offsetHeight + gap) - pagePad - 4

    let size = Math.min((availW - boardChrome - cellGap * (WIDTH - 1)) / WIDTH, 60)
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

  $: viewTop = clamp(playerY - Math.floor(viewRows / 2), 0, HEIGHT - viewRows)
  $: view = buildView(grid, revealed, playerX, playerY, viewTop, viewRows, walkTarget)
  $: heat = (() => {
    const d = Math.abs(playerX - diamondPos.x) + Math.abs(playerY - diamondPos.y)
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
  <header class="hud">
    <div class="title">
      <h1>Digging Game</h1>
      <p class="msg" class:bad={hurt}>{message}</p>
    </div>
    <div class="stats">
      <span class="hearts" aria-label="{hearts} lives">
        {'❤️'.repeat(Math.max(0, hearts))}{'🤍'.repeat(MAX_HEARTS - Math.max(0, hearts))}
      </span>
      <span class="depth">{playerY}m</span>
      <span class="detector" aria-label="Diamond detector {heat} of 5">
        💎
        {#each [1, 2, 3, 4, 5] as i}
          <i class:on={i <= heat}></i>
        {/each}
      </span>
      <button class="restart" on:click={newGame}>↻ New</button>
    </div>
  </header>

  <div class="play" bind:this={playEl}>
    <div class="board-wrap">
      <div
        class="board"
        class:hurt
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
            <h2>{state === 'won' ? 'You found it!' : 'Game over'}</h2>
            <p>{state === 'won' ? `${playerY}m deep in ${steps} moves` : 'The lava got you this time.'}</p>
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
    gap: .75rem;
    justify-items: center;
    width: 100%;
    max-width: 900px;
    margin: 0 auto;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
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
    gap: .5rem 1rem;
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
    min-width: 2.5em;
    font-weight: 600;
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
  }
  .cell.diamond {
    background: rgba(59, 130, 246, 0.3);
    border-color: rgba(96, 165, 250, 0.9);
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
</style>
