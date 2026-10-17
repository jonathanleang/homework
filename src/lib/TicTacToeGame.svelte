<script>
  import { onMount } from 'svelte'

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

  /** @type {('X'|'O'|null)[]} */
  let board = Array(9).fill(null)
  /** @type {'X'|'O'} */
  let turn = 'X'
  /** @type {'X'|'O'|'draw'|null} */
  let result = null
  /** @type {number[]} */
  let winLine = []

  let vsComputer = false
  let thinking = false

  function computeWinner(b) {
    for (const line of WIN_LINES) {
      const [a, c, d] = line
      if (b[a] && b[a] === b[c] && b[a] === b[d]) return { winner: b[a], line }
    }
    if (b.every((x) => x)) return { winner: 'draw', line: [] }
    return { winner: null, line: [] }
  }

  function reset() {
    board = Array(9).fill(null)
    turn = 'X'
    result = null
    winLine = []
    thinking = false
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

  function place(i, player) {
    if (board[i] || result) return
    board[i] = player
    board = board
    const w = computeWinner(board)
    result = w.winner
    winLine = w.line
    if (!result) turn = player === 'X' ? 'O' : 'X'
  }

  function tap(i) {
    if (thinking) return
    if (result) return
    if (vsComputer && turn === 'O') return
    if (board[i]) return
    place(i, turn)
  }

  async function maybeComputerMove() {
    if (!vsComputer) return
    if (result) return
    if (turn !== 'O') return
    if (thinking) return

    thinking = true
    await new Promise((r) => setTimeout(r, 250))
    const i = randomMove(board)
    if (i !== null) place(i, 'O')
    thinking = false
  }

  $: maybeComputerMove()

  onMount(() => {
    // Ensure a clean start if component is revisited.
    reset()
  })
</script>

<header class="header">
  <h1>Tic Tac Toe</h1>
  <p class="subtitle">Get 3 in a row to win</p>

  <div class="controls">
    <label class="toggle">
      <input type="checkbox" bind:checked={vsComputer} on:change={reset} />
      <span>Play vs computer</span>
    </label>
    <button class="btn" on:click={reset}>New game</button>
  </div>

  <div class="status" aria-live="polite">
    {#if result === 'X'}
      <strong>X wins!</strong>
    {:else if result === 'O'}
      <strong>O wins!</strong>
    {:else if result === 'draw'}
      <strong>Draw!</strong>
    {:else}
      <strong>{turn}</strong> turn{#if vsComputer && turn === 'O'} (thinking…){/if}
    {/if}
  </div>
</header>

<section class="wrap">
  <div class="board" role="grid" aria-label="tic tac toe board">
    {#each board as cell, i}
      <button
        class="cell"
        class:win={winLine.includes(i)}
        on:click={() => tap(i)}
        disabled={!!result || (!!vsComputer && turn === 'O') || thinking}
        aria-label={`cell ${i + 1}${cell ? ` ${cell}` : ''}`}
      >
        <span class="mark">{cell ?? ''}</span>
      </button>
    {/each}
  </div>
</section>

<style>
  .header {
    display: grid;
    gap: 0.5rem;
    text-align: center;
  }
  .subtitle {
    color: #374151;
    margin: 0;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    justify-content: center;
    align-items: center;
    margin-top: 0.25rem;
  }
  .toggle {
    display: inline-flex;
    gap: 0.5rem;
    align-items: center;
    padding: 0.5rem 0.75rem;
    border: 1px solid #e5e7eb;
    border-radius: 999px;
    background: #ffffff;
    user-select: none;
  }
  .toggle input {
    width: 1.1rem;
    height: 1.1rem;
  }
  .btn {
    padding: 0.55rem 0.95rem;
    border-radius: 999px;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    cursor: pointer;
  }
  .btn:active {
    transform: scale(0.98);
  }
  .status {
    margin-top: 0.25rem;
    font-size: clamp(1rem, 1vw + 0.9rem, 1.25rem);
    color: #111827;
  }

  .wrap {
    display: grid;
    place-items: center;
    padding-top: 0.5rem;
  }
  .board {
    width: min(420px, 92vw);
    aspect-ratio: 1 / 1;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .cell {
    border-radius: 16px;
    border: 2px solid #e5e7eb;
    background: linear-gradient(180deg, #ffffff, #f8fafc);
    box-shadow: 0 8px 14px -12px rgba(0, 0, 0, 0.25);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: transform 0.08s ease, border-color 0.2s ease, background 0.2s ease;
  }
  .cell:hover {
    border-color: #c7d2fe;
    background: linear-gradient(180deg, #ffffff, #eef2ff);
  }
  .cell:active {
    transform: scale(0.98);
  }
  .cell:disabled {
    cursor: default;
    opacity: 0.95;
  }
  .mark {
    font-size: clamp(2.25rem, 8vw, 4.25rem);
    font-weight: 900;
    line-height: 1;
    color: #111827;
  }
  .win {
    border-color: #22c55e;
    background: linear-gradient(180deg, #dcfce7, #bbf7d0);
  }
</style>
