<script>
  import { onMount, onDestroy } from 'svelte'
  import { muted, toggleMuted, sfx, confettiBurst } from './gameAudio.js'

  const base = import.meta.env.BASE_URL
  const SCORES_KEY = 'arcade.ttt.scores'

  const WIN_LINES = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6]
  ]

  const TOKEN_SETS = [
    { id: 'animals', tokens: ['🐶', '🐱'], name: 'Pets' },
    { id: 'space', tokens: ['🚀', '⭐'], name: 'Space' },
    { id: 'classic', tokens: ['X', 'O'], name: 'Classic' }
  ]

  const DIFFICULTIES = [
    { id: 'easy', name: 'Easy' },
    { id: 'medium', name: 'Medium' },
    { id: 'hard', name: 'Unbeatable' }
  ]

  /** @type {('X'|'O'|null)[]} */
  let board = Array(9).fill(null)
  /** @type {'X'|'O'} */
  let turn = 'X'
  /** @type {'X'|'O'|'draw'|null} */
  let result = null
  /** @type {number[]} */
  let winLine = []

  let mode = 'ai' // 'ai' | '2p'
  let difficulty = 'medium'
  let tokenSetId = 'animals'
  let thinking = false
  let thinkTimer = null
  let scores = { ai: { p1: 0, p2: 0, d: 0 }, '2p': { p1: 0, p2: 0, d: 0 } }
  let boardEl
  let artOk = true

  $: tokens = (TOKEN_SETS.find((t) => t.id === tokenSetId) || TOKEN_SETS[0]).tokens
  $: p1Name = mode === 'ai' ? 'You' : tokens[0]
  $: p2Name = mode === 'ai' ? 'AI' : tokens[1]

  function computeWinner(b) {
    for (const line of WIN_LINES) {
      const [a, c, d] = line
      if (b[a] && b[a] === b[c] && b[a] === b[d]) return { winner: b[a], line }
    }
    if (b.every((x) => x)) return { winner: 'draw', line: [] }
    return { winner: null, line: [] }
  }

  function display(mark) {
    if (mark === 'X') return tokens[0]
    if (mark === 'O') return tokens[1]
    return ''
  }

  function loadScores() {
    try {
      const s = JSON.parse(localStorage.getItem(SCORES_KEY) || 'null')
      if (s && s.ai && s['2p']) return s
    } catch {
      /* ignore */
    }
    return { ai: { p1: 0, p2: 0, d: 0 }, '2p': { p1: 0, p2: 0, d: 0 } }
  }

  function saveScores() {
    try {
      localStorage.setItem(SCORES_KEY, JSON.stringify(scores))
    } catch {
      /* ignore */
    }
  }

  function reset() {
    clearTimeout(thinkTimer)
    board = Array(9).fill(null)
    turn = 'X'
    result = null
    winLine = []
    thinking = false
  }

  function resetScores() {
    scores = { ...scores, [mode]: { p1: 0, p2: 0, d: 0 } }
    saveScores()
    sfx.click()
  }

  function setMode(m) {
    mode = m
    sfx.click()
    reset()
  }

  function setDifficulty(d) {
    difficulty = d
    sfx.click()
    reset()
  }

  function setTokens(t) {
    tokenSetId = t
    sfx.click()
    reset()
  }

  function availableMoves(b) {
    const moves = []
    for (let i = 0; i < b.length; i += 1) if (!b[i]) moves.push(i)
    return moves
  }

  function randomMove(b) {
    const moves = availableMoves(b)
    if (!moves.length) return null
    return moves[Math.floor(Math.random() * moves.length)]
  }

  // Medium: take a win, block a loss, grab the center, otherwise wander.
  function mediumMove(b) {
    for (const i of availableMoves(b)) {
      b[i] = 'O'
      const w = computeWinner(b).winner
      b[i] = null
      if (w === 'O') return i
    }
    for (const i of availableMoves(b)) {
      b[i] = 'X'
      const w = computeWinner(b).winner
      b[i] = null
      if (w === 'X') return i
    }
    if (!b[4]) return 4
    return randomMove(b)
  }

  function minimax(b, isMax, depth) {
    const w = computeWinner(b).winner
    if (w === 'O') return 10 - depth
    if (w === 'X') return depth - 10
    if (w === 'draw') return 0
    let best = isMax ? -Infinity : Infinity
    for (const i of availableMoves(b)) {
      b[i] = isMax ? 'O' : 'X'
      const s = minimax(b, !isMax, depth + 1)
      b[i] = null
      best = isMax ? Math.max(best, s) : Math.min(best, s)
    }
    return best
  }

  function unbeatableMove(b) {
    let bestScore = -Infinity
    let move = null
    for (const i of availableMoves(b)) {
      b[i] = 'O'
      const s = minimax(b, false, 0)
      b[i] = null
      if (s > bestScore) {
        bestScore = s
        move = i
      }
    }
    return move
  }

  function place(i, player) {
    if (board[i] || result) return
    board[i] = player
    board = board
    sfx.pop()
    const w = computeWinner(board)
    result = w.winner
    winLine = w.line
    if (result) {
      finishRound()
    } else {
      turn = player === 'X' ? 'O' : 'X'
    }
  }

  function finishRound() {
    const s = { ...scores[mode] }
    if (result === 'draw') {
      s.d += 1
      sfx.nope()
    } else if (result === 'X') {
      s.p1 += 1
      celebrate()
    } else {
      s.p2 += 1
      if (mode === 'ai') sfx.lose()
      else celebrate()
    }
    scores = { ...scores, [mode]: s }
    saveScores()
  }

  function celebrate() {
    sfx.win()
    setTimeout(() => confettiBurst(boardEl, { count: 70, y: 0.4, emojis: ['🎉', '⭐', '🏆'] }), 350)
  }

  function tap(i) {
    if (thinking || result || board[i]) return
    if (mode === 'ai' && turn === 'O') return
    place(i, turn)
  }

  function scheduleComputer() {
    if (mode !== 'ai' || result || turn !== 'O' || thinking) return
    thinking = true
    thinkTimer = setTimeout(() => {
      const b = [...board]
      let i
      if (difficulty === 'easy') i = randomMove(b)
      else if (difficulty === 'medium') i = mediumMove(b)
      else i = unbeatableMove(b)
      thinking = false
      if (i !== null && i !== undefined) place(i, 'O')
    }, 400 + Math.random() * 350)
  }

  $: if (mode === 'ai' && turn === 'O' && !result && !thinking) scheduleComputer()

  // Animated strike-through line across the winning cells.
  $: lineStyle = (() => {
    if (!winLine.length) return ''
    const a = winLine[0]
    const c = winLine[2]
    const ax = ((a % 3) + 0.5) * (100 / 3)
    const ay = (Math.floor(a / 3) + 0.5) * (100 / 3)
    const cx = ((c % 3) + 0.5) * (100 / 3)
    const cy = (Math.floor(c / 3) + 0.5) * (100 / 3)
    const angle = (Math.atan2(cy - ay, cx - ax) * 180) / Math.PI
    const len = Math.hypot(cx - ax, cy - ay)
    return `left: ${ax}%; top: ${ay}%; width: ${len}%; transform: rotate(${angle}deg);`
  })()

  function handleKeydown(e) {
    const n = parseInt(e.key, 10)
    if (n >= 1 && n <= 9) {
      tap(n - 1)
    } else if ((e.key === 'Enter' || e.key === ' ') && result) {
      e.preventDefault()
      reset()
    }
  }

  onMount(() => {
    scores = loadScores()
    reset()
    window.addEventListener('keydown', handleKeydown)
  })

  onDestroy(() => {
    clearTimeout(thinkTimer)
    window.removeEventListener('keydown', handleKeydown)
  })
