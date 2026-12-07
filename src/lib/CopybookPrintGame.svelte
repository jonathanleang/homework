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
    pointAtT,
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
    waypointTsForPoly,
    waypointsForPoly,
  } from './letterHelpers.js'
  import { awardStars } from './starBank.js'
  import { recordHomeworkCorrect } from './guidedAccess.js'

  const SETTINGS_KEY = 'cp2_settings'
  const STARS_KEY = 'cp2_stars'

  const MODES = [
    { id: 'pair', label: 'Aa pairs', hint: 'Capital + small together' },
    { id: 'upper', label: 'ABC', hint: 'Capital letters' },
    { id: 'lower', label: 'abc', hint: 'Small letters' },
    { id: 'word', label: 'Words', hint: 'Short words' },
  ]

  const LETTER_KEYS = Object.keys(UPPER_STROKES)

  let mode = 'pair'
  let letterCap = 'A'
  let letterSmall = 'a'
  let word = ''
  let wordIndex = 0
  let mistakes = 0
  let message = 'Trace both letters: start at the blue dot.'
  let sayLetter = true
  let tolerance = 16
  let muted = false
  let artError = false
  let voicePack = 'maisie'
  let speechStyle = 'phonics'
  let lastCueAt = 0

  let starsMap = {}

  let capSvgEl
  let smallSvgEl
  let boardsEl

  let capDrawing = false
  let capBad = false
  let capLastT = 0
  let capStartOk = false
  let capWaypointIndex = 0
  let capTrail = []
  let capStrokeIndex = 0
  let capSparkles = []

  let smallDrawing = false
  let smallBad = false
  let smallLastT = 0
  let smallStartOk = false
  let smallWaypointIndex = 0
  let smallTrail = []
  let smallStrokeIndex = 0
  let smallSparkles = []

  let sparkleId = 0

  let capDemoDot = null
  let capDemoIdx = -1
  let smallDemoDot = null
  let smallDemoIdx = -1
  let cancelCapDemo = null
  let cancelSmallDemo = null
  let demoTimer = null
  let advanceTimer = null
  let speakTimer = null

  $: capStrokes = UPPER_STROKES[letterCap]?.strokes || []
  $: smallStrokes = LOWER_STROKES[letterSmall]?.strokes || []
  $: capTotal = capStrokes.length
  $: smallTotal = smallStrokes.length
  $: showCap = mode !== 'lower'
  $: showSmall = mode !== 'upper'
  $: isWord = mode === 'word'
  $: totalStars = Object.values(starsMap).reduce((a, b) => a + (b || 0), 0)
  $: letterStars = starsMap[letterCap] || 0

  function saveSettings() {
    saveJSON(SETTINGS_KEY, { mode, sayLetter, tolerance })
  }

  function saveStars() {
    saveJSON(STARS_KEY, starsMap)
  }

  function stopDemos() {
    if (cancelCapDemo) {
      cancelCapDemo()
      cancelCapDemo = null
    }
    if (cancelSmallDemo) {
      cancelSmallDemo()
      cancelSmallDemo = null
    }
    if (demoTimer) {
      clearTimeout(demoTimer)
      demoTimer = null
    }
    capDemoDot = null
    capDemoIdx = -1
    smallDemoDot = null
    smallDemoIdx = -1
  }

  function watchDemo({ announce = false } = {}) {
    stopDemos()
    message = 'Watch how to draw! 👀'
    if (announce) speakCue('watch', { enabled: sayLetter })
    if (showCap && capStrokes.length) {
      cancelCapDemo = playStrokeDemo(
        capStrokes,
        (x, y, si) => {
          capDemoDot = { x, y }
          capDemoIdx = si
        },
        () => {
          capDemoDot = null
          capDemoIdx = -1
          cancelCapDemo = null
        }
      )
    }
    if (showSmall && smallStrokes.length) {
      cancelSmallDemo = playStrokeDemo(
        smallStrokes,
        (x, y, si) => {
          smallDemoDot = { x, y }
          smallDemoIdx = si
        },
        () => {
          smallDemoDot = null
          smallDemoIdx = -1
          cancelSmallDemo = null
        }
      )
    }
  }

  function scheduleDemo() {
    stopDemos()
    demoTimer = setTimeout(() => {
      demoTimer = null
      watchDemo()
    }, 450)
  }

  function resetSide(side) {
    if (side === 'cap') {
      capStrokeIndex = 0
      capDrawing = false
      capBad = false
      capLastT = 0
      capStartOk = false
      capWaypointIndex = 0
      capTrail = []
    } else {
      smallStrokeIndex = 0
      smallDrawing = false
      smallBad = false
      smallLastT = 0
      smallStartOk = false
      smallWaypointIndex = 0
      smallTrail = []
    }
  }

  function resetLetterState() {
    resetSide('cap')
    resetSide('small')
    mistakes = 0
    message = mode === 'word'
      ? `Let's write "${word}"! Trace both letters.`
      : 'Trace both letters: start at the blue dot.'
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
    else speakLetter(letterCap, { enabled: true })
  }

  function changeStyle(style) {
    if (style === speechStyle) return
    speechStyle = setSpeechStyle(style)
    speakLetter(letterCap, { enabled: true, style: speechStyle })
  }

  function hearIt() {
    if (isWord) speakWord(word, { enabled: true })
    else speakLetter(letterCap, { enabled: true })
  }

  function selectLetter(ch, { demo = true, speak = true } = {}) {
    const cap = String(ch).toUpperCase()
    if (!UPPER_STROKES[cap]) return
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
    letterCap = cap
    letterSmall = cap.toLowerCase()
    resetLetterState()
    if (speak) speakLetter(cap, { enabled: sayLetter })
    if (demo) scheduleDemo()
    else stopDemos()
  }

  function newWord() {
    const pool = YEAR2_WORDS.filter((w) => w !== word)
    word = pool[Math.floor(Math.random() * pool.length)] || YEAR2_WORDS[0]
    wordIndex = 0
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
      selectLetter(letterCap)
    }
  }

  function emitSparkle(side, x, y) {
    sparkleId += 1
    const id = sparkleId
    const sp = { id, x, y, hue: (id * 67) % 360, size: 1.8 + Math.random() * 2.4 }
    if (side === 'cap') {
      capSparkles = [...capSparkles.slice(-50), sp]
    } else {
      smallSparkles = [...smallSparkles.slice(-50), sp]
    }
    setTimeout(() => {
      capSparkles = capSparkles.filter((s) => s.id !== id)
      smallSparkles = smallSparkles.filter((s) => s.id !== id)
    }, 700)
  }

  function currentStroke(side) {
    if (side === 'cap') return capStrokes[capStrokeIndex] || null
    return smallStrokes[smallStrokeIndex] || null
  }

  function setBad(side) {
    if (side === 'cap') capBad = true
    else smallBad = true
  }

  function tick(side, x, y) {
    const poly = currentStroke(side)
    if (!poly) return
    const minT01 = side === 'cap' ? capLastT : smallLastT
    const p = progressOnPolylineForward(x, y, poly, minT01)
    if (p.dist > tolerance) {
      setBad(side)
      return
    }
    const wts = waypointTsForPoly(poly)
    if (wts.length) {
      const slack = 0.02
      const radius = tolerance * 1.15
      if (side === 'cap') {
        while (capWaypointIndex < wts.length) {
          const wp = pointAtT(poly, wts[capWaypointIndex])
          if (Math.hypot(x - wp.x, y - wp.y) <= radius || p.t01 >= wts[capWaypointIndex] - slack) {
            capWaypointIndex += 1
          } else break
        }
      } else {
        while (smallWaypointIndex < wts.length) {
          const wp = pointAtT(poly, wts[smallWaypointIndex])
          if (Math.hypot(x - wp.x, y - wp.y) <= radius || p.t01 >= wts[smallWaypointIndex] - slack) {
            smallWaypointIndex += 1
          } else break
        }
      }
    }
    if (p.t01 + 0.02 < minT01) {
      setBad(side)
      return
    }
    if (side === 'cap') capLastT = Math.max(capLastT, p.t01)
    else smallLastT = Math.max(smallLastT, p.t01)
  }

  function startDraw(side, e) {
    const el = side === 'cap' ? capSvgEl : smallSvgEl
    if (!el) return
    e.preventDefault?.()
    if (typeof e?.pointerId === 'number') el.setPointerCapture?.(e.pointerId)
    const poly = currentStroke(side)
    const idx = side === 'cap' ? capStrokeIndex : smallStrokeIndex
    const total = side === 'cap' ? capTotal : smallTotal
    if (!poly || idx >= total) return
    stopDemos()

    const p = svgPointFromEvent(e, el)
    const [sx, sy] = poly[0]
    if (Math.hypot(p.x - sx, p.y - sy) > tolerance * 1.2) {
      setBad(side)
      if (side === 'cap') capDrawing = false
      else smallDrawing = false
      message = side === 'cap' ? 'Capital: start at the blue dot! 🔵' : 'Small letter: start at the blue dot! 🔵'
      cue('start')
      return
    }

    if (side === 'cap') {
      capDrawing = true
      capBad = false
      capLastT = 0
      capStartOk = true
      capWaypointIndex = 0
      capTrail = [p]
    } else {
      smallDrawing = true
      smallBad = false
      smallLastT = 0
      smallStartOk = true
      smallWaypointIndex = 0
      smallTrail = [p]
    }
    emitSparkle(side, p.x, p.y)
    message = side === 'cap' ? 'Capital: follow the line!' : 'Small letter: follow the line!'
    tick(side, p.x, p.y)
  }

  function moveDraw(side, e) {
    if (side === 'cap' && !capDrawing) return
    if (side === 'small' && !smallDrawing) return
    e.preventDefault?.()
    const el = side === 'cap' ? capSvgEl : smallSvgEl
    const p = svgPointFromEvent(e, el)
    if (side === 'cap') capTrail = [...capTrail, p]
    else smallTrail = [...smallTrail, p]
    emitSparkle(side, p.x, p.y)
    tick(side, p.x, p.y)
  }

  function endDraw(side) {
    if (side === 'cap' && !capDrawing) return
    if (side === 'small' && !smallDrawing) return
    if (side === 'cap') capDrawing = false
    else smallDrawing = false

    const startOk = side === 'cap' ? capStartOk : smallStartOk
    const bad = side === 'cap' ? capBad : smallBad
    const lastT = side === 'cap' ? capLastT : smallLastT
    const label = side === 'cap' ? 'Capital' : 'Small letter'

    if (!startOk) {
      message = `${label}: start at the blue dot! 🔵`
      return
    }
    if (bad) {
      mistakes += 1
      playChime('wrong')
      message = `${label}: try again — stay on the line. You can do it!`
      cue('try')
      return
    }
    if (lastT < 0.92) {
      mistakes += 1
      message = `${label}: keep going to the end of the stroke!`
      return
    }
    const poly = currentStroke(side)
    const wts = waypointTsForPoly(poly)
    const wIndex = side === 'cap' ? capWaypointIndex : smallWaypointIndex
    if (wts.length && wIndex < wts.length) {
      message = `${label}: follow the dots around the curve!`
      return
    }

    if (side === 'cap') {
      capStrokeIndex += 1
      capTrail = []
      capLastT = 0
      capStartOk = false
      capWaypointIndex = 0
    } else {
      smallStrokeIndex += 1
      smallTrail = []
      smallLastT = 0
      smallStartOk = false
      smallWaypointIndex = 0
    }
    playChime('pop')

    const capDone = capStrokeIndex >= capTotal
    const smallDone = smallStrokeIndex >= smallTotal
    const done =
      mode === 'upper' ? capDone : mode === 'lower' ? smallDone : capDone && smallDone

    if (done) {
      letterComplete()
      return
    }

    if (side === 'cap') {
      message = capDone ? 'Capital done! Now finish the small letter.' : `Capital: stroke ${capStrokeIndex + 1}.`
    } else {
      message = smallDone ? 'Small letter done! Now finish the capital.' : `Small letter: stroke ${smallStrokeIndex + 1}.`
    }
  }

  function celebrate() {
    const r = boardsEl?.getBoundingClientRect?.()
    if (r) {
      burstConfetti({ count: 30, x: r.left + r.width / 2, y: r.top + r.height * 0.4, spread: 180 })
    } else {
      burstConfetti({ count: 30 })
    }
  }

  function letterComplete() {
    const earned = starsForMistakes(mistakes)
    if (earned > (starsMap[letterCap] || 0)) {
      starsMap = { ...starsMap, [letterCap]: earned }
      saveStars()
    }
    playChime('win')
    recordHomeworkCorrect('copybook-print')
    celebrate()

    if (mode === 'word') {
      wordIndex += 1
      if (wordIndex >= word.length) {
        awardStars(3, 'Print Copybook Goal')
        playChime('star')
        burstConfetti({ count: 50, spread: 260 })
        message = `You wrote "${word}"! 🎉`
        speakPraise(randomPraise(), { enabled: sayLetter, delayMs: 220 })
        advanceTimer = setTimeout(() => newWord(), 1900)
        return
      }
      awardStars(1, 'Print Copybook')
      message = 'Nice! Next letter…'
      speakPraise(randomPraise(), { enabled: sayLetter, delayMs: 220 })
      advanceTimer = setTimeout(() => selectLetter(word[wordIndex], { speak: false }), 750)
      return
    }

    awardStars(1, 'Print Copybook')
    message = `${randomPraise()} ${letterCap}${letterSmall} complete! ${'⭐'.repeat(earned)}`
    speakPraise(randomPraise(), { enabled: sayLetter, delayMs: 220 })
    advanceTimer = setTimeout(() => {
      const idx = LETTER_KEYS.indexOf(letterCap)
      selectLetter(LETTER_KEYS[(idx + 1) % LETTER_KEYS.length])
    }, 1300)
  }

  function restartLetter() {
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
    resetLetterState()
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
      if (typeof s.tolerance === 'number') tolerance = Math.max(10, Math.min(28, s.tolerance))
    }
    const st = loadJSON(STARS_KEY, {})
    if (st && typeof st === 'object') starsMap = st
    muted = isMuted()
    voicePack = getVoicePack()
    speechStyle = getSpeechStyle()
    if (mode === 'word') newWord()
    else selectLetter('A')
  })

  onDestroy(() => {
    stopDemos()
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
      <div class="hero-emoji" aria-hidden="true">🦊📝🌟</div>
    {/if}
    <div class="hero-text">
      <h1>Print Perfect</h1>
      <p>Trace capitals and small letters with your rainbow pen!</p>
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
          <option value={22}>Easy</option>
          <option value={16}>Normal</option>
          <option value={12}>Hard</option>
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
          <span class="value">{isWord ? word : `${letterCap} ${letterSmall}`}</span>
        </div>
        {#if showCap}
          <div class="badge">
            <span class="label">Capital</span>
            <span class="value">{Math.min(capStrokeIndex + 1, capTotal)}/{capTotal}</span>
          </div>
        {/if}
        {#if showSmall}
          <div class="badge">
            <span class="label">Small</span>
            <span class="value">{Math.min(smallStrokeIndex + 1, smallTotal)}/{smallTotal}</span>
          </div>
        {/if}
        <div class="badge">
          <span class="label">This letter</span>
          <span class="value stars">{'★'.repeat(letterStars)}{'☆'.repeat(3 - letterStars)}</span>
        </div>
        <div class="badge">
          <span class="label">Total</span>
          <span class="value">⭐ {totalStars}</span>
        </div>
      </div>
      <div class="msg" class:bad={capBad || smallBad}>{message}</div>
      {#if !isWord && PHONICS_MAP[letterCap]}
        <div class="phonics-badge">
          {PHONICS_MAP[letterCap].emoji} {PHONICS_MAP[letterCap].phrase}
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

  <div class="boards" class:single={!showCap || !showSmall} bind:this={boardsEl}>
    {#if showCap}
      <div class="board">
        <div class="board-title">Capital {letterCap}</div>
        <svg
          bind:this={capSvgEl}
          class="svg"
          viewBox="0 0 100 100"
          role="img"
          aria-label="trace capital letter"
          on:pointerdown={(e) => startDraw('cap', e)}
          on:pointermove={(e) => moveDraw('cap', e)}
          on:pointerup={() => endDraw('cap')}
          on:pointercancel={() => endDraw('cap')}
          on:mouseleave={() => endDraw('cap')}
          style="touch-action: none;"
        >
          <defs>
            <filter id="softP1" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="rgba(0,0,0,0.18)" />
            </filter>
            <marker id="arrowP1" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(34, 197, 94, 0.95)" />
            </marker>
            <linearGradient id="rainbowP1" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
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

          {#each capStrokes as s, idx (idx)}
            <path
              d={strokePath(s)}
              class="stroke"
              class:done={idx < capStrokeIndex}
              class:current={idx === capStrokeIndex}
              class:demo={capDemoDot && idx === capDemoIdx}
            />
            <text x={s?.[0]?.[0] ?? 10} y={(s?.[0]?.[1] ?? 10) - 2} class="num">{idx + 1}</text>
            {#if idx === capStrokeIndex}
              <circle cx={s?.[0]?.[0] ?? 0} cy={s?.[0]?.[1] ?? 0} r="3.2" class="start" filter="url(#softP1)" />
              {#if endPoint(s)}
                <circle cx={endPoint(s).x} cy={endPoint(s).y} r="2.8" class="end" />
              {/if}
              {#each waypointsForPoly(s) as w, wi (wi)}
                <circle cx={w.x} cy={w.y} r="2.4" class="wp" class:done={wi < capWaypointIndex} />
              {/each}
              {#if arrowPath(s, capLastT)}
                <path d={arrowPath(s, capLastT)} class="arrow" marker-end="url(#arrowP1)" />
              {/if}
            {/if}
          {/each}

          <path d={trailPath(capTrail)} class="trail" class:bad={capBad} stroke="url(#rainbowP1)" />

          {#each capSparkles as sp (sp.id)}
            <circle cx={sp.x} cy={sp.y} r={sp.size} class="sparkle" style="--sh: {sp.hue}" />
          {/each}

          {#if capDemoDot}
            <circle cx={capDemoDot.x} cy={capDemoDot.y} r="4.6" class="demo-dot" />
          {/if}
        </svg>
        <div class="hint">Start at the blue dot, follow the arrow and dots.</div>
      </div>
    {/if}

    {#if showSmall}
      <div class="board">
        <div class="board-title">Small {letterSmall}</div>
        <svg
          bind:this={smallSvgEl}
          class="svg"
          viewBox="0 0 100 100"
          role="img"
          aria-label="trace lowercase letter"
          on:pointerdown={(e) => startDraw('small', e)}
          on:pointermove={(e) => moveDraw('small', e)}
          on:pointerup={() => endDraw('small')}
          on:pointercancel={() => endDraw('small')}
          on:mouseleave={() => endDraw('small')}
          style="touch-action: none;"
        >
          <defs>
            <filter id="softP2" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="rgba(0,0,0,0.18)" />
            </filter>
            <marker id="arrowP2" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="3" markerHeight="3" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(34, 197, 94, 0.95)" />
            </marker>
            <linearGradient id="rainbowP2" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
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

          {#each smallStrokes as s, idx (idx)}
            <path
              d={strokePath(s)}
              class="stroke"
              class:done={idx < smallStrokeIndex}
              class:current={idx === smallStrokeIndex}
              class:demo={smallDemoDot && idx === smallDemoIdx}
            />
            <text x={s?.[0]?.[0] ?? 10} y={(s?.[0]?.[1] ?? 10) - 2} class="num">{idx + 1}</text>
            {#if idx === smallStrokeIndex}
              <circle cx={s?.[0]?.[0] ?? 0} cy={s?.[0]?.[1] ?? 0} r="3.2" class="start" filter="url(#softP2)" />
              {#if endPoint(s)}
                <circle cx={endPoint(s).x} cy={endPoint(s).y} r="2.8" class="end" />
              {/if}
              {#each waypointsForPoly(s) as w, wi (wi)}
                <circle cx={w.x} cy={w.y} r="2.4" class="wp" class:done={wi < smallWaypointIndex} />
              {/each}
              {#if arrowPath(s, smallLastT)}
                <path d={arrowPath(s, smallLastT)} class="arrow" marker-end="url(#arrowP2)" />
              {/if}
            {/if}
          {/each}

          <path d={trailPath(smallTrail)} class="trail" class:bad={smallBad} stroke="url(#rainbowP2)" />

          {#each smallSparkles as sp (sp.id)}
            <circle cx={sp.x} cy={sp.y} r={sp.size} class="sparkle" style="--sh: {sp.hue}" />
          {/each}

          {#if smallDemoDot}
            <circle cx={smallDemoDot.x} cy={smallDemoDot.y} r="4.6" class="demo-dot" />
          {/if}
        </svg>
        <div class="hint">Start at the blue dot, follow the arrow and dots.</div>
      </div>
    {/if}
  </div>

  {#if !isWord}
    <section class="picker" aria-label="pick a letter">
      {#each LETTER_KEYS as ch (ch)}
        <button
          class="pkey"
          class:active={ch === letterCap}
          on:click={() => selectLetter(ch)}
          aria-label={`practice letter ${ch}`}
        >
          <span class="pchar">{mode === 'lower' ? ch.toLowerCase() : mode === 'upper' ? ch : `${ch}${ch.toLowerCase()}`}</span>
          <span class="pstars">
            {#each [0, 1, 2] as si}
              <span class="pstar" class:earned={si < (starsMap[ch] || 0)}>★</span>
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
    width: min(92vw, 640px);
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
    padding: .45rem 1rem;
    border-radius: 999px;
    border: 2px solid #e5e7eb;
    background: #ffffff;
    color: #374151;
    font-weight: 900;
    font-size: .95rem;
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
    width: min(92vw, 640px);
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
    gap: .5rem;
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
    min-width: 5.2rem;
  }
  .badge .label {
    font-size: .75rem;
    color: #6b7280;
    font-weight: 700;
  }
  .badge .value {
    font-size: 1.1rem;
    font-weight: 900;
    color: #111827;
    letter-spacing: .05em;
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

  .boards {
    width: min(92vw, 640px);
    display: grid;
    gap: .75rem;
    grid-template-columns: 1fr;
  }
  @media (min-width: 900px) {
    .boards:not(.single) {
      width: min(94vw, 980px);
      grid-template-columns: 1fr 1fr;
      align-items: start;
    }
  }
  .board {
    border: 1px solid #e5e7eb;
    border-radius: 16px;
    background: #ffffff;
    padding: .9rem;
    display: grid;
    gap: .7rem;
  }
  .board-title {
    font-weight: 900;
    color: #111827;
    letter-spacing: .06em;
    text-align: center;
  }
  .svg {
    width: 100%;
    max-width: 460px;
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
  .wp {
    fill: rgba(17, 24, 39, 0.15);
    stroke: rgba(17, 24, 39, 0.7);
    stroke-width: 1.2;
    pointer-events: none;
  }
  .wp.done {
    fill: rgba(34, 197, 94, 0.25);
    stroke: rgba(34, 197, 94, 0.8);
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
    width: min(92vw, 640px);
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
    font-size: 1.15rem;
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
