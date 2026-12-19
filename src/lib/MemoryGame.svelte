<script>
  import { onMount } from 'svelte'
  import { muted, toggleMuted, sfx, confettiBurst } from './gameAudio.js'

  const base = import.meta.env.BASE_URL
  const BEST_KEY = 'arcade.memory.best'

  const THEMES = {
    animals: {
      name: 'Animals',
      back: '🐾',
      cards: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🐔', '🐧', '🐦', '🦆', '🦉', '🦋', '🐝', '🐞', '🐢']
    },
    space: {
      name: 'Space',
      back: '✨',
      cards: ['🚀', '🪐', '🌍', '🌙', '⭐', '☄️', '👽', '🛰️', '🔭', '🌌', '🧑‍🚀', '🌠', '🛸', '🌞', '💫', '🌕']
    },
    food: {
      name: 'Food',
      back: '🍽️',
      cards: ['🍎', '🍌', '🍇', '🍓', '🍉', '🍑', '🍒', '🥝', '🍋', '🍍', '🥭', '🍕', '🍔', '🍟', '🌮', '🍦', '🍩', '🍪', '🧁', '🍭']
    },
    dinos: {
      name: 'Dinos',
      back: '🌿',
      cards: ['🦖', '🦕', '🦎', '🐊', '🌋', '🦴', '🥚', '🌿', '🦅', '🐍', '🦂', '🐢', '🦋', '🌴', '☄️', '🐾']
    }
  }

  const SIZES = [
    { id: '3x4', label: '3×4', cols: 3, rows: 4 },
    { id: '4x4', label: '4×4', cols: 4, rows: 4 },
    { id: '4x5', label: '4×5', cols: 4, rows: 5 }
  ]

  let theme = 'animals'
  let sizeId = '4x4'
  let cards = []
  let first = null
  let firstEl = null
  let lock = false
  let moves = 0
  let matches = 0
  let finished = false
  let stars = 0
  let best = {}
  let newBest = false
  let boardEl
  let boardWrapEl
  let artOk = true

  $: size = SIZES.find((s) => s.id === sizeId) || SIZES[1]
  $: cols = size.cols
  $: rows = size.rows
  $: totalCards = cols * rows
  $: totalPairs = totalCards / 2
  $: bestKey = `${theme}-${sizeId}`
  $: bestMoves = best[bestKey] || 0

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const t = arr[i]
      arr[i] = arr[j]
      arr[j] = t
    }
    return arr
  }

  function makeDeck(pairs) {
    const pool = shuffle([...THEMES[theme].cards]).slice(0, pairs)
    return shuffle(
      pool.flatMap((s) => [s, s]).map((symbol, idx) => ({
        id: `${idx}-${symbol}`,
        symbol,
        flipped: false,
        matched: false,
        wrong: false
      }))
    )
  }

  function loadBest() {
    try {
      return JSON.parse(localStorage.getItem(BEST_KEY) || '{}') || {}
    } catch {
      return {}
    }
  }

  function saveBest() {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(best))
    } catch {
      /* ignore */
    }
  }

  function starRating(m, pairs) {
    if (m <= Math.ceil(pairs * 1.5)) return 3
    if (m <= Math.ceil(pairs * 2.2)) return 2
    return 1
  }

  function currentPairs() {
    const s = SIZES.find((x) => x.id === sizeId) || SIZES[1]
    return (s.cols * s.rows) / 2
  }

  function reset() {
    cards = makeDeck(currentPairs())
    first = null
    firstEl = null
    lock = false
    moves = 0
    matches = 0
    finished = false
    newBest = false
    stars = 0
  }

  function pickTheme(t) {
    theme = t
    sfx.click()
    reset()
  }

  function pickSize(s) {
    sizeId = s
    sfx.click()
    reset()
  }

  function updateCard(i, patch) {
    cards = cards.map((c, idx) => (idx === i ? { ...c, ...patch } : c))
  }

  function burstAtEl(el, opts) {
    if (!el || !boardWrapEl) return
    const hb = boardWrapEl.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    confettiBurst(boardWrapEl, {
      x: (r.left + r.width / 2 - hb.left) / hb.width,
      y: (r.top + r.height / 2 - hb.top) / hb.height,
      spread: 0.3,
      count: 14,
      ...opts
    })
  }

  function onPick(i, e) {
    if (lock || finished) return
    const c = cards[i]
    if (!c || c.matched || c.flipped) return

    sfx.flip()
    updateCard(i, { flipped: true })

    if (first == null) {
      first = i
      firstEl = e.currentTarget
      return
    }

    const secondEl = e.currentTarget
    const firstIdx = first
    lock = true
    moves += 1

    const a = cards[firstIdx]
    const b = cards[i]
    const ok = a && b && a.symbol === b.symbol

    if (ok) {
      setTimeout(() => {
        updateCard(firstIdx, { matched: true })
        updateCard(i, { matched: true })
        matches += 1
        sfx.match()
        burstAtEl(firstEl, { colors: ['#facc15', '#a7f3d0', '#fde047'], emojis: ['✨', c.symbol] })
        burstAtEl(secondEl, { colors: ['#facc15', '#a7f3d0', '#fde047'], emojis: ['✨', c.symbol] })
        first = null
        firstEl = null
        lock = false
        if (matches >= cards.length / 2) finishGame()
      }, 350)
      return
    }

    sfx.nope()
    setTimeout(() => {
      updateCard(firstIdx, { wrong: true })
      updateCard(i, { wrong: true })
    }, 350)
    setTimeout(() => {
      updateCard(firstIdx, { flipped: false, wrong: false })
      updateCard(i, { flipped: false, wrong: false })
      first = null
      firstEl = null
      lock = false
    }, 800)
  }

  function finishGame() {
    finished = true
    stars = starRating(moves, totalPairs)
    if (!best[bestKey] || moves < best[bestKey]) {
      best = { ...best, [bestKey]: moves }
      saveBest()
      newBest = true
    }
    sfx.win()
    confettiBurst(boardWrapEl, { count: 70, y: 0.3 })
    if (stars >= 3) confettiBurst(boardWrapEl, { count: 40, y: 0.2, emojis: ['⭐', '🌟', '✨'] })
  }

  // Arrow keys hop between cards; Enter/Space flips (native button behavior).
  function onBoardKeydown(e) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key]
    if (!delta || !boardEl) return
    const els = [...boardEl.querySelectorAll('.card')]
    const idx = els.indexOf(document.activeElement)
    if (idx === -1) return
    e.preventDefault()
    const next = (idx + delta + els.length) % els.length
    els[next].focus()
  }

  onMount(() => {
    best = loadBest()
    reset()
  })
