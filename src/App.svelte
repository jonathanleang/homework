<script>
  import { onMount } from 'svelte'
  import { get } from 'svelte/store'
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
  import EditSurfGame from './lib/EditSurfGame.svelte'
  import EditClashGame from './lib/EditClashGame.svelte'
  import SpellGame from './lib/SpellGame.svelte'
  import ClockGame from './lib/ClockGame.svelte'
  import StatsGame from './lib/StatsGame.svelte'
  import StickerBook from './lib/StickerBook.svelte'
  import GuidedAccessModal from './lib/GuidedAccessModal.svelte'
  import GameStage from './lib/GameStage.svelte'
  import { exitAnyFullscreen } from './lib/fullscreen.js'
  import { starBank, starToast } from './lib/starBank.js'
  import { burstConfetti, playChime } from './lib/letterHelpers.js'
  import {
    HOMEWORK_SUBJECT_MAP,
    clearGuidedToast,
    dismissCelebration,
    guidedAccess,
    guidedCelebration,
    guidedProgress,
    guidedToast,
    isViewBlocked,
    showGuidedToast,
  } from './lib/guidedAccess.js'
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
    { view: 'editsurf', title: 'EditSurf 3D', desc: 'Surf 3D trains & build courses!', art: 'art/art-editsurf.png', emoji: '🛹', accent: '#8b5cf6' },
    { view: 'editclash', title: 'EditClash 3D', desc: 'Build 3D bases & clash raids!', art: 'art/art-editclash.png', emoji: '⚔️', accent: '#f59e0b' },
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

  const hubGameViews = new Set(gameItems.filter((i) => !i.href).map((i) => i.view))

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

  function cleanRawViewName(raw) {
    if (!raw || typeof raw !== 'string') return ''
    return raw
      .trim()
      .replace(/^#+/, '')
      .split('?')[0]
      .replace(/^\/+|\/+$/g, '')
      .toLowerCase()
  }

  function normalizeView(raw) {
    const cleaned = cleanRawViewName(raw)
    return validViews.has(cleaned) ? cleaned : null
  }

  function isTruthyFlag(val) {
    if (val == null) return false
    const v = String(val).trim().toLowerCase()
    return v === '1' || v === 'true'
  }

  function parseUrlState() {
    if (typeof window === 'undefined') {
      return { urlView: null, rawTarget: '', isFull: false, openGuided: false }
    }
    const searchParams = new URLSearchParams(window.location.search)
    const rawHash = window.location.hash.replace(/^#+/, '')
    const qIdx = rawHash.indexOf('?')
    const hashPath = qIdx >= 0 ? rawHash.slice(0, qIdx) : rawHash
    const hashQuery = qIdx >= 0 ? rawHash.slice(qIdx + 1) : ''
    const hashParams = new URLSearchParams(hashQuery)

    const cleanedHashPath = cleanRawViewName(hashPath)
    const openGuided =
      cleanedHashPath === 'guided' ||
      isTruthyFlag(searchParams.get('guided')) ||
      isTruthyFlag(hashParams.get('guided'))

    const hashView = normalizeView(hashPath) || normalizeView(hashParams.get('view'))
    const queryView = normalizeView(searchParams.get('view'))
    const urlView = hashView || queryView
    const rawTarget =
      cleanedHashPath && cleanedHashPath !== 'guided'
        ? cleanedHashPath
        : cleanRawViewName(hashParams.get('view')) || cleanRawViewName(searchParams.get('view'))

    const isFull =
      isTruthyFlag(searchParams.get('full')) ||
      isTruthyFlag(searchParams.get('standalone')) ||
      isTruthyFlag(hashParams.get('full')) ||
      isTruthyFlag(hashParams.get('standalone'))

    return { urlView, rawTarget, isFull, openGuided }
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
    params.delete('guided')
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

  function checkBlockedNow(v, stateOverride) {
    return isViewBlocked(
      v,
      { videoViews: sectionViews.videos, gameViews: sectionViews.games },
      stateOverride
    )
  }

  function getFallbackHomeworkView() {
    const prog = get(guidedProgress)
    return prog.nextIncompleteTask?.view || 'homework'
  }

  function showLockedRedirectToast() {
    const ga = get(guidedAccess)
    const prog = get(guidedProgress)
    if (ga.status === 'locked' || prog.remainingCount > 0) {
      showGuidedToast(
        `🔒 Finish your homework first! ${prog.remainingCount} more to unlock!`,
        { kind: 'locked' }
      )
    } else {
      showGuidedToast('🔒 Locked by parent for this session.', { kind: 'locked' })
    }
  }

  const initialUrlState = parseUrlState()
  const rawInitialCandidate =
    initialUrlState.urlView ||
    (initialUrlState.rawTarget === 'editbird' ? 'editbird' : null) ||
    readStoredView() ||
    'menu'
  const initiallyBlocked = checkBlockedNow(rawInitialCandidate)
  let view = initiallyBlocked
    ? getFallbackHomeworkView()
    : normalizeView(rawInitialCandidate) || 'menu'
  let fullScreen = initiallyBlocked ? false : initialUrlState.isFull
  let returnView = 'menu'
  let sidebarOpen = false
  let guidedModalOpen = false
  let activeGameStage = null
  let stageFullscreen = false

  let hwFilter = 'all'
  let hwSort = 'numbers-first'

  $: isBlocked = (v) => checkBlockedNow(v, $guidedAccess)
  $: taskByView = Object.fromEntries(($guidedAccess.tasks || []).map((t) => [t.view, t]))
  $: homeworkCards = sortHomework(
    homeworkItems.filter((i) => hwFilter === 'all' || i.kind === hwFilter),
    hwSort
  )
  $: activeSection = sectionOf(view)
  $: isFullScreen = fullScreen && view !== 'menu'
  $: showTopbarFullscreenBtn = hubGameViews.has(view)

  $: if ($guidedAccess.active && checkBlockedNow(view, $guidedAccess)) {
    redirectBlockedView(true)
  }

  let prevCelebration = false
  $: if ($guidedCelebration && !prevCelebration) {
    prevCelebration = true
    playChime('win')
    burstConfetti({ count: 72, spread: 280 })
  } else if (!$guidedCelebration && prevCelebration) {
    prevCelebration = false
  }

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

  function redirectBlockedView(showToast = true) {
    exitAnyFullscreen()
    stageFullscreen = false
    const fallback = getFallbackHomeworkView()
    fullScreen = false
    sidebarOpen = false
    view = fallback
    try {
      localStorage.setItem('view', fallback)
    } catch {}
    syncUrl(fallback, false, true)
    if (showToast) {
      showLockedRedirectToast()
    }
  }

  function openGuidedModal() {
    sidebarOpen = false
    guidedModalOpen = true
  }

  function setView(v) {
    const rawCleaned = cleanRawViewName(v)
    if (checkBlockedNow(rawCleaned)) {
      redirectBlockedView(true)
      return
    }
    const next = normalizeView(v) || 'menu'
    if (checkBlockedNow(next)) {
      redirectBlockedView(true)
      return
    }
    if (next !== view) {
      exitAnyFullscreen()
      stageFullscreen = false
      if (typeof window !== 'undefined') {
        window.scrollTo(0, 0)
      }
    }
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
    const { urlView, rawTarget, isFull, openGuided } = parseUrlState()
    if (openGuided && !get(guidedAccess).active) {
      guidedModalOpen = true
    }
    const candidate = urlView || (rawTarget === 'editbird' ? 'editbird' : null) || 'menu'
    if (checkBlockedNow(candidate)) {
      redirectBlockedView(true)
      return
    }
    const nextView = normalizeView(candidate) || 'menu'
    if (nextView !== view) {
      exitAnyFullscreen()
      stageFullscreen = false
    }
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
    const { urlView, rawTarget, isFull, openGuided } = parseUrlState()
    if (openGuided && !get(guidedAccess).active) {
      guidedModalOpen = true
    }
    const candidate =
      urlView ||
      (rawTarget === 'editbird' ? 'editbird' : null) ||
      readStoredView() ||
      'menu'
    if (checkBlockedNow(candidate)) {
      redirectBlockedView(true)
    } else {
      const initialView = normalizeView(candidate) || 'menu'
      view = initialView
      fullScreen = isFull
      try { localStorage.setItem('view', initialView) } catch {}
      syncUrl(initialView, isFull, true)
    }

    window.addEventListener('popstate', handleLocationChange)
    window.addEventListener('hashchange', handleLocationChange)
    return () => {
      window.removeEventListener('popstate', handleLocationChange)
      window.removeEventListener('hashchange', handleLocationChange)
    }
  })
</script>

{#snippet card(item)}
  {@const locked = isBlocked(item.view)}
  {@const assignedTask = $guidedAccess.active ? taskByView[item.view] : null}
  {#if item.href && !locked}
    <a class="card" href={item.href} style="--accent: {item.accent}" data-card-view={item.view}>
      <span class="card-art"><img src={base + item.art} alt="" loading="lazy" /></span>
      <span class="card-emoji" aria-hidden="true">{item.emoji}</span>
      <span class="card-title">{item.title}</span>
      <span class="card-desc">{item.desc}</span>
    </a>
  {:else}
    <button
      type="button"
      class="card"
      class:card-locked={locked}
      data-card-view={item.view}
      on:click={() => go(item.view)}
      style="--accent: {item.accent}"
    >
      {#if locked}
        <span class="card-lock-badge">
          🔒 {$guidedAccess.status === 'locked' ? 'Finish homework first' : 'Locked'}
        </span>
      {:else if assignedTask}
        <span class="card-goal-badge" class:done={assignedTask.completed >= assignedTask.target}>
          {assignedTask.completed >= assignedTask.target ? '✅' : '🎯'} {assignedTask.completed}/{assignedTask.target}
        </span>
      {:else if item.kind}
        <span class="card-tag" class:tag-letters={item.kind === 'letters'}>{item.kind === 'numbers' ? '123' : 'ABC'}</span>
      {/if}
      <span class="card-art"><img src={base + item.art} alt="" loading="lazy" /></span>
      <span class="card-emoji" aria-hidden="true">{locked ? '🔒' : item.emoji}</span>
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
      <button type="button" class="banner-go" class:banner-locked={isBlocked(target)} on:click={() => go(target)}>
        {#if isBlocked(target)}
          🔒 Locked
        {:else}
          See all →
        {/if}
      </button>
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
        <button
          type="button"
          class="guided-side-btn"
          class:locked={$guidedAccess.active && $guidedAccess.status === 'locked'}
          class:unlocked={$guidedAccess.active && $guidedAccess.status === 'unlocked'}
          data-action="sidebar-guided-access"
          on:click={openGuidedModal}
        >
          <span class="guided-side-icon" aria-hidden="true">
            {$guidedAccess.active && $guidedAccess.status === 'unlocked' ? '🎉' : '🔒'}
          </span>
          <span class="guided-side-copy">
            <span class="guided-side-label">Guided Access</span>
            <span class="guided-side-sub">Parent Goals</span>
          </span>
          <span class="guided-side-pill">
            {#if !$guidedAccess.active}
              Off
            {:else if $guidedAccess.status === 'unlocked'}
              Unlocked
            {:else}
              Locked
            {/if}
          </span>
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
        <button class="side-link" class:side-locked={isBlocked('videos')} class:active={activeSection === 'videos'} on:click={() => go('videos')}>
          <span class="side-emoji" aria-hidden="true">📺</span>
          <span class="side-link-label">Videos</span>
          {#if isBlocked('videos')}
            <span class="side-lock-tag" aria-label="Locked">🔒</span>
          {/if}
        </button>
        <button class="side-link" class:side-locked={isBlocked('games')} class:active={activeSection === 'games'} on:click={() => go('games')}>
          <span class="side-emoji" aria-hidden="true">🎮</span>
          <span class="side-link-label">Games</span>
          {#if isBlocked('games')}
            <span class="side-lock-tag" aria-label="Locked">🔒</span>
          {/if}
        </button>
        <button class="side-link" class:active={view === 'stickers'} on:click={() => go('stickers')}>
          <span class="side-emoji" aria-hidden="true">⭐</span> Stickers
        </button>
      </div>

      <div class="side-group">
        <div class="side-heading">📚 Homework</div>
        {#each homeworkItems as item}
          <button class="side-link" class:active={view === item.view} on:click={() => go(item.view)}>
            <span class="side-emoji" aria-hidden="true">{item.emoji}</span>
            <span class="side-link-label">{item.title}</span>
            {#if $guidedAccess.active && taskByView[item.view]}
              <span class="side-goal-tag">
                {taskByView[item.view].completed}/{taskByView[item.view].target}{taskByView[item.view].completed >= taskByView[item.view].target ? '✅' : ''}
              </span>
            {/if}
          </button>
        {/each}
      </div>

      <div class="side-group">
        <div class="side-heading">🧮 Year 2</div>
        {#each year2Items as item}
          <button class="side-link" class:active={view === item.view} on:click={() => go(item.view)}>
            <span class="side-emoji" aria-hidden="true">{item.emoji}</span>
            <span class="side-link-label">{item.title}</span>
            {#if $guidedAccess.active && taskByView[item.view]}
              <span class="side-goal-tag">
                {taskByView[item.view].completed}/{taskByView[item.view].target}{taskByView[item.view].completed >= taskByView[item.view].target ? '✅' : ''}
              </span>
            {/if}
          </button>
        {/each}
      </div>

      <div class="side-group">
        <div class="side-heading">📺 Videos</div>
        {#each videoItems as item}
          {@const itemLocked = isBlocked(item.view)}
          <button
            type="button"
            class="side-link"
            class:side-locked={itemLocked}
            class:active={view === item.view}
            on:click={() => go(item.view)}
          >
            <span class="side-emoji" aria-hidden="true">{item.emoji}</span>
            <span class="side-link-label">{item.title}</span>
            {#if itemLocked}
              <span class="side-lock-tag" aria-label="Locked">🔒</span>
            {/if}
          </button>
        {/each}
      </div>

      <div class="side-group">
        <div class="side-heading">🎮 Games</div>
        {#each gameItems as item}
          {@const itemLocked = isBlocked(item.view)}
          {#if item.href && !itemLocked}
            <a class="side-link" href={item.href} data-side-view={item.view}>
              <span class="side-emoji" aria-hidden="true">{item.emoji}</span>
              <span class="side-link-label">{item.title}</span>
            </a>
          {:else}
            <button
              type="button"
              class="side-link"
              class:side-locked={itemLocked}
              class:active={view === item.view}
              data-side-view={item.view}
              on:click={() => go(item.view)}
            >
              <span class="side-emoji" aria-hidden="true">{item.emoji}</span>
              <span class="side-link-label">{item.title}</span>
              {#if itemLocked}
                <span class="side-lock-tag" aria-label="Locked">🔒</span>
              {/if}
            </button>
          {/if}
        {/each}
      </div>
      </nav>
    </aside>
  {/if}

  <main class="content">
    <div class="content-inner">
      {#if $guidedAccess.active && !isFullScreen}
        <section
          class="mission-bar"
          class:unlocked={$guidedAccess.status === 'unlocked'}
          aria-label="Guided Access Mission"
        >
          <div class="mission-bar-top">
            <span class="mission-status-badge" class:unlocked={$guidedAccess.status === 'unlocked'}>
              {#if $guidedAccess.status === 'unlocked'}
                🎉 Rewards Unlocked!
              {:else}
                🔒 Finish Homework First
              {/if}
            </span>

            <div class="mission-overall">
              <span class="mission-counter">
                {$guidedProgress.totalCompleted}/{$guidedProgress.totalTarget} done
              </span>
              <span class="mission-meter" aria-hidden="true">
                <span class="mission-meter-fill" style="width: {$guidedProgress.pct}%"></span>
              </span>
            </div>

            <button
              type="button"
              class="mission-parent-btn"
              data-action="open-parent-controls"
              on:click={openGuidedModal}
            >
              ⚙️ Parent
            </button>
          </div>

          <div class="mission-pills" role="list" aria-label="Homework mission tasks">
            {#each $guidedAccess.tasks as task (task.view)}
              {@const taskDone = task.completed >= task.target}
              <button
                type="button"
                class="mission-task-pill"
                class:done={taskDone}
                class:current={view === task.view}
                data-mission-task={task.view}
                on:click={() => go(task.view)}
              >
                <span aria-hidden="true">{task.emoji}</span>
                <span>{task.title}</span>
                <span class="mission-pill-score">
                  {task.completed}/{task.target}{taskDone ? ' ✅' : ''}
                </span>
              </button>
            {/each}
          </div>
        </section>
      {/if}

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

          {#if $guidedAccess.active}
            <section class="home-mission-card" class:unlocked={$guidedAccess.status === 'unlocked'}>
              <div class="home-mission-head">
                <div class="home-mission-title-wrap">
                  <span class="home-mission-icon" aria-hidden="true">🎯</span>
                  <div>
                    <h2>Today's Homework Mission</h2>
                    <p>
                      {#if $guidedAccess.status === 'unlocked'}
                        Hooray! All {$guidedProgress.totalTarget} goals finished — reward time is unlocked!
                      {:else}
                        Complete {$guidedProgress.remainingCount} more {$guidedProgress.remainingCount === 1 ? 'goal' : 'goals'} to unlock
                        {$guidedAccess.unlockGames && $guidedAccess.unlockVideos
                          ? 'Games & YouTube'
                          : $guidedAccess.unlockGames
                            ? 'Games'
                            : 'YouTube'}!
                      {/if}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  class="home-mission-parent-btn"
                  on:click={openGuidedModal}
                >
                  ⚙️ Parent
                </button>
              </div>

              <div class="home-mission-tasks">
                {#each $guidedAccess.tasks as task (task.view)}
                  {@const taskDone = task.completed >= task.target}
                  {@const taskPct = task.target > 0 ? Math.min(100, Math.round((task.completed / task.target) * 100)) : 0}
                  {@const unitLabel = HOMEWORK_SUBJECT_MAP[task.view]?.unitLabel || 'correct answers'}
                  <div class="home-mission-row" class:done={taskDone}>
                    <div class="home-mission-row-info">
                      <span class="home-mission-emoji" aria-hidden="true">{task.emoji}</span>
                      <div class="home-mission-row-text">
                        <div class="home-mission-row-top">
                          <span class="home-mission-name">{task.title}</span>
                          <span class="home-mission-count">
                            {task.completed}/{task.target} {unitLabel}
                          </span>
                        </div>
                        <div class="home-mission-bar-track" aria-hidden="true">
                          <div class="home-mission-bar-fill" style="width: {taskPct}%"></div>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      class="home-mission-cta"
                      class:done={taskDone}
                      on:click={() => go(task.view)}
                    >
                      {#if taskDone}
                        ✅ Done · Replay →
                      {:else if task.completed > 0}
                        Continue →
                      {:else}
                        Start →
                      {/if}
                    </button>
                  </div>
                {/each}
              </div>
            </section>
          {/if}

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

          {#if !$guidedAccess.active}
            <button
              type="button"
              class="guided-launcher-banner"
              data-action="open-guided-setup"
              on:click={openGuidedModal}
            >
              <span class="guided-launcher-icon" aria-hidden="true">🔒</span>
              <span class="guided-launcher-text">
                <span class="guided-launcher-title">Guided Access · Parent Homework Mode</span>
                <span class="guided-launcher-desc">
                  Pick homework activities &amp; question targets your child finishes before Games or YouTube unlock.
                </span>
              </span>
              <span class="guided-launcher-pill">🔒 Guided Access →</span>
            </button>
          {/if}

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
            <div class="topbar-actions">
              {#if showTopbarFullscreenBtn && !stageFullscreen}
                <button
                  type="button"
                  class="topbar-fs-btn"
                  data-action="toggle-fullscreen"
                  aria-pressed="false"
                  aria-label="Full Screen"
                  on:click={(e) => {
                    e.currentTarget?.blur?.()
                    activeGameStage?.toggle()
                  }}
                >
                  <svg class="topbar-fs-ico" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>Full Screen</span>
                </button>
              {/if}
              {#if view !== 'stickers'}
                <button class="topbar-star-btn" on:click={() => go('stickers')} aria-label="Open Sticker Book">
                  ⭐ {$starBank.balance}
                </button>
              {/if}
            </div>
          </nav>
        {/if}
        {#if view === 'find'}
          <GameStage
            bind:this={activeGameStage}
            gameId="find"
            panel={true}
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <FindStarGame />
          </GameStage>
        {:else if view === 'editdash'}
          <GameStage
            bind:this={activeGameStage}
            gameId="editdash"
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <EditDashGame />
          </GameStage>
        {:else if view === 'edittrack'}
          <GameStage
            bind:this={activeGameStage}
            gameId="edittrack"
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <EditTrackGame />
          </GameStage>
        {:else if view === 'editclimb'}
          <GameStage
            bind:this={activeGameStage}
            gameId="editclimb"
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <EditClimbGame />
          </GameStage>
        {:else if view === 'editcraft'}
          <GameStage
            bind:this={activeGameStage}
            gameId="editcraft"
            dark={true}
            hasOwnButton={true}
            fillParent={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
            let:isFullscreen
            let:toggleFullscreen
          >
            <EditCraftGame
              standalone={fullScreen || isFullscreen}
              {isFullscreen}
              onToggleFullscreen={fullScreen || isFullscreen ? toggleFullscreen : null}
            />
          </GameStage>
        {:else if view === 'editsurf'}
          <GameStage
            bind:this={activeGameStage}
            gameId="editsurf"
            dark={true}
            hasOwnButton={true}
            fillParent={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
            let:isFullscreen
            let:toggleFullscreen
          >
            <EditSurfGame
              standalone={fullScreen || isFullscreen}
              {isFullscreen}
              onToggleFullscreen={fullScreen || isFullscreen ? toggleFullscreen : null}
            />
          </GameStage>
        {:else if view === 'editclash'}
          <GameStage
            bind:this={activeGameStage}
            gameId="editclash"
            dark={true}
            hasOwnButton={true}
            fillParent={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
            let:isFullscreen
            let:toggleFullscreen
          >
            <EditClashGame
              standalone={fullScreen || isFullscreen}
              {isFullscreen}
              onToggleFullscreen={fullScreen || isFullscreen ? toggleFullscreen : null}
            />
          </GameStage>
        {:else if view === 'clock'}
          <ClockGame />
        {:else if view === 'stats'}
          <StatsGame />
        {:else if view === 'spell'}
          <SpellGame />
        {:else if view === 'stickers'}
          <StickerBook />
        {:else if view === 'wheel'}
          <GameStage
            bind:this={activeGameStage}
            gameId="wheel"
            panel={true}
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
            let:isFullscreen
          >
            {#if !isFullscreen}
              <header class="page-head">
                <h1>Spin the Wheel</h1>
                <p>Enter how many numbers and spin</p>
              </header>
            {/if}
            <SpinWheel />
          </GameStage>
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
          <GameStage
            bind:this={activeGameStage}
            gameId="memory"
            panel={true}
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <MemoryGame />
          </GameStage>
        {:else if view === 'rocket'}
          <GameStage
            bind:this={activeGameStage}
            gameId="rocket"
            dark={true}
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <RocketGame />
          </GameStage>
        {:else if view === 'whack'}
          <GameStage
            bind:this={activeGameStage}
            gameId="whack"
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <WhackAMoleGame />
          </GameStage>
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
          <GameStage
            bind:this={activeGameStage}
            gameId="dig"
            panel={true}
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <DiggingGame />
          </GameStage>
        {:else if view === 'tictactoe'}
          <GameStage
            bind:this={activeGameStage}
            gameId="tictactoe"
            panel={true}
            fillParent={isFullScreen}
            showFloatingWhenEmbedded={isFullScreen}
            onFullscreenChange={(s) => (stageFullscreen = s.active)}
          >
            <TicTacToeGame />
          </GameStage>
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

  {#if $guidedToast}
    <div
      class="guided-toast"
      class:locked={$guidedToast.kind === 'locked'}
      role="status"
      aria-live="polite"
    >
      <span class="guided-toast-msg">{$guidedToast.message}</span>
      {#if $guidedToast.actionView}
        <button
          type="button"
          class="guided-toast-action"
          on:click={() => {
            const targetView = $guidedToast.actionView
            clearGuidedToast()
            go(targetView)
          }}
        >
          {$guidedToast.actionLabel || 'Go →'}
        </button>
      {/if}
    </div>
  {/if}

  {#if $guidedCelebration}
    <div class="celebrate-overlay" role="presentation">
      <button
        type="button"
        class="celebrate-backdrop"
        aria-label="Close celebration"
        on:click={dismissCelebration}
      ></button>
      <div
        class="celebrate-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guided-celebrate-title"
      >
        <div class="celebrate-trophy" aria-hidden="true">🎉🏆🌟</div>
        <h2 id="guided-celebrate-title">🎉 Homework Done! Reward Time Unlocked!</h2>
        <p class="celebrate-sub">
          Amazing work! You completed all {$guidedProgress.totalTarget} homework goals!
        </p>

        <div class="celebrate-completed-pills">
          {#each $guidedAccess.tasks as task (task.view)}
            <span class="celebrate-pill">
              {task.emoji} {task.title} {task.completed}/{task.target} ✅
            </span>
          {/each}
        </div>

        <div class="celebrate-actions">
          {#if $guidedAccess.unlockGames}
            <button
              type="button"
              class="celebrate-btn games"
              on:click={() => {
                dismissCelebration()
                go('games')
              }}
            >
              🎮 Play Games
            </button>
          {/if}
          {#if $guidedAccess.unlockVideos}
            <button
              type="button"
              class="celebrate-btn videos"
              on:click={() => {
                dismissCelebration()
                go('videos')
              }}
            >
              📺 Watch YouTube
            </button>
          {/if}
          <button
            type="button"
            class="celebrate-btn explore"
            on:click={dismissCelebration}
          >
            🏠 Keep Exploring
          </button>
        </div>
      </div>
    </div>
  {/if}

  <GuidedAccessModal
    open={guidedModalOpen}
    onClose={() => (guidedModalOpen = false)}
    onNavigate={(targetView) => go(targetView)}
  />
</div>

<style>
  .shell {
    min-height: 100vh;
    width: 100%;
    --text-h: #1e293b;
    --text: #475569;
    color: #1e293b;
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
    flex-wrap: wrap;
  }
  .topbar-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    margin-left: auto;
  }
  .topbar-fs-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: 3px solid #ffffff;
    border-radius: 999px;
    padding: 0.45rem 1rem;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.92rem;
    color: #ffffff;
    background: linear-gradient(135deg, #0ea5e9, #4f46e5);
    cursor: pointer;
    box-shadow: 0 5px 14px rgba(14, 165, 233, 0.32);
    transition: transform 0.12s ease, filter 0.15s ease;
    white-space: nowrap;
  }
  .topbar-fs-btn:hover {
    transform: translateY(-2px);
    filter: brightness(1.06);
  }
  .topbar-fs-btn:active {
    transform: scale(0.95);
  }
  .topbar-fs-ico {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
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

  /* ---------- Guided Access UI ---------- */
  .side-link-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .side-link.side-locked {
    opacity: 0.78;
  }
  .side-lock-tag {
    margin-left: auto;
    font-size: 0.85rem;
    flex-shrink: 0;
  }
  .side-goal-tag {
    margin-left: auto;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
    color: #ffffff;
    font-size: 0.72rem;
    font-weight: 800;
    flex-shrink: 0;
  }
  .side-link.active .side-goal-tag {
    background: #eef2ff;
    color: #4338ca;
  }

  .guided-side-btn {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    padding: 0.55rem 0.7rem;
    margin-bottom: 0.25rem;
    border: 2px solid rgba(255, 255, 255, 0.45);
    border-radius: 1rem;
    background: rgba(15, 23, 42, 0.26);
    color: #ffffff;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    transition: transform 0.14s ease, background 0.15s ease;
  }
  .guided-side-btn:hover {
    transform: translateY(-1px);
    background: rgba(15, 23, 42, 0.38);
  }
  .guided-side-btn.locked {
    background: linear-gradient(135deg, #b45309 0%, #dc2626 100%);
    border-color: #fde68a;
    box-shadow: 0 6px 14px rgba(127, 29, 29, 0.32);
  }
  .guided-side-btn.unlocked {
    background: linear-gradient(135deg, #059669 0%, #0d9488 100%);
    border-color: #a7f3d0;
    box-shadow: 0 6px 14px rgba(6, 78, 59, 0.32);
  }
  .guided-side-icon {
    font-size: 1.3rem;
    line-height: 1;
    flex-shrink: 0;
  }
  .guided-side-copy {
    display: grid;
    min-width: 0;
    flex: 1;
  }
  .guided-side-label {
    font-weight: 800;
    font-size: 0.9rem;
    line-height: 1.15;
    color: #ffffff;
  }
  .guided-side-sub {
    font-size: 0.7rem;
    color: rgba(255, 255, 255, 0.86);
    font-weight: 600;
  }
  .guided-side-pill {
    flex-shrink: 0;
    padding: 0.2rem 0.55rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.94);
    color: #1e293b;
    font-weight: 900;
    font-size: 0.74rem;
  }
  .guided-side-btn.locked .guided-side-pill {
    color: #991b1b;
  }
  .guided-side-btn.unlocked .guided-side-pill {
    color: #065f46;
  }

  /* Sticky Mission Bar */
  .mission-bar {
    position: sticky;
    top: 4.35rem;
    z-index: 45;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.7rem 0.9rem;
    border-radius: 1.25rem;
    background: rgba(255, 251, 235, 0.96);
    backdrop-filter: blur(8px);
    border: 3px solid #fbbf24;
    box-shadow: 0 10px 26px rgba(180, 83, 9, 0.16);
    text-align: left;
  }
  @media (min-width: 960px) {
    .mission-bar {
      top: 0.75rem;
    }
  }
  .mission-bar.unlocked {
    background: rgba(236, 253, 245, 0.96);
    border-color: #34d399;
    box-shadow: 0 10px 26px rgba(5, 150, 105, 0.16);
  }
  .mission-bar-top {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }
  .mission-status-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.28rem 0.72rem;
    border-radius: 999px;
    background: linear-gradient(135deg, #f59e0b, #ea580c);
    color: #ffffff;
    font-size: 0.84rem;
    font-weight: 900;
    flex-shrink: 0;
  }
  .mission-status-badge.unlocked {
    background: linear-gradient(135deg, #10b981, #059669);
  }
  .mission-overall {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex: 1;
    min-width: 140px;
  }
  .mission-counter {
    font-size: 0.86rem;
    font-weight: 900;
    color: #1e293b;
    white-space: nowrap;
  }
  .mission-meter {
    flex: 1;
    max-width: 220px;
    height: 0.58rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.12);
    overflow: hidden;
  }
  .mission-meter-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #6366f1, #10b981);
    transition: width 0.25s ease;
  }
  .mission-parent-btn {
    margin-left: auto;
    padding: 0.34rem 0.8rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #1e293b;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 800;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.14s ease, border-color 0.14s ease;
  }
  .mission-parent-btn:hover {
    background: #eef2ff;
    border-color: #6366f1;
    color: #312e81;
  }
  .mission-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.42rem;
  }
  .mission-task-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.7rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #1e293b;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 800;
    cursor: pointer;
    transition: transform 0.1s ease, border-color 0.14s ease;
  }
  .mission-task-pill:hover {
    transform: translateY(-1px);
    border-color: #6366f1;
  }
  .mission-task-pill.current {
    border-color: #4f46e5;
    background: #eef2ff;
    color: #312e81;
    box-shadow: 0 2px 8px rgba(79, 70, 229, 0.2);
  }
  .mission-task-pill.done {
    border-color: #34d399;
    background: #ecfdf5;
    color: #065f46;
  }
  .mission-pill-score {
    font-weight: 900;
  }

  /* Home Launcher & Mission Card */
  .guided-launcher-banner {
    display: flex;
    align-items: center;
    gap: 1rem;
    width: 100%;
    text-align: left;
    padding: 0.85rem 1.1rem;
    border-radius: 1.45rem;
    border: 3px solid #c7d2fe;
    background: linear-gradient(120deg, #eef2ff 0%, #ede9fe 55%, #e0f2fe 100%);
    box-shadow: 0 8px 20px rgba(79, 70, 229, 0.12);
    font-family: inherit;
    color: #1e293b;
    cursor: pointer;
    transition: transform 0.14s ease, box-shadow 0.2s ease;
  }
  .guided-launcher-banner:hover {
    transform: translateY(-2px);
    box-shadow: 0 12px 26px rgba(79, 70, 229, 0.2);
  }
  .guided-launcher-icon {
    width: 3.3rem;
    height: 3.3rem;
    border-radius: 1rem;
    background: #ffffff;
    border: 2px solid #a5b4fc;
    display: grid;
    place-items: center;
    font-size: 1.65rem;
    flex-shrink: 0;
    box-shadow: 0 4px 10px rgba(79, 70, 229, 0.15);
  }
  .guided-launcher-text {
    display: grid;
    gap: 0.15rem;
    flex: 1;
    min-width: 0;
  }
  .guided-launcher-title {
    font-size: clamp(1.05rem, 1.9vw, 1.28rem);
    font-weight: 900;
    color: #312e81;
  }
  .guided-launcher-desc {
    font-size: 0.9rem;
    font-weight: 600;
    color: #475569;
  }
  .guided-launcher-pill {
    flex-shrink: 0;
    padding: 0.5rem 1rem;
    border-radius: 999px;
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    color: #ffffff;
    font-weight: 800;
    font-size: 0.9rem;
    box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);
  }
  @media (max-width: 640px) {
    .guided-launcher-banner {
      flex-wrap: wrap;
    }
    .guided-launcher-pill {
      margin-left: auto;
    }
  }

  .home-mission-card {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    padding: 1.05rem 1.15rem;
    border-radius: 1.5rem;
    background: linear-gradient(135deg, #fffbeb 0%, #ffffff 60%, #eef2ff 100%);
    border: 3px solid #fbbf24;
    box-shadow: 0 10px 26px rgba(217, 119, 6, 0.14);
    text-align: left;
  }
  .home-mission-card.unlocked {
    background: linear-gradient(135deg, #ecfdf5 0%, #ffffff 65%, #e0f2fe 100%);
    border-color: #34d399;
  }
  .home-mission-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }
  .home-mission-title-wrap {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
  }
  .home-mission-icon {
    width: 2.9rem;
    height: 2.9rem;
    border-radius: 0.95rem;
    background: #ffffff;
    border: 2px solid #fde68a;
    display: grid;
    place-items: center;
    font-size: 1.5rem;
    flex-shrink: 0;
  }
  .home-mission-head h2 {
    margin: 0;
    font-size: clamp(1.15rem, 2.2vw, 1.45rem);
    font-weight: 900;
    color: #1e1b4b;
  }
  .home-mission-head p {
    margin: 0.15rem 0 0;
    font-size: 0.9rem;
    font-weight: 600;
    color: #475569;
  }
  .home-mission-parent-btn {
    padding: 0.42rem 0.9rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #1e293b;
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 800;
    cursor: pointer;
  }
  .home-mission-tasks {
    display: grid;
    gap: 0.55rem;
  }
  .home-mission-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
    padding: 0.65rem 0.85rem;
    border-radius: 1rem;
    background: #ffffff;
    border: 2px solid #e2e8f0;
  }
  .home-mission-row.done {
    border-color: #6ee7b7;
    background: #f0fdf4;
  }
  .home-mission-row-info {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex: 1;
    min-width: 0;
  }
  .home-mission-emoji {
    font-size: 1.45rem;
    flex-shrink: 0;
  }
  .home-mission-row-text {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    flex: 1;
    min-width: 0;
  }
  .home-mission-row-top {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .home-mission-name {
    font-weight: 900;
    font-size: 0.95rem;
    color: #0f172a;
  }
  .home-mission-count {
    font-size: 0.82rem;
    font-weight: 700;
    color: #475569;
  }
  .home-mission-bar-track {
    height: 0.5rem;
    border-radius: 999px;
    background: #e2e8f0;
    overflow: hidden;
  }
  .home-mission-bar-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #6366f1, #10b981);
    transition: width 0.25s ease;
  }
  .home-mission-cta {
    padding: 0.45rem 0.95rem;
    border-radius: 999px;
    border: none;
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    color: #ffffff;
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 800;
    cursor: pointer;
    flex-shrink: 0;
  }
  .home-mission-cta.done {
    background: #10b981;
  }
  @media (max-width: 560px) {
    .home-mission-row {
      flex-direction: column;
      align-items: stretch;
    }
    .home-mission-cta {
      width: 100%;
    }
  }

  /* Locked Card & Badge Styling */
  .card.card-locked {
    border-color: #cbd5e1;
    background: #f8fafc;
  }
  .card.card-locked .card-art {
    filter: grayscale(0.65) opacity(0.75);
  }
  .card-lock-badge {
    position: absolute;
    top: 0.55rem;
    left: 0.55rem;
    z-index: 2;
    padding: 0.18rem 0.58rem;
    border-radius: 999px;
    background: #1e293b;
    color: #ffffff;
    font-size: 0.7rem;
    font-weight: 800;
    box-shadow: 0 3px 8px rgba(15, 23, 42, 0.25);
  }
  .card-goal-badge {
    position: absolute;
    top: 0.55rem;
    left: 0.55rem;
    z-index: 2;
    padding: 0.18rem 0.58rem;
    border-radius: 999px;
    background: #4f46e5;
    color: #ffffff;
    font-size: 0.72rem;
    font-weight: 900;
    box-shadow: 0 3px 8px rgba(79, 70, 229, 0.3);
  }
  .card-goal-badge.done {
    background: #059669;
  }
  .banner-go.banner-locked {
    background: #475569;
    box-shadow: none;
  }

  /* Guided Toast */
  .guided-toast {
    position: fixed;
    bottom: 1.25rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 98;
    max-width: min(92vw, 560px);
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.68rem 1.1rem;
    border-radius: 999px;
    background: #1e1b4b;
    color: #ffffff;
    border: 3px solid #a5b4fc;
    font-weight: 800;
    font-size: 0.92rem;
    box-shadow: 0 14px 32px rgba(15, 23, 42, 0.38);
    animation: starToastPop 0.28s cubic-bezier(0.22, 1.25, 0.36, 1);
  }
  .guided-toast.locked {
    background: #7c2d12;
    border-color: #fdba74;
  }
  .guided-toast-msg {
    line-height: 1.25;
  }
  .guided-toast-action {
    padding: 0.28rem 0.72rem;
    border-radius: 999px;
    border: none;
    background: #ffffff;
    color: #1e1b4b;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 900;
    cursor: pointer;
    white-space: nowrap;
  }

  /* Unlock Celebration Modal */
  .celebrate-overlay {
    position: fixed;
    inset: 0;
    z-index: 130;
    display: grid;
    place-items: center;
    padding: 1rem;
    box-sizing: border-box;
  }
  .celebrate-backdrop {
    position: fixed;
    inset: 0;
    border: none;
    background: rgba(15, 23, 42, 0.6);
    backdrop-filter: blur(4px);
    cursor: pointer;
  }
  .celebrate-modal {
    position: relative;
    z-index: 1;
    width: min(100%, 500px);
    padding: 1.85rem 1.5rem;
    border-radius: 1.75rem;
    background: linear-gradient(160deg, #fffbeb 0%, #ffffff 55%, #ecfdf5 100%);
    color: #1e293b;
    border: 4px solid #fbbf24;
    box-shadow: 0 24px 60px rgba(15, 23, 42, 0.42);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.9rem;
    animation: starToastPop 0.35s cubic-bezier(0.22, 1.25, 0.36, 1);
  }
  .celebrate-trophy {
    font-size: 2.9rem;
    line-height: 1.1;
  }
  .celebrate-modal h2 {
    margin: 0;
    font-size: clamp(1.35rem, 3vw, 1.75rem);
    font-weight: 900;
    color: #1e1b4b;
  }
  .celebrate-sub {
    margin: 0;
    font-size: 0.98rem;
    font-weight: 700;
    color: #475569;
  }
  .celebrate-completed-pills {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4rem;
  }
  .celebrate-pill {
    padding: 0.28rem 0.7rem;
    border-radius: 999px;
    background: #ecfdf5;
    border: 1.5px solid #6ee7b7;
    color: #065f46;
    font-size: 0.82rem;
    font-weight: 800;
  }
  .celebrate-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.6rem;
    width: 100%;
    margin-top: 0.25rem;
  }
  .celebrate-btn {
    padding: 0.7rem 1.2rem;
    border-radius: 999px;
    border: none;
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: 900;
    cursor: pointer;
    transition: transform 0.12s ease;
  }
  .celebrate-btn:hover {
    transform: translateY(-2px);
  }
  .celebrate-btn.games {
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    color: #ffffff;
    box-shadow: 0 6px 16px rgba(79, 70, 229, 0.35);
  }
  .celebrate-btn.videos {
    background: linear-gradient(135deg, #ef4444, #ec4899);
    color: #ffffff;
    box-shadow: 0 6px 16px rgba(239, 68, 68, 0.32);
  }
  .celebrate-btn.explore {
    background: #f1f5f9;
    border: 2px solid #cbd5e1;
    color: #1e293b;
  }
</style>
