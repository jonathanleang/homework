<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import { COLORS, NAMES as COLOR_NAMES, UI_ORDER, ERASER, getColor } from './editdash/palette.js'
  import { buildCrayonSvg } from './editdash/pixelArt.js'
  import {
    DT,
    GRID_COLS,
    THEME_ORDER,
    CLIMB_THEMES,
    ClimbSim,
    normalizeTower,
    decompressClimbInputs,
    createCrashDebris,
    createCrumbleShards,
    stepDebris,
  } from './editclimb/climbSim.js'
  import {
    HERO_SIZE,
    PRESET_CLIMBERS,
    PRESET_TOWERS,
    cloneGrid,
    createEmptyGrid,
    createBlankTower,
  } from './editclimb/presets.js'
  import { climbAudio } from './editclimb/sfx.js'
  import {
    loadState,
    saveState,
    encodeShareCode,
    decodeShareCode,
  } from './editclimb/storage.js'
  import {
    drawClimber,
    renderClimbWorld,
    renderTowerEditor,
  } from './editclimb/renderer.js'

  // ============================================================================
  // Persisted State
  // ============================================================================
  let state = loadState()
  climbAudio.setSoundEnabled(state.settings.sound)
  climbAudio.setMusicEnabled(state.settings.music)

  function persist() {
    saveState(state)
    state = state
  }

  const CRAYON_SVGS = Object.fromEntries(UI_ORDER.map((idx) => [idx, buildCrayonSvg(idx)]))
  const HEIGHT_OPTIONS = [44, 56, 70, 84]

  // ============================================================================
  // Navigation & Global UI State
  // ============================================================================
  let screen = 'title' // 'title' | 'play' | 'replay' | 'hero' | 'tower' | 'explore'
  let playReturnScreen = 'title'
  let replayReturnScreen = 'title'
  let toastMsg = ''
  let toastTimer = null

  function showToast(msg, ms = 2200) {
    toastMsg = msg
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toastMsg = ''
    }, ms)
  }

  let activeTower = normalizeTower(PRESET_TOWERS[0])
  let playingCustomDraft = false
  let customDraftVerifiedSig = ''
  let customDraftVerifiedReplay = null

  function towerSignature(tw) {
    return JSON.stringify({
      h: tw.height,
      g: tw.goalRow,
      st: tw.settings,
      tl: tw.tiles,
    })
  }

  $: draftSig = towerSignature(state.draftTower)
  $: draftIsVerified = Boolean(customDraftVerifiedReplay && customDraftVerifiedSig === draftSig)

  $: allExploreTowers = [
    ...state.publishedTowers.map((t) => ({ ...t, isUserTower: true })),
    ...PRESET_TOWERS.map((t) => ({ ...t, isUserTower: false })),
  ]

  $: clearedPresetsCount = PRESET_TOWERS.filter((t) => state.stats[t.id]?.cleared).length
  $: totalStarsEarned = Object.values(state.stats).reduce((sum, st) => sum + (st?.bestStars || 0), 0)

  // ============================================================================
  // Canvas & Animation Loop
  // ============================================================================
  let mainCanvas
  let towerCanvas
  let heroPreviewCanvas
  let towerMinimapCanvas
  let rafId = null
  let lastFrameMs = 0
  let accumulator = 0
  let animTime = 0

  let titleSim = null

  // Play screen state
  let playPhase = 'ready' // 'ready' | 'running' | 'paused' | 'crashed' | 'won'
  let playSim = null
  let ghostSim = null
  let debris = []
  let showGameOverModal = false
  let gameOverDelayTimer = null
  let hudProgress = 0
  let hudStars = 0
  let hudTotalStars = 3
  let hudTime = '0.00'
  let hudJetpack = false

  // Controls (keyboard + multi-touch pointer IDs)
  let keyLeft = false
  let keyRight = false
  let touchLeftIds = new Set()
  let touchRightIds = new Set()
  let leftPressed = false
  let rightPressed = false

  function updateSteerFlags() {
    leftPressed = keyLeft || touchLeftIds.size > 0
    rightPressed = keyRight || touchRightIds.size > 0
    if (screen === 'play' && playPhase === 'ready' && (leftPressed || rightPressed)) {
      playPhase = 'running'
    }
  }

  function currentSteerInput() {
    if (leftPressed && !rightPressed) return -1
    if (rightPressed && !leftPressed) return 1
    return 0
  }

  function clearInputs() {
    keyLeft = false
    keyRight = false
    touchLeftIds = new Set()
    touchRightIds = new Set()
    leftPressed = false
    rightPressed = false
  }

  // Replay screen state
  let replayTower = null
  let replayHeroGrid = null
  let replayInputsData = []
  let replaySim = null
  let replaySpeed = 1
  let replayPaused = false
  let replayMaxTick = 300
  let replayCurrentTick = 0
  let replayFinished = false

  // Draw Hero editor state
  let selectedHeroColor = 4 // Yellow default
  let heroUndoStack = []
  let heroPainting = false
  let showHeroPresets = false
  let heroSaveName = ''

  // Draw Tower editor state
  let editorTool = 'platform' // 'platform' | 'crumbly' | 'moving' | 'spring' | 'jetpack' | 'monster' | 'star' | 'goal' | 'eraser'
  let editorColor = 3 // Green default
  let editorScrollRow = 0
  let editorHoverCell = null
  let editorPainting = false
  let editorUndoStack = []
  let showTowerSettings = false
  let editorMetrics = { tilePx: 28, offsetX: 0, baseBottomY: 420, visibleRows: 14 }
  let minimapDragging = false

  // Explore screen state
  let exploreTab = 'all' // 'all' | 'featured' | 'mine'
  let exploreView = 'feed' // 'feed' | 'grid'
  let exploreIndex = 0
  let exploreSim = null
  let explorePauseTimer = 0
  let touchStartX = null

  // Share / Import modal
  let showShareModal = false
  let shareCodeText = ''
  let importCodeInput = ''
  let importError = ''

  const TOWER_TOOLS = [
    { id: 'platform', label: 'Platform', icon: '▬', color: '#66bb6a' },
    { id: 'crumbly', label: 'Crumbly', icon: '▓', color: '#8d6e63' },
    { id: 'moving', label: 'Moving', icon: '◄►', color: '#00bcd4' },
    { id: 'spring', label: 'Spring', icon: '⏫', color: '#fdd835' },
    { id: 'jetpack', label: 'Jetpack', icon: '🚀', color: '#ff9800' },
    { id: 'monster', label: 'Monster', icon: '👾', color: '#e53935' },
    { id: 'star', label: 'Star', icon: '★', color: '#fdd835' },
    { id: 'goal', label: 'Summit', icon: '🏁', color: '#212121' },
    { id: 'eraser', label: 'Erase', icon: '⌫', color: '#78909c' },
  ]

  $: filteredExplore = allExploreTowers.filter((t) => {
    if (exploreTab === 'featured') return !t.isUserTower
    if (exploreTab === 'mine') return t.isUserTower
    return true
  })

  $: safeExploreIndex = filteredExplore.length
    ? Math.max(0, Math.min(exploreIndex, filteredExplore.length - 1))
    : 0

  $: currentExploreTower = filteredExplore[safeExploreIndex] || null

  // ============================================================================
  // Audio / Settings Toggles
  // ============================================================================
  function toggleSound() {
    state.settings.sound = !state.settings.sound
    climbAudio.setSoundEnabled(state.settings.sound)
    if (state.settings.sound) climbAudio.play('button')
    persist()
  }

  function toggleMusic() {
    state.settings.music = !state.settings.music
    climbAudio.setMusicEnabled(state.settings.music)
    climbAudio.play('button')
    persist()
  }

  function toggleGhost() {
    state.settings.ghost = !state.settings.ghost
    climbAudio.play('button')
    persist()
  }

  // ============================================================================
  // Screen Transitions
  // ============================================================================
  function clearTimers() {
    if (gameOverDelayTimer) {
      clearTimeout(gameOverDelayTimer)
      gameOverDelayTimer = null
    }
  }

  function goTitle() {
    climbAudio.play('button')
    clearTimers()
    clearInputs()
    screen = 'title'
    initTitleDemo()
  }

  function initTitleDemo() {
    const demo = PRESET_TOWERS[0]
    titleSim = new ClimbSim(demo, { replayInputs: demo.replayInputs })
  }

  function startPlayTower(tower, options = {}) {
    climbAudio.play('button')
    clearTimers()
    clearInputs()
    activeTower = normalizeTower(tower)
    playingCustomDraft = Boolean(options.isCustomDraft)
    playReturnScreen = options.returnTo || screen
    screen = 'play'
    resetPlayAttempt(true)
  }

  function resetPlayAttempt(waitReady = false) {
    clearTimers()
    clearInputs()
    debris = []
    showGameOverModal = false
    playSim = new ClimbSim(activeTower, { recording: true })

    const personalGhost = state.stats[activeTower.id]?.bestGhostReplay
    const ghostData = personalGhost && personalGhost.length
      ? personalGhost
      : activeTower.replayInputs
    ghostSim = state.settings.ghost && ghostData && ghostData.length
      ? new ClimbSim(activeTower, { replayInputs: ghostData })
      : null

    playPhase = waitReady ? 'ready' : 'running'
    syncPlayHud()
  }

  function syncPlayHud() {
    if (!playSim) return
    hudProgress = playSim.getProgressPct()
    hudStars = playSim.stars
    hudTotalStars = playSim.totalStars
    hudTime = (playSim.tick * DT).toFixed(2)
    hudJetpack = playSim.jetpackTimer > 0
  }

  function openHeroEditor() {
    climbAudio.play('button')
    clearTimers()
    clearInputs()
    heroUndoStack = []
    heroSaveName = state.activeHeroName || 'My Climber'
    showHeroPresets = false
    screen = 'hero'
  }

  function openTowerEditor() {
    climbAudio.play('button')
    clearTimers()
    clearInputs()
    editorUndoStack = []
    showTowerSettings = false
    editorScrollRow = Math.max(0, Math.min(editorScrollRow, state.draftTower.height - 10))
    screen = 'tower'
  }

  function openExplore(tab = 'all') {
    climbAudio.play('button')
    clearTimers()
    clearInputs()
    exploreTab = tab
    exploreIndex = 0
    screen = 'explore'
    initExploreFeedSim()
  }

  function openReplay(tower, inputs, heroGrid = null, returnTo = null) {
    if (!tower || !Array.isArray(inputs) || !inputs.length) {
      showToast('No replay saved yet — climb a tower first!')
      return
    }
    climbAudio.play('button')
    clearTimers()
    clearInputs()
    replayReturnScreen = returnTo || screen
    replayTower = normalizeTower(tower)
    replayHeroGrid = heroGrid ? cloneGrid(heroGrid) : cloneGrid(state.activeHero)
    replayInputsData = inputs
    replaySpeed = 1
    replayPaused = false
    replayFinished = false

    const flat = decompressClimbInputs(inputs)
    replayMaxTick = Math.max(100, flat.length + 10)
    replaySim = new ClimbSim(replayTower, { replayInputs: inputs })
    replayCurrentTick = 0
    screen = 'replay'
  }

  function openLastReplay() {
    if (state.lastReplay && state.lastReplay.tower && state.lastReplay.replayInputs) {
      openReplay(state.lastReplay.tower, state.lastReplay.replayInputs, state.lastReplay.heroGrid, 'title')
    } else {
      const demo = PRESET_TOWERS[0]
      openReplay(demo, demo.replayInputs, state.activeHero, 'title')
    }
  }

  function initExploreFeedSim() {
    explorePauseTimer = 0
    const tw = filteredExplore[safeExploreIndex]
    if (!tw) {
      exploreSim = null
      return
    }
    const inputs = tw.replayInputs && tw.replayInputs.length ? tw.replayInputs : []
    exploreSim = new ClimbSim(tw, { replayInputs: inputs })
  }

  // ============================================================================
  // Crash, Win & Publish
  // ============================================================================
  function handlePlayCrash() {
    playPhase = 'crashed'
    clearInputs()
    climbAudio.play('crash')
    debris = [...debris, ...createCrashDebris(state.activeHero, playSim.x, Math.max(playSim.cameraY, playSim.y))]
    const pct = playSim.getProgressPct()
    const prev = state.stats[activeTower.id] || {}
    state.stats[activeTower.id] = {
      ...prev,
      bestPct: Math.max(prev.bestPct || 0, pct),
      bestStars: Math.max(prev.bestStars || 0, playSim.stars),
      cleared: Boolean(prev.cleared),
      liked: Boolean(prev.liked),
    }
    state.lastReplay = {
      tower: activeTower,
      replayInputs: playSim.getReplayRle(),
      heroGrid: cloneGrid(state.activeHero),
      won: false,
    }
    persist()

    gameOverDelayTimer = setTimeout(() => {
      showGameOverModal = true
    }, 520)
  }

  function handlePlayWin() {
    playPhase = 'won'
    clearInputs()
    climbAudio.play('win')
    const rle = playSim.getReplayRle()
    const finalTime = Number((playSim.tick * DT).toFixed(2))

    state.lastReplay = {
      tower: activeTower,
      replayInputs: rle,
      heroGrid: cloneGrid(state.activeHero),
      won: true,
    }

    const prev = state.stats[activeTower.id] || {}
    const isBest = prev.bestTime == null || finalTime < prev.bestTime
    state.stats[activeTower.id] = {
      bestPct: 100,
      bestStars: Math.max(prev.bestStars || 0, playSim.stars),
      bestTime: isBest ? finalTime : prev.bestTime,
      bestGhostReplay: isBest ? rle : (prev.bestGhostReplay || rle),
      cleared: true,
      liked: Boolean(prev.liked),
    }

    if (playingCustomDraft) {
      customDraftVerifiedSig = towerSignature(activeTower)
      customDraftVerifiedReplay = rle
    }

    persist()

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('homework:earn-stars', {
        detail: { amount: 2, reason: 'EditClimb Summit' },
      }))
    }

    showGameOverModal = true
  }

  function nextPresetTower() {
    const idx = PRESET_TOWERS.findIndex((t) => t.id === activeTower.id)
    const next = PRESET_TOWERS[(idx + 1) % PRESET_TOWERS.length]
    startPlayTower(next, { returnTo: playReturnScreen })
  }

  function publishCustomDraft() {
    if (!draftIsVerified) {
      showToast('Reach the summit in Playtest first to publish!')
      return
    }
    const norm = normalizeTower({
      ...state.draftTower,
      id: `user-${Date.now().toString(36)}`,
      author: state.playerName || 'Climber',
      replayInputs: customDraftVerifiedReplay,
    })
    const entry = {
      ...norm,
      heroGrid: cloneGrid(state.activeHero),
      createdAt: Date.now(),
      isUserTower: true,
    }
    state.publishedTowers = [entry, ...state.publishedTowers]
    persist()
    climbAudio.play('win')
    showToast(`Published "${entry.name}" to Explore!`)
    showGameOverModal = false
    openExplore('mine')
  }

  // ============================================================================
  // Replay Controls
  // ============================================================================
  function seekReplay(targetTick) {
    if (!replayTower) return
    const clamped = Math.max(0, Math.min(replayMaxTick, Math.floor(targetTick)))
    const sim = new ClimbSim(replayTower, { replayInputs: replayInputsData })
    while (sim.status === 'playing' && sim.tick < clamped) {
      sim.step(0)
    }
    replaySim = sim
    replayCurrentTick = sim.tick
    replayFinished = sim.status !== 'playing'
  }

  function cycleReplaySpeed() {
    climbAudio.play('button')
    replaySpeed = replaySpeed === 1 ? 2 : replaySpeed === 2 ? 0.5 : 1
  }

  function toggleReplayPause() {
    climbAudio.play('button')
    if (replayFinished) {
      seekReplay(0)
      replayPaused = false
      return
    }
    replayPaused = !replayPaused
  }

  // ============================================================================
  // Draw Hero Editor Logic
  // ============================================================================
  function pushHeroUndo() {
    heroUndoStack = [...heroUndoStack.slice(-24), cloneGrid(state.activeHero)]
  }

  function paintHeroCell(r, c) {
    if (r < 0 || r >= HERO_SIZE || c < 0 || c >= HERO_SIZE) return
    const target = selectedHeroColor === ERASER ? 0 : selectedHeroColor
    if (state.activeHero[r][c] === target) return
    state.activeHero[r][c] = target
    state.activeHero = state.activeHero
    climbAudio.play('paint')
  }

  function onHeroGridPointerDown(e) {
    e.preventDefault()
    pushHeroUndo()
    heroPainting = true
    applyHeroPointer(e)
  }

  function onHeroGridPointerMove(e) {
    if (!heroPainting) return
    e.preventDefault()
    applyHeroPointer(e)
  }

  function onHeroGridPointerUp() {
    if (!heroPainting) return
    heroPainting = false
    persist()
  }

  function applyHeroPointer(e) {
    const el = e.currentTarget
    const rect = el.getBoundingClientRect()
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * HERO_SIZE)
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * HERO_SIZE)
    paintHeroCell(row, col)
  }

  function undoHero() {
    if (!heroUndoStack.length) return
    climbAudio.play('button')
    state.activeHero = heroUndoStack[heroUndoStack.length - 1]
    heroUndoStack = heroUndoStack.slice(0, -1)
    persist()
  }

  function clearHero() {
    climbAudio.play('button')
    pushHeroUndo()
    state.activeHero = createEmptyGrid()
    persist()
  }

  function flipHeroH() {
    climbAudio.play('button')
    pushHeroUndo()
    state.activeHero = state.activeHero.map((row) => [...row].reverse())
    persist()
  }

  function flipHeroV() {
    climbAudio.play('button')
    pushHeroUndo()
    state.activeHero = [...state.activeHero].reverse().map((row) => [...row])
    persist()
  }

  function selectPresetHero(hero) {
    climbAudio.play('button')
    pushHeroUndo()
    state.activeHero = cloneGrid(hero.grid)
    state.activeHeroName = hero.name
    heroSaveName = hero.name
    showHeroPresets = false
    persist()
    showToast(`Loaded "${hero.name}"`)
  }

  function saveCustomHero() {
    const name = (heroSaveName || '').trim().slice(0, 18) || 'My Climber'
    state.activeHeroName = name
    const existing = state.savedHeroes.findIndex((h) => h.name.toLowerCase() === name.toLowerCase())
    const entry = {
      id: `hero-${Date.now().toString(36)}`,
      name,
      grid: cloneGrid(state.activeHero),
    }
    if (existing >= 0) {
      state.savedHeroes[existing] = entry
      state.savedHeroes = [...state.savedHeroes]
    } else {
      state.savedHeroes = [entry, ...state.savedHeroes]
    }
    climbAudio.play('win')
    persist()
    showToast(`Saved climber "${name}"!`)
  }

  function heroThumbSvg(grid) {
    let rects = ''
    for (let r = 0; r < HERO_SIZE; r++) {
      for (let c = 0; c < HERO_SIZE; c++) {
        const idx = grid[r]?.[c] || 0
        if (!idx) continue
        rects += `<rect x="${c}" y="${r}" width="1.05" height="1.05" fill="${getColor(idx)}"/>`
      }
    }
    return `<svg viewBox="0 0 ${HERO_SIZE} ${HERO_SIZE}" shape-rendering="crispEdges" width="100%" height="100%">${rects}</svg>`
  }

  // ============================================================================
  // Draw Tower Editor Logic (Vertically Scrollable + Vertical Minimap Scrubber)
  // ============================================================================
  function pushTowerUndo() {
    editorUndoStack = [...editorUndoStack.slice(-24), normalizeTower(state.draftTower)]
  }

  function undoTower() {
    if (!editorUndoStack.length) return
    climbAudio.play('button')
    state.draftTower = editorUndoStack[editorUndoStack.length - 1]
    editorUndoStack = editorUndoStack.slice(0, -1)
    persist()
  }

  function scrollTowerBy(deltaRows) {
    const maxScroll = Math.max(0, state.draftTower.height - 8)
    editorScrollRow = Math.max(0, Math.min(maxScroll, editorScrollRow + deltaRows))
  }

  function pointerToTowerCell(e) {
    if (!towerCanvas) return null
    const rect = towerCanvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const col = Math.floor((x - editorMetrics.offsetX) / editorMetrics.tilePx)
    const row = Math.floor(editorScrollRow + (editorMetrics.baseBottomY - y) / editorMetrics.tilePx)
    if (col < 0 || col >= GRID_COLS || row < 1 || row >= state.draftTower.height) return null
    return { col, row }
  }

  function setDraftTile(col, row, tool) {
    if (col < 0 || col >= GRID_COLS || row < 1 || row >= state.draftTower.height) return
    if (tool === 'goal') {
      const filtered = state.draftTower.tiles.filter(([, , type]) => type !== 'goal')
      filtered.push([6, Math.max(12, Math.min(state.draftTower.height - 2, row)), 'goal', 5])
      state.draftTower = normalizeTower({
        ...state.draftTower,
        goalRow: Math.max(12, Math.min(state.draftTower.height - 2, row)),
        tiles: filtered,
      })
      return
    }
    const filtered = state.draftTower.tiles.filter(([c, r]) => !(c === col && r === row))
    if (tool === 'eraser') {
      state.draftTower = normalizeTower({ ...state.draftTower, tiles: filtered })
      return
    }
    // Cap stars at 3 per tower
    if (tool === 'star') {
      const existingStars = filtered.filter(([, , t]) => t === 'star')
      if (existingStars.length >= 3) {
        const oldest = existingStars[0]
        const idx = filtered.indexOf(oldest)
        if (idx >= 0) filtered.splice(idx, 1)
      }
    }
    const colIdx =
      tool === 'platform' ? (editorColor || 3)
        : tool === 'crumbly' ? 12
          : tool === 'moving' ? 6
            : tool === 'spring' ? 4
              : tool === 'jetpack' ? 9
                : tool === 'monster' ? (editorColor || 1)
                  : 4
    filtered.push([col, row, tool, colIdx])
    state.draftTower = normalizeTower({ ...state.draftTower, tiles: filtered })
  }

  function onTowerCanvasPointerDown(e) {
    e.preventDefault()
    const cell = pointerToTowerCell(e)
    if (!cell) return
    pushTowerUndo()
    editorPainting = true
    editorHoverCell = cell
    setDraftTile(cell.col, cell.row, editorTool)
    climbAudio.play('paint')
  }

  function onTowerCanvasPointerMove(e) {
    const cell = pointerToTowerCell(e)
    editorHoverCell = cell
    if (!editorPainting || !cell) return
    e.preventDefault()
    setDraftTile(cell.col, cell.row, editorTool)
  }

  function onTowerCanvasPointerUp() {
    if (editorPainting) {
      editorPainting = false
      persist()
    }
    minimapDragging = false
  }

  function onTowerWheel(e) {
    e.preventDefault()
    scrollTowerBy(e.deltaY > 0 ? -2.2 : 2.2)
  }

  function applyMinimapPointer(e) {
    if (!towerMinimapCanvas) return
    const rect = towerMinimapCanvas.getBoundingClientRect()
    const fracFromBottom = 1 - Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    const maxScroll = Math.max(0, state.draftTower.height - 8)
    editorScrollRow = Math.max(0, Math.min(maxScroll, fracFromBottom * state.draftTower.height - 5))
  }

  function adjustDraftSetting(key, delta) {
    climbAudio.play('button')
    const cur = state.draftTower.settings[key]
    state.draftTower = normalizeTower({
      ...state.draftTower,
      settings: {
        ...state.draftTower.settings,
        [key]: Math.max(1, Math.min(9, cur + delta)),
      },
    })
    persist()
  }

  function setDraftHeight(h) {
    climbAudio.play('button')
    state.draftTower = normalizeTower({
      ...state.draftTower,
      height: h,
      goalRow: Math.min(h - 4, Math.max(16, state.draftTower.goalRow)),
    })
    editorScrollRow = Math.min(editorScrollRow, Math.max(0, h - 8))
    persist()
  }

  function setDraftTheme(themeId) {
    climbAudio.play('button')
    state.draftTower = normalizeTower({ ...state.draftTower, theme: themeId })
    persist()
  }

  function resetDraftTower() {
    climbAudio.play('button')
    pushTowerUndo()
    state.draftTower = normalizeTower(createBlankTower(state.playerName || 'Climber'))
    editorScrollRow = 0
    persist()
    showToast('Reset tower to starter steps!')
  }

  function renderVerticalMinimap() {
    if (!towerMinimapCanvas) return
    const ctx = towerMinimapCanvas.getContext('2d')
    const w = towerMinimapCanvas.width
    const h = towerMinimapCanvas.height
    const th = CLIMB_THEMES[state.draftTower.theme] || CLIMB_THEMES.sunny
    ctx.fillStyle = th.skyMid
    ctx.fillRect(0, 0, w, h)

    const totalH = state.draftTower.height
    for (const [col, row, type, colorIdx] of state.draftTower.tiles) {
      const x = (col / GRID_COLS) * w
      const y = h - (row / totalH) * h
      ctx.fillStyle =
        type === 'star' ? '#fdd835'
          : type === 'monster' ? '#e53935'
            : type === 'spring' ? '#ff9800'
              : type === 'jetpack' ? '#00e5ff'
                : getColor(colorIdx || 3)
      ctx.fillRect(x, y - 2, Math.max(4, w / GRID_COLS + 2), 3)
    }

    // Summit line
    const gy = h - (state.draftTower.goalRow / totalH) * h
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, gy - 1, w, 3)

    // Viewport rectangle
    const visFrac = Math.min(1, (editorMetrics.visibleRows || 14) / totalH)
    const boxH = Math.max(18, visFrac * h)
    const botY = h - (editorScrollRow / totalH) * h
    ctx.strokeStyle = '#fdd835'
    ctx.lineWidth = 3
    ctx.strokeRect(2, Math.max(2, botY - boxH), w - 4, boxH)
  }

  // ============================================================================
  // Explore Actions
  // ============================================================================
  function selectExploreTab(tab) {
    climbAudio.play('button')
    exploreTab = tab
    exploreIndex = 0
    initExploreFeedSim()
  }

  function stepExplore(delta) {
    if (!filteredExplore.length) return
    climbAudio.play('button')
    exploreIndex = (safeExploreIndex + delta + filteredExplore.length) % filteredExplore.length
    initExploreFeedSim()
  }

  function toggleLike(tower) {
    climbAudio.play('button')
    const prev = state.stats[tower.id] || {}
    state.stats[tower.id] = { ...prev, liked: !prev.liked }
    persist()
  }

  function remixTower(tower) {
    climbAudio.play('button')
    state.draftTower = normalizeTower({
      ...tower,
      id: `draft-${Date.now().toString(36)}`,
      name: `${tower.name.slice(0, 16)} Remix`,
      author: state.playerName || 'Climber',
      replayInputs: null,
    })
    persist()
    openTowerEditor()
    showToast(`Loaded "${tower.name}" into Draw Tower!`)
  }

  function openShareModal(tower = null) {
    climbAudio.play('button')
    const targetTower = tower || state.draftTower
    shareCodeText = encodeShareCode({
      tower: targetTower,
      hero: { name: state.activeHeroName, grid: state.activeHero },
    })
    importCodeInput = ''
    importError = ''
    showShareModal = true
  }

  async function copyShareCode() {
    try {
      await navigator.clipboard.writeText(shareCodeText)
      climbAudio.play('star')
      showToast('Copied EDITCLIMB1 code!')
    } catch {
      showToast('Select and copy the code box!')
    }
  }

  function handleImportCode() {
    importError = ''
    try {
      const decoded = decodeShareCode(importCodeInput)
      if (decoded.hero) {
        state.activeHero = cloneGrid(decoded.hero.grid)
        state.activeHeroName = decoded.hero.name
      }
      if (decoded.tower) {
        const imported = {
          ...decoded.tower,
          heroGrid: decoded.hero ? cloneGrid(decoded.hero.grid) : cloneGrid(state.activeHero),
          createdAt: Date.now(),
          isUserTower: true,
        }
        state.publishedTowers = [imported, ...state.publishedTowers]
        state.draftTower = normalizeTower(decoded.tower)
        persist()
        showShareModal = false
        climbAudio.play('win')
        showToast(`Imported "${imported.name}"!`)
        openExplore('mine')
        return
      }
      persist()
      showShareModal = false
      climbAudio.play('win')
      showToast('Imported climber!')
    } catch (err) {
      importError = err?.message || 'Invalid EDITCLIMB1 code'
    }
  }

  // ============================================================================
  // Touch & Keyboard Controls
  // ============================================================================
  function onLeftPadDown(e) {
    e.preventDefault()
    touchLeftIds.add(e.pointerId)
    updateSteerFlags()
  }

  function onLeftPadUp(e) {
    touchLeftIds.delete(e.pointerId)
    updateSteerFlags()
  }

  function onRightPadDown(e) {
    e.preventDefault()
    touchRightIds.add(e.pointerId)
    updateSteerFlags()
  }

  function onRightPadUp(e) {
    touchRightIds.delete(e.pointerId)
    updateSteerFlags()
  }

  function onKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return
    if (screen === 'play') {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault()
        keyLeft = true
        updateSteerFlags()
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault()
        keyRight = true
        updateSteerFlags()
      } else if (e.code === 'Space' && playPhase === 'ready') {
        e.preventDefault()
        playPhase = 'running'
      } else if (e.code === 'KeyR') {
        e.preventDefault()
        resetPlayAttempt(false)
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault()
        if (playPhase === 'running') playPhase = 'paused'
        else if (playPhase === 'paused') playPhase = 'running'
      }
    } else if (screen === 'explore' && exploreView === 'feed') {
      if (e.code === 'ArrowRight') stepExplore(1)
      else if (e.code === 'ArrowLeft') stepExplore(-1)
    }
  }

  function onKeyUp(e) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      keyLeft = false
      updateSteerFlags()
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      keyRight = false
      updateSteerFlags()
    }
  }

  // ============================================================================
  // Main 60fps Animation Loop (50 Hz Fixed Physics Substeps)
  // ============================================================================
  function resizeCanvasToDisplaySize(canvas) {
    if (!canvas) return null
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(10, Math.round(rect.width))
    const h = Math.max(10, Math.round(rect.height))
    const targetW = Math.round(w * dpr)
    const targetH = Math.round(h * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    return { ctx, width: w, height: h }
  }

  function loop(nowMs) {
    const rawDt = lastFrameMs ? Math.min(0.06, (nowMs - lastFrameMs) / 1000) : 0.016
    lastFrameMs = nowMs
    animTime += rawDt

    if (screen === 'title' && titleSim) {
      accumulator += rawDt
      while (accumulator >= DT) {
        accumulator -= DT
        titleSim.step(0)
        if (titleSim.status !== 'playing') {
          initTitleDemo()
          break
        }
      }
    } else if (screen === 'play' && playSim) {
      if (playPhase === 'running') {
        accumulator += rawDt
        while (accumulator >= DT) {
          accumulator -= DT
          const events = playSim.step(currentSteerInput())
          if (ghostSim && ghostSim.status === 'playing') {
            ghostSim.step(0)
          }
          if (events.includes('bounce')) climbAudio.play('bounce')
          if (events.includes('spring')) climbAudio.play('spring')
          if (events.includes('crumble')) {
            climbAudio.play('crumble')
            for (const ce of playSim.crumbledEvents) {
              debris = [...debris, ...createCrumbleShards(ce.x, ce.y, ce.colorIdx)]
            }
          }
          if (events.includes('jetpack')) climbAudio.play('jetpack')
          if (events.includes('star')) climbAudio.play('star')
          debris = stepDebris(debris, DT)

          if (playSim.status === 'crashed') {
            handlePlayCrash()
            break
          }
          if (playSim.status === 'won') {
            handlePlayWin()
            break
          }
        }
        syncPlayHud()
      } else {
        debris = stepDebris(debris, rawDt)
      }
    } else if (screen === 'replay' && replaySim) {
      if (!replayPaused && !replayFinished) {
        accumulator += rawDt * replaySpeed
        while (accumulator >= DT) {
          accumulator -= DT
          const events = replaySim.step(0)
          if (events.includes('bounce')) climbAudio.play('bounce')
          if (events.includes('spring')) climbAudio.play('spring')
          if (events.includes('jetpack')) climbAudio.play('jetpack')
          if (events.includes('star')) climbAudio.play('star')
          if (events.includes('win')) climbAudio.play('win')
          replayCurrentTick = replaySim.tick
          if (replaySim.status !== 'playing') {
            replayFinished = true
            break
          }
        }
      }
    } else if (screen === 'explore' && exploreView === 'feed' && exploreSim) {
      if (exploreSim.status !== 'playing') {
        explorePauseTimer += rawDt
        if (explorePauseTimer > 1.2) {
          initExploreFeedSim()
        }
      } else {
        accumulator += rawDt
        while (accumulator >= DT) {
          accumulator -= DT
          exploreSim.step(0)
          if (exploreSim.status !== 'playing') break
        }
      }
    }

    // Render active canvas
    if (screen === 'title' || screen === 'play' || screen === 'replay' || screen === 'explore') {
      const target = resizeCanvasToDisplaySize(mainCanvas)
      if (target) {
        const { ctx, width, height } = target
        if (screen === 'title' && titleSim) {
          renderClimbWorld(ctx, {
            width,
            height,
            sim: titleSim,
            heroGrid: state.activeHero,
            timeSec: animTime,
          })
        } else if (screen === 'play' && playSim) {
          renderClimbWorld(ctx, {
            width,
            height,
            sim: playSim,
            ghostSim: state.settings.ghost ? ghostSim : null,
            heroGrid: state.activeHero,
            debris,
            timeSec: animTime,
          })
        } else if (screen === 'replay' && replaySim) {
          renderClimbWorld(ctx, {
            width,
            height,
            sim: replaySim,
            heroGrid: replayHeroGrid || state.activeHero,
            timeSec: animTime,
          })
        } else if (screen === 'explore' && exploreSim) {
          renderClimbWorld(ctx, {
            width,
            height,
            sim: exploreSim,
            heroGrid: currentExploreTower?.heroGrid || state.activeHero,
            timeSec: animTime,
          })
        }
      }
    } else if (screen === 'hero' && heroPreviewCanvas) {
      const target = resizeCanvasToDisplaySize(heroPreviewCanvas)
      if (target) {
        const { ctx, width, height } = target
        ctx.fillStyle = '#8fdcf6'
        ctx.fillRect(0, 0, width, height)
        ctx.fillStyle = '#8fd14f'
        ctx.fillRect(0, height - 22, width, 22)
        ctx.fillStyle = '#4f9a2f'
        ctx.fillRect(0, height - 22, width, 5)
        const hopPhase = Math.abs(Math.sin(animTime * 4.2))
        const footY = height - 22 - hopPhase * 42
        const squash = hopPhase < 0.14 ? (0.14 - hopPhase) * 6 : 0
        drawClimber(ctx, state.activeHero, width * 0.5, footY, 68, {
          facing: Math.sin(animTime * 1.4) >= 0 ? 1 : -1,
          squash,
          timeSec: animTime,
        })
      }
    } else if (screen === 'tower' && towerCanvas) {
      const target = resizeCanvasToDisplaySize(towerCanvas)
      if (target) {
        editorMetrics = renderTowerEditor(target.ctx, {
          width: target.width,
          height: target.height,
          tower: state.draftTower,
          scrollRow: editorScrollRow,
          hoverCell: editorHoverCell,
          timeSec: animTime,
        })
        renderVerticalMinimap()
      }
    }

    rafId = requestAnimationFrame(loop)
  }

  onMount(async () => {
    initTitleDemo()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('pointerup', onHeroGridPointerUp)
    window.addEventListener('pointerup', onTowerCanvasPointerUp)
    await tick()
    rafId = requestAnimationFrame(loop)
  })

  onDestroy(() => {
    clearTimers()
    if (rafId) cancelAnimationFrame(rafId)
    if (toastTimer) clearTimeout(toastTimer)
    climbAudio.stopMusic()
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('pointerup', onHeroGridPointerUp)
      window.removeEventListener('pointerup', onTowerCanvasPointerUp)
    }
  })
