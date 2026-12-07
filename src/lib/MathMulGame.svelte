<script>
  import { onDestroy, onMount } from 'svelte'
  import {
    randInt,
    shuffle,
    loadJSON,
    saveJSON,
    sfx,
    isMuted,
    setMuted,
    confettiBurst,
    praise,
    gentle,
  } from './mathFeedback.js'
  import { awardStars } from './starBank.js'
  import { recordHomeworkCorrect } from './guidedAccess.js'

  const base = import.meta.env.BASE_URL
  const HISTORY_KEY = 'mul_history'
  const HISTORY_VIS_KEY = 'mul_history_show'
  const PROGRESS_KEY = 'mul_progress'
  const STARS_KEY = 'mul_stars'
  const TROPHIES_KEY = 'mul_trophies'
  const BEST_KEY = 'mul_best_streak'
  const MODE_KEY = 'mul_mode'
  const TARGET = 10
  const TABLES = [2, 5, 10, 3, 4]

  const LEVELS = [
    { id: 't2', emoji: '🐥', label: '2s', blurb: 'Count in 2s — like pairs of socks!' },
    { id: 't5', emoji: '🖐️', label: '5s', blurb: 'Count in 5s — high five!' },
    { id: 't10', emoji: '🦶', label: '10s', blurb: 'Count in 10s — ten little toes!' },
    { id: 't3', emoji: '🔺', label: '3s', blurb: 'Count in 3s — triangle power!' },
    { id: 't4', emoji: '🚗', label: '4s', blurb: 'Count in 4s — wheels on the bus!' },
    { id: 'mix', emoji: '🎲', label: 'Mixed', blurb: 'A surprise mix of all your tables!' },
  ]

  let level = 't2'
  let a = 0
  let b = 0
  let answer = ''
  let choices = []
  let mode = 'choice'
  let message = ''
  let msgKind = ''
  let locked = false
  let autoNext = 0
  let timer = null
  let streak = 0
  let bestStreak = 0
  let stars = 0
  let trophies = 0
  let levelCorrect = 0
  let celebrating = false
  let hintOn = true
  let mascotErr = false
  let muted = false
  let mascotLine = 'Hi! I’m your maths buddy. Let’s multiply! ✖️'
  let wrongPicks = []
  let history = []
  let showHistory = true

  $: levelDef = LEVELS.find((l) => l.id === level) || LEVELS[0]
  $: hasNext = LEVELS.findIndex((l) => l.id === level) < LEVELS.length - 1
  $: product = a * b
  $: dots = Array.from({ length: a * b }, (_, i) => Math.floor(i / b))
  $: skipCounts = Array.from({ length: a }, (_, i) => (i + 1) * b)
  $: smallDots = Math.max(a, b) > 6
  $: total = history.length
  $: correctCount = history.reduce((n, h) => n + (h.correct ? 1 : 0), 0)
  $: wrongCount = total - correctCount
  $: correctPct = total ? Math.round((correctCount / total) * 100) : 0

  function gen() {
    const t =
      level === 'mix' ? TABLES[randInt(0, TABLES.length - 1)] : parseInt(level.slice(1), 10)
    a = t
    b = randInt(1, 10)
  }

  function regenChoices() {
    const correct = a * b
    const set = new Set([correct])
    const deltas = [-b, -2, -1, 1, 2, b, -10, 10]
    let guard = 0
    while (set.size < 4 && guard < 80) {
      guard++
      let v = correct + deltas[randInt(0, deltas.length - 1)]
      if (v <= 0) v = correct + randInt(1, 4)
      set.add(v)
    }
    choices = shuffle([...set])
  }

  function clearTimer() {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
    autoNext = 0
  }

  function startAutoNext() {
    clearTimer()
    autoNext = 3
    timer = setInterval(() => {
      autoNext -= 1
      if (autoNext <= 0) newProblem()
    }, 1000)
  }

  function newProblem() {
    clearTimer()
    message = ''
    msgKind = ''
    locked = false
    answer = ''
    wrongPicks = []
    hintOn = true
    gen()
    regenChoices()
  }

  function pushHistory(n, ok) {
    history = [
      ...history,
      { t: Date.now(), level, a, b, op: '×', answer: n, expected: product, correct: ok },
    ].slice(-50)
    saveJSON(HISTORY_KEY, history)
  }

  function saveAll() {
    saveJSON(PROGRESS_KEY, { level, levelCorrect })
    saveJSON(STARS_KEY, stars)
    saveJSON(TROPHIES_KEY, trophies)
    saveJSON(BEST_KEY, bestStreak)
  }

  function submit(n) {
    if (locked || celebrating) return
    const ok = n === product
    pushHistory(n, ok)
    if (ok) {
      locked = true
      streak += 1
      stars += 1
      levelCorrect += 1
      if (streak > bestStreak) bestStreak = streak
      message = praise()
      msgKind = 'ok'
      mascotLine = streak > 1 ? `${message} 🔥 ${streak} in a row!` : message
      sfx.correct()
      recordHomeworkCorrect('multiply')
      if (streak % 5 === 0) {
        confettiBurst(70)
        sfx.star()
      }
      if (levelCorrect >= TARGET) {
        saveAll()
        levelComplete()
        return
      }
      awardStars(1, 'Multiply')
      saveAll()
      startAutoNext()
    } else {
      streak = 0
      hintOn = true
      message = gentle()
      msgKind = 'hint'
      mascotLine = 'No worries — count the dots row by row! 💡'
      wrongPicks = [...wrongPicks, n]
      answer = ''
      sfx.wrong()
      saveAll()
    }
  }

  function levelComplete() {
    trophies += 1
    celebrating = true
    clearTimer()
    awardStars(3, 'Multiply Goal')
    confettiBurst(160)
    sfx.levelUp()
    mascotLine = 'HOORAY! Level complete! 🏆'
  }

  function nextLevel() {
    const i = LEVELS.findIndex((l) => l.id === level)
    selectLevel(LEVELS[Math.min(i + 1, LEVELS.length - 1)].id)
  }

  function selectLevel(id) {
    level = id
    levelCorrect = 0
    celebrating = false
    const def = LEVELS.find((l) => l.id === id)
    if (def) mascotLine = `${def.emoji} ${def.blurb}`
    sfx.click()
    saveAll()
    newProblem()
  }

  function pickChoice(c) {
    if (locked || celebrating || wrongPicks.includes(c)) return
    answer = String(c)
    submit(c)
  }

  function typeDigit(d) {
    if (locked || celebrating) return
    if (answer.length >= 4) return
    answer += d
    sfx.click()
  }

  function backspace() {
    if (locked || celebrating) return
    answer = answer.slice(0, -1)
  }

  function submitTyped() {
    const n = parseInt(answer, 10)
    if (!Number.isFinite(n)) return
    submit(n)
  }

  function setMode(m) {
    mode = m
    saveJSON(MODE_KEY, m)
    sfx.click()
  }

  function toggleMute() {
    muted = !muted
    setMuted(muted)
    if (!muted) sfx.star()
  }

  function clearHistory() {
    history = []
    saveJSON(HISTORY_KEY, history)
  }

  function levelEmoji(id) {
    const l = LEVELS.find((x) => x.id === id)
    return l ? l.emoji : '⭐'
  }

  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (celebrating) {
      if (e.key === 'Enter') nextLevel()
      return
    }
    if (locked) {
      if (e.key === 'Enter') newProblem()
      return
    }
    if (mode === 'choice') {
      const i = ['1', '2', '3', '4'].indexOf(e.key)
      if (i >= 0 && choices[i] != null) pickChoice(choices[i])
      return
    }
    if (e.key >= '0' && e.key <= '9') typeDigit(e.key)
    else if (e.key === 'Backspace') backspace()
    else if (e.key === 'Enter') submitTyped()
  }

  onMount(() => {
    const p = loadJSON(PROGRESS_KEY, null)
    if (p && LEVELS.some((l) => l.id === p.level)) {
      level = p.level
      if (Number.isFinite(p.levelCorrect)) levelCorrect = p.levelCorrect
    }
    stars = Number(loadJSON(STARS_KEY, 0)) || 0
    trophies = Number(loadJSON(TROPHIES_KEY, 0)) || 0
    bestStreak = Number(loadJSON(BEST_KEY, 0)) || 0
    const m = loadJSON(MODE_KEY, 'choice')
    if (m === 'choice' || m === 'type') mode = m
    history = loadJSON(HISTORY_KEY, []) || []
    showHistory = loadJSON(HISTORY_VIS_KEY, true)
    muted = isMuted()
    newProblem()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  onDestroy(() => {
    clearTimer()
  })
</script>

<section class="wrap">
  <div class="mascot">
    {#if !mascotErr}
      <img
        class="mascot-img"
        src={`${base}art/art-math-hero.png`}
        alt="Maths hero mascot"
        on:error={() => (mascotErr = true)}
      />
    {:else}
      <div class="mascot-emoji" aria-hidden="true">🦁</div>
    {/if}
    <div class="bubble">{mascotLine}</div>
    <button
      class="icon-btn"
      on:click={toggleMute}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
    >
      {muted ? '🔇' : '🔊'}
    </button>
  </div>

  <div class="levels">
    {#each LEVELS as l}
      <button class="pill" class:active={level === l.id} on:click={() => selectLevel(l.id)}>
        <span class="pill-emoji">{l.emoji}</span>
        {l.label}
      </button>
    {/each}
  </div>

  <div class="scoreboard">
    <span class="chip streak" class:hot={streak >= 3}>🔥 {streak}</span>
    <span class="chip">⭐ {stars}</span>
    <span class="chip">🏆 {trophies}</span>
    <span class="chip">🎯 {levelCorrect}/{TARGET}</span>
    <span class="chip">👑 Best {bestStreak}</span>
  </div>

  {#if celebrating}
    <div class="card celebrate">
      <div class="big-trophy">🏆</div>
      <div class="celebrate-title">Level complete!</div>
      <p class="celebrate-text">You earned a trophy for the {levelDef.label} table! Keep it up!</p>
      <div class="btn-row">
        {#if hasNext}
          <button class="btn primary" on:click={nextLevel}>Next level ▶</button>
        {/if}
        <button class="btn" on:click={() => selectLevel(level)}>Keep practising 🔁</button>
      </div>
    </div>
  {:else}
    <div class="card">
      <div class="equation" class:pop={locked} aria-label="problem">
        {a} <span class="opsign">×</span> {b} =
        <span class="ans">{locked ? product : '?'}</span>
      </div>

      <button class="hint-toggle" on:click={() => { hintOn = !hintOn; sfx.click() }}>
        {hintOn ? '🙈 Hide the dot array' : '👀 Show the dot array'}
      </button>

      {#if hintOn}
        <div class="visual" aria-label="dot array hint">
          <div class="array" class:small={smallDots} style="grid-template-columns: repeat({b}, 1fr)">
            {#each dots as row}
              <span class="dot r{row % 5}"></span>
            {/each}
          </div>
          <div class="vcap">
            {a} {a === 1 ? 'row' : 'rows'} of {b} — skip count: {skipCounts.join(', ')}!
          </div>
        </div>
      {/if}

      {#if mode === 'choice'}
        <div class="choices">
          {#each choices as c, i}
            <button
              class="choice c{i}"
              class:correct={locked && c === product}
              class:wrong={wrongPicks.includes(c)}
              disabled={locked || wrongPicks.includes(c)}
              on:click={() => pickChoice(c)}
            >
              {c}
              <span class="key-hint">{i + 1}</span>
            </button>
          {/each}
        </div>
        <div class="kbd-note">Tap an answer, or press 1–4 on a keyboard</div>
      {:else}
        <div class="type-area">
          <div class="answer-display" class:done={locked} aria-label="your answer">
            {answer === '' ? '?' : answer}
          </div>
          <div class="keypad">
            {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as d}
              <button class="key" on:click={() => typeDigit(d)}>{d}</button>
            {/each}
            <button class="key util" on:click={backspace} aria-label="backspace">⌫</button>
            <button class="key" on:click={() => typeDigit('0')}>0</button>
            <button class="key go" on:click={submitTyped} aria-label="check answer">✓</button>
          </div>
        </div>
      {/if}

      <div class="mode-row">
        <button class="mini" class:on={mode === 'choice'} on:click={() => setMode('choice')}>🎯 Tap answers</button>
        <button class="mini" class:on={mode === 'type'} on:click={() => setMode('type')}>⌨️ Type it</button>
        <button class="mini" on:click={newProblem}>🔀 New</button>
      </div>

      {#if message}
        <div class="msg" class:ok={msgKind === 'ok'} class:hintmsg={msgKind === 'hint'} aria-live="polite">
          {message}
        </div>
      {/if}
      {#if locked && autoNext > 0}
        <div class="next-note">
          Next question in {autoNext}…
          <button class="mini" on:click={newProblem}>Go now ▶</button>
        </div>
      {/if}
    </div>
  {/if}

  <div class="history">
    <div class="history-head">
      <div>
        📜 History
        <span class="stats">Total: {total} · ✅ {correctCount} · 💪 {wrongCount} · {correctPct}%</span>
      </div>
      <div class="history-actions">
        <button
          class="mini"
          on:click={() => {
            showHistory = !showHistory
            saveJSON(HISTORY_VIS_KEY, showHistory)
          }}
        >
          {showHistory ? 'Hide' : 'Show'}
        </button>
        <button class="mini" on:click={clearHistory}>Clear</button>
      </div>
    </div>
    {#if !showHistory}
      <div class="empty">History hidden</div>
    {:else if history.length === 0}
      <div class="empty">No tries yet — play a question! 🎈</div>
    {:else}
      <ul>
        {#each [...history].reverse() as h}
          <li class:ok={h.correct}>
            <span class="q">{levelEmoji(h.level)} {h.a} × {h.b} = {h.answer}</span>
            <span class="r">{h.correct ? '✅' : `💪 (=${h.expected})`}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</section>

<style>
  .wrap {
    --accent: #a78bfa;
    --accent-dark: #6d28d9;
    --accent-soft: #ede9fe;
    --ink: #1e293b;
    display: grid;
    gap: 0.9rem;
    justify-items: center;
    color: var(--ink);
    font-family: 'Comic Sans MS', 'Chalkboard SE', 'Comic Neue', 'Segoe UI', sans-serif;
  }
  .mascot {
    width: min(92vw, 560px);
    display: flex;
    align-items: center;
    gap: 0.75rem;
    background: linear-gradient(135deg, #e0f2fe, #ede9fe);
    border: 3px solid #ddd6fe;
    border-radius: 22px;
    padding: 0.6rem 0.9rem;
  }
  .mascot-img {
    width: 64px;
    height: 64px;
    object-fit: contain;
    animation: wiggle 2.6s ease-in-out infinite;
  }
  .mascot-emoji {
    width: 64px;
    height: 64px;
    font-size: 3rem;
    line-height: 64px;
    text-align: center;
    animation: wiggle 2.6s ease-in-out infinite;
  }
  .bubble {
    position: relative;
    flex: 1;
    background: #ffffff;
    border: 2px solid #e2e8f0;
    border-radius: 16px;
    padding: 0.55rem 0.8rem;
    font-weight: 700;
  }
  .bubble::before {
    content: '';
    position: absolute;
    left: -7px;
    top: 50%;
    width: 12px;
    height: 12px;
    background: #ffffff;
    border-left: 2px solid #e2e8f0;
    border-bottom: 2px solid #e2e8f0;
    transform: translateY(-50%) rotate(45deg);
  }
  .icon-btn {
    border: 2px solid #e2e8f0;
    background: #ffffff;
    border-radius: 14px;
    font-size: 1.3rem;
    width: 48px;
    height: 48px;
    cursor: pointer;
    flex-shrink: 0;
  }
  .icon-btn:active {
    transform: scale(0.92);
  }
  .levels {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    justify-content: center;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: 3px solid #e2e8f0;
    background: #ffffff;
    border-radius: 999px;
    padding: 0.55rem 1rem;
    min-height: 48px;
    font-size: 1rem;
    font-weight: 800;
    color: var(--ink);
    cursor: pointer;
    transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .pill:hover {
    transform: translateY(-2px);
  }
  .pill.active {
    background: var(--accent-soft);
    border-color: var(--accent);
    box-shadow: 0 4px 0 var(--accent);
    transform: translateY(-2px);
  }
  .pill-emoji {
    font-size: 1.2rem;
  }
  .scoreboard {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    justify-content: center;
  }
  .chip {
    background: #ffffff;
    border: 2px solid #e2e8f0;
    border-radius: 999px;
    padding: 0.3rem 0.75rem;
    font-weight: 800;
    font-size: 0.95rem;
  }
  .chip.streak.hot {
    background: #ffedd5;
    border-color: #fb923c;
    animation: pulse 1s ease-in-out infinite;
  }
  .card {
    width: min(92vw, 560px);
    background: #ffffff;
    border: 3px solid #e2e8f0;
    border-radius: 24px;
    box-shadow: 0 10px 0 rgba(148, 163, 184, 0.25);
    padding: 1.1rem;
    display: grid;
    gap: 0.85rem;
    justify-items: center;
    box-sizing: border-box;
  }
  .equation {
    font-size: clamp(2.2rem, 7vw, 3rem);
    font-weight: 900;
    letter-spacing: 0.02em;
    text-align: center;
  }
  .equation .opsign {
    color: var(--accent);
  }
  .equation .ans {
    color: var(--accent-dark);
    display: inline-block;
    min-width: 1.2em;
  }
  .equation.pop {
    animation: pop 0.45s ease;
  }
  .hint-toggle {
    border: 2px dashed var(--accent);
    background: var(--accent-soft);
    color: var(--ink);
    border-radius: 999px;
    padding: 0.45rem 1rem;
    font-weight: 800;
    font-size: 0.95rem;
    cursor: pointer;
    min-height: 44px;
  }
  .hint-toggle:active {
    transform: scale(0.96);
  }
  .visual {
    display: grid;
    gap: 0.5rem;
    justify-items: center;
    background: #f8fafc;
    border: 2px solid #e2e8f0;
    border-radius: 18px;
    padding: 0.9rem;
    width: 100%;
    box-sizing: border-box;
  }
  .array {
    display: grid;
    gap: 6px;
    justify-content: center;
  }
  .array.small {
    gap: 4px;
  }
  .dot {
    width: 17px;
    height: 17px;
    border-radius: 50%;
  }
  .array.small .dot {
    width: 11px;
    height: 11px;
  }
  .dot.r0 { background: #f59e0b; }
  .dot.r1 { background: #38bdf8; }
  .dot.r2 { background: #34d399; }
  .dot.r3 { background: #fb7185; }
  .dot.r4 { background: #a78bfa; }
  .vcap {
    font-size: 0.95rem;
    color: #64748b;
    font-weight: 700;
    text-align: center;
  }
  .choices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
    width: 100%;
  }
  .choice {
    position: relative;
    min-height: 64px;
    border-radius: 18px;
    border: 3px solid;
    font-size: 1.7rem;
    font-weight: 900;
    color: var(--ink);
    cursor: pointer;
    transition: transform 0.1s ease, box-shadow 0.15s ease;
  }
  .choice:hover:not(:disabled) {
    transform: translateY(-2px) scale(1.02);
  }
  .choice:active:not(:disabled) {
    transform: scale(0.96);
  }
  .choice.c0 { background: #dbeafe; border-color: #60a5fa; }
  .choice.c1 { background: #dcfce7; border-color: #4ade80; }
  .choice.c2 { background: #fef9c3; border-color: #facc15; }
  .choice.c3 { background: #fce7f3; border-color: #f472b6; }
  .choice.correct {
    background: #22c55e;
    border-color: #15803d;
    color: #ffffff;
    animation: pop 0.45s ease;
  }
  .choice.wrong {
    opacity: 0.45;
    background: #fee2e2;
    border-color: #fca5a5;
    animation: shake 0.4s ease;
  }
  .key-hint {
    position: absolute;
    top: 4px;
    right: 8px;
    font-size: 0.65rem;
    font-weight: 700;
    opacity: 0.5;
  }
  .kbd-note {
    font-size: 0.8rem;
    color: #94a3b8;
    font-weight: 700;
  }
  .type-area {
    display: grid;
    gap: 0.6rem;
    justify-items: center;
    width: 100%;
  }
  .answer-display {
    min-width: 140px;
    text-align: center;
    font-size: 2.1rem;
    font-weight: 900;
    padding: 0.2rem 0.8rem;
    border-bottom: 4px dashed var(--accent);
    color: var(--accent-dark);
  }
  .answer-display.done {
    color: #16a34a;
    border-bottom-color: #16a34a;
  }
  .keypad {
    display: grid;
    grid-template-columns: repeat(3, minmax(64px, 84px));
    gap: 0.5rem;
    justify-content: center;
  }
  .key {
    min-height: 54px;
    border-radius: 16px;
    border: 3px solid #cbd5e1;
    background: #f8fafc;
    font-size: 1.4rem;
    font-weight: 900;
    color: var(--ink);
    cursor: pointer;
  }
  .key:active {
    transform: scale(0.93);
    background: var(--accent-soft);
  }
  .key.util {
    background: #fee2e2;
    border-color: #fca5a5;
  }
  .key.go {
    background: #dcfce7;
    border-color: #4ade80;
  }
  .mode-row {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
    justify-content: center;
  }
  .mini {
    border: 2px solid #e2e8f0;
    background: #ffffff;
    border-radius: 999px;
    padding: 0.35rem 0.8rem;
    font-weight: 800;
    font-size: 0.85rem;
    color: var(--ink);
    cursor: pointer;
    min-height: 36px;
  }
  .mini.on {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .msg {
    width: 100%;
    box-sizing: border-box;
    text-align: center;
    padding: 0.6rem 0.9rem;
    border-radius: 16px;
    font-weight: 800;
    font-size: 1.05rem;
  }
  .msg.ok {
    background: #dcfce7;
    border: 2px solid #4ade80;
    animation: pop 0.45s ease;
  }
  .msg.hintmsg {
    background: #e0f2fe;
    border: 2px solid #7dd3fc;
  }
  .next-note {
    font-size: 0.9rem;
    font-weight: 700;
    color: #64748b;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .btn-row {
    display: flex;
    gap: 0.6rem;
    flex-wrap: wrap;
    justify-content: center;
  }
  .btn {
    min-height: 52px;
    padding: 0.6rem 1.2rem;
    border-radius: 16px;
    border: 3px solid #cbd5e1;
    background: #f8fafc;
    font-size: 1.05rem;
    font-weight: 900;
    color: var(--ink);
    cursor: pointer;
  }
  .btn.primary {
    background: var(--accent);
    border-color: var(--accent-dark);
    color: #ffffff;
  }
  .btn:active {
    transform: scale(0.95);
  }
  .celebrate {
    text-align: center;
    border-color: var(--accent);
    background: linear-gradient(180deg, #f5f3ff, #ffffff);
  }
  .big-trophy {
    font-size: 4rem;
    animation: pop 0.6s ease;
  }
  .celebrate-title {
    font-size: 1.8rem;
    font-weight: 900;
    color: var(--accent-dark);
  }
  .celebrate-text {
    margin: 0;
    font-weight: 700;
  }
  .history {
    width: min(92vw, 560px);
    display: grid;
    gap: 0.5rem;
  }
  .history-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    font-weight: 900;
  }
  .history-head .stats {
    margin-left: 0.4rem;
    font-size: 0.85rem;
    font-weight: 700;
    color: #64748b;
  }
  .history-actions {
    display: inline-flex;
    gap: 0.4rem;
  }
  .empty {
    color: #94a3b8;
    font-weight: 700;
    text-align: center;
    padding: 0.6rem;
    border: 2px dashed #e2e8f0;
    border-radius: 14px;
  }
  .history ul {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 6px;
    max-height: 220px;
    overflow: auto;
  }
  .history li {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.95rem;
    font-weight: 700;
    padding: 0.4rem 0.7rem;
    border: 2px solid #e2e8f0;
    border-radius: 12px;
    background: #ffffff;
  }
  .history li.ok {
    border-color: #86efac;
    background: #f0fdf4;
  }
  @keyframes pop {
    0% { transform: scale(0.6); }
    60% { transform: scale(1.12); }
    100% { transform: scale(1); }
  }
  @keyframes shake {
    0%, 100% { transform: translateX(0); }
    25% { transform: translateX(-6px); }
    75% { transform: translateX(6px); }
  }
  @keyframes wiggle {
    0%, 100% { transform: rotate(-4deg); }
    50% { transform: rotate(4deg); }
  }
  @keyframes pulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.08); }
  }
</style>
