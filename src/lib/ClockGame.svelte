<script>
  import { onDestroy, onMount } from 'svelte'
  import {
    confettiBurst,
    gentle,
    isMuted,
    loadJSON,
    praise,
    randInt,
    saveJSON,
    setMuted,
    sfx,
    shuffle,
  } from './mathFeedback.js'
  import { awardStars } from './starBank.js'
  import { recordHomeworkCorrect } from './guidedAccess.js'

  const base = import.meta.env.BASE_URL
  const CLOCK_ART_URL = `${base}art/art-clock.png`
  const SAVE_KEY = 'clock_game_v1'

  const LEVELS = [
    { id: 'oclock', label: "O'Clock", icon: '🕛' },
    { id: 'half', label: 'Half Past', icon: '🕧' },
    { id: 'quarter', label: 'Quarter Past & To', icon: '🕒' },
    { id: 'five', label: '5-Minute Master', icon: '⭐' },
  ]

  const MODES = [
    { id: 'read', label: 'Read the Clock', icon: '👀' },
    { id: 'set', label: 'Set the Clock', icon: '🖐️' },
  ]

  const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  const TICKS = Array.from({ length: 60 }, (_, i) => i)

  let level = 'oclock'
  let mode = 'read'
  let targetH = 3
  let targetM = 0
  let setH = 12
  let setM = 0
  let choices = []
  let wrongKeys = []
  let solved = false
  let dragging = false
  let showMinuteGuides = true
  let voiceOn = true
  let muted = false
  let artError = false
  let message = ''
  let messageKind = ''
  let solvedCount = 0
  let streak = 0
  let bestStreak = 0

  let clockSvgEl
  let advanceTimer = null

  $: displayH = mode === 'read' ? targetH : setH
  $: displayM = mode === 'read' ? targetM : setM
  $: minuteAngle = displayM * 6
  $: hourAngle = (displayH % 12) * 30 + displayM * 0.5

  function nextHour(h) {
    return h === 12 ? 1 : h + 1
  }

  function prevHour(h) {
    return h === 1 ? 12 : h - 1
  }

  function formatDigital(h, m) {
    return `${h}:${String(m).padStart(2, '0')}`
  }

  function formatWords(h, m) {
    if (m === 0) return `${h} o'clock`
    if (m === 15) return `quarter past ${h}`
    if (m === 30) return `half past ${h}`
    if (m === 45) return `quarter to ${nextHour(h)}`
    if (m < 30) return `${m} past ${h}`
    return `${60 - m} to ${nextHour(h)}`
  }

  function timeKey(h, m) {
    return `${h}:${m}`
  }

  function stopVoice() {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    } catch {}
  }

  function speakAloud(text, { force = false } = {}) {
    if (!text) return
    if (!force && (!voiceOn || muted)) return
    if (muted) return
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'en-GB'
      u.rate = 0.9
      u.pitch = 1.06
      window.speechSynthesis.speak(u)
    } catch {}
  }

  function saveState() {
    saveJSON(SAVE_KEY, {
      level,
      mode,
      solvedCount,
      bestStreak,
      voiceOn,
      showMinuteGuides,
    })
  }

  function clearAdvance() {
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
  }

  function randomTimeForLevel(lv, avoidKey = '') {
    for (let tries = 0; tries < 20; tries++) {
      const h = randInt(1, 12)
      let m = 0
      if (lv === 'oclock') {
        m = 0
      } else if (lv === 'half') {
        m = Math.random() < 0.72 ? 30 : 0
      } else if (lv === 'quarter') {
        const pool = [15, 45, 15, 45, 30, 0]
        m = pool[randInt(0, pool.length - 1)]
      } else {
        m = randInt(0, 11) * 5
      }
      if (timeKey(h, m) !== avoidKey) return { h, m }
    }
    return { h: randInt(1, 12), m: 0 }
  }

  function buildChoices(correctH, correctM) {
    const map = new Map()
    const add = (h, m) => {
      const nh = ((h - 1 + 12) % 12) + 1
      const nm = ((m % 60) + 60) % 60
      const k = timeKey(nh, nm)
      if (!map.has(k)) {
        map.set(k, {
          key: k,
          h: nh,
          m: nm,
          digital: formatDigital(nh, nm),
          words: formatWords(nh, nm),
        })
      }
    }

    add(correctH, correctM)

    // Craft kid-realistic distractors per level
    if (level === 'oclock') {
      add(correctH + 1, 0)
      add(correctH - 1, 0)
      add(correctH + 6, 0)
    } else if (level === 'half') {
      add(correctH, correctM === 30 ? 0 : 30)
      add(correctH + 1, correctM)
      add(correctH - 1, correctM)
    } else if (level === 'quarter') {
      if (correctM === 15) {
        add(correctH, 45)
        add(nextHour(correctH), 15)
        add(prevHour(correctH), 45)
      } else if (correctM === 45) {
        add(correctH, 15)
        add(nextHour(correctH), 45)
        add(nextHour(correctH), 15)
      } else {
        add(correctH, 15)
        add(correctH, 45)
        add(correctH + 1, correctM)
      }
    } else {
      add(correctH, correctM + 5)
      add(correctH, correctM - 5)
      add(correctH, (60 - correctM) % 60)
      add(correctH + 1, correctM)
    }

    let guard = 0
    while (map.size < 4 && guard < 40) {
      guard++
      const r = randomTimeForLevel(level)
      add(r.h, r.m)
    }

    const list = [...map.values()]
    const correctItem = list[0]
    const distractors = shuffle(list.slice(1)).slice(0, 3)
    return shuffle([correctItem, ...distractors])
  }

  function newRound({ speakPrompt = true } = {}) {
    clearAdvance()
    solved = false
    wrongKeys = []
    message = ''
    messageKind = ''

    const prevKey = timeKey(targetH, targetM)
    const next = randomTimeForLevel(level, prevKey)
    targetH = next.h
    targetM = next.m

    if (mode === 'read') {
      choices = buildChoices(targetH, targetM)
      if (speakPrompt) {
        speakAloud('What time does the clock show?')
      }
    } else {
      // Start interactive hands at a different time than the target
      let startH = ((targetH + randInt(2, 8) - 1) % 12) + 1
      let startM = level === 'oclock' ? 30 : 0
      if (startH === targetH && startM === targetM) startH = nextHour(startH)
      setH = startH
      setM = startM
      if (speakPrompt) {
        speakAloud(`Set the clock to ${formatWords(targetH, targetM)}`)
      }
    }
  }

  function celebrateWin() {
    solved = true
    solvedCount += 1
    streak += 1
    if (streak > bestStreak) bestStreak = streak
    saveState()

    awardStars(2, 'Tell the Time')
    recordHomeworkCorrect('clock')
    sfx.correct()
    if (streak % 5 === 0) {
      sfx.star()
      confettiBurst(110)
      message = `🌟 ${streak} in a row! It is ${formatWords(targetH, targetM)} (${formatDigital(targetH, targetM)})! (+2 ⭐)`
    } else {
      confettiBurst(60)
      message = `${praise()} It is ${formatWords(targetH, targetM)}! (+2 ⭐)`
    }
    messageKind = 'ok'
    speakAloud(`Great job! It is ${formatWords(targetH, targetM)}`)

    advanceTimer = setTimeout(() => {
      newRound({ speakPrompt: true })
    }, 2000)
  }

  function pickChoice(item) {
    if (solved || wrongKeys.includes(item.key)) return
    if (item.h === targetH && item.m === targetM) {
      celebrateWin()
    } else {
      streak = 0
      wrongKeys = [...wrongKeys, item.key]
      sfx.wrong()
      message = `${gentle()} Look at the red hour hand and the blue minute hand!`
      messageKind = 'no'
      saveState()
    }
  }

  function stepHours(delta) {
    if (solved || mode !== 'set') return
    setH = delta > 0 ? nextHour(setH) : prevHour(setH)
    sfx.click()
  }

  function stepMinutes(delta) {
    if (solved || mode !== 'set') return
    let nm = setM + delta
    if (nm >= 60) {
      nm -= 60
      setH = nextHour(setH)
    } else if (nm < 0) {
      nm += 60
      setH = prevHour(setH)
    }
    setM = nm
    sfx.click()
  }

  function updateClockFromPointer(e) {
    if (!clockSvgEl || solved || mode !== 'set') return
    const rect = clockSvgEl.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const dx = e.clientX - cx
    const dy = e.clientY - cy
    if (Math.hypot(dx, dy) < 12) return

    // Angle in degrees clockwise from 12 o'clock (0..360)
    const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90
    const deg = ((rawDeg % 360) + 360) % 360
    const snappedM = (Math.round(deg / 30) * 5) % 60

    if (snappedM !== setM) {
      // Wrap hour naturally when crossing 12 o'clock while dragging
      if (setM >= 45 && snappedM <= 15) {
        setH = nextHour(setH)
      } else if (setM <= 15 && snappedM >= 45) {
        setH = prevHour(setH)
      }
      setM = snappedM
      sfx.click()
    }
  }

  function onClockPointerDown(e) {
    if (mode !== 'set' || solved) return
    e.preventDefault?.()
    if (typeof e.pointerId === 'number') clockSvgEl?.setPointerCapture?.(e.pointerId)
    dragging = true
    updateClockFromPointer(e)
  }

  function onClockPointerMove(e) {
    if (!dragging) return
    e.preventDefault?.()
    updateClockFromPointer(e)
  }

  function onClockPointerUp() {
    dragging = false
  }

  function checkSetTime() {
    if (solved || mode !== 'set') return
    if (setH === targetH && setM === targetM) {
      celebrateWin()
    } else {
      streak = 0
      sfx.wrong()
      const currentWords = formatWords(setH, setM)
      const tip =
        setM !== targetM
          ? 'Try turning the blue minute hand!'
          : 'Great minutes — now adjust the red hour hand!'
      message = `Your clock shows ${currentWords} (${formatDigital(setH, setM)}). ${tip}`
      messageKind = 'no'
      speakAloud(`That is ${currentWords}. Try again!`)
      saveState()
    }
  }

  function chooseLevel(id) {
    if (level === id) return
    level = id
    saveState()
    sfx.click()
    newRound({ speakPrompt: true })
  }

  function chooseMode(id) {
    if (mode === id) return
    mode = id
    saveState()
    sfx.click()
    newRound({ speakPrompt: true })
  }

  function hearTime() {
    if (mode === 'set') {
      speakAloud(`Set the clock to ${formatWords(targetH, targetM)}`, { force: true })
    } else if (solved) {
      speakAloud(`It is ${formatWords(targetH, targetM)}`, { force: true })
    } else {
      speakAloud('What time does the clock show?', { force: true })
    }
  }

  function toggleMute() {
    muted = !muted
    setMuted(muted)
    if (muted) stopVoice()
    else sfx.star()
  }

  function numberPos(n, radius) {
    const rad = ((n * 30 - 90) * Math.PI) / 180
    return {
      x: 100 + Math.cos(rad) * radius,
      y: 100 + Math.sin(rad) * radius,
    }
  }

  function tickCoords(i) {
    const isHour = i % 5 === 0
    const rad = ((i * 6 - 90) * Math.PI) / 180
    const rOuter = 90
    const rInner = isHour ? 80 : 85
    return {
      isHour,
      x1: 100 + Math.cos(rad) * rInner,
      y1: 100 + Math.sin(rad) * rInner,
      x2: 100 + Math.cos(rad) * rOuter,
      y2: 100 + Math.sin(rad) * rOuter,
    }
  }

  onMount(() => {
    const s = loadJSON(SAVE_KEY, {})
    if (s && typeof s === 'object') {
      if (typeof s.level === 'string' && LEVELS.some((l) => l.id === s.level)) level = s.level
      if (typeof s.mode === 'string' && MODES.some((m) => m.id === s.mode)) mode = s.mode
      if (typeof s.solvedCount === 'number') solvedCount = s.solvedCount
      if (typeof s.bestStreak === 'number') bestStreak = s.bestStreak
      if (typeof s.voiceOn === 'boolean') voiceOn = s.voiceOn
      if (typeof s.showMinuteGuides === 'boolean') showMinuteGuides = s.showMinuteGuides
    }
    muted = isMuted()
    newRound({ speakPrompt: false })
  })

  onDestroy(() => {
    clearAdvance()
    stopVoice()
  })