</script>

<div class="editclimb-root">
  <!-- Main World Canvas (Title, Play, Replay, Explore) -->
  {#if screen === 'title' || screen === 'play' || screen === 'replay' || screen === 'explore'}
    <canvas
      class="world-canvas"
      bind:this={mainCanvas}
      on:pointerdown={() => {
        if (screen === 'play' && playPhase === 'ready') playPhase = 'running'
      }}
    ></canvas>
  {/if}

  <!-- ====================================================================== -->
  <!-- TITLE SCREEN                                                           -->
  <!-- ====================================================================== -->
  {#if screen === 'title'}
    <div class="overlay-layer">
      <div class="top-strip">
        <div class="name-chip">
          <span class="chip-label">CLIMBER</span>
          <input
            class="name-input"
            type="text"
            maxlength="18"
            bind:value={state.playerName}
            on:change={persist}
            aria-label="Climber name"
          />
        </div>
        <div class="badge-pill">🏔️ {clearedPresetsCount}/{PRESET_TOWERS.length} TOWERS • ★ {totalStarsEarned}</div>
        <div class="toggle-group">
          <button class="ed-btn ed-xs" class:btn-green={state.settings.sound} class:btn-slate={!state.settings.sound} on:click={toggleSound}>
            {state.settings.sound ? '🔊 SFX' : '🔇 SFX'}
          </button>
          <button class="ed-btn ed-xs" class:btn-purple={state.settings.music} class:btn-slate={!state.settings.music} on:click={toggleMusic}>
            {state.settings.music ? '🎵 MUSIC' : '🎵 OFF'}
          </button>
          <button class="ed-btn ed-xs" class:btn-cyan={state.settings.ghost} class:btn-slate={!state.settings.ghost} on:click={toggleGhost}>
            {state.settings.ghost ? '👻 GHOST' : '👻 OFF'}
          </button>
        </div>
      </div>

      <div class="title-center">
        <h1 class="ed-title">EDITCLIMB</h1>
        <div class="ed-subtitle">DRAW HEROES • BUILD TOWERS • BOUNCE TO THE SUMMIT!</div>
        <div class="title-actions">
          <button class="ed-btn ed-xl btn-green" on:click={() => startPlayTower(PRESET_TOWERS[0], { returnTo: 'title' })}>
            ▶ PLAY
          </button>
          <div class="title-row">
            <button class="ed-btn ed-md btn-orange" on:click={openHeroEditor}>🎨 DRAW HERO</button>
            <button class="ed-btn ed-md btn-blue" on:click={openTowerEditor}>🗼 DRAW TOWER</button>
            <button class="ed-btn ed-md btn-purple" on:click={() => openExplore('all')}>🌎 EXPLORE</button>
            <button class="ed-btn ed-md btn-cyan" on:click={openLastReplay}>🎬 REPLAY</button>
          </div>
        </div>
      </div>

      <div class="bottom-hint">
        MOVE WITH ◀ ▶ / A D OR TOUCH PADS • WRAP AROUND SCREEN EDGES! • HERO: {state.activeHeroName}
      </div>
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- PLAY SCREEN                                                            -->
  <!-- ====================================================================== -->
  {#if screen === 'play'}
    <div class="overlay-layer">
      <div class="play-hud">
        <div class="hud-left">
          <button
            class="ed-btn ed-xs btn-slate"
            on:click={() => {
              climbAudio.play('button')
              clearTimers()
              clearInputs()
              if (playReturnScreen === 'tower') openTowerEditor()
              else if (playReturnScreen === 'explore') openExplore(exploreTab)
              else goTitle()
            }}
          >
            ◀ BACK
          </button>
          <div class="hud-tag">{activeTower.name}</div>
        </div>

        <div class="hud-progress-wrap">
          <div class="progress-track">
            <div class="progress-fill" style="width:{hudProgress}%"></div>
          </div>
          <span class="progress-pct">{hudProgress}%</span>
        </div>

        <div class="hud-right">
          {#if hudJetpack}
            <div class="hud-tag jet">🚀 JETPACK!</div>
          {/if}
          <div class="star-slots" aria-label="Stars collected">
            {#each Array(Math.max(1, hudTotalStars)) as _, i}
              <span class="star-slot" class:earned={i < hudStars}>★</span>
            {/each}
          </div>
          <div class="hud-tag timer">⏱ {hudTime}s</div>
          <button class="ed-btn ed-xs" class:btn-cyan={state.settings.ghost} class:btn-slate={!state.settings.ghost} on:click={toggleGhost}>
            👻
          </button>
          <button class="ed-btn ed-xs btn-orange" on:click={() => resetPlayAttempt(false)}>↻</button>
          <button
            class="ed-btn ed-xs btn-blue"
            on:click={() => {
              climbAudio.play('button')
              if (playPhase === 'running') playPhase = 'paused'
              else if (playPhase === 'paused') playPhase = 'running'
            }}
          >
            {playPhase === 'paused' ? '▶' : '⏸'}
          </button>
        </div>
      </div>

      {#if playPhase === 'ready'}
        <div class="ready-banner">
          <div class="ed-outline-msg">PRESS ◀ ▶ OR TAP TO CLIMB!</div>
        </div>
      {/if}

      <!-- Big iPad / Touch Steering Pads -->
      <div class="touch-steer-bar">
        <button
          class="steer-pad"
          class:pressed={leftPressed}
          on:pointerdown={onLeftPadDown}
          on:pointerup={onLeftPadUp}
          on:pointercancel={onLeftPadUp}
          on:pointerleave={onLeftPadUp}
        >
          ◀ LEFT
        </button>
        <button
          class="steer-pad"
          class:pressed={rightPressed}
          on:pointerdown={onRightPadDown}
          on:pointerup={onRightPadUp}
          on:pointercancel={onRightPadUp}
          on:pointerleave={onRightPadUp}
        >
          RIGHT ▶
        </button>
      </div>
    </div>

    {#if playPhase === 'paused'}
      <div class="modal-backdrop">
        <div class="ed-sheet compact-sheet">
          <h2 class="sheet-title">CLIMB PAUSED</h2>
          <p class="sheet-sub">{activeTower.name} • Height {hudProgress}%</p>
          <div class="sheet-btn-grid">
            <button class="ed-btn ed-md btn-green span-2" on:click={() => (playPhase = 'running')}>▶ RESUME</button>
            <button class="ed-btn ed-md btn-orange" on:click={() => resetPlayAttempt(false)}>↻ RESTART</button>
            <button class="ed-btn ed-md btn-slate" on:click={goTitle}>🏠 TITLE</button>
          </div>
        </div>
      </div>
    {/if}

    {#if showGameOverModal && playPhase === 'crashed'}
      <div class="modal-backdrop">
        <div class="ed-sheet compact-sheet">
          <h2 class="sheet-title crash-title">
            {playSim?.crashReason === 'monster' ? '💥 OUCH! MONSTER!' : '⬇️ WHOA, FELL DOWN!'}
          </h2>
          <p class="sheet-sub">
            {activeTower.name} • Reached <strong>{hudProgress}%</strong> • ★ {hudStars}/{hudTotalStars}
          </p>
          <div class="sheet-btn-grid">
            <button class="ed-btn ed-md btn-green span-2" on:click={() => resetPlayAttempt(false)}>↻ TRY AGAIN</button>
            <button
              class="ed-btn ed-md btn-cyan"
              on:click={() => openReplay(activeTower, playSim.getReplayRle(), state.activeHero, 'play')}
            >
              🎬 REPLAY
            </button>
            <button
              class="ed-btn ed-md btn-blue"
              on:click={() => (playingCustomDraft ? openTowerEditor() : openExplore('all'))}
            >
              {playingCustomDraft ? '🛠 EDITOR' : '🌎 EXPLORE'}
            </button>
          </div>
        </div>
      </div>
    {/if}

    {#if showGameOverModal && playPhase === 'won'}
      <div class="modal-backdrop">
        <div class="ed-sheet compact-sheet">
          <h2 class="sheet-title win-title">🏔️ SUMMIT REACHED! 🏔️</h2>
          <div class="win-stars">
            {#each Array(Math.max(1, hudTotalStars)) as _, i}
              <span class="win-star" class:earned={i < hudStars}>★</span>
            {/each}
          </div>
          <p class="sheet-sub">
            {activeTower.name} • Time: <strong>{hudTime}s</strong> • +2 Homework Stars! ★
          </p>
          <div class="sheet-btn-grid">
            {#if playingCustomDraft}
              <button class="ed-btn ed-md btn-green span-2" on:click={publishCustomDraft}>
                🌎 PUBLISH TOWER TO EXPLORE!
              </button>
            {:else}
              <button class="ed-btn ed-md btn-green span-2" on:click={nextPresetTower}>
                ▶ NEXT TOWER
              </button>
            {/if}
            <button
              class="ed-btn ed-md btn-cyan"
              on:click={() => openReplay(activeTower, playSim.getReplayRle(), state.activeHero, 'play')}
            >
              🎬 WATCH REPLAY
            </button>
            <button class="ed-btn ed-md btn-orange" on:click={() => resetPlayAttempt(false)}>↻ PLAY AGAIN</button>
            <button
              class="ed-btn ed-md btn-blue"
              on:click={() => (playingCustomDraft ? openTowerEditor() : openExplore('all'))}
            >
              {playingCustomDraft ? '🛠 EDITOR' : '🌎 EXPLORE'}
            </button>
            <button class="ed-btn ed-md btn-slate" on:click={goTitle}>🏠 TITLE</button>
          </div>
        </div>
      </div>
    {/if}
  {/if}

  <!-- ====================================================================== -->
  <!-- REPLAY SCREEN                                                          -->
  <!-- ====================================================================== -->
  {#if screen === 'replay' && replayTower}
    <div class="overlay-layer">
      <div class="play-hud">
        <div class="hud-left">
          <button
            class="ed-btn ed-xs btn-slate"
            on:click={() => {
              climbAudio.play('button')
              if (replayReturnScreen === 'explore') openExplore(exploreTab)
              else goTitle()
            }}
          >
            ◀ BACK
          </button>
          <span class="replay-blink">● REPLAY</span>
          <div class="hud-tag">{replayTower.name}</div>
        </div>
        <div class="hud-right">
          <div class="hud-tag timer">⏱ {(replayCurrentTick * DT).toFixed(2)}s</div>
          <button class="ed-btn ed-xs btn-green" on:click={() => startPlayTower(replayTower, { returnTo: 'explore' })}>
            ▶ CLIMB THIS
          </button>
        </div>
      </div>

      <div class="replay-bottom">
        <div class="scrubber-row">
          <input
            class="replay-scrubber"
            type="range"
            min="0"
            max={replayMaxTick}
            value={replayCurrentTick}
            on:input={(e) => seekReplay(Number(e.currentTarget.value))}
          />
          <span class="scrubber-pct">{Math.min(100, Math.round((replayCurrentTick / replayMaxTick) * 100))}%</span>
        </div>
        <div class="replay-actions">
          <button class="ed-btn ed-sm btn-blue" on:click={toggleReplayPause}>
            {replayFinished ? '↻ REPLAY' : replayPaused ? '▶ PLAY' : '⏸ PAUSE'}
          </button>
          <button class="ed-btn ed-sm btn-orange" on:click={cycleReplaySpeed}>SPEED {replaySpeed}x</button>
          <button class="ed-btn ed-sm btn-purple" on:click={() => openShareModal(replayTower)}>🔗 SHARE</button>
        </div>
      </div>
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- DRAW HERO EDITOR (12x12)                                               -->
  <!-- ====================================================================== -->
  {#if screen === 'hero'}
    <div class="hero-editor-screen">
      <div class="editor-topbar">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>◀ BACK</button>
        <input
          class="name-input dark-input"
          type="text"
          maxlength="18"
          bind:value={heroSaveName}
          placeholder="Hero name"
          aria-label="Hero name"
        />
        <button class="ed-btn ed-xs btn-green" on:click={saveCustomHero}>💾 SAVE</button>
        <button class="ed-btn ed-xs btn-purple" on:click={() => (showHeroPresets = true)}>🎨 PRESETS</button>
        <button class="ed-btn ed-xs btn-blue" on:click={flipHeroH}>⇄ FLIP H</button>
        <button class="ed-btn ed-xs btn-blue" on:click={flipHeroV}>⇅ FLIP V</button>
        <button class="ed-btn ed-xs btn-orange" on:click={undoHero} disabled={!heroUndoStack.length}>↶ UNDO</button>
        <button class="ed-btn ed-xs btn-red" on:click={clearHero}>🗑 CLEAR</button>
      </div>

      <div class="hero-workspace">
        <div class="crayon-palette" role="group" aria-label="Crayon palette">
          {#each UI_ORDER as idx}
            <button
              class="crayon-btn"
              class:selected={selectedHeroColor === idx}
              title={COLOR_NAMES[idx]}
              on:click={() => {
                selectedHeroColor = idx
                climbAudio.play('button')
              }}
            >
              {@html CRAYON_SVGS[idx]}
            </button>
          {/each}
        </div>

        <div class="hero-grid-shell">
          <div
            class="hero-grid"
            on:pointerdown={onHeroGridPointerDown}
            on:pointermove={onHeroGridPointerMove}
            role="application"
            aria-label="12 by 12 climber pixel editor"
          >
            {#each state.activeHero as row, r}
              {#each row as cell, c}
                <div
                  class="hero-cell"
                  class:checker={(r + c) % 2 === 1}
                  style={cell ? `background:${COLORS[cell]};box-shadow:inset 0 0 0 1px rgba(0,0,0,0.22);` : ''}
                ></div>
              {/each}
            {/each}
          </div>
        </div>

        <div class="hero-preview-col">
          <div class="preview-card">
            <div class="preview-label">LIVE HOP PREVIEW</div>
            <canvas class="hero-preview-canvas" width="160" height="140" bind:this={heroPreviewCanvas}></canvas>
            <div class="preview-color-tag">TOOL: {COLOR_NAMES[selectedHeroColor]}</div>
          </div>
          <button
            class="ed-btn ed-md btn-green"
            on:click={() => {
              persist()
              startPlayTower(PRESET_TOWERS[0], { returnTo: 'hero' })
            }}
          >
            🏔️ TEST CLIMB!
          </button>
        </div>
      </div>

      {#if showHeroPresets}
        <div class="modal-backdrop" role="presentation" on:click|self={() => (showHeroPresets = false)}>
          <div class="ed-sheet gallery-sheet">
            <div class="sheet-head">
              <h2 class="sheet-title">CLIMBER GALLERY</h2>
              <button class="ed-btn ed-xs btn-slate" on:click={() => (showHeroPresets = false)}>✕</button>
            </div>
            <div class="hero-gallery-grid">
              {#each state.savedHeroes as hero}
                <button class="hero-card saved-card" on:click={() => selectPresetHero(hero)}>
                  <div class="hero-thumb">{@html heroThumbSvg(hero.grid)}</div>
                  <span>{hero.name}</span>
                </button>
              {/each}
              {#each PRESET_CLIMBERS as hero}
                <button class="hero-card" on:click={() => selectPresetHero(hero)}>
                  <div class="hero-thumb">{@html heroThumbSvg(hero.grid)}</div>
                  <span>{hero.name}</span>
                </button>
              {/each}
            </div>
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- DRAW TOWER EDITOR (12 x HEIGHT VERTICALLY SCROLLABLE)                  -->
  <!-- ====================================================================== -->
  {#if screen === 'tower'}
    <div class="tower-editor-screen">
      <div class="editor-topbar tower-top">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>◀ BACK</button>
        <input
          class="name-input tower-name-input"
          type="text"
          maxlength="24"
          bind:value={state.draftTower.name}
          on:change={persist}
          aria-label="Tower name"
        />
        <button class="ed-btn ed-xs btn-blue" on:click={() => (showTowerSettings = !showTowerSettings)}>
          ⚙ SETTINGS
        </button>
        <button class="ed-btn ed-xs btn-orange" on:click={undoTower} disabled={!editorUndoStack.length}>
          ↶ UNDO
        </button>
        <button
          class="ed-btn ed-xs btn-green"
          on:click={() => startPlayTower(state.draftTower, { isCustomDraft: true, returnTo: 'tower' })}
        >
          ▶ PLAYTEST
        </button>
        <button
          class="ed-btn ed-xs"
          class:btn-purple={draftIsVerified}
          class:btn-gray={!draftIsVerified}
          on:click={publishCustomDraft}
        >
          {draftIsVerified ? '🌎 PUBLISH' : '🔒 BEAT TO PUBLISH'}
        </button>
        <button class="ed-btn ed-xs btn-cyan" on:click={() => openShareModal(state.draftTower)}>🔗 SHARE</button>
      </div>

      <div class="tower-canvas-wrap">
        <canvas
          class="tower-canvas"
          bind:this={towerCanvas}
          on:pointerdown={onTowerCanvasPointerDown}
          on:pointermove={onTowerCanvasPointerMove}
          on:pointerleave={() => (editorHoverCell = null)}
          on:wheel={onTowerWheel}
        ></canvas>

        <!-- Vertical Minimap Scrubber + Up/Down Arrows -->
        <div class="vertical-minimap-rail">
          <button class="ed-btn ed-xs btn-blue" on:click={() => scrollTowerBy(5)} aria-label="Scroll up">▲</button>
          <canvas
            class="tower-minimap"
            width="42"
            height="220"
            bind:this={towerMinimapCanvas}
            on:pointerdown={(e) => {
              e.preventDefault()
              minimapDragging = true
              applyMinimapPointer(e)
            }}
            on:pointermove={(e) => {
              if (minimapDragging) applyMinimapPointer(e)
            }}
          ></canvas>
          <button class="ed-btn ed-xs btn-blue" on:click={() => scrollTowerBy(-5)} aria-label="Scroll down">▼</button>
          <div class="row-tag">R{Math.round(editorScrollRow)}</div>
        </div>

        {#if showTowerSettings}
          <div class="settings-drawer">
            <div class="stepper-row">
              <div class="stepper">
                <span class="step-lbl">GRAVITY</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('gravity', -1)}>-</button>
                <span class="step-val">{state.draftTower.settings.gravity}</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('gravity', 1)}>+</button>
              </div>
              <div class="stepper">
                <span class="step-lbl">BOUNCE</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('bounce', -1)}>-</button>
                <span class="step-val">{state.draftTower.settings.bounce}</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('bounce', 1)}>+</button>
              </div>
              <div class="stepper">
                <span class="step-lbl">SPEED</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('speed', -1)}>-</button>
                <span class="step-val">{state.draftTower.settings.speed}</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('speed', 1)}>+</button>
              </div>
            </div>
            <div class="theme-row">
              <span class="step-lbl">HEIGHT:</span>
              {#each HEIGHT_OPTIONS as h}
                <button class="mini-pill" class:active={state.draftTower.height === h} on:click={() => setDraftHeight(h)}>
                  {h} ROWS
                </button>
              {/each}
            </div>
            <div class="theme-row">
              <span class="step-lbl">THEME:</span>
              {#each THEME_ORDER as th}
                <button class="mini-pill" class:active={state.draftTower.theme === th} on:click={() => setDraftTheme(th)}>
                  {CLIMB_THEMES[th].name}
                </button>
              {/each}
              <button class="mini-pill danger-pill" on:click={resetDraftTower}>RESET STEPS</button>
            </div>
          </div>
        {/if}
      </div>

      <div class="tower-dock">
        <div class="tool-dock-row">
          <div class="tool-pills">
            {#each TOWER_TOOLS as t}
              <button
                class="tool-pill"
                class:active={editorTool === t.id}
                style="--tcol:{t.color}"
                on:click={() => {
                  editorTool = t.id
                  climbAudio.play('button')
                }}
              >
                <span>{t.icon}</span>
                <span class="tool-label">{t.label}</span>
              </button>
            {/each}
          </div>

          <div class="plat-swatches" title="Platform & Monster Crayon Color">
            {#each UI_ORDER.filter((i) => i !== ERASER) as idx}
              <button
                class="mini-crayon"
                class:selected={editorColor === idx}
                style="background:{COLORS[idx]}"
                title="Color: {COLOR_NAMES[idx]}"
                on:click={() => {
                  editorColor = idx
                  if (editorTool === 'eraser') editorTool = 'platform'
                  climbAudio.play('button')
                }}
              ></button>
            {/each}
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- EXPLORE (EDITBIRD WORLD VERTICAL LIVE FEED + GRID)                     -->
  <!-- ====================================================================== -->
  {#if screen === 'explore'}
    <div
      class="overlay-layer"
      role="region"
      aria-label="Explore towers"
      on:touchstart={(e) => { touchStartX = e.changedTouches[0]?.clientX ?? null }}
      on:touchend={(e) => {
        if (exploreView !== 'feed' || touchStartX === null) return
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX
        if (Math.abs(dx) > 48) stepExplore(dx < 0 ? 1 : -1)
        touchStartX = null
      }}
    >
      <div class="explore-top">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>◀ BACK</button>
        <div class="tab-group">
          <button class="ed-btn ed-xs" class:btn-blue={exploreTab === 'all'} class:btn-slate={exploreTab !== 'all'} on:click={() => selectExploreTab('all')}>ALL</button>
          <button class="ed-btn ed-xs" class:btn-orange={exploreTab === 'featured'} class:btn-slate={exploreTab !== 'featured'} on:click={() => selectExploreTab('featured')}>FEATURED</button>
          <button class="ed-btn ed-xs" class:btn-purple={exploreTab === 'mine'} class:btn-slate={exploreTab !== 'mine'} on:click={() => selectExploreTab('mine')}>MY TOWERS</button>
        </div>
        <div class="tab-group">
          <button class="ed-btn ed-xs btn-cyan" on:click={() => openShareModal(currentExploreTower)}>🔗 SHARE/IMPORT</button>
          <button class="ed-btn ed-xs btn-green" on:click={() => (exploreView = exploreView === 'feed' ? 'grid' : 'feed')}>
            {exploreView === 'feed' ? '▦ GRID' : '▶ FEED'}
          </button>
        </div>
      </div>

      {#if exploreView === 'feed'}
        {#if currentExploreTower}
          <div class="feed-body">
            <button class="feed-nav prev" on:click={() => stepExplore(-1)} aria-label="Previous tower">◀</button>
            <button class="feed-nav next" on:click={() => stepExplore(1)} aria-label="Next tower">▶</button>

            <div class="feed-rail">
              <button
                class="rail-btn"
                class:liked={state.stats[currentExploreTower.id]?.liked}
                on:click={() => toggleLike(currentExploreTower)}
              >
                <span class="rail-ico">{state.stats[currentExploreTower.id]?.liked ? '♥' : '♡'}</span>
                <span class="rail-lbl">LIKE</span>
              </button>
              <button
                class="rail-btn"
                on:click={() => openReplay(currentExploreTower, currentExploreTower.replayInputs, currentExploreTower.heroGrid, 'explore')}
              >
                <span class="rail-ico">🎬</span>
                <span class="rail-lbl">REPLAY</span>
              </button>
              <button class="rail-btn" on:click={() => remixTower(currentExploreTower)}>
                <span class="rail-ico">🛠</span>
                <span class="rail-lbl">REMIX</span>
              </button>
              <button class="rail-btn" on:click={() => openShareModal(currentExploreTower)}>
                <span class="rail-ico">🔗</span>
                <span class="rail-lbl">SHARE</span>
              </button>
            </div>

            <div class="feed-footer">
              <div class="feed-meta">
                <div class="feed-badges">
                  <span class="diff-pill diff-{currentExploreTower.difficulty.toLowerCase()}">{currentExploreTower.difficulty}</span>
                  <span class="meta-pill">{CLIMB_THEMES[currentExploreTower.theme]?.name || 'Sunny Sky'}</span>
                  <span class="meta-pill">SUMMIT R{currentExploreTower.goalRow}</span>
                </div>
                <h2 class="feed-stage-title">{currentExploreTower.name}</h2>
                <div class="feed-sub">
                  by {currentExploreTower.author}
                  {#if state.stats[currentExploreTower.id]?.bestStars}
                    • ★ {state.stats[currentExploreTower.id].bestStars}/3
                  {/if}
                  • {safeExploreIndex + 1}/{filteredExplore.length}
                </div>
              </div>
              <button
                class="ed-btn ed-lg btn-green"
                on:click={() => startPlayTower(currentExploreTower, { returnTo: 'explore' })}
              >
                ▶ CLIMB!
              </button>
            </div>
          </div>
        {:else}
          <div class="empty-explore">
            <div class="ed-sheet compact-sheet">
              <h2 class="sheet-title">NO TOWERS YET!</h2>
              <p class="sheet-sub">Build a tower in Draw Tower, reach its summit, and publish it here!</p>
              <button class="ed-btn ed-md btn-blue" on:click={openTowerEditor}>🗼 OPEN DRAW TOWER</button>
            </div>
          </div>
        {/if}
      {:else}
        <div class="explore-grid-sheet">
          <div class="grid-head">
            <strong>{exploreTab.toUpperCase()} TOWERS</strong>
            <span class="grid-count">{filteredExplore.length} towers</span>
          </div>
          <div class="stage-grid">
            {#each filteredExplore as tw, idx}
              <div class="stage-grid-card">
                <div class="grid-card-banner" style="background:{CLIMB_THEMES[tw.theme]?.skyTop || '#2a9df4'}">
                  <span class="diff-pill diff-{tw.difficulty.toLowerCase()}">{tw.difficulty}</span>
                  <span class="grid-stars">
                    {'★'.repeat(state.stats[tw.id]?.bestStars || 0)}{'☆'.repeat(Math.max(0, 3 - (state.stats[tw.id]?.bestStars || 0)))}
                  </span>
                </div>
                <div class="grid-card-body">
                  <div class="grid-card-title">{tw.name}</div>
                  <div class="grid-card-meta">
                    by {tw.author} • R{tw.goalRow}
                    {#if state.stats[tw.id]?.bestPct}
                      • Best {state.stats[tw.id].bestPct}%
                    {/if}
                  </div>
                  <div class="grid-card-actions">
                    <button class="ed-btn ed-xs btn-green" on:click={() => startPlayTower(tw, { returnTo: 'explore' })}>▶ CLIMB</button>
                    <button
                      class="ed-btn ed-xs btn-cyan"
                      on:click={() => {
                        exploreIndex = idx
                        exploreView = 'feed'
                        initExploreFeedSim()
                      }}
                    >
                      🎬 VIEW
                    </button>
                    <button class="ed-btn ed-xs btn-blue" on:click={() => remixTower(tw)}>🛠</button>
                  </div>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- SHARE / IMPORT MODAL                                                   -->
  <!-- ====================================================================== -->
  {#if showShareModal}
    <div class="modal-backdrop" role="presentation" on:click|self={() => (showShareModal = false)}>
      <div class="ed-sheet share-sheet">
        <div class="sheet-head">
          <h2 class="sheet-title">SHARE / IMPORT TOWER</h2>
          <button class="ed-btn ed-xs btn-slate" on:click={() => (showShareModal = false)}>✕</button>
        </div>
        <label class="share-label">
          YOUR EDITCLIMB1 CODE (INCLUDES TOWER + CLIMBER):
          <textarea class="share-box" rows="3" readonly value={shareCodeText}></textarea>
        </label>
        <button class="ed-btn ed-sm btn-blue" on:click={copyShareCode}>📋 COPY SHARE CODE</button>

        <hr class="sheet-divider" />

        <label class="share-label">
          PASTE A FRIEND'S EDITCLIMB1:... CODE:
          <textarea class="share-box" rows="3" bind:value={importCodeInput} placeholder="EDITCLIMB1:..."></textarea>
        </label>
        {#if importError}
          <div class="import-error">{importError}</div>
        {/if}
        <button class="ed-btn ed-sm btn-green" on:click={handleImportCode}>⬇ IMPORT TOWER</button>
      </div>
    </div>
  {/if}

  {#if toastMsg}
    <div class="ed-toast">{toastMsg}</div>
  {/if}
</div>

<style>
  @font-face {
    font-family: 'Pixelify Sans';
    src: url('../assets/fonts/PixelifySans-Bold.ttf') format('truetype');
    font-weight: 700;
    font-style: normal;
    font-display: swap;
  }

  .editclimb-root {
    position: relative;
    width: 100%;
    max-width: 1040px;
    height: clamp(540px, 76dvh, 690px);
    margin: 0 auto;
    border-radius: 22px;
    border: 4px solid #ffffff;
    box-shadow: 0 14px 36px rgba(15, 23, 42, 0.24);
    overflow: hidden;
    background: #8fdcf6;
    font-family: 'Pixelify Sans', system-ui, -apple-system, sans-serif;
    color: #ffffff;
    user-select: none;
    -webkit-user-select: none;
    box-sizing: border-box;
    text-align: left;
  }

  .editclimb-root :global(*) { box-sizing: border-box; }

  .world-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }

  .overlay-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 10px 14px;
    z-index: 5;
  }

  /* EditBird 2 Chunky White-Edged 3D Buttons */
  .ed-btn {
    pointer-events: auto;
    font-family: 'Pixelify Sans', sans-serif;
    font-weight: 700;
    color: #ffffff;
    border: 4px solid #ffffff;
    border-bottom-width: 8px;
    border-radius: 16px;
    cursor: pointer;
    letter-spacing: 0.03em;
    text-shadow:
      -2px -2px 0 rgba(0, 0, 0, 0.35),
      2px -2px 0 rgba(0, 0, 0, 0.35),
      -2px 2px 0 rgba(0, 0, 0, 0.35),
      2px 2px 0 rgba(0, 0, 0, 0.35);
    transition: transform 0.08s ease, filter 0.1s ease;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
  }

  .ed-btn:hover:not(:disabled) { filter: brightness(1.07); }
  .ed-btn:active:not(:disabled) { transform: translateY(3px); border-bottom-width: 5px; }
  .ed-btn:disabled { opacity: 0.5; cursor: not-allowed; }

  .ed-xl { font-size: 1.7rem; padding: 10px 44px; }
  .ed-lg { font-size: 1.3rem; padding: 10px 26px; }
  .ed-md { font-size: 1.02rem; padding: 8px 16px; }
  .ed-sm { font-size: 0.88rem; padding: 6px 12px; border-width: 3px; border-bottom-width: 6px; border-radius: 13px; }
  .ed-xs { font-size: 0.8rem; padding: 4px 10px; border-width: 3px; border-bottom-width: 5px; border-radius: 11px; }

  .btn-green { background: #5cc14f; }
  .btn-blue { background: #29a3f2; }
  .btn-orange { background: #ff9800; }
  .btn-purple { background: #9c27b0; }
  .btn-cyan { background: #00bcd4; }
  .btn-red { background: #e53935; }
  .btn-slate { background: #546e7a; }
  .btn-gray { background: #90a4ae; }

  /* Title Screen */
  .top-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    pointer-events: auto;
  }

  .name-chip {
    display: flex;
    align-items: center;
    gap: 6px;
    background: rgba(255, 255, 255, 0.92);
    border: 3px solid #ffffff;
    border-radius: 14px;
    padding: 3px 8px;
  }

  .chip-label { font-size: 0.72rem; color: #546e7a; }

  .name-input {
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.92rem;
    font-weight: 700;
    color: #263238;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 9px;
    padding: 3px 8px;
    width: 120px;
    outline: none;
    pointer-events: auto;
  }

  .badge-pill {
    background: rgba(38, 50, 56, 0.76);
    border: 3px solid #ffffff;
    border-radius: 14px;
    padding: 4px 12px;
    font-size: 0.84rem;
    color: #fdd835;
  }

  .toggle-group { display: flex; gap: 6px; flex-wrap: wrap; }

  .title-center {
    margin: auto 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 10px;
  }

  .ed-title {
    margin: 0;
    font-size: clamp(2.8rem, 6vw, 4.4rem);
    line-height: 1;
    letter-spacing: 0.06em;
    color: #ffffff;
    text-shadow:
      -4px -4px 0 #7b1fa2,
      4px -4px 0 #7b1fa2,
      -4px 4px 0 #7b1fa2,
      4px 4px 0 #7b1fa2,
      0 8px 0 #4a148c;
  }

  .ed-subtitle {
    font-size: 0.96rem;
    color: #ffffff;
    text-shadow: -2px -2px 0 #263238, 2px -2px 0 #263238, -2px 2px 0 #263238, 2px 2px 0 #263238;
  }

  .title-actions {
    margin-top: 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  .title-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }

  .bottom-hint {
    text-align: center;
    font-size: 0.8rem;
    color: #fff8e1;
    text-shadow: -2px -2px 0 #263238, 2px -2px 0 #263238, -2px 2px 0 #263238, 2px 2px 0 #263238;
  }

  /* Play HUD */
  .play-hud {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .hud-left, .hud-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    pointer-events: auto;
  }

  .hud-tag {
    background: rgba(38, 50, 56, 0.78);
    border: 3px solid #ffffff;
    border-radius: 11px;
    padding: 3px 10px;
    font-size: 0.84rem;
    color: #ffffff;
  }

  .hud-tag.timer { color: #a5d6a7; min-width: 72px; text-align: center; }
  .hud-tag.jet { background: #ff9800; color: #ffffff; }

  .hud-progress-wrap {
    flex: 1;
    min-width: 120px;
    max-width: 280px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .progress-track {
    flex: 1;
    height: 15px;
    background: rgba(38, 50, 56, 0.65);
    border: 3px solid #ffffff;
    border-radius: 999px;
    overflow: hidden;
  }

  .progress-fill {
    height: 100%;
    background: linear-gradient(90deg, #66bb6a, #fdd835);
    transition: width 0.06s linear;
  }

  .progress-pct {
    font-size: 0.92rem;
    min-width: 40px;
    text-shadow: -2px -2px 0 #263238, 2px -2px 0 #263238, -2px 2px 0 #263238, 2px 2px 0 #263238;
  }

  .star-slots {
    display: flex;
    gap: 2px;
    background: rgba(38, 50, 56, 0.7);
    border: 3px solid #ffffff;
    border-radius: 11px;
    padding: 1px 7px;
  }

  .star-slot { font-size: 1rem; color: rgba(255, 255, 255, 0.32); }
  .star-slot.earned { color: #fdd835; text-shadow: 0 0 6px rgba(253, 216, 53, 0.85); }

  .ready-banner { margin: auto 0; text-align: center; }

  .ed-outline-msg {
    font-size: clamp(1.2rem, 3vw, 1.75rem);
    color: #ffffff;
    text-shadow: -3px -3px 0 #263238, 3px -3px 0 #263238, -3px 3px 0 #263238, 3px 3px 0 #263238;
  }

  .touch-steer-bar {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 16px;
    pointer-events: none;
  }

  .steer-pad {
    pointer-events: auto;
    touch-action: none;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 1.25rem;
    font-weight: 700;
    color: #ffffff;
    background: rgba(41, 163, 242, 0.78);
    border: 4px solid #ffffff;
    border-bottom-width: 8px;
    border-radius: 20px;
    padding: 14px 28px;
    min-width: 148px;
    cursor: pointer;
    text-shadow: -2px -2px 0 rgba(0, 0, 0, 0.4), 2px 2px 0 rgba(0, 0, 0, 0.4);
  }

  .steer-pad.pressed {
    background: rgba(255, 152, 0, 0.94);
    transform: translateY(3px);
    border-bottom-width: 5px;
  }

  /* Modals */
  .modal-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(15, 23, 42, 0.5);
    display: grid;
    place-items: center;
    padding: 14px;
    z-index: 30;
    pointer-events: auto;
  }

  .ed-sheet {
    background: #f5f7f8;
    color: #37474f;
    border: 5px solid #ffffff;
    border-radius: 24px;
    padding: 18px 20px;
    box-shadow: 0 18px 40px rgba(15, 23, 42, 0.35);
    max-width: 100%;
    max-height: 92%;
    overflow-y: auto;
    text-align: center;
  }

  .compact-sheet { width: min(460px, 94%); }
  .gallery-sheet { width: min(620px, 96%); }
  .share-sheet { width: min(520px, 95%); text-align: left; display: flex; flex-direction: column; gap: 10px; }

  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
  }

  .sheet-title { margin: 0; font-size: 1.7rem; color: #263238; }
  .crash-title { color: #e53935; }
  .win-title { color: #43a047; }
  .sheet-sub { margin: 4px 0 12px; font-size: 0.96rem; color: #546e7a; }

  .win-stars { font-size: 2.2rem; letter-spacing: 6px; margin: 4px 0; }
  .win-star { color: #cfd8dc; }
  .win-star.earned { color: #fdd835; text-shadow: 0 2px 0 #f57f17; }

  .sheet-btn-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .span-2 { grid-column: span 2; }

  /* Replay */
  .replay-blink {
    background: #e53935;
    border: 3px solid #ffffff;
    border-radius: 10px;
    padding: 3px 10px;
    font-size: 0.84rem;
    animation: blink-tag 1.1s steps(2, start) infinite;
  }

  @keyframes blink-tag { to { opacity: 0.45; } }

  .replay-bottom {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: rgba(38, 50, 56, 0.78);
    border: 3px solid #ffffff;
    border-radius: 18px;
    padding: 10px 14px;
  }

  .scrubber-row { display: flex; align-items: center; gap: 10px; }
  .replay-scrubber { flex: 1; accent-color: #fdd835; cursor: pointer; }
  .scrubber-pct { min-width: 44px; text-align: right; font-size: 0.9rem; }
  .replay-actions { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }

  /* Draw Hero Editor */
  .hero-editor-screen {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, #8fdcf6 0%, #b9e7e0 76%, #8fd14f 76%, #8fd14f 100%);
    display: flex;
    flex-direction: column;
    padding: 10px 14px;
    gap: 10px;
  }

  .editor-topbar {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    pointer-events: auto;
  }

  .dark-input { width: 145px; }

  .hero-workspace {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 112px 1fr 185px;
    gap: 14px;
    align-items: center;
  }

  .crayon-palette {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 4px;
    background: rgba(255, 255, 255, 0.35);
    border: 3px solid #ffffff;
    border-radius: 16px;
    padding: 6px;
    max-height: 100%;
    overflow-y: auto;
  }

  .crayon-btn {
    aspect-ratio: 1;
    border: 2px solid transparent;
    border-radius: 10px;
    background: transparent;
    padding: 3px;
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .crayon-btn.selected {
    background: rgba(255, 255, 255, 0.94);
    border-color: #ffffff;
    box-shadow: 0 3px 8px rgba(15, 23, 42, 0.2);
  }

  .hero-grid-shell { height: 100%; display: grid; place-items: center; min-height: 0; }

  .hero-grid {
    width: min(100%, 410px, 58dvh);
    aspect-ratio: 1;
    display: grid;
    grid-template-columns: repeat(12, 1fr);
    grid-template-rows: repeat(12, 1fr);
    border: 7px solid #ffffff;
    border-radius: 14px;
    background: #eef2f5;
    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.22);
    overflow: hidden;
    touch-action: none;
    cursor: crosshair;
  }

  .hero-cell { background: #ffffff; border: 0.5px solid rgba(148, 163, 184, 0.22); }
  .hero-cell.checker { background: #e9eff4; }

  .hero-preview-col { display: flex; flex-direction: column; gap: 8px; align-items: stretch; }

  .preview-card {
    background: #f5f7f8;
    border: 4px solid #ffffff;
    border-radius: 18px;
    padding: 8px;
    text-align: center;
    color: #37474f;
  }

  .preview-label { font-size: 0.76rem; color: #546e7a; margin-bottom: 4px; }
  .hero-preview-canvas { width: 100%; height: auto; border-radius: 10px; border: 2px solid #cfd8dc; display: block; }
  .preview-color-tag { margin-top: 5px; font-size: 0.76rem; color: #263238; }

  .hero-gallery-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 10px;
  }

  .hero-card {
    background: #ffffff;
    border: 3px solid #cfd8dc;
    border-radius: 16px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.84rem;
    color: #263238;
  }

  .hero-card:hover { border-color: #29a3f2; transform: translateY(-2px); }
  .hero-card.saved-card { border-color: #ff9800; background: #fff8e1; }
  .hero-thumb { width: 64px; height: 64px; background: #eef4f8; border-radius: 10px; padding: 4px; }

  /* Draw Tower Editor */
  .tower-editor-screen {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: #263238;
  }

  .tower-top {
    padding: 7px 10px;
    background: #37474f;
    border-bottom: 3px solid #ffffff;
    z-index: 4;
  }

  .tower-name-input { width: 148px; }

  .tower-canvas-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .tower-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    cursor: crosshair;
  }

  .vertical-minimap-rail {
    position: absolute;
    right: 10px;
    top: 50%;
    transform: translateY(-50%);
    z-index: 8;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    background: rgba(38, 50, 56, 0.82);
    border: 3px solid #ffffff;
    border-radius: 14px;
    padding: 6px;
  }

  .tower-minimap {
    width: 42px;
    height: 220px;
    border: 2px solid #ffffff;
    border-radius: 8px;
    cursor: ns-resize;
    touch-action: none;
    display: block;
  }

  .row-tag { font-size: 0.72rem; color: #fdd835; }

  .settings-drawer {
    position: absolute;
    top: 8px;
    left: 10px;
    right: 80px;
    max-width: 680px;
    z-index: 12;
    background: rgba(245, 247, 248, 0.97);
    color: #263238;
    border: 4px solid #ffffff;
    border-radius: 16px;
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.28);
  }

  .stepper-row, .theme-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

  .stepper {
    display: flex;
    align-items: center;
    gap: 4px;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 10px;
    padding: 3px 6px;
  }

  .step-lbl { font-size: 0.74rem; color: #546e7a; margin-right: 2px; }

  .step-btn {
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 6px;
    background: #29a3f2;
    color: #ffffff;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 1rem;
    cursor: pointer;
    line-height: 1;
  }

  .step-val { min-width: 18px; text-align: center; font-size: 0.9rem; color: #263238; }

  .mini-pill {
    border: 2px solid #cfd8dc;
    background: #ffffff;
    color: #37474f;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.75rem;
    border-radius: 8px;
    padding: 3px 8px;
    cursor: pointer;
  }

  .mini-pill.active { background: #29a3f2; color: #ffffff; border-color: #0288d1; }
  .mini-pill.danger-pill { color: #e53935; border-color: #ef9a9a; }

  .tower-dock {
    background: #263238;
    border-top: 3px solid #ffffff;
    padding: 7px 10px;
    z-index: 4;
  }

  .tool-dock-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .tool-pills { display: flex; gap: 4px; flex-wrap: wrap; }

  .tool-pill {
    font-family: 'Pixelify Sans', sans-serif;
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
    border: 2px solid rgba(255, 255, 255, 0.5);
    border-radius: 10px;
    padding: 4px 7px;
    font-size: 0.76rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .tool-pill.active {
    background: var(--tcol, #29a3f2);
    border-color: #ffffff;
    box-shadow: 0 2px 0 rgba(0, 0, 0, 0.3);
  }

  .plat-swatches { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }

  .mini-crayon {
    width: 21px;
    height: 21px;
    border-radius: 6px;
    border: 2px solid rgba(255, 255, 255, 0.7);
    cursor: pointer;
  }

  .mini-crayon.selected {
    transform: scale(1.2);
    border: 3px solid #ffffff;
    box-shadow: 0 0 0 2px #263238;
  }

  /* Explore Screen */
  .explore-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    pointer-events: auto;
  }

  .tab-group { display: flex; gap: 6px; flex-wrap: wrap; }

  .feed-body {
    flex: 1;
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    min-height: 0;
  }

  .feed-nav {
    pointer-events: auto;
    position: absolute;
    top: 44%;
    transform: translateY(-50%);
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 4px solid #ffffff;
    background: rgba(38, 50, 56, 0.72);
    color: #ffffff;
    font-size: 1.2rem;
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .feed-nav.prev { left: 4px; }
  .feed-nav.next { right: 82px; }

  .feed-rail {
    pointer-events: auto;
    position: absolute;
    right: 4px;
    bottom: 84px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .rail-btn {
    width: 66px;
    padding: 6px 4px;
    border-radius: 14px;
    border: 3px solid #ffffff;
    border-bottom-width: 6px;
    background: rgba(38, 50, 56, 0.8);
    color: #ffffff;
    font-family: 'Pixelify Sans', sans-serif;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .rail-btn.liked { background: #e91e63; }
  .rail-ico { font-size: 1.2rem; line-height: 1; }
  .rail-lbl { font-size: 0.7rem; }

  .feed-footer {
    pointer-events: auto;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    background: linear-gradient(180deg, transparent, rgba(15, 23, 42, 0.68));
    margin: 0 -14px -10px;
    padding: 18px 16px 12px;
  }

  .feed-meta { display: flex; flex-direction: column; gap: 4px; }
  .feed-badges { display: flex; gap: 6px; align-items: center; }

  .diff-pill {
    font-size: 0.72rem;
    padding: 2px 9px;
    border-radius: 999px;
    border: 2px solid #ffffff;
    color: #ffffff;
    text-transform: uppercase;
  }

  .diff-easy { background: #5cc14f; }
  .diff-medium { background: #ff9800; }
  .diff-hard { background: #e53935; }

  .meta-pill {
    font-size: 0.72rem;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.25);
    color: #ffffff;
  }

  .feed-stage-title {
    margin: 0;
    font-size: clamp(1.4rem, 3vw, 2rem);
    color: #ffffff;
    text-shadow: -3px -3px 0 #263238, 3px -3px 0 #263238, -3px 3px 0 #263238, 3px 3px 0 #263238;
  }

  .feed-sub { font-size: 0.88rem; color: #fff8e1; text-shadow: 0 2px 3px rgba(0, 0, 0, 0.6); }

  .empty-explore { flex: 1; display: grid; place-items: center; }

  .explore-grid-sheet {
    pointer-events: auto;
    flex: 1;
    min-height: 0;
    margin-top: 10px;
    background: rgba(245, 247, 248, 0.96);
    color: #263238;
    border: 4px solid #ffffff;
    border-radius: 20px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    overflow: hidden;
  }

  .grid-head { display: flex; align-items: center; justify-content: space-between; }
  .grid-count { font-size: 0.88rem; color: #546e7a; }

  .stage-grid {
    overflow-y: auto;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 10px;
    padding-right: 4px;
  }

  .stage-grid-card {
    background: #ffffff;
    border: 3px solid #cfd8dc;
    border-radius: 16px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .grid-card-banner {
    padding: 8px 10px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  .grid-stars { color: #fdd835; font-size: 0.95rem; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4); }
  .grid-card-body { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 5px; }
  .grid-card-title { font-size: 1.05rem; color: #263238; }
  .grid-card-meta { font-size: 0.78rem; color: #607d8b; }
  .grid-card-actions { margin-top: 4px; display: flex; gap: 6px; }

  /* Share & Toast */
  .share-label { display: flex; flex-direction: column; gap: 5px; font-size: 0.8rem; color: #546e7a; }
  .share-box {
    width: 100%;
    font-family: ui-monospace, monospace;
    font-size: 0.76rem;
    color: #263238;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 10px;
    padding: 8px;
    resize: none;
  }
  .sheet-divider { border: none; border-top: 2px dashed #cfd8dc; margin: 4px 0; }
  .import-error { color: #e53935; font-size: 0.84rem; }

  .ed-toast {
    position: absolute;
    left: 50%;
    bottom: 22px;
    transform: translateX(-50%);
    z-index: 50;
    background: #263238;
    color: #fdd835;
    border: 3px solid #ffffff;
    border-radius: 14px;
    padding: 7px 16px;
    font-size: 0.9rem;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }

  @media (max-width: 720px) {
    .editclimb-root { height: clamp(520px, 80dvh, 660px); border-radius: 16px; }
    .hero-workspace { grid-template-columns: 78px 1fr; grid-template-rows: 1fr auto; }
    .hero-preview-col { grid-column: span 2; flex-direction: row; align-items: center; justify-content: space-between; }
    .preview-card { display: none; }
    .steer-pad { min-width: 120px; padding: 12px 18px; font-size: 1.05rem; }
    .tool-label { display: none; }
  }

  :global(.game-stage.is-fullscreen) .editclimb-root,
  :global(.game-stage.fill-parent) .editclimb-root {
    width: 100%;
    max-width: none;
    height: 100%;
    min-height: 0;
    max-height: none;
    margin: 0;
    border: none;
    border-radius: 0;
    box-shadow: none;
  }

  :global(.game-stage.is-fullscreen) .top-strip,
  :global(.game-stage.is-fullscreen) .play-hud,
  :global(.game-stage.is-fullscreen) .editor-topbar,
  :global(.game-stage.is-fullscreen) .explore-top {
    padding-right: 170px;
  }
</style>
