<script>
  import { onDestroy, onMount } from 'svelte'
  import {
    PHONICS_MAP,
    VOICE_PACKS,
    burstConfetti,
    getVoicePack,
    isMuted,
    loadJSON,
    playChime,
    randomPraise,
    saveJSON,
    setMuted,
    setVoicePack,
    shuffle,
    speakCue,
    speakLetter,
    speakPraise,
    speakWord,
    stopSpeech,
  } from './letterHelpers.js'
  import { awardStars } from './starBank.js'
  import { recordHomeworkCorrect } from './guidedAccess.js'

  const base = import.meta.env.BASE_URL
  const SPELL_ART_URL = `${base}art/art-spell.png`
  const SAVE_KEY = 'spell_game_v1'

  // Every single word below matches CLIP_WORDS in letterHelpers.js so all 86 words
  // play natively with Maisie, Libby, and Jenny neural MP3 voice clips.
  const WORDS_3 = [
    { w: 'bag', e: '🎒', clue: 'Carry your books in this' },
    { w: 'bed', e: '🛏️', clue: 'Sleep cosy here at night' },
    { w: 'bee', e: '🐝', clue: 'Buzzes and makes honey' },
    { w: 'big', e: '🐘', clue: 'The opposite of small' },
    { w: 'box', e: '📦', clue: 'Keep your toys inside' },
    { w: 'bus', e: '🚌', clue: 'Big ride to school' },
    { w: 'cat', e: '🐱', clue: 'A furry friend that purrs' },
    { w: 'cup', e: '🥤', clue: 'Drink water from this' },
    { w: 'dog', e: '🐶', clue: 'Wags its tail and barks' },
    { w: 'egg', e: '🥚', clue: 'Laid by a hen' },
    { w: 'fox', e: '🦊', clue: 'Clever animal with a bushy tail' },
    { w: 'hat', e: '🎩', clue: 'Wear this on your head' },
    { w: 'hen', e: '🐔', clue: 'A clucking farm bird' },
    { w: 'hop', e: '🦘', clue: 'Jump like a bunny or frog' },
    { w: 'jam', e: '🍓', clue: 'Sweet spread for toast' },
    { w: 'map', e: '🗺️', clue: 'Shows where to go' },
    { w: 'pen', e: '🖊️', clue: 'Use this to write neatly' },
    { w: 'pig', e: '🐷', clue: 'Pink farm animal that oinks' },
    { w: 'red', e: '🔴', clue: 'Colour of a strawberry' },
    { w: 'run', e: '🏃', clue: 'Move super fast on your feet' },
    { w: 'six', e: '6️⃣', clue: 'Number after five' },
    { w: 'sun', e: '☀️', clue: 'Shines bright in the daytime sky' },
    { w: 'ten', e: '🔟', clue: 'Count all your fingers' },
    { w: 'top', e: '🪀', clue: 'The highest part, or a spinning toy' },
    { w: 'van', e: '🚐', clue: 'Bigger than a car, carries parcels' },
    { w: 'zip', e: '🤐', clue: 'Do this up on your coat' },
    { w: 'zoo', e: '🦒', clue: 'Place to visit wild animals' },
  ]

  const WORDS_4 = [
    { w: 'bath', e: '🛁', clue: 'Warm bubbly wash time' },
    { w: 'bear', e: '🐻', clue: 'Big cuddly forest animal' },
    { w: 'bell', e: '🔔', clue: 'Rings ding-dong at school' },
    { w: 'bird', e: '🐦', clue: 'Has wings and sings' },
    { w: 'book', e: '📖', clue: 'Open it to read a story' },
    { w: 'cake', e: '🍰', clue: 'Yummy birthday treat' },
    { w: 'desk', e: '🪑', clue: 'Table where you do your work' },
    { w: 'duck', e: '🦆', clue: 'Swims on the pond and quacks' },
    { w: 'feet', e: '🦶', clue: 'You wear shoes on these' },
    { w: 'fish', e: '🐟', clue: 'Swims underwater with fins' },
    { w: 'frog', e: '🐸', clue: 'Green jumper that says ribbit' },
    { w: 'leaf', e: '🍂', clue: 'Grows on a tree branch' },
    { w: 'lion', e: '🦁', clue: 'King of the savannah' },
    { w: 'milk', e: '🥛', clue: 'White drink good for bones' },
    { w: 'moon', e: '🌙', clue: 'Glows in the night sky' },
    { w: 'moth', e: '🦋', clue: 'Flutters near lights at night' },
    { w: 'pool', e: '🏊', clue: 'Splash and swim in here' },
    { w: 'rain', e: '🌧️', clue: 'Drops falling from clouds' },
    { w: 'rock', e: '🪨', clue: 'A hard grey stone' },
    { w: 'seed', e: '🌱', clue: 'Plant it to grow a flower' },
    { w: 'ship', e: '🚢', clue: 'Big boat sailing on the sea' },
    { w: 'shoe', e: '👟', clue: 'Put it on before you go out' },
    { w: 'shop', e: '🏪', clue: 'Go here to buy treats' },
    { w: 'snow', e: '❄️', clue: 'Cold white flakes in winter' },
    { w: 'star', e: '⭐', clue: 'Twinkles high in the night sky' },
    { w: 'tail', e: '🐾', clue: 'A puppy wags this when happy' },
    { w: 'tree', e: '🌳', clue: 'Tall plant with trunk and leaves' },
  ]

  const WORDS_LONGER = [
    { w: 'apple', e: '🍎', clue: 'Crunchy red or green fruit' },
    { w: 'balloon', e: '🎈', clue: 'Floats up at a party' },
    { w: 'banana', e: '🍌', clue: 'Yellow fruit you peel' },
    { w: 'berry', e: '🍓', clue: 'Small juicy sweet fruit' },
    { w: 'bread', e: '🍞', clue: 'Used to make sandwiches' },
    { w: 'brush', e: '🪥', clue: 'Keep teeth or hair neat' },
    { w: 'carrot', e: '🥕', clue: 'Crunchy orange vegetable' },
    { w: 'cheese', e: '🧀', clue: 'Yummy yellow slice on pizza' },
    { w: 'cherry', e: '🍒', clue: 'Tiny bright red fruit on a stem' },
    { w: 'chick', e: '🐤', clue: 'Fluffy baby bird that peeps' },
    { w: 'clock', e: '🕐', clue: 'Helps you tell the time' },
    { w: 'cloud', e: '☁️', clue: 'Fluffy white shape in the sky' },
    { w: 'cookie', e: '🍪', clue: 'Sweet crunchy biscuit treat' },
    { w: 'crayon', e: '🖍️', clue: 'Wax stick for colouring' },
    { w: 'flower', e: '🌸', clue: 'Pretty petals in the garden' },
    { w: 'grapes', e: '🍇', clue: 'Little green or purple bunch' },
    { w: 'horse', e: '🐴', clue: 'Gallops fast and says neigh' },
    { w: 'lunch', e: '🍱', clue: 'Midday meal in your box' },
    { w: 'ocean', e: '🌊', clue: 'Huge deep blue sea' },
    { w: 'paint', e: '🎨', clue: 'Bright colours for art time' },
    { w: 'pencil', e: '✏️', clue: 'Draw or write and rub out' },
    { w: 'pizza', e: '🍕', clue: 'Round cheesy slice treat' },
    { w: 'rabbit', e: '🐰', clue: 'Long ears and a fluffy tail' },
    { w: 'rainbow', e: '🌈', clue: 'Seven bright colours after rain' },
    { w: 'ruler', e: '📏', clue: 'Measures straight lines' },
    { w: 'school', e: '🏫', clue: 'Where you learn with friends' },
    { w: 'scissors', e: '✂️', clue: 'Snip paper carefully' },
    { w: 'snail', e: '🐌', clue: 'Carries a curly shell slowly' },
    { w: 'teeth', e: '🦷', clue: 'Brush them morning and night' },
    { w: 'three', e: '3️⃣', clue: 'Number after two' },
    { w: 'thumb', e: '👍', clue: 'The short strong finger' },
    { w: 'turtle', e: '🐢', clue: 'Reptile with a hard shell' },
  ]

  const PACKS = [
    { id: 'len3', label: '3-Letter Words', icon: '🐣', words: WORDS_3 },
    { id: 'len4', label: '4-Letter Words', icon: '🦊', words: WORDS_4 },
    { id: 'all', label: 'Mix All', icon: '🌈', words: [...WORDS_3, ...WORDS_4, ...WORDS_LONGER] },
  ]

  let packId = 'len3'
  let entry = WORDS_3[0]
  let bank = [] // [{ id, ch, used, hue }]
  let slots = [] // [tileId | null, ...]
  let solved = false
  let shaking = false
  let clueInfo = null // { letter, emoji, phrase, slotIdx }
  let message = ''
  let messageKind = ''
  let wordsSpelled = 0
  let streak = 0
  let bestStreak = 0
  let autoSay = true
  let muted = false
  let artError = false
  let voicePack = 'maisie'
  let recentWords = []
  let advanceTimer = null
  let shakeTimer = null

  $: word = entry?.w || ''
  $: allFilled = slots.length > 0 && slots.every((s) => s !== null)
  $: tileById = Object.fromEntries(bank.map((t) => [t.id, t]))

  function hueFor(ch, i) {
    const code = Math.max(0, ch.toLowerCase().charCodeAt(0) - 97)
    return ((code * 37 + i * 29) % 360)
  }

  function saveState() {
    saveJSON(SAVE_KEY, { packId, wordsSpelled, bestStreak, autoSay })
  }

  function clearTimers() {
    if (advanceTimer) {
      clearTimeout(advanceTimer)
      advanceTimer = null
    }
    if (shakeTimer) {
      clearTimeout(shakeTimer)
      shakeTimer = null
    }
  }

  function scrambleLetters(w) {
    const chars = w.split('')
    let arr = chars.map((ch, idx) => ({ id: idx, ch, used: false, hue: hueFor(ch, idx) }))
    if (chars.length > 1) {
      for (let tries = 0; tries < 8; tries++) {
        arr = shuffle([...arr])
        if (arr.map((t) => t.ch).join('') !== w) break
      }
    }
    return arr
  }

  function nextWord({ speak = true } = {}) {
    clearTimers()
    const pk = PACKS.find((p) => p.id === packId) || PACKS[0]
    let candidates = pk.words.filter((item) => !recentWords.includes(item.w))
    if (!candidates.length) {
      recentWords = []
      candidates = pk.words
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || pk.words[0]
    recentWords = [...recentWords.slice(-8), chosen.w]

    entry = chosen
    bank = scrambleLetters(chosen.w)
    slots = Array(chosen.w.length).fill(null)
    solved = false
    shaking = false
    clueInfo = null
    message = ''
    messageKind = ''

    if (speak && autoSay) {
      speakWord(chosen.w, { enabled: true })
    }
  }

  function choosePack(id) {
    if (packId === id) return
    packId = id
    recentWords = []
    saveState()
    playChime('pop')
    nextWord({ speak: true })
  }

  function hearWord() {
    if (!word) return
    speakWord(word, { enabled: true })
  }

  function previewVoice() {
    if (word) {
      speakWord(word, { enabled: true })
    } else {
      speakCue('new_word', { enabled: true })
    }
  }

  function changeVoice() {
    voicePack = setVoicePack(voicePack)
    previewVoice()
  }

  function toggleMute() {
    muted = setMuted(!muted)
  }

  function soundClue() {
    if (!word || solved) return
    // Find first empty or incorrect slot (starting from index 0)
    let targetIdx = slots.findIndex((tileId, i) => {
      if (tileId === null) return true
      return tileById[tileId]?.ch !== word[i]
    })
    if (targetIdx === -1) targetIdx = 0

    const letter = word[targetIdx].toUpperCase()
    const phonics = PHONICS_MAP[letter]
    clueInfo = {
      letter,
      emoji: phonics?.emoji || '🔤',
      phrase: phonics?.phrase || `Starts with ${letter}!`,
      slotIdx: targetIdx,
    }
    message =
      targetIdx === 0
        ? `Starts with "${letter.toLowerCase()}" — ${clueInfo.phrase}`
        : `Letter #${targetIdx + 1} is "${letter.toLowerCase()}" — ${clueInfo.phrase}`
    messageKind = 'clue'
    speakLetter(letter, { enabled: true, style: 'phonics' })
  }

  function tapBankTile(tileId) {
    if (solved) return
    const tile = bank.find((t) => t.id === tileId)
    if (!tile || tile.used) return
    const emptyIdx = slots.indexOf(null)
    if (emptyIdx === -1) return

    bank = bank.map((t) => (t.id === tileId ? { ...t, used: true } : t))
    const nextSlots = [...slots]
    nextSlots[emptyIdx] = tileId
    slots = nextSlots
    playChime('pop')
    message = ''
    messageKind = ''

    if (!nextSlots.includes(null)) {
      checkAnswer(nextSlots)
    }
  }

  function tapSlot(slotIdx) {
    if (solved) return
    const tileId = slots[slotIdx]
    if (tileId === null) return
    const nextSlots = [...slots]
    nextSlots[slotIdx] = null
    slots = nextSlots
    bank = bank.map((t) => (t.id === tileId ? { ...t, used: false } : t))
    playChime('pop')
  }

  function undoLetter() {
    if (solved) return
    for (let i = slots.length - 1; i >= 0; i--) {
      if (slots[i] !== null) {
        tapSlot(i)
        return
      }
    }
  }

  function clearSlots() {
    if (solved) return
    slots = Array(word.length).fill(null)
    bank = bank.map((t) => ({ ...t, used: false }))
    message = ''
    messageKind = ''
    playChime('pop')
  }

  function checkAnswer(filledSlots) {
    const attempt = filledSlots.map((id) => tileById[id]?.ch || '').join('')
    if (attempt === word) {
      solved = true
      wordsSpelled += 1
      streak += 1
      if (streak > bestStreak) bestStreak = streak
      saveState()

      awardStars(2, 'Hear & Spell')
      recordHomeworkCorrect('spell')
      playChime('win')
      burstConfetti({ count: streak % 5 === 0 ? 52 : 30, spread: streak % 5 === 0 ? 250 : 190 })

      if (streak > 0 && streak % 5 === 0) {
        playChime('star')
        message = `🌟 ${streak} in a row! You spelled "${word}"! (+2 ⭐)`
        speakPraise('Wow, amazing!', { enabled: autoSay, delayMs: 220 })
      } else {
        const p = randomPraise()
        message = `${p} You spelled "${word}"! (+2 ⭐)`
        speakPraise(p, { enabled: autoSay, delayMs: 220 })
      }
      messageKind = 'ok'

      advanceTimer = setTimeout(() => {
        nextWord({ speak: true })
      }, 1850)
    } else {
      streak = 0
      saveState()
      playChime('wrong')
      shaking = true
      message = 'Almost! Tap any orange letter to fix it, or listen again 👂'
      messageKind = 'no'
      if (shakeTimer) clearTimeout(shakeTimer)
      shakeTimer = setTimeout(() => {
        shaking = false
        shakeTimer = null
      }, 500)
    }
  }

  function onKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const tag = e.target?.tagName?.toLowerCase()
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return

    if (e.key === 'Backspace') {
      e.preventDefault()
      undoLetter()
      return
    }
    if (e.key === 'Enter') {
      if (solved) {
        e.preventDefault()
        nextWord({ speak: true })
      } else {
        e.preventDefault()
        hearWord()
      }
      return
    }
    if (e.key === ' ') {
      e.preventDefault()
      hearWord()
      return
    }
    if (/^[a-z]$/i.test(e.key) && !solved) {
      const ch = e.key.toLowerCase()
      const match = bank.find((t) => !t.used && t.ch === ch)
      if (match) {
        e.preventDefault()
        tapBankTile(match.id)
      } else {
        playChime('wrong')
      }
    }
  }

  onMount(() => {
    const s = loadJSON(SAVE_KEY, {})
    if (s && typeof s === 'object') {
      if (typeof s.packId === 'string' && PACKS.some((p) => p.id === s.packId)) packId = s.packId
      if (typeof s.wordsSpelled === 'number') wordsSpelled = s.wordsSpelled
      if (typeof s.bestStreak === 'number') bestStreak = s.bestStreak
      if (typeof s.autoSay === 'boolean') autoSay = s.autoSay
    }
    muted = isMuted()
    voicePack = getVoicePack()
    nextWord({ speak: true })
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  onDestroy(() => {
    clearTimers()
    stopSpeech()
  })
</script>

<section class="wrap">
  <header class="hero">
    {#if !artError}
      <img
        class="hero-art"
        src={SPELL_ART_URL}
        alt="Hear and Spell mascot"
        on:error={() => (artError = true)}
      />
    {:else}
      <div class="hero-emoji" aria-hidden="true">🎧🔤✨</div>
    {/if}
    <div class="hero-text">
      <h1>Hear &amp; Spell</h1>
      <p>Listen to the word, then tap or type the letters to build it!</p>
    </div>
  </header>

  <div class="packs" role="tablist" aria-label="Spelling word packs">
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
    <span class="pill">📝 {wordsSpelled} spelled</span>
    <span class="pill" class:hot={streak >= 3}>🔥 {streak} streak</span>
    <span class="pill">🏆 Best {bestStreak}</span>
    <button class="icon-btn" on:click={toggleMute} aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}>
      {muted ? '🔇' : '🔊'}
    </button>
    <label class="check">
      <input type="checkbox" bind:checked={autoSay} on:change={saveState} />
      <span>Auto-say</span>
    </label>
  </div>

  <div class="voice-bar" aria-label="Voice controls">
    <label class="voice-select">
      <span>🎙️ Voice</span>
      <select bind:value={voicePack} on:change={changeVoice} aria-label="Choose a voice">
        {#each VOICE_PACKS as v (v.id)}
          <option value={v.id}>{v.icon} {v.label}</option>
        {/each}
      </select>
    </label>
    <button class="mini-btn" on:click={previewVoice}>▶ Preview</button>
  </div>

  <div class="card">
    <div class="clue-box">
      <div class="clue-emoji" aria-label="picture clue">{entry.e}</div>
      <div class="clue-text">{entry.clue}</div>
    </div>

    <div class="hear-row">
      <button class="big-hear" on:click={hearWord}>
        🔊 Hear Word
      </button>
      <button class="clue-btn" on:click={soundClue} disabled={solved}>
        💡 Sound Clue
      </button>
    </div>

    {#if clueInfo}
      <div class="phonics-pill" aria-live="polite">
        <span>{clueInfo.emoji}</span>
        <span>{clueInfo.phrase}</span>
      </div>
    {/if}

    <div class="slots" class:shake={shaking} aria-label="letter slots">
      {#each slots as tileId, idx (idx)}
        {@const tile = tileId !== null ? tileById[tileId] : null}
        {@const isWrong = allFilled && !solved && tile && tile.ch !== word[idx]}
        {@const isRight = (solved || (allFilled && tile && tile.ch === word[idx])) && tile}
        <button
          class="slot"
          class:filled={tile !== null}
          class:right={isRight}
          class:wrong={isWrong}
          class:hinted={clueInfo && clueInfo.slotIdx === idx && !tile}
          disabled={!tile || solved}
          on:click={() => tapSlot(idx)}
          aria-label={tile ? `Remove letter ${tile.ch}` : `Empty letter slot ${idx + 1}`}
        >
          {#if tile}
            {tile.ch}
          {:else if clueInfo && clueInfo.slotIdx === idx}
            <span class="ghost">{word[idx]}</span>
          {:else}
            <span class="dot">·</span>
          {/if}
        </button>
      {/each}
    </div>

    <div class="bank" aria-label="letter tiles">
      {#each bank as tile (tile.id)}
        <button
          class="tile"
          class:used={tile.used}
          style="--h: {tile.hue}"
          disabled={tile.used || solved}
          on:click={() => tapBankTile(tile.id)}
          aria-label={`Letter ${tile.ch}`}
        >
          {tile.ch}
        </button>
      {/each}
    </div>

    {#if message}
      <div
        class="msg"
        class:ok={messageKind === 'ok'}
        class:no={messageKind === 'no'}
        class:clue={messageKind === 'clue'}
        aria-live="polite"
      >
        {message}
      </div>
    {/if}

    <div class="actions">
      <button class="btn" on:click={undoLetter} disabled={solved || slots.every((s) => s === null)}>
        ⌫ Undo
      </button>
      <button class="btn" on:click={clearSlots} disabled={solved || slots.every((s) => s === null)}>
        🧹 Clear
      </button>
      <button class="btn primary" on:click={() => nextWord({ speak: true })}>
        {solved ? 'Next Word ▶' : '🔄 Skip Word'}
      </button>
    </div>

    <div class="kbd-tip">Tip: Tap tiles or type letters on your keyboard · Space to hear again</div>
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
    border: 1px solid #c4b5fd;
    background: linear-gradient(120deg, #ede9fe, #dbeafe 55%, #fef3c7);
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
    border: 3px solid #a78bfa;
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
    padding: .45rem .8rem;
    border-radius: 999px;
    border: 2px solid #e5e7eb;
    background: #ffffff;
    color: #374151;
    font-weight: 800;
    font-size: .92rem;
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
    font-size: .92rem;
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
    padding: .3rem .65rem;
    border-radius: 999px;
    border: 1px solid #e5e7eb;
    background: #f9fafb;
    color: #111827;
    font-weight: 700;
    font-size: .86rem;
    user-select: none;
  }

  .voice-bar {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
    align-items: center;
    justify-content: center;
    width: min(92vw, 560px);
    padding: .45rem .75rem;
    border-radius: 14px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
  }
  .voice-select {
    display: inline-flex;
    align-items: center;
    gap: .45rem;
    font-weight: 800;
    font-size: .88rem;
    color: #334155;
  }
  .voice-select select {
    font-size: .88rem;
    font-weight: 700;
    padding: .3rem .5rem;
    border-radius: .6rem;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #111827;
  }
  .mini-btn {
    padding: .35rem .75rem;
    border-radius: 999px;
    border: 1px solid #93c5fd;
    background: #eff6ff;
    color: #1d4ed8;
    font-weight: 800;
    font-size: .85rem;
    cursor: pointer;
  }
  .mini-btn:active {
    transform: scale(.96);
  }

  .card {
    width: min(92vw, 560px);
    border: 1px solid #e5e7eb;
    border-radius: 20px;
    background: #ffffff;
    padding: 1.15rem 1rem;
    display: grid;
    gap: .95rem;
    justify-items: center;
    box-shadow: 0 10px 24px rgba(0, 0, 0, .06);
  }

  .clue-box {
    display: grid;
    gap: .25rem;
    justify-items: center;
    text-align: center;
  }
  .clue-emoji {
    font-size: 4.1rem;
    line-height: 1;
    filter: drop-shadow(0 5px 7px rgba(0, 0, 0, .14));
    animation: bob 2.4s ease-in-out infinite;
  }
  @keyframes bob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-6px); }
  }
  .clue-text {
    font-size: .96rem;
    font-weight: 700;
    color: #4b5563;
  }

  .hear-row {
    display: flex;
    flex-wrap: wrap;
    gap: .6rem;
    justify-content: center;
  }
  .big-hear {
    padding: .7rem 1.45rem;
    border-radius: 999px;
    border: 2px solid #3b82f6;
    background: linear-gradient(180deg, #60a5fa, #2563eb);
    color: #ffffff;
    font-size: 1.1rem;
    font-weight: 900;
    cursor: pointer;
    box-shadow: 0 6px 14px rgba(37, 99, 235, .28);
    transition: transform .12s ease;
  }
  .big-hear:hover {
    transform: translateY(-2px);
  }
  .big-hear:active {
    transform: scale(.96);
  }
  .clue-btn {
    padding: .7rem 1.15rem;
    border-radius: 999px;
    border: 2px solid #f59e0b;
    background: linear-gradient(180deg, #fef3c7, #fde68a);
    color: #92400e;
    font-size: 1rem;
    font-weight: 900;
    cursor: pointer;
    transition: transform .12s ease;
  }
  .clue-btn:hover:not(:disabled) {
    transform: translateY(-2px);
  }
  .clue-btn:disabled {
    opacity: .5;
    cursor: default;
  }

  .phonics-pill {
    display: inline-flex;
    align-items: center;
    gap: .4rem;
    padding: .35rem .85rem;
    border-radius: 999px;
    background: #fffbeb;
    border: 2px solid #fcd34d;
    color: #92400e;
    font-weight: 900;
    font-size: .95rem;
  }

  .slots {
    display: flex;
    flex-wrap: wrap;
    gap: .45rem;
    justify-content: center;
    padding: .35rem;
  }
  .slots.shake {
    animation: shake .45s ease;
  }
  @keyframes shake {
    0%, 100% { transform: translateX(0); }
    20% { transform: translateX(-8px); }
    40% { transform: translateX(8px); }
    60% { transform: translateX(-6px); }
    80% { transform: translateX(6px); }
  }
  .slot {
    width: 3.1rem;
    height: 3.45rem;
    border-radius: 14px;
    border: 3px dashed #cbd5e1;
    background: #f8fafc;
    color: #111827;
    font-size: 2rem;
    font-weight: 900;
    text-transform: lowercase;
    display: grid;
    place-items: center;
    cursor: pointer;
    transition: transform .12s ease, border-color .15s ease, background .15s ease;
  }
  .slot.filled {
    border-style: solid;
    border-color: #6366f1;
    background: #eef2ff;
    color: #312e81;
  }
  .slot.filled:hover:not(:disabled) {
    transform: translateY(-2px);
    background: #e0e7ff;
  }
  .slot.hinted {
    border-color: #f59e0b;
    background: #fffbeb;
  }
  .slot.right {
    border-style: solid;
    border-color: #22c55e;
    background: #dcfce7;
    color: #166534;
  }
  .slot.wrong {
    border-style: solid;
    border-color: #f97316;
    background: #ffedd5;
    color: #9a3412;
  }
  .slot:disabled {
    cursor: default;
  }
  .slot .ghost {
    color: #f59e0b;
    opacity: .55;
  }
  .slot .dot {
    color: #cbd5e1;
  }

  .bank {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
    justify-content: center;
    max-width: 460px;
  }
  .tile {
    width: 3.25rem;
    height: 3.35rem;
    border-radius: 14px;
    border: 3px solid hsl(var(--h), 60%, 48%);
    background: linear-gradient(180deg, hsl(var(--h), 92%, 90%), hsl(var(--h), 84%, 76%));
    color: hsl(var(--h), 70%, 22%);
    font-size: 1.9rem;
    font-weight: 900;
    text-transform: lowercase;
    cursor: pointer;
    display: grid;
    place-items: center;
    box-shadow: 0 4px 0 hsl(var(--h), 55%, 45%);
    transition: transform .1s ease, opacity .15s ease;
    user-select: none;
  }
  .tile:hover:not(:disabled) {
    transform: translateY(-3px) scale(1.04);
  }
  .tile:active:not(:disabled) {
    transform: translateY(2px) scale(.96);
  }
  .tile.used {
    opacity: .25;
    box-shadow: none;
    transform: scale(.92);
    cursor: default;
  }

  .msg {
    padding: .55rem .95rem;
    border-radius: 12px;
    background: #f3f4f6;
    border: 1px solid #d1d5db;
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
  .msg.clue {
    background: #fef3c7;
    border-color: #fcd34d;
    color: #92400e;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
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
  .btn:disabled {
    opacity: .45;
    cursor: default;
  }
  .btn:not(:disabled):active {
    transform: scale(.97);
  }

  .kbd-tip {
    font-size: .8rem;
    color: #6b7280;
    font-weight: 600;
    text-align: center;
  }

  @media (max-width: 480px) {
    .slot {
      width: 2.45rem;
      height: 2.85rem;
      font-size: 1.55rem;
    }
    .tile {
      width: 2.75rem;
      height: 2.85rem;
      font-size: 1.55rem;
    }
    .clue-emoji {
      font-size: 3.3rem;
    }
  }
</style>
