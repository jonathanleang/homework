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
    saveJSON,
    setMuted,
    setVoicePack,
    shuffle,
    speakLetter,
    speakPraise,
    speakWord,
    stopSpeech,
  } from './letterHelpers.js'
  import { awardStars } from './starBank.js'
  import { recordHomeworkCorrect } from './guidedAccess.js'

  const SAVE_KEY = 'wml2_save'
  const DIGRAPHS = ['sh', 'ch', 'th', 'ai', 'ee', 'oo']

  const PACKS = [
    {
      id: 'animals',
      label: 'Animals',
      icon: '🐾',
      words: [
        { w: 'dog', e: '🐶' }, { w: 'cat', e: '🐱' }, { w: 'rabbit', e: '🐰' }, { w: 'turtle', e: '🐢' },
        { w: 'lion', e: '🦁' }, { w: 'frog', e: '🐸' }, { w: 'fish', e: '🐟' }, { w: 'bird', e: '🐦' },
        { w: 'horse', e: '🐴' }, { w: 'pig', e: '🐷' }, { w: 'bear', e: '🐻' }, { w: 'duck', e: '🦆' },
      ],
    },
    {
      id: 'food',
      label: 'Food',
      icon: '🍎',
      words: [
        { w: 'apple', e: '🍎' }, { w: 'banana', e: '🍌' }, { w: 'grapes', e: '🍇' }, { w: 'pizza', e: '🍕' },
        { w: 'carrot', e: '🥕' }, { w: 'cheese', e: '🧀' }, { w: 'bread', e: '🍞' }, { w: 'milk', e: '🥛' },
        { w: 'berry', e: '🍓' }, { w: 'cookie', e: '🍪' }, { w: 'egg', e: '🥚' }, { w: 'cake', e: '🍰' },
      ],
    },
    {
      id: 'nature',
      label: 'Nature',
      icon: '🌈',
      words: [
        { w: 'tree', e: '🌳' }, { w: 'flower', e: '🌸' }, { w: 'star', e: '⭐' }, { w: 'moon', e: '🌙' },
        { w: 'sun', e: '☀️' }, { w: 'rainbow', e: '🌈' }, { w: 'ocean', e: '🌊' }, { w: 'leaf', e: '🍂' },
        { w: 'rain', e: '🌧️' }, { w: 'cloud', e: '☁️' }, { w: 'snow', e: '❄️' }, { w: 'rock', e: '🪨' },
      ],
    },
    {
      id: 'school',
      label: 'School',
      icon: '🎒',
      words: [
        { w: 'school', e: '🏫' }, { w: 'bus', e: '🚌' }, { w: 'book', e: '📖' }, { w: 'pencil', e: '✏️' },
        { w: 'ruler', e: '📏' }, { w: 'bag', e: '🎒' }, { w: 'crayon', e: '🖍️' }, { w: 'scissors', e: '✂️' },
        { w: 'bell', e: '🔔' }, { w: 'desk', e: '🪑' }, { w: 'clock', e: '🕐' }, { w: 'map', e: '🗺️' },
      ],
    },
    {
      id: 'digraph1',
      label: 'sh · ch · th',
      icon: '🗣️',
      digraph: true,
      words: [
        { w: 'ship', e: '🚢' }, { w: 'shop', e: '🏪' }, { w: 'fish', e: '🐟' }, { w: 'shoe', e: '👟' },
        { w: 'brush', e: '🪥' }, { w: 'chick', e: '🐤' }, { w: 'cheese', e: '🧀' }, { w: 'cherry', e: '🍒' },
        { w: 'lunch', e: '🍱' }, { w: 'bath', e: '🛁' }, { w: 'teeth', e: '🦷' }, { w: 'three', e: '3️⃣' },
        { w: 'thumb', e: '👍' }, { w: 'moth', e: '🦋' },
      ],
    },
    {
      id: 'digraph2',
      label: 'ai · ee · oo',
      icon: '🔤',
      digraph: true,
      words: [
        { w: 'rain', e: '🌧️' }, { w: 'snail', e: '🐌' }, { w: 'tail', e: '🐾' }, { w: 'paint', e: '🎨' },
        { w: 'bee', e: '🐝' }, { w: 'tree', e: '🌳' }, { w: 'feet', e: '🦶' }, { w: 'seed', e: '🌱' },
        { w: 'moon', e: '🌙' }, { w: 'book', e: '📕' }, { w: 'zoo', e: '🦒' }, { w: 'pool', e: '🏊' },
        { w: 'balloon', e: '🎈' },
      ],
    },
  ]

  let packId = 'animals'
  let word = ''
  let emoji = ''
  let missingIndex = 0
  let choices = []
  let lockedChoices = []
  let revealed = false
  let hintUsed = false
  let message = ''
  let messageKind = ''
  let stars = 0
  let streak = 0
  let bestStreak = 0
  let sayWord = true
  let muted = false
  let artError = false
  let voicePack = 'maisie'
  let advanceTimer = null

  $: correctLetter = word ? word[missingIndex] : ''
  $: digraphSet = digraphIndices(word)

  function digraphIndices(w) {
    const set = new Set()
    if (!w) return set
    for (const d of DIGRAPHS) {
      let i = w.indexOf(d)
      while (i !== -1) {
        set.add(i)
        set.add(i + 1)
        i = w.indexOf(d, i + 1)
      }
    }
    return set
  }

  function saveState() {
    saveJSON(SAVE_KEY, { stars, bestStreak, packId, sayWord })
  }

  function newRound() {
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
    message = ''
    messageKind = ''
    revealed = false
    hintUsed = false
    lockedChoices = []

    const pk = PACKS.find((p) => p.id === packId) || PACKS[0]
    const entry = pk.words[randInt(0, pk.words.length - 1)]
    word = entry.w
    emoji = entry.e

    const dSet = digraphIndices(word)
    const dIndices = [...dSet]
    if (pk.digraph && dIndices.length && Math.random() < 0.6) {
      missingIndex = dIndices[randInt(0, dIndices.length - 1)]
    } else {
      missingIndex = randInt(0, word.length - 1)
    }

    const answer = word[missingIndex]
    const pool = new Set([answer])
    // For digraph letters, add the digraph partner as a sneaky distractor.
    for (const d of DIGRAPHS) {
      const at = word.indexOf(d)
      if (at !== -1 && (missingIndex === at || missingIndex === at + 1)) {
        pool.add(d[missingIndex === at ? 1 : 0])
      }
    }
    const alphabet = 'abcdefghijklmnopqrstuvwxyz'
    while (pool.size < 4) {
      pool.add(alphabet[randInt(0, alphabet.length - 1)])
    }
    choices = shuffle([...pool].slice(0, 4))

    if (sayWord) {
      speakWord(word)
    }
  }

  function pick(letter) {
    if (!word || revealed) return
    if (lockedChoices.includes(letter)) return
    if (letter === correctLetter) {
      revealed = true
      stars += 1
      streak += 1
      if (streak > bestStreak) bestStreak = streak
      saveState()
      playChime('correct')
      recordHomeworkCorrect('word-missing')
      message = 'Correct! 🎉'
      messageKind = 'ok'
      burstConfetti({ count: 18 })
      if (streak > 0 && streak % 5 === 0) {
        awardStars(3, 'Word Detective Goal')
        playChime('star')
        burstConfetti({ count: 46, spread: 260 })
        speakPraise('Wow, amazing!', { enabled: sayWord, delayMs: 220 })
        message = `${streak} in a row! ⭐`
      } else {
        awardStars(1, 'Word Detective')
        speakLetter(correctLetter, { enabled: sayWord, style: 'letter', delayMs: 220 })
      }
      advanceTimer = setTimeout(() => newRound(), 950)
    } else {
      streak = 0
      saveState()
      playChime('wrong')
      lockedChoices = [...lockedChoices, letter]
      message = 'Try again! 💪'
      messageKind = 'no'
    }
  }

  function hint() {
    if (!word || revealed || hintUsed) return
    hintUsed = true
    const wrongs = choices.filter((c) => c !== correctLetter && !lockedChoices.includes(c))
    lockedChoices = [...lockedChoices, ...shuffle(wrongs).slice(0, 2)]
    message = 'Listen carefully! 👂'
    messageKind = ''
    speakWord(word, { enabled: true })
  }

  function sayTheWord() {
    speakWord(word, { enabled: true })
  }

  function changeVoice() {
    voicePack = setVoicePack(voicePack)
    speakWord(word, { enabled: true })
  }

  function choosePack(id) {
    if (packId === id) return
    packId = id
    saveState()
    newRound()
  }

  function toggleMute() {
    muted = setMuted(!muted)
  }

  onMount(() => {
    const s = loadJSON(SAVE_KEY, {})
    if (s && typeof s === 'object') {
      if (typeof s.stars === 'number') stars = s.stars
      if (typeof s.bestStreak === 'number') bestStreak = s.bestStreak
      if (typeof s.packId === 'string' && PACKS.some((p) => p.id === s.packId)) packId = s.packId
      if (typeof s.sayWord === 'boolean') sayWord = s.sayWord
    }
    muted = isMuted()
    voicePack = getVoicePack()
    newRound()
  })

  onDestroy(() => {
    stopSpeech()
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
  })