</script>

<section class="wrap">
  <div class="art-strip">
    <div class="art-fallback">🃏 🐶 🚀 🍕 🦖</div>
    {#if artOk}
      <img src="{base}art/art-memory.png" alt="" on:error={() => (artOk = false)} />
    {/if}
  </div>

  <div class="top">
    <div class="title-row">
      <div class="title">Memory Cards</div>
      <button class="mute" on:click={toggleMuted} aria-label="toggle sound">{$muted ? '🔇' : '🔊'}</button>
    </div>
    <div class="desc">Flip 2 cards. Match them all!</div>

    <div class="pickers">
      <div class="pill-row" role="group" aria-label="theme">
        {#each Object.entries(THEMES) as [id, t] (id)}
          <button class="pill" class:on={theme === id} on:click={() => pickTheme(id)}>
            {t.back} {t.name}
          </button>
        {/each}
      </div>
      <div class="pill-row" role="group" aria-label="grid size">
        {#each SIZES as s (s.id)}
          <button class="pill" class:on={sizeId === s.id} on:click={() => pickSize(s.id)}>{s.label}</button>
        {/each}
        <button class="new-btn" on:click={reset}>↻ New Game</button>
      </div>
    </div>

    <div class="stats">
      Moves: <b>{moves}</b> · Matches: <b>{matches}/{totalPairs}</b>
      {#if bestMoves > 0}· Best: <b>{bestMoves}</b>{/if}
    </div>
  </div>

  <div class="board-wrap" bind:this={boardWrapEl}>
    <div
      class="board"
      bind:this={boardEl}
      style="--cols: {cols}; --rows: {rows}"
      on:keydown={onBoardKeydown}
      role="grid"
      tabindex="-1"
      aria-label="memory cards"
    >
      {#each cards as c, i (c.id)}
        <button
          class="card"
          class:flipped={c.flipped || c.matched}
          class:matched={c.matched}
          class:wrong={c.wrong}
          on:click={(e) => onPick(i, e)}
          aria-label={c.flipped || c.matched ? `card ${c.symbol}` : 'hidden card'}
        >
          <span class="inner">
            <span class="face back">{THEMES[theme].back}</span>
            <span class="face front">{c.symbol}</span>
          </span>
        </button>
      {/each}
    </div>

    {#if finished}
      <div class="win">
        <div class="win-stars" aria-label="{stars} star rating">
          {#each [1, 2, 3] as n (n)}
            <span class="star" class:earned={n <= stars} style="--d: {n * 0.18}s">★</span>
          {/each}
        </div>
        <div class="win-title">{stars === 3 ? 'Amazing!' : stars === 2 ? 'Great job!' : 'You did it!'}</div>
        <div class="win-desc">
          {THEMES[theme].name} · {size.label} · {moves} moves
          {#if newBest}<div class="new-best">🎉 New best!</div>{:else if bestMoves > 0}<div>Best: {bestMoves} moves</div>{/if}
        </div>
        <div class="win-actions">
          <button on:click={reset}>Play Again</button>
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .wrap {
    display: grid;
    gap: 0.8rem;
    justify-items: center;
    width: 100%;
  }
  .art-strip {
    position: relative;
    width: min(100%, 560px);
    height: clamp(56px, 11vh, 100px);
    border-radius: 14px;
    overflow: hidden;
    background: linear-gradient(90deg, #7c3aed, #db2777 55%, #f59e0b);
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
  .top {
    display: grid;
    gap: 0.5rem;
    text-align: center;
    justify-items: center;
  }
  .title-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
  .title {
    font-weight: 900;
    font-size: 1.3rem;
    color: var(--text-h);
  }
  .mute {
    background: #f3f4f6;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    font-size: 0.95rem;
    padding: 3px 7px;
    cursor: pointer;
  }
  .desc {
    color: var(--text);
  }
  .pickers {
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
    padding: 0.4rem 0.75rem;
    border-radius: 999px;
    border: 1.5px solid #e5e7eb;
    background: #f9fafb;
    color: #374151;
    font-weight: 600;
    font-size: 0.9rem;
    cursor: pointer;
    touch-action: manipulation;
  }
  .pill.on {
    border-color: #8b5cf6;
    background: #ede9fe;
    color: #5b21b6;
  }
  .new-btn {
    padding: 0.4rem 0.9rem;
    border-radius: 999px;
    border: 1.5px solid #bbf7d0;
    background: #f0fdf4;
    color: #166534;
    font-weight: 700;
    font-size: 0.9rem;
    cursor: pointer;
    touch-action: manipulation;
  }
  .stats {
    color: #111827;
    font-weight: 600;
  }
  .board-wrap {
    position: relative;
    width: 100%;
    display: grid;
    place-items: center;
  }
  .board {
    display: inline-grid;
    grid-template-columns: repeat(var(--cols), 1fr);
    grid-template-rows: repeat(var(--rows), 1fr);
    gap: 10px;
    max-width: 92vw;
    --max-w: calc((92vw - (var(--cols) - 1) * 10px) / var(--cols));
    --max-h: calc((100vh - 330px - (var(--rows) - 1) * 10px) / var(--rows));
    --card-size: min(var(--max-w), var(--max-h), 120px);
  }
  .card {
    width: var(--card-size);
    height: var(--card-size);
    border-radius: 14px;
    border: 2px solid #e5e7eb;
    background: transparent;
    padding: 0;
    perspective: 900px;
    cursor: pointer;
    touch-action: manipulation;
  }
  .card:focus-visible {
    outline: 3px solid #8b5cf6;
    outline-offset: 2px;
  }
  .inner {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    position: relative;
    transform-style: preserve-3d;
    transition: transform 0.4s cubic-bezier(0.3, 1.4, 0.6, 1);
    border-radius: 14px;
  }
  .card.flipped .inner {
    transform: rotateY(180deg);
  }
  .face {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    border-radius: 14px;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    user-select: none;
  }
  .back {
    background: linear-gradient(160deg, #c7d2fe, #fde68a);
    font-size: calc(var(--card-size) * 0.4);
  }
  .front {
    transform: rotateY(180deg);
    background: #ffffff;
    font-size: calc(var(--card-size) * 0.52);
  }
  .card.matched {
    border-color: #86efac;
    animation: matchPop 0.35s ease;
  }
  .card.matched .front {
    background: #f0fdf4;
  }
  @keyframes matchPop {
    40% { transform: scale(1.1); }
  }
  .card.wrong {
    animation: wobble 0.4s ease;
  }
  @keyframes wobble {
    25% { transform: translateX(-4px) rotate(-2deg); }
    75% { transform: translateX(4px) rotate(2deg); }
  }
  .win {
    position: absolute;
    inset: 0;
    margin: auto;
    width: min(92vw, 420px);
    height: fit-content;
    padding: 1.2rem;
    border-radius: 16px;
    border: 1px solid #86efac;
    background: rgba(240, 253, 244, 0.97);
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.25);
    display: grid;
    gap: 0.5rem;
    text-align: center;
    color: #111827;
    z-index: 20;
  }
  .win-stars {
    font-size: 2.6rem;
    letter-spacing: 0.15em;
  }
  .win-stars .star {
    color: #d1d5db;
    display: inline-block;
  }
  .win-stars .star.earned {
    color: #f59e0b;
    animation: starPop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) both;
    animation-delay: var(--d);
    text-shadow: 0 0 14px rgba(245, 158, 11, 0.6);
  }
  @keyframes starPop {
    from { transform: scale(0) rotate(-40deg); }
    to { transform: scale(1) rotate(0deg); }
  }
  .win-title {
    font-weight: 900;
    font-size: 1.5rem;
  }
  .win-desc {
    display: grid;
    gap: 0.2rem;
  }
  .new-best {
    color: #b45309;
    font-weight: 800;
  }
  .win-actions {
    display: flex;
    justify-content: center;
  }
  .win-actions button {
    padding: 0.6rem 1.4rem;
    border-radius: 999px;
    border: none;
    background: #22c55e;
    color: #052e16;
    font-weight: 800;
    font-size: 1.05rem;
    cursor: pointer;
    box-shadow: 0 4px 0 #15803d;
    touch-action: manipulation;
  }
  .win-actions button:active {
    transform: translateY(3px);
    box-shadow: 0 1px 0 #15803d;
  }

  :global(.game-stage.is-fullscreen) .wrap,
  :global(.game-stage.fill-parent) .wrap {
    width: 100%;
    height: 100%;
    min-height: 100%;
    align-content: center;
    padding: 0.6rem 1rem;
    gap: 0.6rem;
    box-sizing: border-box;
  }
  :global(.game-stage.is-fullscreen) .art-strip {
    height: 44px;
    max-width: 480px;
  }
  :global(.game-stage.is-fullscreen) .board {
    max-width: 96vw;
    --max-w: calc((94vw - (var(--cols) - 1) * 10px) / var(--cols));
    --max-h: calc((100dvh - 285px - (var(--rows) - 1) * 10px) / var(--rows));
    --card-size: min(var(--max-w), var(--max-h), 150px);
  }
</style>