</script>

<section class="wrap">
  <header class="hero">
    {#if !artError}
      <img
        class="hero-art"
        src={CLOCK_ART_URL}
        alt="Tell the Time friendly clock"
        on:error={() => (artError = true)}
      />
    {:else}
      <div class="hero-emoji" aria-hidden="true">⏰🕰️✨</div>
    {/if}
    <div class="hero-text">
      <h1>Tell the Time</h1>
      <p>Read the red hour hand and blue minute hand — or set the clock yourself!</p>
    </div>
  </header>

  <div class="mode-tabs" role="tablist" aria-label="Clock game modes">
    {#each MODES as m (m.id)}
      <button
        class="mode-btn"
        class:active={mode === m.id}
        role="tab"
        aria-selected={mode === m.id}
        on:click={() => chooseMode(m.id)}
      >
        <span>{m.icon}</span>
        <span>{m.label}</span>
      </button>
    {/each}
  </div>

  <div class="levels" role="tablist" aria-label="Clock difficulty levels">
    {#each LEVELS as l (l.id)}
      <button
        class="level-pill"
        class:active={level === l.id}
        role="tab"
        aria-selected={level === l.id}
        on:click={() => chooseLevel(l.id)}
      >
        <span>{l.icon}</span>
        <span>{l.label}</span>
      </button>
    {/each}
  </div>

  <div class="scorebar">
    <span class="pill">⏰ {solvedCount} solved</span>
    <span class="pill" class:hot={streak >= 3}>🔥 {streak} streak</span>
    <span class="pill">🏆 Best {bestStreak}</span>
    <button class="icon-btn" on:click={toggleMute} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
      {muted ? '🔇' : '🔊'}
    </button>
    <label class="check">
      <input type="checkbox" bind:checked={voiceOn} on:change={saveState} />
      <span>🗣️ Voice</span>
    </label>
    <label class="check">
      <input type="checkbox" bind:checked={showMinuteGuides} on:change={saveState} />
      <span>5m guides</span>
    </label>
  </div>

  <div class="card">
    {#if mode === 'set'}
      <div class="target-banner">
        <span class="target-label">Set the clock to:</span>
        <span class="target-words">{formatWords(targetH, targetM)}</span>
        <span class="target-digital">{formatDigital(targetH, targetM)}</span>
      </div>
    {:else}
      <div class="read-prompt">What time does the clock show?</div>
    {/if}

    <div class="legend">
      <span class="leg-item"><span class="swatch hour"></span> Short red = Hour</span>
      <span class="leg-item"><span class="swatch minute"></span> Long blue = Minute</span>
    </div>

    <div class="clock-stage">
      <svg
        bind:this={clockSvgEl}
        class="clock-svg"
        class:interactive={mode === 'set' && !solved}
        viewBox="0 0 200 200"
        role="img"
        aria-label={mode === 'read' ? 'Analog clock showing a mystery time' : `Analog clock currently set to ${formatWords(setH, setM)}`}
        on:pointerdown={onClockPointerDown}
        on:pointermove={onClockPointerMove}
        on:pointerup={onClockPointerUp}
        on:pointercancel={onClockPointerUp}
        style="touch-action: none;"
      >
        <defs>
          <radialGradient id="clockFaceGrad" cx="50%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="100%" stop-color="#f8fafc" />
          </radialGradient>
          <linearGradient id="clockRimGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fbbf24" />
            <stop offset="50%" stop-color="#f59e0b" />
            <stop offset="100%" stop-color="#ea580c" />
          </linearGradient>
        </defs>

        <!-- Outer colorful rim -->
        <circle cx="100" cy="100" r="97" fill="url(#clockRimGrad)" />
        <circle cx="100" cy="100" r="91" fill="url(#clockFaceGrad)" stroke="#fde68a" stroke-width="2" />

        <!-- Subtle quarter shading guides -->
        <circle cx="100" cy="100" r="76" fill="none" stroke="#f1f5f9" stroke-width="1" stroke-dasharray="3 3" />

        <!-- 60 minute ticks -->
        {#each TICKS as i}
          {@const tc = tickCoords(i)}
          <line
            x1={tc.x1}
            y1={tc.y1}
            x2={tc.x2}
            y2={tc.y2}
            stroke={tc.isHour ? '#334155' : '#cbd5e1'}
            stroke-width={tc.isHour ? 3 : 1.3}
            stroke-linecap="round"
          />
        {/each}

        <!-- Optional 5-minute helper numbers around the inner ring -->
        {#if showMinuteGuides}
          {#each HOURS as h, idx}
            {@const mVal = idx * 5}
            {@const mp = numberPos(h === 12 ? 0 : h, 54)}
            <text
              x={mp.x}
              y={mp.y}
              text-anchor="middle"
              dominant-baseline="central"
              class="min-guide"
            >
              {mVal === 0 ? '00' : mVal}
            </text>
          {/each}
        {/if}

        <!-- Bold 1–12 hour numerals -->
        {#each HOURS as h}
          {@const p = numberPos(h === 12 ? 0 : h, 70)}
          <text
            x={p.x}
            y={p.y}
            text-anchor="middle"
            dominant-baseline="central"
            class="numeral"
          >
            {h}
          </text>
        {/each}

        <!-- Red Hour Hand (shorter, thicker) -->
        <g transform="rotate({hourAngle} 100 100)">
          <line
            x1="100"
            y1="108"
            x2="100"
            y2="56"
            stroke="#ef4444"
            stroke-width="8"
            stroke-linecap="round"
          />
          <polygon points="100,47 94,59 106,59" fill="#ef4444" />
        </g>

        <!-- Blue Minute Hand (longer, sleeker) -->
        <g transform="rotate({minuteAngle} 100 100)">
          <line
            x1="100"
            y1="112"
            x2="100"
            y2="34"
            stroke="#2563eb"
            stroke-width="5.5"
            stroke-linecap="round"
          />
          <polygon points="100,25 95.5,37 104.5,37" fill="#2563eb" />
          {#if mode === 'set' && !solved}
            <circle cx="100" cy="30" r="8" fill="rgba(37, 99, 235, 0.22)" stroke="#2563eb" stroke-width="1.5" />
          {/if}
        </g>

        <!-- Center pin -->
        <circle cx="100" cy="100" r="7.5" fill="#1e293b" />
        <circle cx="100" cy="100" r="3.5" fill="#fbbf24" />
      </svg>
    </div>

    {#if mode === 'read'}
      <div class="choices" aria-label="Time choices">
        {#each choices as item, idx (item.key)}
          <button
            class="choice c{idx}"
            class:good={solved && item.h === targetH && item.m === targetM}
            class:bad={wrongKeys.includes(item.key)}
            disabled={solved || wrongKeys.includes(item.key)}
            on:click={() => pickChoice(item)}
          >
            <span class="c-digital">{item.digital}</span>
            <span class="c-words">{item.words}</span>
          </button>
        {/each}
      </div>
    {:else}
      <div class="set-controls">
        <div class="hand-buttons">
          <div class="btn-group hour-group">
            <span class="grp-label">🔴 Hour</span>
            <div class="grp-row">
              <button class="step-btn" on:click={() => stepHours(-1)} disabled={solved}>−1h</button>
              <button class="step-btn" on:click={() => stepHours(1)} disabled={solved}>+1h</button>
            </div>
          </div>
          <div class="btn-group min-group">
            <span class="grp-label">🔵 Minute</span>
            <div class="grp-row">
              <button class="step-btn" on:click={() => stepMinutes(-5)} disabled={solved}>−5m</button>
              <button class="step-btn" on:click={() => stepMinutes(5)} disabled={solved}>+5m</button>
            </div>
          </div>
        </div>
        <div class="drag-tip">Drag the blue hand around the clock, or use the buttons!</div>
        <button class="check-btn" on:click={checkSetTime} disabled={solved}>
          ✅ Check Time!
        </button>
      </div>
    {/if}

    {#if message}
      <div class="msg" class:ok={messageKind === 'ok'} class:no={messageKind === 'no'} aria-live="polite">
        {message}
      </div>
    {/if}

    <div class="actions">
      <button class="btn" on:click={hearTime}>🔊 Hear Time</button>
      <button class="btn primary" on:click={() => newRound({ speakPrompt: true })}>
        {solved ? 'Next Clock ▶' : '🔄 New Time'}
      </button>
    </div>
  </div>
</section>

<style>
  .wrap {
    display: grid;
    gap: .8rem;
    justify-items: center;
  }

  .hero {
    display: flex;
    align-items: center;
    gap: .9rem;
    width: min(92vw, 560px);
    padding: .8rem 1rem;
    border-radius: 18px;
    border: 1px solid #93c5fd;
    background: linear-gradient(120deg, #dbeafe, #fef3c7 55%, #dcfce7);
    box-shadow: 0 8px 18px rgba(0, 0, 0, .06);
  }
  .hero-art {
    width: 84px;
    height: 84px;
    object-fit: contain;
    border-radius: 14px;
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
    border: 3px solid #60a5fa;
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

  .mode-tabs {
    display: flex;
    gap: .5rem;
    justify-content: center;
    flex-wrap: wrap;
    width: min(92vw, 560px);
  }
  .mode-btn {
    display: inline-flex;
    align-items: center;
    gap: .4rem;
    padding: .55rem 1.15rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-weight: 900;
    font-size: .98rem;
    cursor: pointer;
    transition: transform .12s ease, background .15s ease, border-color .15s ease;
  }
  .mode-btn:hover {
    transform: translateY(-2px);
    border-color: #93c5fd;
  }
  .mode-btn.active {
    background: #2563eb;
    border-color: #1d4ed8;
    color: #ffffff;
    box-shadow: 0 4px 12px rgba(37, 99, 235, .28);
  }

  .levels {
    display: flex;
    flex-wrap: wrap;
    gap: .4rem;
    justify-content: center;
    width: min(92vw, 560px);
  }
  .level-pill {
    display: inline-flex;
    align-items: center;
    gap: .3rem;
    padding: .4rem .75rem;
    border-radius: 999px;
    border: 2px solid #e5e7eb;
    background: #ffffff;
    color: #374151;
    font-weight: 800;
    font-size: .88rem;
    cursor: pointer;
    transition: transform .12s ease, border-color .15s ease, background .15s ease;
  }
  .level-pill:hover {
    transform: translateY(-2px);
    border-color: #fcd34d;
  }
  .level-pill.active {
    background: #fef3c7;
    border-color: #f59e0b;
    color: #92400e;
  }

  .scorebar {
    display: flex;
    flex-wrap: wrap;
    gap: .4rem;
    justify-content: center;
    align-items: center;
    width: min(92vw, 560px);
  }
  .pill {
    padding: .35rem .7rem;
    border-radius: 999px;
    background: #ffffff;
    border: 1px solid #e5e7eb;
    font-weight: 800;
    color: #111827;
    font-size: .9rem;
  }
  .pill.hot {
    background: #ffedd5;
    border-color: #fdba74;
  }
  .icon-btn {
    padding: .35rem .6rem;
    border-radius: 999px;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    font-size: 1rem;
    cursor: pointer;
  }
  .check {
    display: inline-flex;
    align-items: center;
    gap: .3rem;
    padding: .3rem .6rem;
    border-radius: 999px;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 700;
    font-size: .84rem;
    user-select: none;
  }

  .card {
    width: min(92vw, 560px);
    border: 1px solid #e5e7eb;
    border-radius: 20px;
    background: #ffffff;
    padding: 1.1rem;
    display: grid;
    gap: .85rem;
    justify-items: center;
    box-shadow: 0 10px 24px rgba(0, 0, 0, .06);
  }

  .read-prompt {
    font-size: 1.15rem;
    font-weight: 900;
    color: #1e293b;
    text-align: center;
  }

  .target-banner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: .5rem;
    padding: .6rem 1rem;
    border-radius: 16px;
    background: linear-gradient(135deg, #eff6ff, #fef3c7);
    border: 2px solid #93c5fd;
    text-align: center;
  }
  .target-label {
    font-weight: 800;
    color: #475569;
    font-size: .95rem;
  }
  .target-words {
    font-weight: 900;
    font-size: 1.3rem;
    color: #1e3a8a;
  }
  .target-digital {
    padding: .2rem .6rem;
    border-radius: 999px;
    background: #1e293b;
    color: #fef08a;
    font-weight: 900;
    font-size: 1.05rem;
    font-variant-numeric: tabular-nums;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: .9rem;
    justify-content: center;
    font-size: .86rem;
    font-weight: 800;
    color: #475569;
  }
  .leg-item {
    display: inline-flex;
    align-items: center;
    gap: .35rem;
  }
  .swatch {
    width: 14px;
    height: 6px;
    border-radius: 999px;
    display: inline-block;
  }
  .swatch.hour {
    background: #ef4444;
  }
  .swatch.minute {
    background: #2563eb;
  }

  .clock-stage {
    width: min(72vw, 270px);
    aspect-ratio: 1 / 1;
    display: grid;
    place-items: center;
  }
  .clock-svg {
    width: 100%;
    height: 100%;
    filter: drop-shadow(0 10px 18px rgba(15, 23, 42, .12));
    user-select: none;
  }
  .clock-svg.interactive {
    cursor: grab;
  }
  .clock-svg.interactive:active {
    cursor: grabbing;
  }
  .numeral {
    font-size: 16px;
    font-weight: 900;
    fill: #0f172a;
    font-family: system-ui, -apple-system, sans-serif;
  }
  .min-guide {
    font-size: 8.2px;
    font-weight: 800;
    fill: #3b82f6;
    opacity: .72;
    font-family: system-ui, -apple-system, sans-serif;
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: .65rem;
    width: 100%;
    max-width: 460px;
  }
  .choice {
    padding: .75rem .6rem;
    border-radius: 16px;
    border: 3px solid #cbd5e1;
    background: #f8fafc;
    color: #0f172a;
    cursor: pointer;
    display: grid;
    gap: .15rem;
    justify-items: center;
    transition: transform .12s ease, border-color .15s ease, background .15s ease;
  }
  .choice.c0 { border-color: #93c5fd; background: linear-gradient(180deg, #eff6ff, #dbeafe); }
  .choice.c1 { border-color: #fcd34d; background: linear-gradient(180deg, #fffbeb, #fef3c7); }
  .choice.c2 { border-color: #f9a8d4; background: linear-gradient(180deg, #fdf2f8, #fce7f3); }
  .choice.c3 { border-color: #c4b5fd; background: linear-gradient(180deg, #f5f3ff, #ede9fe); }

  .choice:hover:not(:disabled) {
    transform: translateY(-3px) scale(1.02);
  }
  .choice:active:not(:disabled) {
    transform: scale(.97);
  }
  .choice:disabled {
    cursor: default;
  }
  .choice.good {
    background: #dcfce7;
    border-color: #22c55e;
    color: #166534;
    transform: scale(1.03);
  }
  .choice.bad {
    background: #fee2e2;
    border-color: #fca5a5;
    opacity: .55;
  }
  .c-digital {
    font-size: 1.45rem;
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }
  .c-words {
    font-size: .98rem;
    font-weight: 800;
    color: #334155;
  }

  .set-controls {
    display: grid;
    gap: .75rem;
    justify-items: center;
    width: 100%;
  }
  .hand-buttons {
    display: flex;
    flex-wrap: wrap;
    gap: .8rem;
    justify-content: center;
  }
  .btn-group {
    display: grid;
    gap: .3rem;
    justify-items: center;
    padding: .5rem .75rem;
    border-radius: 14px;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
  }
  .btn-group.hour-group {
    border-color: #fecaca;
    background: #fef2f2;
  }
  .btn-group.min-group {
    border-color: #bfdbfe;
    background: #eff6ff;
  }
  .grp-label {
    font-size: .82rem;
    font-weight: 900;
    color: #334155;
  }
  .grp-row {
    display: flex;
    gap: .45rem;
  }
  .step-btn {
    padding: .5rem .9rem;
    border-radius: 12px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #0f172a;
    font-weight: 900;
    font-size: 1rem;
    cursor: pointer;
    transition: transform .1s ease;
  }
  .step-btn:hover:not(:disabled) {
    transform: translateY(-2px);
    border-color: #64748b;
  }
  .step-btn:active:not(:disabled) {
    transform: scale(.95);
  }
  .step-btn:disabled {
    opacity: .45;
    cursor: default;
  }
  .drag-tip {
    font-size: .84rem;
    color: #64748b;
    font-weight: 700;
    text-align: center;
  }
  .check-btn {
    padding: .75rem 1.8rem;
    border-radius: 999px;
    border: 2px solid #16a34a;
    background: linear-gradient(180deg, #4ade80, #16a34a);
    color: #ffffff;
    font-size: 1.15rem;
    font-weight: 900;
    cursor: pointer;
    box-shadow: 0 6px 14px rgba(22, 163, 74, .28);
    transition: transform .12s ease;
  }
  .check-btn:hover:not(:disabled) {
    transform: translateY(-2px);
  }
  .check-btn:active:not(:disabled) {
    transform: scale(.96);
  }
  .check-btn:disabled {
    opacity: .5;
    cursor: default;
  }

  .msg {
    padding: .55rem .95rem;
    border-radius: 12px;
    background: #fef3c7;
    border: 1px solid #fde68a;
    color: #111827;
    font-weight: 800;
    text-align: center;
  }
  .msg.ok {
    background: #dcfce7;
    border-color: #86efac;
    color: #166534;
  }
  .msg.no {
    background: #ffedd5;
    border-color: #fdba74;
    color: #9a3412;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: .55rem;
    justify-content: center;
  }
  .btn {
    padding: .55rem 1rem;
    border-radius: .8rem;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 800;
    cursor: pointer;
  }
  .btn.primary {
    background: #dbeafe;
    border-color: #93c5fd;
    color: #1e3a8a;
  }
  .btn:active {
    transform: scale(.97);
  }

  @media (max-width: 480px) {
    .choices {
      grid-template-columns: 1fr;
    }
    .clock-stage {
      width: min(76vw, 240px);
    }
  }
</style>