</script>

<section class="wrap">
  <header class="hero">
    {#if !artError}
      <img
        class="hero-art"
        src={LETTER_ART_URL}
        alt="Letter friends mascot"
        on:error={() => (artError = true)}
      />
    {:else}
      <div class="hero-emoji" aria-hidden="true">🦉✏️📚</div>
    {/if}
    <div class="hero-text">
      <h1>Word Detective</h1>
      <p>Look at the picture, hear the word, and find the missing letter!</p>
    </div>
  </header>

  <div class="packs" role="tablist" aria-label="Word packs">
    {#each PACKS as p (p.id)}
      <button
        class="pack"
        class:active={p.id === packId}
        role="tab"
        aria-selected={p.id === packId}
        on:click={() => choosePack(p.id)}
      >
        <span class="pack-icon">{p.icon}</span>
        <span>{p.label}</span>
      </button>
    {/each}
  </div>

  <div class="scorebar">
    <span class="pill">⭐ {stars}</span>
    <span class="pill" class:hot={streak >= 3}>🔥 {streak} streak</span>
    <span class="pill">🏆 Best {bestStreak}</span>
    <button class="icon-btn" on:click={toggleMute} aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}>
      {muted ? '🔇' : '🔊'}
    </button>
    <label class="check">
      <input type="checkbox" bind:checked={sayWord} on:change={saveState} />
      <span>Auto-say</span>
    </label>
    <label class="check voice-pick">
      <span>Voice</span>
      <select bind:value={voicePack} on:change={changeVoice} aria-label="Choose a voice">
        {#each VOICE_PACKS as p (p.id)}
          <option value={p.id}>{p.icon} {p.label}</option>
        {/each}
      </select>
    </label>
  </div>

  <div class="card">
    <div class="clue" aria-label="picture clue">{emoji}</div>

    <div class="word-tiles" aria-label="word with missing letter">
      {#each word.split('') as ch, i}
        <span
          class="wtile"
          class:missing={i === missingIndex && !revealed}
          class:revealed={i === missingIndex && revealed}
          class:digraph={digraphSet.has(i)}
        >
          {i === missingIndex ? (revealed ? ch : '?') : ch}
        </span>
      {/each}
    </div>

    <div class="choices" aria-label="letter choices">
      {#each choices as c (c)}
        <button
          class="choice"
          class:good={revealed && c === correctLetter}
          class:bad={lockedChoices.includes(c)}
          disabled={lockedChoices.includes(c) || revealed}
          on:click={() => pick(c)}
        >
          {c}
        </button>
      {/each}
    </div>

    {#if message}
      <div class="msg" class:ok={messageKind === 'ok'} class:no={messageKind === 'no'}>{message}</div>
    {/if}

    <div class="actions">
      <button class="btn primary" on:click={sayTheWord} disabled={!word}>
        🔊 Say the word!
      </button>
      <button class="btn" on:click={hint} disabled={hintUsed || revealed}>
        💡 Hint
      </button>
      <button class="btn" on:click={newRound}>🔄 New word</button>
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

  .packs {
    display: flex;
    flex-wrap: wrap;
    gap: .45rem;
    justify-content: center;
    width: min(92vw, 560px);
  }
  .pack {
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
  .pack:hover {
    transform: translateY(-2px);
    border-color: #c7d2fe;
  }
  .pack.active {
    background: #eef2ff;
    border-color: #6366f1;
    color: #312e81;
  }
  .pack-icon {
    font-size: 1.05rem;
  }

  .scorebar {
    display: flex;
    flex-wrap: wrap;
    gap: .45rem;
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
    font-size: .95rem;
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
    gap: .35rem;
    padding: .3rem .6rem;
    border-radius: 999px;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 700;
    font-size: .85rem;
    user-select: none;
  }
  .voice-pick select {
    font-size: .85rem;
    font-weight: 700;
    padding: .2rem .35rem;
    border-radius: .5rem;
    border: 1px solid #e5e7eb;
    background: #ffffff;
    color: #111827;
    max-width: 11rem;
  }

  .card {
    width: min(92vw, 560px);
    border: 1px solid #e5e7eb;
    border-radius: 18px;
    background: #ffffff;
    padding: 1.1rem;
    display: grid;
    gap: .9rem;
    justify-items: center;
    box-shadow: 0 10px 20px rgba(0, 0, 0, .06);
  }

  .clue {
    font-size: 4rem;
    line-height: 1;
    filter: drop-shadow(0 4px 6px rgba(0, 0, 0, .15));
    animation: bob 2.4s ease-in-out infinite;
  }
  @keyframes bob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-6px); }
  }

  .word-tiles {
    display: flex;
    flex-wrap: wrap;
    gap: .35rem;
    justify-content: center;
  }
  .wtile {
    min-width: 2.6rem;
    height: 3.1rem;
    padding: 0 .4rem;
    display: grid;
    place-items: center;
    border-radius: .8rem;
    border: 2px solid #d1d5db;
    background: #f9fafb;
    font-size: 1.9rem;
    font-weight: 900;
    color: #111827;
    text-transform: lowercase;
  }
  .wtile.digraph {
    background: #ede9fe;
    border-color: #c4b5fd;
    color: #5b21b6;
  }
  .wtile.missing {
    background: #fef3c7;
    border-color: #f59e0b;
    color: #b45309;
    animation: wiggle 1.1s ease-in-out infinite;
  }
  .wtile.revealed {
    background: #dcfce7;
    border-color: #22c55e;
    color: #166534;
  }
  @keyframes wiggle {
    0%, 100% { transform: rotate(0deg); }
    25% { transform: rotate(-4deg); }
    75% { transform: rotate(4deg); }
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .55rem;
    width: 100%;
    max-width: 420px;
  }
  .choice {
    padding: .8rem 0;
    border-radius: .9rem;
    border: 2px solid #e5e7eb;
    background: linear-gradient(180deg, #ffffff, #f3f4f6);
    color: #111827;
    font-size: 1.6rem;
    font-weight: 900;
    text-transform: lowercase;
    cursor: pointer;
    transition: transform .1s ease, border-color .15s ease;
  }
  .choice:hover:not(:disabled) {
    transform: translateY(-3px) scale(1.03);
    border-color: #818cf8;
  }
  .choice:disabled {
    cursor: default;
    opacity: .55;
  }
  .choice.good {
    background: #dcfce7;
    border-color: #22c55e;
    opacity: 1;
  }
  .choice.bad {
    background: #fee2e2;
    border-color: #fca5a5;
  }

  .msg {
    padding: .5rem .9rem;
    border-radius: .8rem;
    background: #fef3c7;
    border: 1px solid #fde68a;
    color: #111827;
    font-weight: 800;
  }
  .msg.ok {
    background: #dcfce7;
    border-color: #86efac;
  }
  .msg.no {
    background: #fee2e2;
    border-color: #fca5a5;
  }

  .actions {
    display: flex;
    gap: .5rem;
    justify-content: center;
    flex-wrap: wrap;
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
  }
  .btn:disabled {
    opacity: .5;
    cursor: default;
  }
  .btn:not(:disabled):active {
    transform: scale(.97);
  }

  @media (max-width: 480px) {
    .wtile {
      min-width: 2.1rem;
      height: 2.6rem;
      font-size: 1.5rem;
    }
    .clue {
      font-size: 3.2rem;
    }
  }
</style>
