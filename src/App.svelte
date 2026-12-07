<script>
  import { onMount } from 'svelte'
  import SpinWheel from './lib/SpinWheel.svelte'
  import MathAddGame from './lib/MathAddGame.svelte'
  import MathSubGame from './lib/MathSubGame.svelte'
  import MathMulGame from './lib/MathMulGame.svelte'
  import MathDivGame from './lib/MathDivGame.svelte'
  import WordMissingLetterGame from './lib/WordMissingLetterGame.svelte'
  import AlphabetOrderGame from './lib/AlphabetOrderGame.svelte'
  import CopybookStrokeGame from './lib/CopybookStrokeGame.svelte'
  import CopybookPrintGame from './lib/CopybookPrintGame.svelte'
  import MemoryGame from './lib/MemoryGame.svelte'
  import RocketGame from './lib/RocketGame.svelte'
  import YouTubePlayer from './lib/YouTubePlayer.svelte'
  import WhackAMoleGame from './lib/WhackAMoleGame.svelte'
  import DiggingGame from './lib/DiggingGame.svelte'
  import TicTacToeGame from './lib/TicTacToeGame.svelte'
  import FindStarGame from './lib/FindStarGame.svelte'
  import EditDashGame from './lib/EditDashGame.svelte'
  import EditTrackGame from './lib/EditTrackGame.svelte'
  import EditClimbGame from './lib/EditClimbGame.svelte'
  import EditCraftGame from './lib/EditCraftGame.svelte'
  import SpellGame from './lib/SpellGame.svelte'
  import ClockGame from './lib/ClockGame.svelte'
  import StatsGame from './lib/StatsGame.svelte'
  import StickerBook from './lib/StickerBook.svelte'
  import { starBank, starToast } from './lib/starBank.js'
  const base = import.meta.env.BASE_URL

  const homeworkItems = [
    { view: 'math', kind: 'numbers', title: 'Adding', desc: 'Practice addition levels', art: 'art/art-math-hero.png', emoji: '➕', accent: '#3b82f6' },
    { view: 'minus', kind: 'numbers', title: 'Minus', desc: 'Practice subtraction levels', art: 'art/art-math-hero.png', emoji: '➖', accent: '#ef4444' },
    { view: 'multiply', kind: 'numbers', title: 'Multiply', desc: 'Practice multiplication', art: 'art/art-math-hero.png', emoji: '✖️', accent: '#10b981' },
    { view: 'divide', kind: 'numbers', title: 'Divide', desc: 'Practice division', art: 'art/art-math-hero.png', emoji: '➗', accent: '#f59e0b' },
    { view: 'clock', kind: 'numbers', title: 'Tell the Time', desc: 'Read and set the clock', art: 'art/art-clock.png', emoji: '⏰', accent: '#0ea5e9' },
    { view: 'word-missing', kind: 'letters', title: 'Missing Letter', desc: 'Pick the missing letter', art: 'art/art-letters-hero.png', emoji: '🧩', accent: '#ec4899' },
    { view: 'abc-order', kind: 'letters', title: 'ABC Order', desc: 'Tap letters in order', art: 'art/art-letters-hero.png', emoji: '🔡', accent: '#8b5cf6' },
    { view: 'copybook', kind: 'letters', title: 'Copybook Letters', desc: 'Trace strokes in order', art: 'art/art-letters-hero.png', emoji: '✍️', accent: '#f97316' },
    { view: 'copybook-print', kind: 'letters', title: 'Print Copybook', desc: 'Better stroke order', art: 'art/art-letters-hero.png', emoji: '🖍️', accent: '#14b8a6' },
    { view: 'spell', kind: 'letters', title: 'Hear & Spell', desc: 'Listen and spell words', art: 'art/art-spell.png', emoji: '🎤', accent: '#a855f7' },
  ]

  const year2Items = [
    { view: 'stats', kind: 'numbers', title: 'Statistics', desc: 'Tally charts, pictograms & bar graphs', art: 'art/art-math-hero.png', emoji: '📊', accent: '#0ea5e9' },
  ]

  const videoItems = [
    { view: 'youtube', videoId: 'wa6Itbqw29g', title: 'Numberblocks: Shapes', desc: 'Learn shapes with Numberblocks', art: 'art/art-videos.png', emoji: '🔷', accent: '#ef4444' },
    { view: 'youtube2', videoId: 'aP-qKaig84M', title: 'Bluey: 2 Hours', desc: 'A big Bluey marathon', art: 'art/art-videos.png', emoji: '🐶', accent: '#3b82f6' },
    { view: 'youtube3', videoId: 'P9ptHAClC4Q', title: 'Animal Classification', desc: 'Sort the animals', art: 'art/art-videos.png', emoji: '🦁', accent: '#f59e0b' },
    { view: 'youtube4', videoId: 'HsLvHFW7k-Y', title: 'Cloudbabies', desc: 'Float away with the Cloudbabies', art: 'art/art-videos.png', emoji: '☁️', accent: '#8b5cf6' },
    { view: 'fishguys', videoId: 'iH9jDCB2M3M', title: 'The Fish Guys', desc: 'Splash along with the channel', art: 'art/art-videos.png', emoji: '🐠', accent: '#06b6d4' },
  ]

  const gameItems = [
    { view: 'editbird', href: './editbird/', title: 'EditBird 2', desc: 'Play and build bird levels', art: 'art/art-editbird.png', emoji: '🐦', accent: '#38bdf8' },
    { view: 'editdash', title: 'EditDash', desc: 'Draw heroes & dash stages!', art: 'art/art-editdash.png', emoji: '⚡', accent: '#f97316' },
    { view: 'edittrack', title: 'EditTrack', desc: 'Draw cars & race tracks!', art: 'art/art-edittrack.png', emoji: '🏎️', accent: '#ef4444' },
    { view: 'editclimb', title: 'EditClimb', desc: 'Draw heroes & climb towers!', art: 'art/art-editclimb.png', emoji: '🪜', accent: '#22c55e' },
    { view: 'editcraft', title: 'EditCraft 3D', desc: 'Build 3D blocks, vehicles & AI!', art: 'art/art-editcraft.png', emoji: '🧱', accent: '#06b6d4' },
    { view: 'find', title: 'Find the Star', desc: 'Tap the star in the grid', art: 'art/art-arcade.png', emoji: '⭐', accent: '#eab308' },
    { view: 'wheel', title: 'Spin the Wheel', desc: 'Set numbers and spin', art: 'art/art-arcade.png', emoji: '🎡', accent: '#ec4899' },
    { view: 'memory', title: 'Memory Cards', desc: 'Match the animals', art: 'art/art-memory.png', emoji: '🃏', accent: '#10b981' },
    { view: 'rocket', title: 'Rocket Jump', desc: 'Fly up and avoid rocks', art: 'art/art-rocket.png', emoji: '🚀', accent: '#6366f1' },
    { view: 'dig', title: 'Digging Game', desc: 'Find diamonds, avoid lava', art: 'art/art-digging.png', emoji: '⛏️', accent: '#d97706' },
    { view: 'whack', title: 'Whack-a-Pest', desc: 'Smash the pests', art: 'art/art-whack.png', emoji: '🔨', accent: '#f43f5e' },
    { view: 'tictactoe', title: 'Tic Tac Toe', desc: 'Get 3 in a row', art: 'art/art-arcade.png', emoji: '❌', accent: '#0ea5e9' },
  ]

  const sectionViews = {
    year2: year2Items.map((i) => i.view),
    homework: homeworkItems.map((i) => i.view),
    videos: videoItems.map((i) => i.view),
    games: gameItems.map((i) => i.view),
  }

  const validViews = new Set([
    'menu',
    'year2',
    'homework',
    'videos',
    'games',
    'stickers',
    ...year2Items.filter((i) => !i.href).map((i) => i.view),
    ...homeworkItems.filter((i) => !i.href).map((i) => i.view),
    ...videoItems.filter((i) => !i.href).map((i) => i.view),
    ...gameItems.filter((i) => !i.href).map((i) => i.view),
  ])

  function normalizeView(raw) {
    if (!raw || typeof raw !== 'string') return null
    const cleaned = raw
      .trim()
      .replace(/^#+/, '')
      .split('?')[0]
      .replace(/^\/+|\/+$/g, '')
      .toLowerCase()
    return validViews.has(cleaned) ? cleaned : null
  }

  function isTruthyFlag(val) {
    if (val == null) return false
    const v = String(val).trim().toLowerCase()
    return v === '1' || v === 'true'
  }

  function parseUrlState() {
    if (typeof window === 'undefined') {
      return { urlView: null, isFull: false }
    }
    const searchParams = new URLSearchParams(window.location.search)
    const rawHash = window.location.hash.replace(/^#+/, '')
    const qIdx = rawHash.indexOf('?')
    const hashPath = qIdx >= 0 ? rawHash.slice(0, qIdx) : rawHash
    const hashQuery = qIdx >= 0 ? rawHash.slice(qIdx + 1) : ''
    const hashParams = new URLSearchParams(hashQuery)

    const hashView = normalizeView(hashPath) || normalizeView(hashParams.get('view'))
    const queryView = normalizeView(searchParams.get('view'))
    const urlView = hashView || queryView

    const isFull =
      isTruthyFlag(searchParams.get('full')) ||
      isTruthyFlag(searchParams.get('standalone')) ||
      isTruthyFlag(hashParams.get('full')) ||
      isTruthyFlag(hashParams.get('standalone'))

    return { urlView, isFull }
  }

  function readStoredView() {
    if (typeof window === 'undefined') return null
    try {
      return normalizeView(localStorage.getItem('view'))
    } catch {
      return null
    }
  }

  function syncUrl(nextView, isFull, replace = false) {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    params.delete('view')
    params.delete('standalone')
    if (isFull) {
      params.set('full', '1')
    } else {
      params.delete('full')
    }
    const qs = params.toString()
    const search = qs ? `?${qs}` : ''
    const hash = nextView && nextView !== 'menu' ? `#${nextView}` : ''
    const target = `${window.location.pathname}${search}${hash}`
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (target === current) return
    if (replace) {
      window.history.replaceState({ view: nextView, fullScreen: isFull }, '', target)
    } else {
      window.history.pushState({ view: nextView, fullScreen: isFull }, '', target)
    }
  }

  const initialUrlState = parseUrlState()
  let view = initialUrlState.urlView || readStoredView() || 'menu'
  let fullScreen = initialUrlState.isFull
  let returnView = 'menu'
  let sidebarOpen = false

  let hwFilter = 'all'
  let hwSort = 'numbers-first'

  $: homeworkCards = sortHomework(
    homeworkItems.filter((i) => hwFilter === 'all' || i.kind === hwFilter),
    hwSort
  )
  $: activeSection = sectionOf(view)
  $: isFullScreen = fullScreen && view !== 'menu'

  function sortHomework(list, sort) {
    const arr = [...list]
    if (sort === 'az') {
      arr.sort((a, b) => a.title.localeCompare(b.title))
    } else if (sort === 'letters-first') {
      arr.sort((a, b) => (a.kind === 'letters' ? 0 : 1) - (b.kind === 'letters' ? 0 : 1))
    } else {
      arr.sort((a, b) => (a.kind === 'numbers' ? 0 : 1) - (b.kind === 'numbers' ? 0 : 1))
    }
    return arr
  }

  function sectionOf(v) {
    for (const [section, views] of Object.entries(sectionViews)) {
      if (views.includes(v)) return section
    }
    if (v === 'year2' || v === 'homework' || v === 'videos' || v === 'games') return v
    return 'menu'
  }

  function setView(v) {
    const next = normalizeView(v) || 'menu'
    if (view === 'menu' || view === 'year2' || view === 'homework' || view === 'videos' || view === 'games') {
      returnView = view
    }
    view = next
    try { localStorage.setItem('view', next) } catch {}
    syncUrl(next, fullScreen, false)
  }

  function go(v) {
    setView(v)
    sidebarOpen = false
  }

  function handleLocationChange() {
    const { urlView, isFull } = parseUrlState()
    const nextView = urlView || 'menu'
    if (nextView === 'menu' || nextView === 'year2' || nextView === 'homework' || nextView === 'videos' || nextView === 'games') {
      returnView = nextView
    }
    view = nextView
    fullScreen = isFull
    sidebarOpen = false
    try { localStorage.setItem('view', nextView) } catch {}
    syncUrl(nextView, isFull, true)
  }

  onMount(() => {
    const { urlView, isFull } = parseUrlState()
    const initialView = urlView || readStoredView() || 'menu'
    view = initialView
    fullScreen = isFull
    try { localStorage.setItem('view', initialView) } catch {}
    syncUrl(initialView, isFull, true)

    window.addEventListener('popstate', handleLocationChange)
    window.addEventListener('hashchange', handleLocationChange)
    return () => {
      window.removeEventListener('popstate', handleLocationChange)
      window.removeEventListener('hashchange', handleLocationChange)
    }
  })
</script>

{#snippet card(item)}
  {#if item.href}
    <a class="card" href={item.href} style="--accent: {item.accent}">
      <span class="card-art"><img src={base + item.art} alt="" loading="lazy" /></span>
      <span class="card-emoji" aria-hidden="true">{item.emoji}</span>
      <span class="card-title">{item.title}</span>
      <span class="card-desc">{item.desc}</span>
    </a>
  {:else}
    <button class="card" on:click={() => go(item.view)} style="--accent: {item.accent}">
      {#if item.kind}
        <span class="card-tag" class:tag-letters={item.kind === 'letters'}>{item.kind === 'numbers' ? '123' : 'ABC'}</span>
      {/if}
      <span class="card-art"><img src={base + item.art} alt="" loading="lazy" /></span>
      <span class="card-emoji" aria-hidden="true">{item.emoji}</span>
      <span class="card-title">{item.title}</span>
      <span class="card-desc">{item.desc}</span>
    </button>
  {/if}
{/snippet}

{#snippet banner(title, desc, imgs, target)}
  <div class="banner">
    <div class="banner-imgs">
      {#each imgs as src}
        <img src={base + src} alt="" loading="lazy" />
      {/each}
    </div>
    <div class="banner-text">
      <h2>{title}</h2>
      <p>{desc}</p>
    </div>
    {#if target}
      <button class="banner-go" on:click={() => go(target)}>See all →</button>
    {/if}
  </div>
{/snippet}

<div class="shell" class:fullscreen={isFullScreen}>
  {#if !isFullScreen}
    <button class="fab" on:click={() => (sidebarOpen = true)} aria-label="Open menu">☰</button>
    {#if sidebarOpen}
      <button class="backdrop" on:click={() => (sidebarOpen = false)} aria-label="Close menu"></button>
    {/if}

    <aside class="sidebar" class:open={sidebarOpen} aria-label="Menu">
    <div class="brand">
      <span class="brand-badge" aria-hidden="true">🦉</span>
      <div class="brand-words">
        <span class="brand-title">Kids Homework</span>
        <span class="brand-sub">Learn &amp; play every day!</span>
      </div>
      <button class="drawer-close" on:click={() => (sidebarOpen = false)} aria-label="Close menu">✕</button>
    </div>

    <nav class="side-nav">
      <div class="side-group">
        <div class="side-heading">Browse</div>
        <button class="star-bank-btn" class:active={view === 'stickers'} on:click={() => go('stickers')}>
          <span class="star-bank-icon" aria-hidden="true">🌟</span>
          <span class="star-bank-copy">
            <span class="star-bank-label">Sticker Book</span>
            <span class="star-bank-sub">Star Bank &amp; Rewards</span>
          </span>
          <span class="star-bank-count">⭐ {$starBank.balance}</span>
        </button>
        <button class="side-link" class:active={view === 'menu'} on:click={() => go('menu')}>
          <span class="side-emoji" aria-hidden="true">🏠</span> All
        </button>
        <button class="side-link" class:active={activeSection === 'year2'} on:click={() => go('year2')}>
          <span class="side-emoji" aria-hidden="true">🧮</span> Year 2
        </button>
        <button class="side-link" class:active={activeSection === 'homework'} on:click={() => go('homework')}>
          <span class="side-emoji" aria-hidden="true">📚</span> Homework
        </button>
        <button class="side-link" class:active={activeSection === 'videos'} on:click={() => go('videos')}>
          <span class="side-emoji" aria-hidden="true">📺</span> Videos
        </button>
        <button class="side-link" class:active={activeSection === 'games'} on:click={() => go('games')}>
          <span class="side-emoji" aria-hidden="true">🎮</span> Games
        </button>
        <button class="side-link" class:active={view === 'stickers'} on:click={() => go('stickers')}>
          <span class="side-emoji" aria-hidden="true">⭐</span> Stickers
        </button>
      </div>

      <div class="side-group">
        <div class="side-heading">📚 Homework</div>
        {#each homeworkItems as item}
          <button class="side-link" class:active={view === item.view} on:click={() => go(item.view)}>
            <span class="side-emoji" aria-hidden="true">{item.emoji}</span> {item.title}
          </button>
        {/each}
      </div>

      <div class="side-group">
        <div class="side-heading">🧮 Year 2</div>
        {#each year2Items as item}
          <button class="side-link" class:active={view === item.view} on:click={() => go(item.view)}>
            <span class="side-emoji" aria-hidden="true">{item.emoji}</span> {item.title}
          </button>
        {/each}
      </div>

      <div class="side-group">
        <div class="side-heading">📺 Videos</div>
        {#each videoItems as item}
          <button class="side-link" class:active={view === item.view} on:click={() => go(item.view)}>
            <span class="side-emoji" aria-hidden="true">{item.emoji}</span> {item.title}
          </button>
        {/each}
      </div>

      <div class="side-group">
        <div class="side-heading">🎮 Games</div>
        {#each gameItems as item}
          {#if item.href}
            <a class="side-link" href={item.href}>
              <span class="side-emoji" aria-hidden="true">{item.emoji}</span> {item.title}
            </a>
          {:else}
            <button class="side-link" class:active={view === item.view} on:click={() => go(item.view)}>
              <span class="side-emoji" aria-hidden="true">{item.emoji}</span> {item.title}
            </button>
          {/if}
        {/each}
      </div>
      </nav>
    </aside>
  {/if}

  <main class="content">
    <div class="content-inner">
      {#if view === 'menu'}
        <section class="page">
          <div class="hero">
            <button class="hero-star-badge" on:click={() => go('stickers')} aria-label="Open Sticker Book">
              <span>⭐ {$starBank.balance}</span>
              <span class="hero-star-cta">Sticker Book →</span>
            </button>
            <div class="hero-arts" aria-hidden="true">
              <img src={`${base}art/art-math-hero.png`} alt="" />
              <img src={`${base}art/art-letters-hero.png`} alt="" />
              <img src={`${base}art/art-rocket.png`} alt="" />
              <img src={`${base}art/art-videos.png`} alt="" />
            </div>
            <h1>Hi friends! 👋</h1>
            <p>Pick homework, a video, or a game — and have fun learning!</p>
          </div>

          <button class="sticker-banner" on:click={() => go('stickers')}>
            <span class="sticker-banner-art">
              <img src={`${base}art/art-stickers.png`} alt="" loading="lazy" />
            </span>
            <span class="sticker-banner-text">
              <span class="sticker-banner-title">Sticker Book &amp; Star Bank</span>
              <span class="sticker-banner-desc">Earn stars from homework &amp; games, then collect stickers and unlock rewards!</span>
            </span>
            <span class="sticker-banner-pill">⭐ {$starBank.balance} · Open →</span>
          </button>

          {@render banner('Year 2', 'School work for Year 2 — Unit 5 Statistics', ['art/art-math-hero.png'], 'year2')}
          <div class="cards">
            {#each year2Items as item}
              {@render card(item)}
            {/each}
          </div>

          {@render banner('Homework', 'Numbers and letters practice', ['art/art-math-hero.png', 'art/art-letters-hero.png'], 'homework')}
          <div class="cards">
            {#each homeworkItems as item}
              {@render card(item)}
            {/each}
          </div>

          {@render banner('Videos', 'Watch and sing along', ['art/art-videos.png'], 'videos')}
          <div class="cards">
            {#each videoItems as item}
              {@render card(item)}
            {/each}
          </div>

          {@render banner('Games', 'Play time!', ['art/art-arcade.png', 'art/art-rocket.png'], 'games')}
          <div class="cards">
            {#each gameItems as item}
              {@render card(item)}
            {/each}
          </div>
        </section>
      {:else if view === 'year2'}
        <section class="page">
          {@render banner('Year 2', 'School work for Year 2 — Unit 5 Statistics', ['art/art-math-hero.png'], null)}
          <div class="cards">
            {#each year2Items as item}
              {@render card(item)}
            {/each}
          </div>
        </section>
      {:else if view === 'homework'}
        <section class="page">
          {@render banner('Homework', 'Practice numbers and letters', ['art/art-math-hero.png', 'art/art-letters-hero.png'], null)}
          <div class="controls">
            <div class="control-group" role="group" aria-label="Filter homework">
              <button class="pill" class:active={hwFilter === 'all'} on:click={() => (hwFilter = 'all')}>✨ All</button>
              <button class="pill" class:active={hwFilter === 'numbers'} on:click={() => (hwFilter = 'numbers')}>🔢 Numbers</button>
              <button class="pill" class:active={hwFilter === 'letters'} on:click={() => (hwFilter = 'letters')}>🔤 Letters</button>
            </div>
            <label class="sort-label">
              Sort
              <select class="sort-select" bind:value={hwSort}>
                <option value="numbers-first">Numbers first</option>
                <option value="letters-first">Letters first</option>
                <option value="az">A–Z</option>
              </select>
            </label>
          </div>
          <div class="cards">
            {#each homeworkCards as item}
              {@render card(item)}
            {/each}
          </div>
        </section>
      {:else if view === 'videos'}
        <section class="page">
          {@render banner('Videos', 'Watch and sing along', ['art/art-videos.png'], null)}
          <div class="cards">
            {#each videoItems as item}
              {@render card(item)}
            {/each}
          </div>
        </section>
      {:else if view === 'games'}
        <section class="page">
          <div class="section-header-row">
            {@render banner('Games', 'Play time!', ['art/art-arcade.png', 'art/art-rocket.png'], null)}
            <button class="section-star-pill" on:click={() => go('stickers')} aria-label="Open Sticker Book">
              <span aria-hidden="true">⭐</span>
              <span>{$starBank.balance}</span>
              <span class="section-star-label">Sticker Book</span>
            </button>
          </div>
          <div class="cards">
            {#each gameItems as item}
              {@render card(item)}
            {/each}
          </div>
        </section>
      {:else}
        {#if !isFullScreen}
          <nav class="topbar">
            <button class="back-btn" on:click={() => go(returnView)} aria-label="Back">← Back</button>
            {#if view !== 'stickers'}
              <button class="topbar-star-btn" on:click={() => go('stickers')} aria-label="Open Sticker Book">
                ⭐ {$starBank.balance}
              </button>
            {/if}
          </nav>
        {/if}
        {#if view === 'find'}
          <FindStarGame />
        {:else if view === 'editdash'}
          <EditDashGame />
        {:else if view === 'edittrack'}
          <EditTrackGame />
        {:else if view === 'editclimb'}
          <EditClimbGame />
        {:else if view === 'editcraft'}
          <EditCraftGame standalone={fullScreen} />
        {:else if view === 'clock'}
          <ClockGame />
        {:else if view === 'stats'}
          <StatsGame />
        {:else if view === 'spell'}
          <SpellGame />
        {:else if view === 'stickers'}
          <StickerBook />
        {:else if view === 'wheel'}
          <header class="page-head">
            <h1>Spin the Wheel</h1>
            <p>Enter how many numbers and spin</p>
          </header>
          <SpinWheel />
        {:else if view === 'math'}
          <MathAddGame />
        {:else if view === 'minus'}
          <MathSubGame />
        {:else if view === 'multiply'}
          <MathMulGame />
        {:else if view === 'divide'}
          <MathDivGame />
        {:else if view === 'word-missing'}
          <WordMissingLetterGame />
        {:else if view === 'abc-order'}
          <AlphabetOrderGame />
        {:else if view === 'copybook'}
          <CopybookStrokeGame />
        {:else if view === 'copybook-print'}
          <CopybookPrintGame />
        {:else if view === 'memory'}
          <MemoryGame />
        {:else if view === 'rocket'}
          <RocketGame />
        {:else if view === 'whack'}
          <WhackAMoleGame />
        {:else if view === 'youtube'}
          <YouTubePlayer videoId="wa6Itbqw29g" title="Numberblocks: Shapes" onpick={(v) => go(v.view)} />
        {:else if view === 'youtube2'}
          <YouTubePlayer videoId="aP-qKaig84M" title="Bluey: 2 Hours" onpick={(v) => go(v.view)} />
        {:else if view === 'youtube3'}
          <YouTubePlayer videoId="P9ptHAClC4Q" title="Animal Classification" onpick={(v) => go(v.view)} />
        {:else if view === 'youtube4'}
          <YouTubePlayer videoId="HsLvHFW7k-Y" title="Cloudbabies" onpick={(v) => go(v.view)} />
        {:else if view === 'fishguys'}
          <YouTubePlayer videoId="iH9jDCB2M3M" title="The Fish Guys" onpick={(v) => go(v.view)} />
        {:else if view === 'dig'}
          <DiggingGame />
        {:else if view === 'tictactoe'}
          <TicTacToeGame />
        {/if}
      {/if}
    </div>
  </main>

  {#if $starToast}
    <div class="star-toast" role="status" aria-live="polite">
      <span class="star-toast-burst" aria-hidden="true">✨</span>
      <span class="star-toast-amount">+{$starToast.amount} ⭐</span>
      <span class="star-toast-reason">{$starToast.reason}</span>
    </div>
  {/if}
</div>

<style>
  .shell {
    min-height: 100vh;
    width: 100%;
    background:
      radial-gradient(circle at 85% 10%, rgba(251, 207, 232, 0.5), transparent 45%),
      radial-gradient(circle at 10% 90%, rgba(186, 230, 253, 0.55), transparent 45%),
      linear-gradient(180deg, #f0f9ff 0%, #fdf4ff 100%);
  }

  /* ---------- Sidebar ---------- */
  .sidebar {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    width: 272px;
    z-index: 60;
    display: flex;
    flex-direction: column;
    background: linear-gradient(180deg, #7c3aed 0%, #6366f1 45%, #0ea5e9 100%);
    color: #ffffff;
    transform: translateX(-105%);
    transition: transform 0.28s ease;
    box-shadow: 0 0 40px rgba(49, 46, 129, 0.35);
  }
  .sidebar.open {
    transform: translateX(0);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 1rem 1rem 0.85rem;
    border-bottom: 2px dashed rgba(255, 255, 255, 0.35);
  }
  .brand-badge {
    font-size: 2rem;
    background: rgba(255, 255, 255, 0.22);
    border-radius: 1rem;
    width: 3rem;
    height: 3rem;
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }
  .brand-words {
    display: grid;
    text-align: left;
  }
  .brand-title {
    font-weight: 800;
    font-size: 1.15rem;
    line-height: 1.15;
    text-shadow: 0 2px 4px rgba(30, 27, 75, 0.35);
  }
  .brand-sub {
    font-size: 0.78rem;
    color: rgba(255, 255, 255, 0.85);
  }
  .drawer-close {
    margin-left: auto;
    border: none;
    background: rgba(255, 255, 255, 0.22);
    color: #fff;
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 50%;
    font-size: 1rem;
    cursor: pointer;
  }
  .side-nav {
    overflow-y: auto;
    padding: 0.75rem 0.75rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    scrollbar-width: thin;
  }
  .side-group {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .side-heading {
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.75);
    padding: 0.25rem 0.5rem;
    text-align: left;
  }
  .side-link {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    padding: 0.5rem 0.6rem;
    border: none;
    border-radius: 0.9rem;
    background: transparent;
    color: #ffffff;
    font-size: 0.95rem;
    font-weight: 600;
    font-family: inherit;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    transition: background 0.15s ease, transform 0.1s ease;
  }
  .side-link:hover {
    background: rgba(255, 255, 255, 0.18);
  }
  .side-link:active {
    transform: scale(0.98);
  }
  .side-link.active {
    background: #ffffff;
    color: #4f46e5;
    box-shadow: 0 4px 10px rgba(30, 27, 75, 0.3);
  }
  .side-emoji {
    font-size: 1.15rem;
    width: 1.6rem;
    text-align: center;
    flex-shrink: 0;
  }

  /* ---------- Mobile drawer chrome ---------- */
  .fab {
    position: fixed;
    top: 0.9rem;
    left: 0.9rem;
    z-index: 70;
    width: 3.1rem;
    height: 3.1rem;
    border-radius: 1rem;
    border: 3px solid #ffffff;
    background: linear-gradient(135deg, #8b5cf6, #ec4899);
    color: #ffffff;
    font-size: 1.4rem;
    line-height: 1;
    cursor: pointer;
    box-shadow: 0 6px 16px rgba(139, 92, 246, 0.45);
    transition: transform 0.12s ease;
  }
  .fab:active {
    transform: scale(0.92);
  }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 55;
    border: none;
    background: rgba(15, 23, 42, 0.45);
    cursor: pointer;
  }

  /* ---------- Content ---------- */
  .content {
    padding: 4.6rem 1rem 2.5rem;
    text-align: center;
  }
  .content-inner {
    max-width: 1080px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }
  .page {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }
  @media (min-width: 960px) {
    .sidebar {
      transform: none;
      box-shadow: none;
    }
    .fab,
    .backdrop,
    .drawer-close {
      display: none;
    }
    .content {
      margin-left: 272px;
      padding: 2rem 2rem 3rem;
    }
  }

  .shell.fullscreen {
    min-height: 100vh;
    min-height: 100dvh;
  }
  .shell.fullscreen .content {
    margin-left: 0;
    padding: 0;
    width: 100%;
    min-height: 100vh;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .shell.fullscreen .content-inner {
    max-width: none;
    width: 100%;
    flex: 1;
    min-height: 100vh;
    min-height: 100dvh;
    margin: 0;
    gap: 0;
  }

  /* ---------- Hero ---------- */
  .hero {
    position: relative;
    overflow: hidden;
    border-radius: 1.75rem;
    padding: 2.25rem 1.5rem 1.75rem;
    background: linear-gradient(120deg, #fde68a 0%, #fecdd3 45%, #bfdbfe 100%);
    border: 3px solid #ffffff;
    box-shadow: 0 12px 30px rgba(190, 24, 93, 0.12);
  }
  .hero h1 {
    margin: 0.75rem 0 0.35rem;
    font-size: clamp(1.9rem, 4.5vw, 3rem);
    letter-spacing: -0.02em;
    color: #1e293b;
  }
  .hero p {
    color: #475569;
    font-weight: 600;
  }
  .hero-arts {
    display: flex;
    justify-content: center;
    gap: 0.9rem;
  }
  .hero-arts img {
    width: clamp(56px, 10vw, 92px);
    height: clamp(56px, 10vw, 92px);
    border-radius: 1.4rem;
    border: 3px solid #ffffff;
    box-shadow: 0 8px 18px rgba(30, 41, 59, 0.18);
    transform: rotate(-4deg);
  }
  .hero-arts img:nth-child(2n) {
    transform: rotate(4deg) translateY(6px);
  }

  /* ---------- Section banners ---------- */
  .banner {
    display: flex;
    align-items: center;
    gap: 1rem;
    text-align: left;
    padding: 0.8rem 1rem;
    border-radius: 1.4rem;
    background: rgba(255, 255, 255, 0.85);
    border: 3px solid #e0e7ff;
    box-shadow: 0 6px 18px rgba(79, 70, 229, 0.1);
  }
  .banner-imgs {
    display: flex;
    flex-shrink: 0;
  }
  .banner-imgs img {
    width: clamp(52px, 7vw, 72px);
    height: clamp(52px, 7vw, 72px);
    border-radius: 1.1rem;
    border: 3px solid #ffffff;
    box-shadow: 0 4px 10px rgba(30, 41, 59, 0.18);
    margin-right: -0.7rem;
  }
  .banner-text {
    flex: 1;
    min-width: 0;
  }
  .banner-text h2 {
    margin: 0;
    font-size: clamp(1.25rem, 2.4vw, 1.6rem);
    font-weight: 800;
    color: #312e81;
  }
  .banner-text p {
    color: #64748b;
    font-size: 0.95rem;
  }
  .banner-go {
    flex-shrink: 0;
    border: none;
    border-radius: 999px;
    padding: 0.5rem 1rem;
    font-weight: 700;
    font-size: 0.9rem;
    font-family: inherit;
    color: #ffffff;
    background: linear-gradient(135deg, #8b5cf6, #ec4899);
    cursor: pointer;
    box-shadow: 0 4px 10px rgba(139, 92, 246, 0.35);
    transition: transform 0.12s ease;
  }
  .banner-go:hover {
    transform: translateY(-2px);
  }

  /* ---------- Homework controls ---------- */
  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 0.9rem;
  }
  .control-group {
    display: flex;
    gap: 0.45rem;
    background: rgba(255, 255, 255, 0.85);
    border: 2px solid #e0e7ff;
    border-radius: 999px;
    padding: 0.3rem;
  }
  .pill {
    border: none;
    border-radius: 999px;
    padding: 0.5rem 1.05rem;
    font-family: inherit;
    font-weight: 700;
    font-size: 0.95rem;
    color: #4f46e5;
    background: transparent;
    cursor: pointer;
    transition: background 0.15s ease, transform 0.1s ease;
  }
  .pill:hover {
    background: #eef2ff;
  }
  .pill.active {
    background: linear-gradient(135deg, #6366f1, #8b5cf6);
    color: #ffffff;
    box-shadow: 0 4px 10px rgba(99, 102, 241, 0.4);
  }
  .sort-label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 700;
    color: #4f46e5;
    background: rgba(255, 255, 255, 0.85);
    border: 2px solid #e0e7ff;
    border-radius: 999px;
    padding: 0.35rem 0.5rem 0.35rem 1rem;
  }
  .sort-select {
    border: none;
    border-radius: 999px;
    padding: 0.45rem 0.8rem;
    font-family: inherit;
    font-weight: 700;
    font-size: 0.95rem;
    color: #ffffff;
    background: linear-gradient(135deg, #0ea5e9, #14b8a6);
    cursor: pointer;
  }

  /* ---------- Cards ---------- */
  .cards {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.9rem;
  }
  @media (min-width: 560px) {
    .cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (min-width: 840px) {
    .cards {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  @media (min-width: 1100px) {
    .cards {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
  .card {
    position: relative;
    display: grid;
    gap: 0.45rem;
    justify-items: center;
    padding: 0.9rem 0.85rem 1rem;
    border-radius: 1.4rem;
    border: 3px solid color-mix(in srgb, var(--accent, #6366f1) 40%, #ffffff);
    background: #ffffff;
    font-family: inherit;
    text-decoration: none;
    color: inherit;
    cursor: pointer;
    transition: transform 0.14s ease, box-shadow 0.2s ease;
    box-shadow: 0 4px 14px rgba(30, 41, 59, 0.08);
  }
  .card:hover {
    transform: translateY(-4px) rotate(-0.5deg);
    box-shadow: 0 14px 28px color-mix(in srgb, var(--accent, #6366f1) 30%, transparent);
  }
  .card:active {
    transform: scale(0.97);
  }
  .card-art {
    width: 100%;
    display: grid;
    place-items: center;
    border-radius: 1rem;
    padding: 0.55rem;
    background:
      radial-gradient(circle at 30% 20%, color-mix(in srgb, var(--accent, #6366f1) 28%, #ffffff), color-mix(in srgb, var(--accent, #6366f1) 10%, #ffffff));
  }
  .card-art img {
    width: clamp(72px, 9vw, 104px);
    height: clamp(72px, 9vw, 104px);
    object-fit: contain;
    border-radius: 0.9rem;
    filter: drop-shadow(0 5px 8px rgba(30, 41, 59, 0.2));
    user-select: none;
    pointer-events: none;
  }
  .card-emoji {
    position: absolute;
    top: 0.55rem;
    right: 0.55rem;
    width: 2rem;
    height: 2rem;
    display: grid;
    place-items: center;
    font-size: 1.1rem;
    background: #ffffff;
    border: 2px solid color-mix(in srgb, var(--accent, #6366f1) 55%, #ffffff);
    border-radius: 50%;
    box-shadow: 0 3px 8px rgba(30, 41, 59, 0.18);
  }
  .card-tag {
    position: absolute;
    top: 0.55rem;
    left: 0.55rem;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.05em;
    color: #ffffff;
    background: linear-gradient(135deg, #3b82f6, #06b6d4);
  }
  .card-tag.tag-letters {
    background: linear-gradient(135deg, #ec4899, #f97316);
  }
  .card-title {
    font-size: clamp(1rem, 1.2vw + 0.9rem, 1.2rem);
    font-weight: 800;
    color: #1e293b;
  }
  .card-desc {
    font-size: clamp(0.85rem, 1vw + 0.7rem, 0.95rem);
    color: #64748b;
  }

  /* ---------- Activity views ---------- */
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }
  .topbar-star-btn {
    border: 3px solid #ffffff;
    border-radius: 999px;
    padding: 0.45rem 1rem;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.95rem;
    color: #78350f;
    background: linear-gradient(135deg, #fef08a, #fbbf24);
    cursor: pointer;
    box-shadow: 0 5px 14px rgba(217, 119, 6, 0.3);
    transition: transform 0.12s ease;
  }
  .topbar-star-btn:hover {
    transform: translateY(-2px);
  }
  .topbar-star-btn:active {
    transform: scale(0.95);
  }

  /* ---------- Star Bank & Sticker Book integration ---------- */
  .star-bank-btn {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    padding: 0.6rem 0.7rem;
    margin-bottom: 0.25rem;
    border: 2px solid rgba(254, 240, 138, 0.85);
    border-radius: 1rem;
    background: linear-gradient(135deg, #f59e0b 0%, #f97316 100%);
    color: #ffffff;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    box-shadow: 0 6px 14px rgba(120, 53, 15, 0.32);
    transition: transform 0.14s ease, box-shadow 0.16s ease;
  }
  .star-bank-btn:hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 18px rgba(120, 53, 15, 0.4);
  }
  .star-bank-btn.active {
    border-color: #ffffff;
    box-shadow: 0 0 0 3px rgba(254, 240, 138, 0.65), 0 8px 18px rgba(120, 53, 15, 0.35);
  }
  .star-bank-icon {
    font-size: 1.45rem;
    line-height: 1;
    flex-shrink: 0;
  }
  .star-bank-copy {
    display: grid;
    min-width: 0;
    flex: 1;
  }
  .star-bank-label {
    font-weight: 800;
    font-size: 0.92rem;
    line-height: 1.15;
  }
  .star-bank-sub {
    font-size: 0.72rem;
    color: rgba(255, 255, 255, 0.9);
    font-weight: 600;
  }
  .star-bank-count {
    flex-shrink: 0;
    padding: 0.22rem 0.55rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.95);
    color: #92400e;
    font-weight: 900;
    font-size: 0.85rem;
    box-shadow: 0 2px 6px rgba(120, 53, 15, 0.2);
  }

  .hero-star-badge {
    position: absolute;
    top: 0.95rem;
    right: 0.95rem;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.42rem 0.9rem;
    border: 3px solid #ffffff;
    border-radius: 999px;
    background: linear-gradient(135deg, #fef08a, #f59e0b);
    color: #78350f;
    font-family: inherit;
    font-weight: 900;
    font-size: 0.92rem;
    cursor: pointer;
    box-shadow: 0 6px 16px rgba(217, 119, 6, 0.28);
    transition: transform 0.14s ease;
    z-index: 2;
  }
  .hero-star-badge:hover {
    transform: translateY(-2px);
  }
  .hero-star-cta {
    font-size: 0.82rem;
    font-weight: 800;
    opacity: 0.9;
  }
  @media (max-width: 600px) {
    .hero-star-badge {
      position: static;
      margin-bottom: 0.75rem;
    }
  }

  .sticker-banner {
    display: flex;
    align-items: center;
    gap: 1rem;
    width: 100%;
    text-align: left;
    padding: 0.8rem 1.05rem;
    border-radius: 1.45rem;
    border: 3px solid #fde68a;
    background: linear-gradient(120deg, #fffbeb 0%, #fef3c7 55%, #fce7f3 100%);
    box-shadow: 0 8px 20px rgba(217, 119, 6, 0.14);
    font-family: inherit;
    color: inherit;
    cursor: pointer;
    transition: transform 0.14s ease, box-shadow 0.2s ease;
  }
  .sticker-banner:hover {
    transform: translateY(-2px);
    box-shadow: 0 12px 26px rgba(217, 119, 6, 0.22);
  }
  .sticker-banner-art {
    flex-shrink: 0;
    display: grid;
    place-items: center;
  }
  .sticker-banner-art img {
    width: clamp(56px, 7vw, 76px);
    height: clamp(56px, 7vw, 76px);
    object-fit: contain;
    border-radius: 1rem;
    border: 3px solid #ffffff;
    background: #ffffff;
    box-shadow: 0 4px 12px rgba(180, 83, 9, 0.18);
  }
  .sticker-banner-text {
    display: grid;
    gap: 0.15rem;
    flex: 1;
    min-width: 0;
  }
  .sticker-banner-title {
    font-size: clamp(1.1rem, 2vw, 1.38rem);
    font-weight: 900;
    color: #92400e;
  }
  .sticker-banner-desc {
    font-size: 0.92rem;
    font-weight: 600;
    color: #78350f;
    opacity: 0.88;
  }
  .sticker-banner-pill {
    flex-shrink: 0;
    padding: 0.5rem 1rem;
    border-radius: 999px;
    background: linear-gradient(135deg, #f59e0b, #ec4899);
    color: #ffffff;
    font-weight: 800;
    font-size: 0.92rem;
    box-shadow: 0 4px 12px rgba(236, 72, 153, 0.3);
  }
  @media (max-width: 640px) {
    .sticker-banner {
      flex-wrap: wrap;
    }
    .sticker-banner-pill {
      margin-left: auto;
    }
  }

  .section-header-row {
    display: flex;
    align-items: center;
    gap: 0.85rem;
  }
  .section-header-row .banner {
    flex: 1;
    min-width: 0;
  }
  .section-star-pill {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.65rem 1.05rem;
    border: 3px solid #ffffff;
    border-radius: 1.25rem;
    background: linear-gradient(135deg, #fef08a, #f59e0b);
    color: #78350f;
    font-family: inherit;
    font-weight: 900;
    font-size: 1rem;
    cursor: pointer;
    box-shadow: 0 6px 16px rgba(217, 119, 6, 0.25);
    transition: transform 0.14s ease;
  }
  .section-star-pill:hover {
    transform: translateY(-2px);
  }
  .section-star-label {
    font-size: 0.85rem;
    font-weight: 800;
  }
  @media (max-width: 640px) {
    .section-header-row {
      flex-direction: column;
      align-items: stretch;
    }
    .section-star-pill {
      justify-content: center;
    }
  }

  .star-toast {
    position: fixed;
    top: 1.1rem;
    right: 1.1rem;
    z-index: 95;
    pointer-events: none;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.65rem 1.15rem;
    border-radius: 999px;
    border: 3px solid #ffffff;
    background: linear-gradient(135deg, #fef08a 0%, #f59e0b 55%, #ec4899 100%);
    color: #ffffff;
    font-weight: 900;
    font-size: 1rem;
    text-shadow: 0 1px 3px rgba(120, 53, 15, 0.45);
    box-shadow: 0 12px 28px rgba(217, 119, 6, 0.38);
    animation: starToastPop 0.32s cubic-bezier(0.22, 1.25, 0.36, 1);
  }
  .star-toast-amount {
    padding: 0.12rem 0.5rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.94);
    color: #b45309;
    text-shadow: none;
  }
  .star-toast-reason {
    font-size: 0.9rem;
    font-weight: 800;
  }
  @keyframes starToastPop {
    0% {
      opacity: 0;
      transform: translateY(-16px) scale(0.85);
    }
    100% {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  .back-btn {
    border: 3px solid #ffffff;
    border-radius: 999px;
    padding: 0.5rem 1.15rem;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.95rem;
    color: #ffffff;
    background: linear-gradient(135deg, #8b5cf6, #6366f1);
    cursor: pointer;
    box-shadow: 0 5px 14px rgba(99, 102, 241, 0.4);
    transition: transform 0.12s ease;
  }
  .back-btn:hover {
    transform: translateY(-2px);
  }
  .back-btn:active {
    transform: scale(0.95);
  }
  .page-head {
    display: grid;
    gap: 0.4rem;
    text-align: center;
  }
  .page-head h1 {
    margin: 0;
    font-size: clamp(1.7rem, 3.5vw, 2.4rem);
    color: #312e81;
  }
  .page-head p {
    color: #64748b;
  }
</style>
