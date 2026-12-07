<script>
  import { onDestroy, onMount } from 'svelte'
  import {
    LETTER_ART_URL,
    VOICE_PACKS,
    burstConfetti,
    getVoicePack,
    isMuted,
    loadJSON,
    playChime,
    randInt,
    randomPraise,
    saveJSON,
    setMuted,
    setVoicePack,
    shuffle,
    speakLetter,
    speakPraise,
    speakText,
    stopSpeech,
  } from './letterHelpers.js'
  import { awardStars } from './starBank.js'
  import { recordHomeworkCorrect } from './guidedAccess.js'

  const SAVE_KEY = 'abc2_save'
  const BEST_KEY = 'abc2_best'
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
  const NEIGHBOR_QUESTIONS = 10

  const MODES = [
    { id: 'up', label: 'A–Z', icon: '🔠' },
    { id: 'low', label: 'a–z', icon: '🔡' },
    { id: 'back', label: 'Backwards Z–A', icon: '⏪' },
    { id: 'neighbor', label: 'Missing Neighbors', icon: '🧩' },
  ]

  let mode = 'up'
  let length = 10
  let sayLetter = true
  let muted = false
  let artError = false
  let voicePack = 'maisie'

  let tiles = []
  let expectedIndex = 0
  let picked = []
  let message = ''
  let score = 0
  let mistakes = 0
  let finishTimer = null

  // Missing Neighbors state
  let pattern = []
  let nChoices = []
  let nAnswer = ''
  let nLocked = []
  let qIndex = 0

  // Timer state
  let startStamp = null
  let timerId = null
  let elapsed = 0

  let bestMap = {}

  $: isNeighbor = mode === 'neighbor'
  $: progress = picked.join('')
  $: bestKey = isNeighbor ? 'neighbor' : `${mode}_${length}`
  $: best = typeof bestMap[bestKey] === 'number' ? bestMap[bestKey] : null

  function sequenceLetters() {
    if (mode === 'low') return ALPHABET.slice(0, length).map((l) => l.toLowerCase())
    if (mode === 'back') return ALPHABET.slice(ALPHABET.length - length).reverse()
    return ALPHABET.slice(0, length)
  }

  function hueFor(letter) {
    const i = ALPHABET.indexOf(String(letter).toUpperCase())
    return ((i === -1 ? 0 : i) * 47) % 360
  }

  function saveState() {
    saveJSON(SAVE_KEY, { mode, length, sayLetter, score })
  }

  function saveBest() {
    saveJSON(BEST_KEY, bestMap)
  }

  function startTimerIfNeeded() {
    if (startStamp !== null) return
    startStamp = performance.now()
    timerId = setInterval(() => {
      elapsed = (performance.now() - startStamp) / 1000
    }, 100)
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId)
      timerId = null
    }
    if (startStamp !== null) {
      elapsed = (performance.now() - startStamp) / 1000
      startStamp = null
    }
  }

  function resetTimer() {
    stopTimer()
    elapsed = 0
  }

  function checkBest() {
    if (elapsed <= 0) return false
    const prev = bestMap[bestKey]
    if (typeof prev !== 'number' || elapsed < prev) {
      bestMap = { ...bestMap, [bestKey]: Math.round(elapsed * 10) / 10 }
      saveBest()
      return true
    }
    return false
  }

  function newRound() {
    if (finishTimer) {
      clearTimeout(finishTimer)
      finishTimer = null
    }
    resetTimer()
    mistakes = 0
    // Read `mode` directly: the `isNeighbor` reactive statement has not
    // re-run yet when chooseMode() calls us synchronously after a switch.
    if (mode === 'neighbor') {
      qIndex = 0
      newQuestion()
    } else {
      const base = sequenceLetters()
      tiles = shuffle([...base])
      expectedIndex = 0
      picked = []
      message = `Tap ${base[0]} to start!`
    }
  }

  function newQuestion() {
    nLocked = []
    const type = ['before', 'after', 'between'][randInt(0, 2)]
    const i = randInt(2, 23)
    const L = ALPHABET[i]
    let prompt
    if (type === 'before') {
      pattern = ['?', L]
      nAnswer = ALPHABET[i - 1]
      prompt = `What comes before ${L}?`
    } else if (type === 'after') {
      pattern = [L, '?']
      nAnswer = ALPHABET[i + 1]
      prompt = `What comes after ${L}?`
    } else {
      pattern = [L, '?', ALPHABET[i + 2]]
      nAnswer = ALPHABET[i + 1]
      prompt = `What comes between ${L} and ${ALPHABET[i + 2]}?`
    }
    const pool = new Set([nAnswer])
    while (pool.size < 6) pool.add(ALPHABET[randInt(0, 25)])
    nChoices = shuffle([...pool])
    message = prompt
    speakText(prompt, { enabled: sayLetter })
  }

  function finishSet(kindLabel) {
    stopTimer()
    const isBest = checkBest()
    if (isNeighbor || length >= 10) {
      awardStars(3, 'ABC Order Goal')
    } else {
      awardStars(1, 'ABC Order')
    }
    recordHomeworkCorrect('abc-order')
    playChime('win')
    burstConfetti({ count: 40, spread: 250 })
    if (isBest) {
      playChime('star')
      message = `🏆 New best time: ${elapsed.toFixed(1)}s!`
      speakPraise('New best time! Amazing!', { enabled: sayLetter, delayMs: 220 })
    } else {
      message = `${kindLabel} done in ${elapsed.toFixed(1)}s! 🎉`
      speakPraise(randomPraise(), { enabled: sayLetter, delayMs: 220 })
    }
    finishTimer = setTimeout(() => newRound(), 1800)
  }

  function pickLetter(letter) {
    if (!letter || isNeighbor) return
    if (picked.includes(letter)) return
    startTimerIfNeeded()
    const seq = sequenceLetters()
    const expected = seq[expectedIndex] || ''
    if (letter === expected) {
      picked = [...picked, letter]
      playChime('pop')
      speakLetter(letter, { enabled: sayLetter, style: 'letter' })
      expectedIndex += 1
      if (expectedIndex >= seq.length) {
        score += 1
        saveState()
        finishSet('Round')
      } else {
        message = `Good! Now tap ${seq[expectedIndex]}`
      }
    } else {
      mistakes += 1
      playChime('wrong')
      message = `Oops — find ${expected}`
    }
  }

  function pickNeighbor(letter) {
    if (!isNeighbor || !letter) return
    if (nLocked.includes(letter)) return
    startTimerIfNeeded()
    if (letter === nAnswer) {
      score += 1
      saveState()
      playChime('correct')
      speakLetter(letter, { enabled: sayLetter, style: 'letter' })
      burstConfetti({ count: 12, spread: 120 })
      qIndex += 1
      if (qIndex >= NEIGHBOR_QUESTIONS) {
        finishSet('Set')
      } else {
        awardStars(1, 'ABC Order')
        recordHomeworkCorrect('abc-order')
        message = 'Yes! Next one…'
        finishTimer = setTimeout(() => newQuestion(), 550)
      }
    } else {
      playChime('wrong')
      nLocked = [...nLocked, letter]
      message = 'Try again! 💪'
    }
  }

  function chooseMode(id) {
    if (mode === id) return
    mode = id
    saveState()
    newRound()
  }

  function changeVoice() {
    voicePack = setVoicePack(voicePack)
    speakLetter('A', { enabled: true, style: 'letter' })
  }

  function toggleMute() {
    muted = setMuted(!muted)
  }

  onMount(() => {
    const s = loadJSON(SAVE_KEY, {})
    if (s && typeof s === 'object') {
      if (typeof s.mode === 'string' && MODES.some((m) => m.id === s.mode)) mode = s.mode
      if (typeof s.length === 'number' && [3, 6, 10, 26].includes(s.length)) length = s.length
      if (typeof s.sayLetter === 'boolean') sayLetter = s.sayLetter
      if (typeof s.score === 'number') score = s.score
    }
    const b = loadJSON(BEST_KEY, {})
    if (b && typeof b === 'object') bestMap = b
    muted = isMuted()
    voicePack = getVoicePack()
    newRound()
  })

  onDestroy(() => {
    stopTimer()
    stopSpeech()
    if (finishTimer) {
      clearTimeout(finishTimer)
      finishTimer = null
    }
  })
