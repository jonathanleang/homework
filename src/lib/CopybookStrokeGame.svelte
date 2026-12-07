<script>
  import { onDestroy, onMount } from 'svelte'
  import {
    LETTER_ART_URL,
    LOWER_STROKES,
    PHONICS_MAP,
    UPPER_STROKES,
    VOICE_PACKS,
    YEAR2_WORDS,
    arrowPath,
    burstConfetti,
    endPoint,
    getSpeechStyle,
    getVoicePack,
    isMuted,
    loadJSON,
    playChime,
    playStrokeDemo,
    progressOnPolylineForward,
    randomPraise,
    saveJSON,
    setMuted,
    setSpeechStyle,
    setVoicePack,
    speakCue,
    speakLetter,
    speakPraise,
    speakWord,
    starsForMistakes,
    stopSpeech,
    strokePath,
    svgPointFromEvent,
    trailPath,
  } from './letterHelpers.js'
  import { awardStars } from './starBank.js'
  import { recordHomeworkCorrect } from './guidedAccess.js'

  const SETTINGS_KEY = 'cs2_settings'
  const STARS_KEY = 'cs2_stars'

  const MODES = [
    { id: 'ABC', label: 'ABC', hint: 'Capital letters' },
    { id: 'abc', label: 'abc', hint: 'Small letters' },
    { id: 'word', label: 'Words', hint: 'Short words' },
  ]

  let mode = 'ABC'
  let letter = 'A'
  let word = ''
  let wordIndex = 0
  let strokeIndex = 0
  let mistakes = 0
  let message = 'Trace the highlighted stroke, starting at the dot.'
  let sayLetter = true
  let tolerance = 18
  let muted = false
  let artError = false
  let voicePack = 'maisie'
  let speechStyle = 'phonics'
  let lastCueAt = 0

  let starsMap = {}

  let svgEl
  let drawing = false
  let trail = []
  let lastT = 0
  let bad = false
  let startOk = false

  let sparkles = []
  let sparkleId = 0

  let demoDot = null
  let demoStrokeIdx = -1
  let cancelDemo = null
  let demoTimer = null
  let advanceTimer = null
  let speakTimer = null

  function mapFor(m) {
    return m === 'ABC' ? UPPER_STROKES : LOWER_STROKES
  }

  $: strokesMap = mapFor(mode)
  $: letterKeys = Object.keys(strokesMap)
  $: currentStrokes = strokesMap[letter]?.strokes || []
  $: isWord = mode === 'word'
  $: totalStars = Object.values(starsMap).reduce((a, b) => a + (b || 0), 0)
  $: letterStarKey = String(letter || 'A').toUpperCase()
  $: letterStars = starsMap[letterStarKey] || 0

  function saveSettings() {
    saveJSON(SETTINGS_KEY, { mode, sayLetter, tolerance })
  }

  function saveStars() {
    saveJSON(STARS_KEY, starsMap)
  }

  function stopDemo() {
    if (cancelDemo) {
      cancelDemo()
      cancelDemo = null
    }
    if (demoTimer) {
      clearTimeout(demoTimer)
      demoTimer = null
    }
    demoDot = null
    demoStrokeIdx = -1
  }

  function watchDemo({ announce = false } = {}) {
    stopDemo()
    if (!currentStrokes.length) return
    message = 'Watch how to draw! 👀'
    if (announce) speakCue('watch', { enabled: sayLetter })
    cancelDemo = playStrokeDemo(
      currentStrokes,
      (x, y, si) => {
        demoDot = { x, y }
        demoStrokeIdx = si
      },
      () => {
        demoDot = null
        demoStrokeIdx = -1
        cancelDemo = null
        message = 'Now you try! Start at the dot.'
      }
    )
  }

  function scheduleDemo() {
    stopDemo()
    demoTimer = setTimeout(() => {
      demoTimer = null
      watchDemo()
    }, 450)
  }

  function resetStrokeState() {
    strokeIndex = 0
    mistakes = 0
    trail = []
    lastT = 0
    bad = false
    startOk = false
    drawing = false
    message = 'Trace the highlighted stroke, starting at the dot.'
  }

  function cue(id, minGapMs = 3000) {
    const now = Date.now()
    if (now - lastCueAt < minGapMs) return
    lastCueAt = now
    speakCue(id, { enabled: sayLetter })
  }

  function speakWordSoon(w, gapMs = 1600) {
    if (speakTimer) clearTimeout(speakTimer)
    speakTimer = setTimeout(() => {
      speakTimer = null
      speakWord(w, { enabled: sayLetter })
    }, gapMs)
  }

  function changeVoice() {
    voicePack = setVoicePack(voicePack)
    if (isWord) speakWord(word, { enabled: true })
    else speakLetter(letter, { enabled: true })
  }

  function changeStyle(style) {
    if (style === speechStyle) return
    speechStyle = setSpeechStyle(style)
    speakLetter(letter, { enabled: true, style: speechStyle })
  }

  function hearIt() {
    if (isWord) speakWord(word, { enabled: true })
    else speakLetter(letter, { enabled: true })
  }

  function selectLetter(ch, { demo = true, speak = true } = {}) {
    if (!mapFor(mode)[ch]) return
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
    letter = ch
    resetStrokeState()
    if (speak) speakLetter(ch, { enabled: sayLetter })
    if (demo) scheduleDemo()
    else stopDemo()
  }

  function newWord() {
    const pool = YEAR2_WORDS.filter((w) => w !== word)
    word = pool[Math.floor(Math.random() * pool.length)] || YEAR2_WORDS[0]
    wordIndex = 0
    message = `Let's write "${word}"!`
    selectLetter(word[0], { speak: false })
    speakCue('new_word', { enabled: sayLetter })
    speakWordSoon(word)
  }

  function chooseMode(id) {
    if (mode === id) return
    mode = id
    saveSettings()
    if (mode === 'word') {
      newWord()
    } else {
      selectLetter(Object.keys(mapFor(mode))[0])
    }
  }

  function emitSparkle(x, y) {
    sparkleId += 1
    const id = sparkleId
    sparkles = [
      ...sparkles.slice(-50),
      { id, x, y, hue: (id * 67) % 360, size: 1.8 + Math.random() * 2.4 },
    ]
    setTimeout(() => {
      sparkles = sparkles.filter((s) => s.id !== id)
    }, 700)
  }

  function currentStroke() {
    return currentStrokes[strokeIndex] || null
  }

  function tick(x, y) {
    const poly = currentStroke()
    if (!poly) return
    const p = progressOnPolylineForward(x, y, poly, lastT)
    if (p.dist > tolerance) {
      bad = true
      return
    }
    if (p.t01 + 0.02 < lastT) {
      bad = true
      return
    }
    lastT = Math.max(lastT, p.t01)
  }

  function startDraw(e) {
    if (!svgEl) return
    e.preventDefault?.()
    if (typeof e?.pointerId === 'number') svgEl.setPointerCapture?.(e.pointerId)
    const poly = currentStroke()
    if (!poly || strokeIndex >= currentStrokes.length) return
    stopDemo()
    const p = svgPointFromEvent(e, svgEl)
    const [sx, sy] = poly[0]
    if (Math.hypot(p.x - sx, p.y - sy) > tolerance * 1.3) {
      bad = true
      drawing = false
      message = 'Start at the blue dot! 🔵'
      cue('start')
      return
    }
    drawing = true
    bad = false
    lastT = 0
    startOk = true
    trail = [p]
    emitSparkle(p.x, p.y)
    message = `Stroke ${strokeIndex + 1}: follow the line!`
    tick(p.x, p.y)
  }

  function moveDraw(e) {
    if (!drawing) return
    e.preventDefault?.()
    const p = svgPointFromEvent(e, svgEl)
    trail = [...trail, p]
    emitSparkle(p.x, p.y)
    tick(p.x, p.y)
  }

  function endDraw() {
    if (!drawing) return
    drawing = false
    if (!startOk) {
      message = 'Start at the blue dot! 🔵'
      return
    }
    if (bad) {
      mistakes += 1
      playChime('wrong')
      message = 'Try again — stay on the line. You can do it!'
      cue('try')
      return
    }
    if (lastT < 0.92) {
      mistakes += 1
      message = 'Keep going to the end of the stroke!'
      return
    }
    strokeIndex += 1
    trail = []
    lastT = 0
    bad = false
    startOk = false
    playChime('pop')

    if (strokeIndex >= currentStrokes.length) {
      letterComplete()
    } else {
      message = `Great! Now stroke ${strokeIndex + 1}.`
    }
  }

  function letterComplete() {
    const earned = starsForMistakes(mistakes)
    if (earned > (starsMap[letterStarKey] || 0)) {
      starsMap = { ...starsMap, [letterStarKey]: earned }
      saveStars()
    }
    playChime('win')
    recordHomeworkCorrect('copybook')
    const r = svgEl?.getBoundingClientRect?.()
    if (r) {
      burstConfetti({ count: 28, x: r.left + r.width / 2, y: r.top + r.height / 2, spread: 170 })
    } else {
      burstConfetti({ count: 28 })
    }

    if (mode === 'word') {
      wordIndex += 1
      if (wordIndex >= word.length) {
        awardStars(3, 'Copybook Letters Goal')
        playChime('star')
        burstConfetti({ count: 50, spread: 260 })
        message = `You wrote "${word}"! 🎉`
        speakPraise(randomPraise(), { enabled: sayLetter, delayMs: 220 })
        advanceTimer = setTimeout(() => newWord(), 1900)
        return
      }
      awardStars(1, 'Copybook Letters')
      message = `Nice! Next letter…`
      speakPraise(randomPraise(), { enabled: sayLetter, delayMs: 220 })
      advanceTimer = setTimeout(() => selectLetter(word[wordIndex], { speak: false }), 750)
      return
    }

    awardStars(1, 'Copybook Letters')
    message = `${randomPraise()} Letter ${letterStarKey} complete! ${'⭐'.repeat(earned)}`
    speakPraise(randomPraise(), { enabled: sayLetter, delayMs: 220 })
    advanceTimer = setTimeout(() => {
      const idx = letterKeys.indexOf(letter)
      const next = letterKeys[(idx + 1) % letterKeys.length]
      selectLetter(next)
    }, 1300)
  }

  function restartLetter() {
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
    resetStrokeState()
    scheduleDemo()
  }

  function toggleMute() {
    muted = setMuted(!muted)
  }

  onMount(() => {
    const s = loadJSON(SETTINGS_KEY, {})
    if (s && typeof s === 'object') {
      if (typeof s.mode === 'string' && MODES.some((m) => m.id === s.mode)) mode = s.mode
      if (typeof s.sayLetter === 'boolean') sayLetter = s.sayLetter
      if (typeof s.tolerance === 'number') tolerance = Math.max(10, Math.min(30, s.tolerance))
    }
    const st = loadJSON(STARS_KEY, {})
    if (st && typeof st === 'object') starsMap = st
    muted = isMuted()
    voicePack = getVoicePack()
    speechStyle = getSpeechStyle()
    if (mode === 'word') newWord()
    else selectLetter(Object.keys(mapFor(mode))[0])
  })

  onDestroy(() => {
    stopDemo()
    stopSpeech()
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
    if (speakTimer) {
      clearTimeout(speakTimer)
      speakTimer = null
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
      <div class="hero-emoji" aria-hidden="true">🐰🖍️✨</div>
    {/if}
    <div class="hero-text">
      <h1>Trace &amp; Sparkle</h1>
      <p>Watch the demo, then trace with your magic rainbow pen!</p>
    </div>
  </header>

  <div class="modes" role="tablist" aria-label="Practice modes">
    {#each MODES as m (m.id)}
      <button
        class="mode"
        class:active={m.id === mode}
        role="tab"
        aria-selected={m.id === mode}
        title={m.hint}
        on:click={() => chooseMode(m.id)}
      >
        {m.label}
      </button>
    {/each}
  </div>

  <section class="panel">
    <div class="controls">
      <button class="btn primary" on:click={() => watchDemo({ announce: true })}>👀 Watch how to draw!</button>
      <button class="btn" on:click={hearIt}>🔊 Hear it</button>
      <button class="btn" on:click={restartLetter}>🔁 Restart</button>
      {#if isWord}
        <button class="btn" on:click={newWord}>🔄 New word</button>
      {/if}
      <label class="check">
        <input type="checkbox" bind:checked={sayLetter} on:change={saveSettings} />
        <span>🔈 Auto voice</span>
      </label>
      <label class="control">
        <span>Difficulty</span>
        <select bind:value={tolerance} on:change={saveSettings}>
          <option value={24}>Easy</option>
          <option value={18}>Normal</option>
          <option value={14}>Hard</option>
        </select>
      </label>
      <button class="icon-btn" on:click={toggleMute} aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}>
        {muted ? '🔇' : '🔊'}
      </button>
    </div>

    <div class="voice-row">
      <label class="control">
        <span>Voice</span>
        <select bind:value={voicePack} on:change={changeVoice} aria-label="Choose a voice">
          {#each VOICE_PACKS as p (p.id)}
            <option value={p.id}>{p.icon} {p.label}</option>
          {/each}
        </select>
      </label>
      <div class="style-toggle" role="group" aria-label="Speech style">
        <button
          class="style-btn"
          class:active={speechStyle === 'phonics'}
          on:click={() => changeStyle('phonics')}
        >
          🍎 A is for apple
        </button>
        <button
          class="style-btn"
          class:active={speechStyle === 'letter'}
          on:click={() => changeStyle('letter')}
        >
          🔤 Letter A
        </button>
      </div>
    </div>

    <div class="status" aria-live="polite">
      <div class="row">
        <div class="badge">
          <span class="label">{isWord ? 'Word' : 'Letter'}</span>
          <span class="value">{isWord ? word : letter}</span>
        </div>
        <div class="badge">
          <span class="label">Stroke</span>
          <span class="value">{Math.min(strokeIndex + 1, currentStrokes.length)}/{currentStrokes.length}</span>
        </div>
        <div class="badge">
          <span class="label">This letter</span>
          <span class="value stars">{'★'.repeat(letterStars)}{'☆'.repeat(3 - letterStars)}</span>
        </div>
        <div class="badge">
          <span class="label">Total</span>
          <span class="value">⭐ {totalStars}</span>
        </div>
      </div>
      <div class="msg" class:bad>{message}</div>
      {#if !isWord && PHONICS_MAP[letterStarKey]}
        <div class="phonics-badge">
          {PHONICS_MAP[letterStarKey].emoji} {PHONICS_MAP[letterStarKey].phrase}
        </div>
      {/if}
    </div>
  </section>

  {#if isWord}
    <div class="word-chips" aria-label="word progress">
      {#each word.split('') as ch, i (i)}
        <span class="chip" class:done={i < wordIndex} class:current={i === wordIndex}>{ch}</span>
      {/each}
    </div>
  {/if}

  <section class="board">
    <svg
      bind:this={svgEl}
      class="svg"
      viewBox="0 0 100 100"
      role="img"
      aria-label="trace letter"
      on:pointerdown={startDraw}
      on:pointermove={moveDraw}
      on:pointerup={endDraw}
      on:pointercancel={endDraw}
      on:mouseleave={endDraw}
      style="touch-action: none;"
    >
      <defs>
        <filter id="softS" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="rgba(0,0,0,0.18)" />
        </filter>
        <marker id="arrowS" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(34, 197, 94, 0.95)" />
        </marker>
        <linearGradient id="rainbowS" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ef4444" />
          <stop offset="25%" stop-color="#f59e0b" />
          <stop offset="50%" stop-color="#22c55e" />
          <stop offset="75%" stop-color="#3b82f6" />
          <stop offset="100%" stop-color="#a855f7" />
        </linearGradient>
      </defs>

      <line x1="10" y1="20" x2="90" y2="20" class="guide" />
      <line x1="10" y1="50" x2="90" y2="50" class="guide mid" />
      <line x1="10" y1="90" x2="90" y2="90" class="guide" />

      {#each currentStrokes as s, idx (idx)}
        <path
          d={strokePath(s)}
          class="stroke"
          class:done={idx < strokeIndex}
          class:current={idx === strokeIndex}
          class:demo={demoDot && idx === demoStrokeIdx}
        />
        <text x={s?.[0]?.[0] ?? 10} y={(s?.[0]?.[1] ?? 10) - 2} class="num">{idx + 1}</text>
        {#if idx === strokeIndex}
          <circle cx={s?.[0]?.[0] ?? 0} cy={s?.[0]?.[1] ?? 0} r="3.4" class="start" filter="url(#softS)" />
          {#if endPoint(s)}
            <circle cx={endPoint(s).x} cy={endPoint(s).y} r="2.8" class="end" />
          {/if}
          {#if arrowPath(s, lastT)}
            <path d={arrowPath(s, lastT)} class="arrow" marker-end="url(#arrowS)" />
          {/if}
        {/if}
      {/each}

      <path d={trailPath(trail)} class="trail" class:bad stroke="url(#rainbowS)" />

      {#each sparkles as sp (sp.id)}
        <circle cx={sp.x} cy={sp.y} r={sp.size} class="sparkle" style="--sh: {sp.hue}" />
      {/each}

      {#if demoDot}
        <circle cx={demoDot.x} cy={demoDot.y} r="4.6" class="demo-dot" />
      {/if}
    </svg>
    <div class="hint">Start at the blue dot, follow the arrow to the green dot. Lift at the end!</div>
  </section>

  {#if !isWord}
    <section class="picker" aria-label="pick a letter">
      {#each letterKeys as ch (ch)}
        <button
          class="pkey"
          class:active={ch === letter}
          on:click={() => selectLetter(ch)}
          aria-label={`practice letter ${ch}`}
        >
          <span class="pchar">{ch}</span>
          <span class="pstars">
            {#each [0, 1, 2] as si}
              <span class="pstar" class:earned={si < (starsMap[String(ch).toUpperCase()] || 0)}>★</span>
            {/each}
          </span>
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
    gap: .45rem;
    justify-content: center;
    flex-wrap: wrap;
  }
  .mode {
    padding: .45rem 1.1rem;
    border-radius: 999px;
    border: 2px solid #e5e7eb;
    background: #ffffff;
    color: #374151;
    font-weight: 900;
    font-size: 1rem;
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
    gap: .5rem;
    justify-content: center;
    align-items: end;
  }
  .btn {
    padding: .5rem .8rem;
    border-radius: .7rem;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 800;
    cursor: pointer;
  }
  .btn.primary {
    background: #dbeafe;
    border-color: #93c5fd;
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
  .control {
    display: grid;
    gap: .2rem;
    text-align: left;
  }
  .control span {
    font-size: .8rem;
    color: #374151;
    font-weight: 700;
  }
  select {
    font-size: .95rem;
    padding: .4rem .55rem;
    border-radius: .6rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    color: #111827;
  }
  .icon-btn {
    padding: .4rem .65rem;
    border-radius: .7rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    font-size: 1rem;
    cursor: pointer;
  }

  .voice-row {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
    justify-content: center;
    align-items: end;
  }
  .style-toggle {
    display: inline-flex;
    gap: .25rem;
    padding: .2rem;
    border-radius: .8rem;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
  }
  .style-btn {
    padding: .35rem .65rem;
    border-radius: .6rem;
    border: 2px solid transparent;
    background: transparent;
    color: #374151;
    font-weight: 800;
    font-size: .85rem;
    cursor: pointer;
    transition: background .15s ease, border-color .15s ease;
  }
  .style-btn.active {
    background: #ffffff;
    border-color: #f59e0b;
    color: #b45309;
  }
  .phonics-badge {
    justify-self: center;
    padding: .35rem .9rem;
    border-radius: 999px;
    border: 2px solid #fcd34d;
    background: #fffbeb;
    color: #92400e;
    font-weight: 900;
    font-size: 1rem;
  }

  .status {
    display: grid;
    gap: .55rem;
    text-align: center;
  }
  .row {
    display: flex;
    gap: .55rem;
    justify-content: center;
    flex-wrap: wrap;
  }
  .badge {
    display: grid;
    gap: .1rem;
    padding: .45rem .7rem;
    border-radius: .75rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    min-width: 5.5rem;
  }
  .badge .label {
    font-size: .75rem;
    color: #6b7280;
    font-weight: 700;
  }
  .badge .value {
    font-size: 1.15rem;
    font-weight: 900;
    color: #111827;
    letter-spacing: .06em;
  }
  .badge .value.stars {
    color: #f59e0b;
  }
  .msg {
    font-weight: 800;
    color: #111827;
    min-height: 1.4em;
  }
  .msg.bad {
    color: #b91c1c;
  }

  .word-chips {
    display: flex;
    gap: .4rem;
    justify-content: center;
  }
  .chip {
    width: 2.7rem;
    height: 3rem;
    display: grid;
    place-items: center;
    border-radius: .75rem;
    border: 2px solid #d1d5db;
    background: #f9fafb;
    font-size: 1.7rem;
    font-weight: 900;
    color: #111827;
    text-transform: lowercase;
  }
  .chip.done {
    background: #dcfce7;
    border-color: #22c55e;
    color: #166534;
  }
  .chip.current {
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

  .board {
    width: min(92vw, 560px);
    border: 1px solid #e5e7eb;
    border-radius: 16px;
    background: #ffffff;
    padding: .9rem;
    display: grid;
    gap: .7rem;
  }
  .svg {
    width: min(480px, 86vw);
    aspect-ratio: 1 / 1;
    margin: 0 auto;
    border-radius: 18px;
    border: 3px solid #111827;
    background: radial-gradient(circle at 25% 20%, #ffffff, #f3f4f6);
    overflow: hidden;
    display: block;
  }
  .guide {
    stroke: rgba(17, 24, 39, 0.22);
    stroke-width: 1.2;
  }
  .guide.mid {
    stroke-dasharray: 3 3;
  }
  .stroke {
    fill: none;
    stroke: rgba(17, 24, 39, 0.2);
    stroke-width: 8;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 7 5;
  }
  .stroke.done {
    stroke: rgba(34, 197, 94, 0.4);
    stroke-dasharray: none;
  }
  .stroke.current {
    stroke: rgba(37, 99, 235, 0.55);
    stroke-width: 10;
    animation: march 1.1s linear infinite;
  }
  .stroke.demo {
    stroke: rgba(245, 158, 11, 0.7);
  }
  @keyframes march {
    to { stroke-dashoffset: -24; }
  }
  .num {
    font-size: 7px;
    font-weight: 900;
    fill: rgba(17, 24, 39, 0.55);
    user-select: none;
  }
  .start {
    fill: #2563eb;
    stroke: #ffffff;
    stroke-width: 1.4;
    animation: pulse 1.2s ease-in-out infinite;
    transform-box: fill-box;
    transform-origin: center;
  }
  @keyframes pulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.35); }
  }
  .end {
    fill: rgba(34, 197, 94, 0.25);
    stroke: rgba(34, 197, 94, 0.95);
    stroke-width: 1.8;
    pointer-events: none;
  }
  .arrow {
    fill: none;
    stroke: rgba(34, 197, 94, 0.95);
    stroke-width: 2.2;
    opacity: .7;
    stroke-linecap: round;
    pointer-events: none;
  }
  .trail {
    fill: none;
    stroke-width: 4.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    pointer-events: none;
  }
  .trail.bad {
    stroke: rgba(220, 38, 38, 0.9);
  }
  .sparkle {
    fill: hsl(var(--sh), 95%, 62%);
    stroke: #ffffff;
    stroke-width: .5;
    pointer-events: none;
    animation: spark .7s ease-out forwards;
    transform-box: fill-box;
    transform-origin: center;
  }
  @keyframes spark {
    0% { opacity: 1; transform: scale(.5); }
    100% { opacity: 0; transform: scale(2); }
  }
  .demo-dot {
    fill: #f59e0b;
    stroke: #ffffff;
    stroke-width: 1.6;
    pointer-events: none;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, .3));
  }
  .hint {
    text-align: center;
    color: #374151;
    font-weight: 700;
    font-size: .92rem;
  }

  .picker {
    width: min(92vw, 560px);
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(3.4rem, 1fr));
    gap: .4rem;
  }
  .pkey {
    display: grid;
    gap: .05rem;
    justify-items: center;
    padding: .35rem .1rem .25rem;
    border-radius: .7rem;
    border: 2px solid #e5e7eb;
    background: #ffffff;
    cursor: pointer;
    transition: transform .1s ease, border-color .15s ease;
  }
  .pkey:hover {
    transform: translateY(-2px);
    border-color: #c7d2fe;
  }
  .pkey.active {
    border-color: #6366f1;
    background: #eef2ff;
  }
  .pchar {
    font-size: 1.25rem;
    font-weight: 900;
    color: #111827;
    line-height: 1.1;
  }
  .pstars {
    font-size: .6rem;
    letter-spacing: .05em;
  }
  .pstar {
    color: #e5e7eb;
  }
  .pstar.earned {
    color: #f59e0b;
  }

  @media (max-width: 480px) {
    .panel,
    .board {
      padding: .8rem;
    }
    .picker {
      grid-template-columns: repeat(auto-fill, minmax(2.9rem, 1fr));
    }
  }
</style>
