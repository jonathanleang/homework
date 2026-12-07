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
  const HERO_ART_URL = `${base}art/art-math-hero.png`
  const SAVE_KEY = 'stats_game_v1'

  const MODES = [
    { id: 'tally', label: 'Tally Charts', icon: '✏️', hint: 'Count the tally marks — a gate of 5 is 4 lines plus 1 diagonal!' },
    { id: 'picto', label: 'Pictograms', icon: '🥚', hint: 'Check the key first — each picture can stand for 2 or 5!' },
    { id: 'block', label: 'Block Graphs', icon: '📊', hint: 'Count the blocks up each column to read the graph!' },
    { id: 'make', label: 'Make a Graph', icon: '🦁', hint: 'Sort the animals into biomes, then build the bar graph!' },
  ]

  const QUIZ_THEMES = [
    {
      id: 'hair',
      cats: [
        { name: 'brown', emoji: '🟤' },
        { name: 'blonde', emoji: '🟡' },
        { name: 'black', emoji: '⚫' },
        { name: 'ginger', emoji: '🟠' },
      ],
      keySymbol: '🧒',
      symbolFor: () => '🧒',
      itemWord: 'children',
      itemSingular: 'child',
      lookup: (c) => `How many children have ${c.name} hair?`,
      more: (a, b) => `How many more children have ${a.name} hair than ${b.name} hair?`,
      total: () => 'How many children are in the class altogether?',
      most: () => 'Which hair colour do the most children have?',
      least: () => 'Which hair colour do the fewest children have?',
    },
    {
      id: 'transport',
      cats: [
        { name: 'car', emoji: '🚗' },
        { name: 'cycle', emoji: '🚲' },
        { name: 'bus', emoji: '🚌' },
        { name: 'walk', emoji: '🚶' },
      ],
      keySymbol: '🚗',
      symbolFor: (c) => c.emoji,
      itemWord: 'children',
      itemSingular: 'child',
      lookup: (c) => `How many children travel by ${c.name}?`,
      more: (a, b) => `How many more children travel by ${a.name} than by ${b.name}?`,
      total: () => 'How many children travel to school altogether?',
      most: () => 'Which transport do the most children use?',
      least: () => 'Which transport do the fewest children use?',
    },
    {
      id: 'eggs',
      cats: [
        { name: 'Monday', emoji: '🥚' },
        { name: 'Tuesday', emoji: '🥚' },
        { name: 'Wednesday', emoji: '🥚' },
        { name: 'Thursday', emoji: '🥚' },
        { name: 'Friday', emoji: '🥚' },
      ],
      keySymbol: '🥚',
      symbolFor: () => '🥚',
      itemWord: 'eggs',
      itemSingular: 'egg',
      lookup: (c) => `How many eggs were laid on ${c.name}?`,
      more: (a, b) => `How many more eggs were laid on ${a.name} than on ${b.name}?`,
      total: () => 'How many eggs were laid in the week altogether?',
      most: () => 'On which day were the most eggs laid?',
      least: () => 'On which day were the fewest eggs laid?',
    },
    {
      id: 'hoop',
      cats: [
        { name: 'Jo', emoji: '🟡' },
        { name: 'Sam', emoji: '🟢' },
        { name: 'Kim', emoji: '🔵' },
        { name: 'Alex', emoji: '🟣' },
        { name: 'Mia', emoji: '🟠' },
      ],
      keySymbol: '⚽',
      symbolFor: () => '⚽',
      itemWord: 'balls',
      itemSingular: 'ball',
      lookup: (c) => `How many balls did ${c.name} get through the hoop?`,
      more: (a, b) => `How many more balls did ${a.name} get through the hoop than ${b.name}?`,
      total: () => 'How many balls were scored altogether?',
      most: () => 'Who gets the most balls through the hoop?',
      least: () => 'Who gets the least balls through the hoop?',
    },
  ]

  const BIOMES = [
    { id: 'desert', name: 'Desert', emoji: '🏜️', color: '#d97706', bg: '#fef3c7' },
    { id: 'tundra', name: 'Tundra', emoji: '❄️', color: '#0284c7', bg: '#e0f2fe' },
    { id: 'rainforest', name: 'Rainforest', emoji: '🌴', color: '#15803d', bg: '#dcfce7' },
  ]

  const ANIMAL_POOL = {
    desert: [
      { e: '🐫', n: 'Camel' },
      { e: '🦂', n: 'Scorpion' },
      { e: '🦊', n: 'Fennec fox' },
      { e: '🦎', n: 'Lizard' },
      { e: '🐍', n: 'Snake' },
      { e: '🐢', n: 'Tortoise' },
      { e: '🦔', n: 'Hedgehog' },
      { e: '🐪', n: 'Bactrian camel' },
    ],
    tundra: [
      { e: '🐻‍❄️', n: 'Polar bear' },
      { e: '🦉', n: 'Snowy owl' },
      { e: '🐧', n: 'Penguin' },
      { e: '🦭', n: 'Seal' },
      { e: '🐇', n: 'Arctic hare' },
      { e: '🐺', n: 'Arctic wolf' },
      { e: '🦌', n: 'Reindeer' },
      { e: '🐋', n: 'Beluga whale' },
    ],
    rainforest: [
      { e: '🦥', n: 'Sloth' },
      { e: '🦜', n: 'Toucan' },
      { e: '🐸', n: 'Frog' },
      { e: '🐒', n: 'Monkey' },
      { e: '🦋', n: 'Butterfly' },
      { e: '🐆', n: 'Jaguar' },
      { e: '🐊', n: 'Crocodile' },
      { e: '🐜', n: 'Ant' },
    ],
  }

  const GRAPH_ROWS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
  const BAR_COLORS = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6']

  let mode = 'tally'
  let artError = false
  let muted = false
  let voiceOn = true
  let solvedCount = 0
  let streak = 0
  let bestStreak = 0
  let message = ''
  let messageKind = ''

  // Quiz state
  let theme = QUIZ_THEMES[0]
  let data = []
  let pictoKey = 1
  let scale = 10
  let qtype = 'lookup'
  let questionText = ''
  let numericAnswer = 0
  let catAnswer = ''
  let choices = []
  let wrongKeys = []
  let solved = false
  let drawTarget = 0
  let drawn = 0

  // Make-a-graph state
  let phase = 'sort'
  let animals = []
  let selectedUid = null
  let placed = {}
  let counts = { desert: 0, tundra: 0, rainforest: 0 }
  let built = { desert: 0, tundra: 0, rainforest: 0 }

  let advanceTimer = null

  $: modeHint = MODES.find((m) => m.id === mode)?.hint || ''
  $: sortedAnimals = animals.filter((a) => !placed[a.uid])
  $: buildTotal = BIOMES.reduce((s, b) => s + built[b.id], 0)
  $: countTotal = BIOMES.reduce((s, b) => s + counts[b.id], 0)

  function speakAloud(text, { force = false } = {}) {
    if (!text) return
    if (!force && (!voiceOn || muted)) return
    if (muted) return
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'en-GB'
      u.rate = 0.92
      u.pitch = 1.05
      window.speechSynthesis.speak(u)
    } catch {}
  }

  function stopVoice() {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    } catch {}
  }

  function saveState() {
    saveJSON(SAVE_KEY, { mode, solvedCount, bestStreak, voiceOn })
  }

  function clearAdvance() {
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
  }

  // ---------- Quiz rounds ----------
  function tallyGroups(n) {
    const g = []
    let left = n
    while (left >= 5) {
      g.push(5)
      left -= 5
    }
    if (left > 0) g.push(left)
    return g
  }

  function genData(modeId) {
    const t = QUIZ_THEMES[randInt(0, QUIZ_THEMES.length - 1)]
    let key = 1
    if (modeId === 'picto') key = [1, 2, 2, 5][randInt(0, 3)]
    const cats = shuffle([...t.cats]).slice(0, t.id === 'eggs' || t.id === 'hoop' ? 5 : 4)
    const rows = cats.map((c) => {
      let v
      if (modeId === 'picto') v = key * randInt(1, key === 1 ? 9 : key === 2 ? 8 : 6)
      else if (modeId === 'block') v = randInt(2, 19)
      else v = randInt(1, 15)
      return { ...c, value: v }
    })
    // Unique highest and lowest so "most/least" questions are fair
    const step = modeId === 'picto' ? key : 1
    let guard = 0
    while (guard++ < 60) {
      const max = Math.max(...rows.map((r) => r.value))
      const tops = rows.filter((r) => r.value === max)
      if (tops.length === 1) break
      tops[1].value = Math.max(step, tops[1].value - step)
    }
    guard = 0
    while (guard++ < 60) {
      const min = Math.min(...rows.map((r) => r.value))
      const lows = rows.filter((r) => r.value === min)
      if (lows.length === 1) break
      lows[1].value += step
    }
    return { theme: t, key, rows }
  }

  function numericChoices(answer) {
    const spread = Math.max(2, Math.round(answer * 0.25))
    const set = new Set([answer])
    let guard = 0
    while (set.size < 4 && guard++ < 80) {
      const delta = randInt(1, spread + 2) * (Math.random() < 0.5 ? -1 : 1)
      const v = answer + delta
      if (v >= 0) set.add(v)
    }
    return shuffle([...set])
  }

  function buildQuestion(rows, t, modeId) {
    const pool =
      modeId === 'tally'
        ? ['lookup', 'lookup', 'draw', 'most', 'least', 'total', 'diff']
        : ['lookup', 'lookup', 'most', 'least', 'total', 'diff']
    const type = pool[randInt(0, pool.length - 1)]

    if (type === 'draw') {
      const row = rows[randInt(0, rows.length - 1)]
      return {
        type,
        text: `Draw the tally for ${row.name}: ${row.value} ${t.itemWord}`,
        drawTarget: row.value,
      }
    }
    if (type === 'lookup') {
      const row = rows[randInt(0, rows.length - 1)]
      return { type, text: t.lookup(row), answer: row.value, numeric: true }
    }
    if (type === 'most' || type === 'least') {
      const sorted = [...rows].sort((a, b) => b.value - a.value)
      const row = type === 'most' ? sorted[0] : sorted[sorted.length - 1]
      return { type, text: t[type](), answer: row.name, numeric: false }
    }
    if (type === 'total') {
      return { type, text: t.total(), answer: rows.reduce((s, r) => s + r.value, 0), numeric: true }
    }
    const sh = shuffle([...rows])
    let a = sh[0]
    let b = sh.find((r) => r.value !== a.value) || sh[1]
    if (b.value > a.value) [a, b] = [b, a]
    return { type: 'diff', text: t.more(a, b), answer: a.value - b.value, numeric: true }
  }

  function newQuizRound({ speakPrompt = true } = {}) {
    clearAdvance()
    solved = false
    wrongKeys = []
    message = ''
    messageKind = ''
    drawn = 0

    const g = genData(mode)
    theme = g.theme
    data = g.rows
    pictoKey = g.key
    const maxV = Math.max(...data.map((r) => r.value))
    scale = Math.max(10, Math.ceil(maxV / 5) * 5)

    const q = buildQuestion(data, theme, mode)
    qtype = q.type
    questionText = q.text
    if (q.type === 'draw') {
      drawTarget = q.drawTarget
      choices = []
    } else if (q.numeric) {
      numericAnswer = q.answer
      choices = numericChoices(q.answer)
    } else {
      catAnswer = q.answer
      choices = shuffle(data.map((r) => r.name))
    }

    if (speakPrompt) speakAloud(questionText)
  }

  function celebrate(quizMode = true) {
    solved = true
    solvedCount += 1
    streak += 1
    if (streak > bestStreak) bestStreak = streak
    saveState()

    awardStars(2, 'Statistics')
    recordHomeworkCorrect('stats')
    sfx.correct()
    if (streak % 5 === 0) {
      sfx.star()
      confettiBurst(110)
      message = `🌟 ${streak} in a row! ${praise()} (+2 ⭐)`
    } else {
      confettiBurst(60)
      message = `${praise()} (+2 ⭐)`
    }
    messageKind = 'ok'

    if (quizMode) {
      advanceTimer = setTimeout(() => newQuizRound({ speakPrompt: true }), 2200)
    }
  }

  function pickNumeric(v) {
    if (solved || wrongKeys.includes(String(v))) return
    if (v === numericAnswer) {
      celebrate()
    } else {
      streak = 0
      wrongKeys = [...wrongKeys, String(v)]
      sfx.wrong()
      message = `${gentle()} Count the chart carefully and try again!`
      messageKind = 'no'
      saveState()
    }
  }

  function pickCat(name) {
    if (solved || wrongKeys.includes(name)) return
    if (name === catAnswer) {
      celebrate()
    } else {
      streak = 0
      wrongKeys = [...wrongKeys, name]
      sfx.wrong()
      message = `${gentle()} Look at the chart once more!`
      messageKind = 'no'
      saveState()
    }
  }

  function addStroke() {
    if (solved || mode !== 'tally' || qtype !== 'draw') return
    if (drawn >= 20) return
    drawn += 1
    sfx.click()
  }

  function clearStrokes() {
    if (solved) return
    drawn = 0
    sfx.click()
  }

  function checkDrawing() {
    if (solved || qtype !== 'draw') return
    if (drawn === drawTarget) {
      celebrate()
    } else {
      streak = 0
      sfx.wrong()
      message =
        drawn < drawTarget
          ? `${gentle()} You need ${drawTarget} marks — count what you have!`
          : `${gentle()} Too many marks! Tap clear and try again.`
      messageKind = 'no'
      saveState()
    }
  }

  // ---------- Make-a-graph rounds ----------
  function newMakeRound({ speakPrompt = true } = {}) {
    clearAdvance()
    solved = false
    message = ''
    messageKind = ''
    phase = 'sort'
    selectedUid = null
    placed = {}
    built = { desert: 0, tundra: 0, rainforest: 0 }

    const list = []
    const nextCounts = { desert: 0, tundra: 0, rainforest: 0 }
    for (const b of BIOMES) {
      const picks = shuffle([...ANIMAL_POOL[b.id]]).slice(0, randInt(4, 6))
      nextCounts[b.id] = picks.length
      for (const p of picks) {
        list.push({ ...p, biome: b.id, uid: `${b.id}_${p.n}` })
      }
    }
    animals = shuffle(list)
    counts = nextCounts
    if (speakPrompt) speakAloud('How many animals live in each biome? Tap an animal, then tap where it lives!')
  }

  function pickAnimal(uid) {
    if (phase !== 'sort') return
    selectedUid = selectedUid === uid ? null : uid
    sfx.click()
  }

  function placeInBiome(biomeId) {
    if (phase !== 'sort') return
    if (!selectedUid) {
      message = '👆 Tap an animal first, then tap where it lives!'
      messageKind = 'no'
      return
    }
    const animal = animals.find((a) => a.uid === selectedUid)
    if (!animal) return
    if (animal.biome !== biomeId) {
      const home = BIOMES.find((b) => b.id === animal.biome)
      sfx.wrong()
      message = `${gentle()} A ${animal.n.toLowerCase()} lives in the ${home.name.toLowerCase()} ${home.emoji}`
      messageKind = 'no'
      selectedUid = null
      return
    }
    placed = { ...placed, [animal.uid]: biomeId }
    selectedUid = null
    sfx.correct()
    message = ''
    messageKind = ''
    if (animals.every((a) => placed[a.uid])) {
      phase = 'build'
      confettiBurst(70)
      sfx.star()
      message = `🎉 Brilliant sorting! Now build the bar graph — tap the squares!`
      messageKind = 'ok'
      speakAloud('Now create a bar graph to show this data. Tap the squares to build each column!')
    }
  }

  function tapCell(biomeId, level) {
    if (phase !== 'build' || solved) return
    const cur = built[biomeId]
    built = { ...built, [biomeId]: cur === level ? level - 1 : level }
    sfx.click()
  }

  function checkGraph() {
    if (phase !== 'build' || solved) return
    const wrongBiome = BIOMES.find((b) => built[b.id] !== counts[b.id])
    if (!wrongBiome) {
      celebrate(false)
      message = `🏆 ${praise()} Your bar graph matches the tally chart! (+2 ⭐)`
      speakAloud('Amazing! Your bar graph is correct!')
    } else {
      streak = 0
      sfx.wrong()
      message = `${gentle()} Count the ${wrongBiome.name.toLowerCase()} animals again — how many are there?`
      messageKind = 'no'
      saveState()
    }
  }

  // ---------- Chrome ----------
  function chooseMode(id) {
    if (mode === id) return
    mode = id
    saveState()
    sfx.click()
    if (id === 'make') newMakeRound({ speakPrompt: true })
    else newQuizRound({ speakPrompt: true })
  }

  function hearQuestion() {
    if (mode === 'make') {
      speakAloud(
        phase === 'sort'
          ? 'How many animals live in each biome? Tap an animal, then tap where it lives!'
          : 'Create a bar graph to show the data. Tap the squares to build each column!',
        { force: true }
      )
    } else {
      speakAloud(questionText, { force: true })
    }
  }

  function toggleMute() {
    muted = !muted
    setMuted(muted)
    if (muted) stopVoice()
    else sfx.star()
  }

  function nextRound() {
    if (mode === 'make') newMakeRound({ speakPrompt: true })
    else newQuizRound({ speakPrompt: true })
  }

  onMount(() => {
    const s = loadJSON(SAVE_KEY, {})
    if (s && typeof s === 'object') {
      if (typeof s.mode === 'string' && MODES.some((m) => m.id === s.mode)) mode = s.mode
      if (typeof s.solvedCount === 'number') solvedCount = s.solvedCount
      if (typeof s.bestStreak === 'number') bestStreak = s.bestStreak
      if (typeof s.voiceOn === 'boolean') voiceOn = s.voiceOn
    }
    muted = isMuted()
    if (mode === 'make') newMakeRound({ speakPrompt: false })
    else newQuizRound({ speakPrompt: false })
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
        src={HERO_ART_URL}
        alt="Year 2 statistics"
        on:error={() => (artError = true)}
      />
    {:else}
      <div class="hero-emoji" aria-hidden="true">📊🦁✨</div>
    {/if}
    <div class="hero-text">
      <h1>Year 2 Statistics</h1>
      <p>Tally charts, pictograms and bar graphs — Unit 5!</p>
    </div>
  </header>

  <div class="mode-tabs" role="tablist" aria-label="Statistics modes">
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

  <div class="scorebar">
    <span class="pill">📊 {solvedCount} solved</span>
    <span class="pill" class:hot={streak >= 3}>🔥 {streak} streak</span>
    <span class="pill">🏆 Best {bestStreak}</span>
    <button class="icon-btn" on:click={toggleMute} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
      {muted ? '🔇' : '🔊'}
    </button>
    <label class="check">
      <input type="checkbox" bind:checked={voiceOn} on:change={saveState} />
      <span>🗣️ Voice</span>
    </label>
  </div>

  <div class="card">
    <div class="hint">{modeHint}</div>

    {#if mode !== 'make'}
      {#if qtype === 'draw'}
        <div class="draw-prompt">
          <span class="draw-label">✏️ {questionText}</span>
          <button type="button" class="draw-pad" on:click={addStroke} aria-label="Tap to add tally marks">
            {#if drawn === 0}
              <span class="draw-empty">Tap here to draw tally marks!</span>
            {:else}
              <span class="tally-line big">
                {#each tallyGroups(drawn) as g}
                  <svg class="tally-g" viewBox="0 0 30 26" aria-hidden="true">
                    {#each Array.from({ length: g === 5 ? 4 : g }) as _, i}
                      <line x1={5 + i * 6} y1="3" x2={5 + i * 6} y2="23" />
                    {/each}
                    {#if g === 5}
                      <line class="diag" x1="2" y1="21" x2="28" y2="5" />
                    {/if}
                  </svg>
                {/each}
              </span>
            {/if}
          </button>
          <div class="draw-count">You drew {drawn} mark{drawn === 1 ? '' : 's'}</div>
          <div class="draw-actions">
            <button class="btn" on:click={clearStrokes} disabled={solved || drawn === 0}>🧽 Clear</button>
            <button class="check-btn" on:click={checkDrawing} disabled={solved}>✅ Check</button>
          </div>
        </div>
      {:else}
        <div class="read-prompt">{questionText}</div>

        {#if mode === 'tally'}
          <div class="chart-table" role="table" aria-label="Tally chart">
            <div class="ct-row ct-head" role="row">
              <span role="columnheader"></span>
              <span role="columnheader">Tally</span>
            </div>
            {#each data as row (row.name)}
              <div class="ct-row" role="row">
                <span class="ct-name" role="cell">{row.emoji} {row.name}</span>
                <span class="ct-tally" role="cell">
                  <span class="tally-line">
                    {#each tallyGroups(row.value) as g}
                      <svg class="tally-g" viewBox="0 0 30 26" aria-hidden="true">
                        {#each Array.from({ length: g === 5 ? 4 : g }) as _, i}
                          <line x1={5 + i * 6} y1="3" x2={5 + i * 6} y2="23" />
                        {/each}
                        {#if g === 5}
                          <line class="diag" x1="2" y1="21" x2="28" y2="5" />
                        {/if}
                      </svg>
                    {/each}
                  </span>
                </span>
              </div>
            {/each}
          </div>
        {:else if mode === 'picto'}
          <div class="chart-table" role="table" aria-label="Pictogram">
            <div class="ct-row ct-head" role="row">
              <span role="columnheader"></span>
              <span role="columnheader">Number of {theme.itemWord}</span>
            </div>
            {#each data as row (row.name)}
              <div class="ct-row" role="row">
                <span class="ct-name" role="cell">{row.name}</span>
                <span class="ct-picto" role="cell">
                  {#each Array.from({ length: row.value / pictoKey }) as _}
                    <span class="picto-sym">{theme.symbolFor(row)}</span>
                  {/each}
                </span>
              </div>
            {/each}
          </div>
          <div class="picto-key">Each <span class="picto-sym">{theme.keySymbol}</span> represents <strong>{pictoKey}</strong> {pictoKey === 1 ? theme.itemSingular : theme.itemWord}.</div>
        {:else if mode === 'block'}
          <div class="bchart" style="--cols: {data.length}">
            {#each Array.from({ length: scale }) as _, r}
              {@const level = scale - r}
              <span class="ycell">{level}</span>
              {#each data as row, ci (row.name)}
                <span
                  class="bcell"
                  class:on={row.value >= level}
                  style="--bar: {BAR_COLORS[ci % BAR_COLORS.length]}"
                ></span>
              {/each}
            {/each}
            <span class="ycell zero">0</span>
            {#each data as row (row.name)}
              <span class="bbase"></span>
            {/each}
            <span class="ycell"></span>
            {#each data as row, ci (row.name)}
              <span class="xlabel" style="--bar: {BAR_COLORS[ci % BAR_COLORS.length]}">{row.name}</span>
            {/each}
          </div>
        {/if}

        {#if qtype === 'most' || qtype === 'least'}
          <div class="choices" aria-label="Answer choices">
            {#each choices as name, idx (name)}
              <button
                class="choice c{idx % 4}"
                class:good={solved && name === catAnswer}
                class:bad={wrongKeys.includes(name)}
                disabled={solved || wrongKeys.includes(name)}
                on:click={() => pickCat(name)}
              >
                <span class="c-words">{name}</span>
              </button>
            {/each}
          </div>
        {:else}
          <div class="choices" aria-label="Answer choices">
            {#each choices as v, idx (v)}
              <button
                class="choice c{idx % 4}"
                class:good={solved && v === numericAnswer}
                class:bad={wrongKeys.includes(String(v))}
                disabled={solved || wrongKeys.includes(String(v))}
                on:click={() => pickNumeric(v)}
              >
                <span class="c-digital">{v}</span>
              </button>
            {/each}
          </div>
        {/if}
      {/if}
    {:else}
      {#if phase === 'sort'}
        <div class="read-prompt">How many animals live in each biome?</div>
        <div class="animal-grid" aria-label="Animals to sort">
          {#each sortedAnimals as a (a.uid)}
            <button
              class="animal-card"
              class:picked={selectedUid === a.uid}
              on:click={() => pickAnimal(a.uid)}
            >
              <span class="animal-e">{a.e}</span>
              <span class="animal-n">{a.n}</span>
            </button>
          {/each}
          {#if sortedAnimals.length === 0}
            <div class="all-sorted">🎉 All animals sorted!</div>
          {/if}
        </div>
        <div class="biome-row">
          {#each BIOMES as b (b.id)}
            <button
              class="biome-btn"
              style="--bb: {b.color}; --bbg: {b.bg}"
              on:click={() => placeInBiome(b.id)}
            >
              <span class="biome-e">{b.emoji}</span>
              <span class="biome-n">{b.name}</span>
              <span class="biome-c">{animals.filter((a) => placed[a.uid] === b.id).length}</span>
            </button>
          {/each}
        </div>
        <div class="drag-tip">Tap an animal, then tap its home. Wrong guesses hop back!</div>
      {:else}
        <div class="read-prompt">Now create a bar graph to show this data</div>

        <div class="chart-table mini" role="table" aria-label="Tally chart of animals">
          <div class="ct-row ct-head" role="row">
            <span role="columnheader">Biome</span>
            <span role="columnheader">Tally</span>
            <span role="columnheader">Total</span>
          </div>
          {#each BIOMES as b (b.id)}
            <div class="ct-row" role="row">
              <span class="ct-name" role="cell">{b.emoji} {b.name}</span>
              <span class="ct-tally" role="cell">
                <span class="tally-line">
                  {#each tallyGroups(counts[b.id]) as g}
                    <svg class="tally-g" viewBox="0 0 30 26" aria-hidden="true">
                      {#each Array.from({ length: g === 5 ? 4 : g }) as _, i}
                        <line x1={5 + i * 6} y1="3" x2={5 + i * 6} y2="23" />
                      {/each}
                      {#if g === 5}
                        <line class="diag" x1="2" y1="21" x2="28" y2="5" />
                      {/if}
                    </svg>
                  {/each}
                </span>
              </span>
              <span class="ct-total" role="cell">{counts[b.id]}</span>
            </div>
          {/each}
        </div>

        <div class="bchart maker" style="--cols: {BIOMES.length}">
          {#each GRAPH_ROWS as level}
            <span class="ycell">{level}</span>
            {#each BIOMES as b (b.id)}
              <button
                class="bcell tap"
                class:on={built[b.id] >= level}
                style="--bar: {b.color}"
                on:click={() => tapCell(b.id, level)}
                aria-label="Build {b.name} column to {level}"
              ></button>
            {/each}
          {/each}
          <span class="ycell zero">0</span>
          {#each BIOMES as b (b.id)}
            <span class="bbase"></span>
          {/each}
          <span class="ycell"></span>
          {#each BIOMES as b (b.id)}
            <span class="xlabel" style="--bar: {b.color}">{b.emoji} {b.name}</span>
          {/each}
        </div>
        <div class="drag-tip">Tap the squares to colour each column — tap again to rub out. ({buildTotal}/{countTotal} blocks)</div>
        <button class="check-btn" on:click={checkGraph} disabled={solved}>✅ Check Graph</button>
      {/if}
    {/if}

    {#if message}
      <div class="msg" class:ok={messageKind === 'ok'} class:no={messageKind === 'no'} aria-live="polite">
        {message}
      </div>
    {/if}

    <div class="actions">
      <button class="btn" on:click={hearQuestion}>🔊 Hear Question</button>
      <button class="btn primary" on:click={nextRound}>
        {solved ? 'Next ▶' : '🔄 New Question'}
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
    padding: .55rem 1.05rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-weight: 900;
    font-size: .95rem;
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

  .hint {
    font-size: .84rem;
    font-weight: 700;
    color: #64748b;
    text-align: center;
  }

  .read-prompt {
    font-size: 1.15rem;
    font-weight: 900;
    color: #1e293b;
    text-align: center;
  }

  /* ---------- Chart tables (tally & pictogram) ---------- */
  .chart-table {
    width: 100%;
    max-width: 440px;
    border: 2px solid #94a3b8;
    border-radius: 12px;
    overflow: hidden;
    display: grid;
  }
  .chart-table.mini {
    max-width: 400px;
  }
  .ct-row {
    display: grid;
    grid-template-columns: minmax(90px, 1fr) 2fr;
    align-items: center;
    border-top: 1px solid #cbd5e1;
  }
  .chart-table.mini .ct-row {
    grid-template-columns: minmax(90px, 1.2fr) 2fr 0.6fr;
  }
  .ct-row.ct-head {
    grid-template-columns: minmax(90px, 1fr) 2fr;
    background: #e2e8f0;
    font-weight: 900;
    color: #334155;
    font-size: .85rem;
    border-top: none;
  }
  .chart-table.mini .ct-row.ct-head {
    grid-template-columns: minmax(90px, 1.2fr) 2fr 0.6fr;
  }
  .ct-row > span {
    padding: .45rem .6rem;
  }
  .ct-name {
    font-weight: 800;
    color: #1e293b;
    border-right: 1px solid #cbd5e1;
  }
  .ct-tally {
    background: #ffffff;
  }
  .ct-total {
    font-weight: 900;
    color: #1e293b;
    border-left: 1px solid #cbd5e1;
    text-align: center;
  }
  .ct-picto {
    display: flex;
    flex-wrap: wrap;
    gap: .15rem;
    background: #ffffff;
  }
  .picto-sym {
    font-size: 1.35rem;
    line-height: 1;
  }
  .picto-key {
    font-weight: 800;
    color: #334155;
    background: #fef9c3;
    border: 1px solid #fde047;
    border-radius: 999px;
    padding: .35rem .9rem;
    font-size: .92rem;
  }

  .tally-line {
    display: inline-flex;
    flex-wrap: wrap;
    gap: .3rem;
    align-items: center;
  }
  .tally-g {
    width: 26px;
    height: 23px;
  }
  .tally-g line {
    stroke: #334155;
    stroke-width: 2.6;
    stroke-linecap: round;
  }
  .tally-g line.diag {
    stroke: #16a34a;
  }
  .tally-line.big .tally-g {
    width: 34px;
    height: 30px;
  }

  /* ---------- Draw-a-tally pad ---------- */
  .draw-prompt {
    display: grid;
    gap: .7rem;
    justify-items: center;
    width: 100%;
  }
  .draw-label {
    font-size: 1.1rem;
    font-weight: 900;
    color: #1e293b;
    text-align: center;
  }
  .draw-pad {
    width: 100%;
    max-width: 420px;
    min-height: 90px;
    border: 3px dashed #93c5fd;
    border-radius: 16px;
    background: #f8fafc;
    display: grid;
    place-items: center;
    padding: .7rem;
    cursor: pointer;
    user-select: none;
  }
  .draw-pad:active {
    background: #eff6ff;
  }
  .draw-empty {
    color: #94a3b8;
    font-weight: 800;
  }
  .draw-count {
    font-weight: 800;
    color: #475569;
    font-size: .9rem;
  }
  .draw-actions {
    display: flex;
    gap: .6rem;
    flex-wrap: wrap;
    justify-content: center;
  }

  /* ---------- Block graph ---------- */
  .bchart {
    display: grid;
    grid-template-columns: 2rem repeat(var(--cols), minmax(34px, 1fr));
    grid-auto-rows: 16px;
    gap: 2px;
    width: 100%;
    max-width: 440px;
    align-items: stretch;
  }
  .bchart.maker {
    grid-auto-rows: 24px;
  }
  .ycell {
    display: grid;
    place-items: center end;
    padding-right: .35rem;
    font-size: .72rem;
    font-weight: 800;
    color: #64748b;
    font-variant-numeric: tabular-nums;
  }
  .ycell.zero {
    color: #334155;
  }
  .bcell {
    border-radius: 3px;
    background: #f1f5f9;
    border: 1px solid #e2e8f0;
  }
  .bcell.on {
    background: var(--bar, #3b82f6);
    border-color: color-mix(in srgb, var(--bar, #3b82f6) 70%, #000000);
  }
  .bcell.tap {
    cursor: pointer;
    padding: 0;
  }
  .bcell.tap:hover {
    background: color-mix(in srgb, var(--bar, #3b82f6) 30%, #ffffff);
  }
  .bcell.tap.on:hover {
    background: var(--bar, #3b82f6);
  }
  .bbase {
    border-top: 3px solid #334155;
    border-radius: 0;
  }
  .xlabel {
    grid-row: auto / span 2;
    display: grid;
    place-items: start center;
    padding-top: .25rem;
    font-size: .78rem;
    font-weight: 900;
    color: #334155;
    border-top: none;
    text-align: center;
  }

  /* ---------- Make-a-graph: sorting ---------- */
  .animal-grid {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
    justify-content: center;
    width: 100%;
  }
  .animal-card {
    display: grid;
    justify-items: center;
    gap: .1rem;
    padding: .45rem .55rem;
    border-radius: 14px;
    border: 2px solid #e2e8f0;
    background: #ffffff;
    cursor: pointer;
    transition: transform .12s ease, border-color .15s ease, box-shadow .15s ease;
    min-width: 74px;
  }
  .animal-card:hover {
    transform: translateY(-2px);
    border-color: #93c5fd;
  }
  .animal-card.picked {
    border-color: #f59e0b;
    background: #fffbeb;
    box-shadow: 0 0 0 3px rgba(245, 158, 11, .3);
    transform: translateY(-3px) scale(1.05);
  }
  .animal-e {
    font-size: 1.9rem;
    line-height: 1;
  }
  .animal-n {
    font-size: .68rem;
    font-weight: 800;
    color: #475569;
    text-align: center;
  }
  .all-sorted {
    font-weight: 900;
    color: #166534;
    padding: .8rem;
  }
  .biome-row {
    display: flex;
    gap: .6rem;
    flex-wrap: wrap;
    justify-content: center;
    width: 100%;
  }
  .biome-btn {
    display: grid;
    justify-items: center;
    gap: .1rem;
    padding: .6rem .9rem;
    border-radius: 16px;
    border: 3px solid var(--bb, #94a3b8);
    background: var(--bbg, #f1f5f9);
    cursor: pointer;
    font-family: inherit;
    transition: transform .12s ease;
    min-width: 96px;
  }
  .biome-btn:hover {
    transform: translateY(-2px) scale(1.03);
  }
  .biome-e {
    font-size: 1.7rem;
    line-height: 1;
  }
  .biome-n {
    font-weight: 900;
    color: #1e293b;
    font-size: .9rem;
  }
  .biome-c {
    font-weight: 900;
    color: var(--bb, #334155);
    font-size: 1.05rem;
  }

  /* ---------- Choices ---------- */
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
    font-size: 1rem;
    font-weight: 800;
    color: #334155;
    text-transform: capitalize;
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
    .bchart {
      grid-template-columns: 1.6rem repeat(var(--cols), minmax(26px, 1fr));
      grid-auto-rows: 14px;
    }
    .bchart.maker {
      grid-auto-rows: 22px;
    }
  }
</style>