</script>

<section class="game">
  <header class="hero">
    {#if !artError}
      <img
        class="hero-art"
        src={LETTER_ART_URL}
        alt="Letter friends mascot"
        on:error={() => (artError = true)}
      />
    {:else}
      <div class="hero-emoji" aria-hidden="true">🦁🔤🎈</div>
    {/if}
    <div class="hero-text">
      <h1>ABC Order Adventure</h1>
      <p>Tap the letters in order — or find the missing neighbor!</p>
    </div>
  </header>

  <div class="modes" role="tablist" aria-label="Game modes">
    {#each MODES as m (m.id)}
      <button
        class="mode"
        class:active={m.id === mode}
        role="tab"
        aria-selected={m.id === mode}
        on:click={() => chooseMode(m.id)}
      >
        <span>{m.icon}</span>
        <span>{m.label}</span>
      </button>
    {/each}
  </div>

  <section class="panel">
    <div class="controls">
      {#if !isNeighbor}
        <label class="control">
          <span>Letters</span>
          <select bind:value={length} on:change={() => { saveState(); newRound() }}>
            <option value={3}>3 letters</option>
            <option value={6}>6 letters</option>
            <option value={10}>10 letters</option>
            <option value={26}>All 26</option>
          </select>
        </label>
      {/if}

      <button class="btn" on:click={newRound}>🔄 New</button>

      <label class="check">
        <input type="checkbox" bind:checked={sayLetter} on:change={saveState} />
        <span>🔈 Say letters</span>
      </label>

      <label class="check voice-pick">
        <span>Voice</span>
        <select bind:value={voicePack} on:change={changeVoice} aria-label="Choose a voice">
          {#each VOICE_PACKS as p (p.id)}
            <option value={p.id}>{p.icon} {p.label}</option>
          {/each}
        </select>
      </label>

      <button class="icon-btn" on:click={toggleMute} aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}>
        {muted ? '🔇' : '🔊'}
      </button>
    </div>

    <div class="stats" aria-live="polite">
      <span class="pill">⭐ Score {score}</span>
      <span class="pill">⏱ {elapsed.toFixed(1)}s</span>
      <span class="pill">🏆 {best !== null ? `${best.toFixed(1)}s` : '—'}</span>
      {#if isNeighbor}
        <span class="pill">🧩 {Math.min(qIndex + 1, NEIGHBOR_QUESTIONS)}/{NEIGHBOR_QUESTIONS}</span>
      {:else}
        <span class="pill">🎯 {picked.length}/{sequenceLetters().length}</span>
      {/if}
    </div>

    <div class="msg" aria-live="polite">{message}</div>
  </section>

  {#if isNeighbor}
    <section class="neighbor">
      <div class="pattern" aria-label="letter pattern">
        {#each pattern as ch, i (i)}
          <span class="ptile" class:blank={ch === '?'}>{ch}</span>
        {/each}
      </div>
      <div class="tiles choices6">
        {#each nChoices as letter, i (letter)}
          <button
            class="tile"
            class:done={nLocked.includes(letter)}
            style="--h: {hueFor(letter)}; --d: {i * 45}ms"
            disabled={nLocked.includes(letter)}
            on:click={() => pickNeighbor(letter)}
            aria-label={`letter ${letter}`}
          >
            {letter}
          </button>
        {/each}
      </div>
    </section>
  {:else}
    <section class="progress-line" aria-label="your letters">
      <span class="plabel">Your letters:</span>
      <span class="pvalue">{progress || '—'}</span>
    </section>
    <section
      class="tiles"
      style="--cols: {Math.min(8, Math.max(3, Math.ceil(Math.sqrt(sequenceLetters().length))))}"
    >
      {#each tiles as letter, i (letter)}
        <button
          class="tile"
          class:done={picked.includes(letter)}
          style="--h: {hueFor(letter)}; --d: {i * 35}ms"
          disabled={picked.includes(letter)}
          on:click={() => pickLetter(letter)}
          aria-label={`letter ${letter}`}
        >
          {letter}
        </button>
      {/each}
    </section>
  {/if}
</section>

<style>
  .game {
    display: grid;
    gap: .9rem;
    align-items: start;
    justify-items: center;
  }

  .hero {
    display: flex;
    align-items: center;
    gap: .9rem;
    width: min(92vw, 560px);
    padding: .8rem 1rem;
    border-radius: 18px;
    border: 1px solid #fcd34d;
    background: linear-gradient(120deg, #fef3c7, #dbeafe 60%, #fce7f3);
    box-shadow: 0 8px 18px rgba(0, 0, 0, .06);
  }
  .hero-art {
    width: 84px;
    height: 84px;
    object-fit: contain;
    flex: none;
  }
  .hero-emoji {
    width: 84px;
    height: 84px;
    flex: none;
    display: grid;
    place-items: center;
    font-size: 2rem;
    background: #ffffff;
    border-radius: 50%;
    border: 3px solid #fbbf24;
  }
  .hero-text h1 {
    margin: 0;
    font-size: clamp(1.5rem, 3.4vw, 2.1rem);
    color: #1f2937;
  }
  .hero-text p {
    margin: .15rem 0 0;
    color: #4b5563;
    font-size: .95rem;
    font-weight: 600;
  }

  .modes {
    display: flex;
    flex-wrap: wrap;
    gap: .45rem;
    justify-content: center;
    width: min(92vw, 560px);
  }
  .mode {
    display: inline-flex;
    align-items: center;
    gap: .35rem;
    padding: .45rem .7rem;
    border-radius: 999px;
    border: 2px solid #e5e7eb;
    background: #ffffff;
    color: #374151;
    font-weight: 700;
    font-size: .9rem;
    cursor: pointer;
    transition: transform .12s ease, border-color .15s ease, background .15s ease;
  }
  .mode:hover {
    transform: translateY(-2px);
    border-color: #c7d2fe;
  }
  .mode.active {
    background: #eef2ff;
    border-color: #6366f1;
    color: #312e81;
  }

  .panel {
    width: min(92vw, 560px);
    border: 1px solid #e5e7eb;
    border-radius: 14px;
    background: #ffffff;
    padding: .9rem;
    display: grid;
    gap: .7rem;
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: .55rem;
    justify-content: center;
    align-items: end;
  }
  .control {
    display: grid;
    gap: .25rem;
    text-align: left;
  }
  .control span {
    font-size: .85rem;
    color: #374151;
    font-weight: 700;
  }
  select {
    font-size: 1rem;
    padding: .45rem .6rem;
    border-radius: .6rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    color: #111827;
  }
  .btn {
    padding: .5rem .85rem;
    border-radius: .7rem;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 800;
    cursor: pointer;
  }
  .btn:active {
    transform: scale(.97);
  }
  .check {
    display: flex;
    gap: .4rem;
    align-items: center;
    padding: .45rem .65rem;
    border-radius: .7rem;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 700;
    font-size: .9rem;
    user-select: none;
  }
  .voice-pick select {
    font-size: .9rem;
    font-weight: 700;
    padding: .25rem .4rem;
    border-radius: .5rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    color: #111827;
    max-width: 11rem;
  }
  .icon-btn {
    padding: .4rem .65rem;
    border-radius: .7rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    font-size: 1rem;
    cursor: pointer;
  }

  .stats {
    display: flex;
    flex-wrap: wrap;
    gap: .4rem;
    justify-content: center;
  }
  .pill {
    padding: .3rem .65rem;
    border-radius: 999px;
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    font-weight: 800;
    color: #111827;
    font-size: .9rem;
  }
  .msg {
    text-align: center;
    font-weight: 800;
    color: #111827;
    min-height: 1.4em;
  }

  .progress-line {
    display: flex;
    gap: .5rem;
    justify-content: center;
    align-items: baseline;
    flex-wrap: wrap;
  }
  .plabel {
    color: #374151;
    font-size: .95rem;
    font-weight: 700;
  }
  .pvalue {
    font-weight: 900;
    letter-spacing: .2em;
    color: #111827;
    font-size: 1.15rem;
  }

  .neighbor {
    display: grid;
    gap: .9rem;
    justify-items: center;
  }
  .pattern {
    display: flex;
    gap: .6rem;
    justify-content: center;
  }
  .ptile {
    width: 4rem;
    height: 4rem;
    display: grid;
    place-items: center;
    border-radius: 1rem;
    border: 3px solid #111827;
    background: #ffffff;
    font-size: 2.4rem;
    font-weight: 900;
    color: #111827;
  }
  .ptile.blank {
    background: #fef3c7;
    border-color: #f59e0b;
    color: #b45309;
    animation: wiggle 1.1s ease-in-out infinite;
  }
  @keyframes wiggle {
    0%, 100% { transform: rotate(0deg); }
    25% { transform: rotate(-4deg); }
    75% { transform: rotate(4deg); }
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    gap: 12px;
    width: min(92vw, 560px);
  }
  .tiles.choices6 {
    --cols: 6;
    width: min(92vw, 560px);
  }
  .tile {
    aspect-ratio: 1 / 1;
    border-radius: 16px;
    border: 3px solid hsl(var(--h), 55%, 45%);
    background: linear-gradient(180deg, hsl(var(--h), 90%, 88%), hsl(var(--h), 80%, 72%));
    color: hsl(var(--h), 65%, 22%);
    font-size: clamp(1.6rem, 4vw, 2.6rem);
    font-weight: 900;
    cursor: pointer;
    display: grid;
    place-items: center;
    user-select: none;
    animation: pop .35s ease backwards;
    animation-delay: var(--d, 0ms);
    transition: transform .12s ease, filter .2s ease;
  }
  @keyframes pop {
    0% { transform: scale(.3); opacity: 0; }
    70% { transform: scale(1.08); }
    100% { transform: scale(1); opacity: 1; }
  }
  .tile:hover:not(:disabled) {
    transform: translateY(-3px) scale(1.04);
  }
  .tile:active:not(:disabled) {
    transform: scale(.96);
  }
  .tile:disabled {
    cursor: default;
  }
  .tile.done {
    background: #f3f4f6;
    border-color: #d1d5db;
    color: #9ca3af;
    filter: grayscale(.4);
    animation: none;
  }

  @media (max-width: 480px) {
    .panel {
      padding: .8rem;
    }
    .tiles {
      gap: 9px;
    }
    .ptile {
      width: 3.2rem;
      height: 3.2rem;
      font-size: 1.9rem;
    }
  }
</style>