</script>

<div class="ttt-root">
<header class="header">
  <div class="art-strip">
    <div class="art-fallback">🐶 ❌ ⭕ 🚀 🏆</div>
    {#if artOk}
      <img src="{base}art/art-arcade.png" alt="" on:error={() => (artOk = false)} />
    {/if}
  </div>

  <div class="title-row">
    <h1>Tic Tac Toe</h1>
    <button class="mute" on:click={toggleMuted} aria-label="toggle sound">{$muted ? '🔇' : '🔊'}</button>
  </div>
  <p class="subtitle">Get 3 in a row to win</p>

  <div class="controls">
    <div class="pill-row" role="group" aria-label="game mode">
      <button class="pill" class:on={mode === 'ai'} on:click={() => setMode('ai')}>🤖 vs AI</button>
      <button class="pill" class:on={mode === '2p'} on:click={() => setMode('2p')}>👥 2 Players</button>
    </div>
    {#if mode === 'ai'}
      <div class="pill-row" role="group" aria-label="difficulty">
        {#each DIFFICULTIES as d (d.id)}
          <button class="pill small" class:on={difficulty === d.id} on:click={() => setDifficulty(d.id)}>{d.name}</button>
        {/each}
      </div>
    {/if}
    <div class="pill-row" role="group" aria-label="tokens">
      {#each TOKEN_SETS as t (t.id)}
        <button class="pill small" class:on={tokenSetId === t.id} on:click={() => setTokens(t.id)}>
          {t.tokens[0]} vs {t.tokens[1]}
        </button>
      {/each}
    </div>
  </div>

  <div class="scoreboard" aria-label="scoreboard">
    <div class="score p1"><span class="who">{tokens[0]} {p1Name}</span><b>{scores[mode].p1}</b></div>
    <div class="score d"><span class="who">Draws</span><b>{scores[mode].d}</b></div>
    <div class="score p2"><span class="who">{tokens[1]} {p2Name}</span><b>{scores[mode].p2}</b></div>
    <button class="reset-scores" on:click={resetScores} title="reset scores">↺</button>
  </div>

  <div class="status" aria-live="polite">
    {#if result === 'X'}
      <strong>{tokens[0]} {p1Name} win{mode === 'ai' ? '' : 's'}! 🎉</strong>
    {:else if result === 'O'}
      <strong>{tokens[1]} {p2Name} win{mode === 'ai' ? 's' : ''}! 🎉</strong>
    {:else if result === 'draw'}
      <strong>It's a draw! 🤝</strong>
    {:else if mode === 'ai' && turn === 'O'}
      <strong>{tokens[1]} AI is thinking…</strong>
    {:else}
      <strong>{display(turn)} {mode === 'ai' ? 'Your' : `${turn === 'X' ? p1Name : p2Name}'s`} turn</strong>
    {/if}
  </div>
  <button class="btn" on:click={reset}>New round</button>
</header>

<section class="wrap">
  <div class="board" bind:this={boardEl} role="grid" aria-label="tic tac toe board">
    {#each board as cell, i (i)}
      <button
        class="cell"
        class:win={winLine.includes(i)}
        on:click={() => tap(i)}
        disabled={!!result || board[i] !== null || thinking || (mode === 'ai' && turn === 'O')}
        aria-label={`cell ${i + 1}${cell ? ` ${display(cell)}` : ''}`}
      >
        {#key cell}
          <span class="mark" class:placed={!!cell}>{display(cell)}</span>
        {/key}
        <span class="cell-num">{i + 1}</span>
      </button>
    {/each}
    {#if winLine.length}
      <div class="strike" style={lineStyle}></div>
    {/if}
  </div>
</section>
</div>

<style>
  .ttt-root {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    box-sizing: border-box;
  }
  .header {
    display: grid;
    gap: 0.5rem;
    text-align: center;
    justify-items: center;
  }
  .art-strip {
    position: relative;
    width: min(100%, 560px);
    height: clamp(56px, 11vh, 100px);
    border-radius: 14px;
    overflow: hidden;
    background: linear-gradient(90deg, #0ea5e9, #6366f1 55%, #a855f7);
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
  .title-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
  .title-row h1 {
    margin: 0;
  }
  .mute {
    background: #f3f4f6;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    font-size: 0.95rem;
    padding: 3px 7px;
    cursor: pointer;
  }
  .subtitle {
    color: #374151;
    margin: 0;
  }
  .controls {
    display: grid;
    gap: 0.4rem;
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
  .pill.small {
    font-size: 0.85rem;
    padding: 0.35rem 0.7rem;
  }
  .pill.on {
    border-color: #6366f1;
    background: #e0e7ff;
    color: #3730a3;
  }
  .scoreboard {
    display: flex;
    align-items: stretch;
    gap: 0.5rem;
    margin-top: 0.2rem;
  }
  .score {
    display: grid;
    gap: 0.1rem;
    min-width: 4.6rem;
    padding: 0.35rem 0.6rem;
    border-radius: 0.7rem;
    border: 1.5px solid #e5e7eb;
    background: #ffffff;
  }
  .score .who {
    font-size: 0.78rem;
    color: #6b7280;
    white-space: nowrap;
  }
  .score b {
    font-size: 1.25rem;
    color: #111827;
  }
  .score.p1 {
    border-color: #93c5fd;
    background: #eff6ff;
  }
  .score.p2 {
    border-color: #fda4af;
    background: #fff1f2;
  }
  .reset-scores {
    border: 1.5px solid #e5e7eb;
    background: #f9fafb;
    color: #374151;
    border-radius: 0.7rem;
    padding: 0 0.6rem;
    cursor: pointer;
    font-size: 1rem;
  }
  .status {
    margin-top: 0.15rem;
    min-height: 1.5em;
    font-size: clamp(1rem, 1vw + 0.9rem, 1.25rem);
    color: #111827;
  }
  .btn {
    padding: 0.55rem 1.1rem;
    border-radius: 999px;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;
  }
  .btn:active {
    transform: scale(0.98);
  }

  .wrap {
    display: grid;
    place-items: center;
    padding-top: 0.5rem;
  }
  .board {
    position: relative;
    width: min(420px, 92vw);
    aspect-ratio: 1 / 1;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .cell {
    position: relative;
    border-radius: 16px;
    border: 2px solid #e5e7eb;
    background: linear-gradient(180deg, #ffffff, #f8fafc);
    box-shadow: 0 8px 14px -12px rgba(0, 0, 0, 0.25);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: transform 0.08s ease, border-color 0.2s ease, background 0.2s ease;
    touch-action: manipulation;
  }
  .cell:hover:not(:disabled) {
    border-color: #c7d2fe;
    background: linear-gradient(180deg, #ffffff, #eef2ff);
  }
  .cell:active:not(:disabled) {
    transform: scale(0.97);
  }
  .cell:disabled {
    cursor: default;
  }
  .cell-num {
    position: absolute;
    top: 4px;
    left: 8px;
    font-size: 0.7rem;
    color: #d1d5db;
    font-weight: 700;
  }
  .mark {
    font-size: clamp(2.25rem, 8vw, 4.25rem);
    font-weight: 900;
    line-height: 1;
    color: #111827;
  }
  .mark.placed {
    animation: place 0.25s cubic-bezier(0.2, 1.6, 0.4, 1);
  }
  @keyframes place {
    from { transform: scale(0.2); }
    to { transform: scale(1); }
  }
  .win {
    border-color: #22c55e;
    background: linear-gradient(180deg, #dcfce7, #bbf7d0);
    animation: winPulse 0.7s ease-in-out infinite alternate;
  }
  @keyframes winPulse {
    to { box-shadow: 0 0 18px rgba(34, 197, 94, 0.55); }
  }
  .strike {
    position: absolute;
    height: 10px;
    margin-top: -5px;
    border-radius: 999px;
    background: linear-gradient(90deg, #22c55e, #86efac);
    box-shadow: 0 0 12px rgba(34, 197, 94, 0.8);
    transform-origin: left center;
    animation: strike 0.45s cubic-bezier(0.2, 0.8, 0.3, 1) both;
    pointer-events: none;
    z-index: 5;
  }
  @keyframes strike {
    from { scale: 0 1; }
    to { scale: 1 1; }
  }

  :global(.game-stage.is-fullscreen) .ttt-root,
  :global(.game-stage.fill-parent) .ttt-root {
    width: 100%;
    height: 100%;
    min-height: 100%;
    justify-content: center;
    padding: 0.75rem 1.25rem;
    gap: 1rem;
  }
  :global(.game-stage.is-fullscreen) .art-strip {
    height: 44px;
    max-width: 440px;
  }
  :global(.game-stage.is-fullscreen) .board {
    width: min(500px, 82vw, calc(100dvh - 300px));
  }
  @media (min-width: 860px) {
    :global(.game-stage.is-fullscreen) .ttt-root {
      flex-direction: row;
      justify-content: center;
      align-items: center;
      gap: 2.5rem;
    }
    :global(.game-stage.is-fullscreen) .board {
      width: min(540px, 48vw, calc(100dvh - 110px));
    }
  }
</style>
