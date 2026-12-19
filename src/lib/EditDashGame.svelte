<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import { COLORS, NAMES as COLOR_NAMES, UI_ORDER, ERASER, getColor } from './editdash/palette.js'
  import { buildCrayonSvg } from './editdash/pixelArt.js'
  import { THEMES, THEME_ORDER, getAvailableThemeOrder } from './editdash/scenery.js'
  import {
    DT,
    GRID_ROWS,
    DEFAULT_START_COL,
    DashSim,
    normalizeStage,
    decompressReplayTicks,
    createCrashDebris,
    stepDebris,
  } from './editdash/dashSim.js'
  import {
    HERO_SIZE,
    PRESET_HEROES,
    PRESET_STAGES,
    getAvailablePresetHeroes,
    cloneGrid,
    createEmptyGrid,
    createBlankStage,
  } from './editdash/presets.js'
  import { dashAudio } from './editdash/sfx.js'
  import {
    loadState,
    saveState,
    encodeShareCode,
    decodeShareCode,
    getStarBankUnlocks,
  } from './editdash/storage.js'
  import {
    drawHero,
    renderGameWorld,
    renderStageEditor,
  } from './editdash/renderer.js'
  import {
    QUICK_HERO_PROMPTS,
    synthesizeMagicHero,
    generateMagicStage,
  } from './editdash/magicDraw.js'
  import {
    fetchDashFeed,
    publishDashStage,
    submitDashRun,
    fetchStageBoard,
    likeDashStage,
    unlikeDashStage,
    deleteDashStage,
    requestAiDraw,
  } from './editdash/api.js'

  // ============================================================================
  // Persisted State
  // ============================================================================
  let state = loadState()
  dashAudio.setSoundEnabled(state.settings.sound)
  dashAudio.setMusicEnabled(state.settings.music)

  function persist() {
    saveState(state)
    state = state
  }

  // Precompute crisp pixel-art crayon SVGs once
  const CRAYON_SVGS = Object.fromEntries(UI_ORDER.map((idx) => [idx, buildCrayonSvg(idx)]))

  // ============================================================================
  // Navigation & Global UI State
  // ============================================================================
  let screen = 'title' // 'title' | 'play' | 'replay' | 'hero' | 'stage' | 'explore'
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

  // Active stage being played
  let activeStage = normalizeStage(PRESET_STAGES[0])
  let playingCustomDraft = false
  let customDraftVerifiedSig = ''
  let customDraftVerifiedReplay = null

  function stageSignature(st) {
    return JSON.stringify({
      l: st.length,
      g: st.goalCol,
      st: st.settings,
      t: st.tiles,
    })
  }

  $: draftSig = stageSignature(state.draftStage)
  $: draftIsVerified = Boolean(customDraftVerifiedReplay && customDraftVerifiedSig === draftSig)

  // Star Bank reward unlocks (read safely via localStorage without importing starBank.js)
  let starUnlocks = getStarBankUnlocks()
  $: availablePresetHeroes = getAvailablePresetHeroes(starUnlocks.unlockedRewards)
  $: availableThemes = getAvailableThemeOrder(starUnlocks.unlockedRewards)

  function refreshStarUnlocks() {
    starUnlocks = getStarBankUnlocks()
  }

  // Online Explore stages state
  let onlineStages = []
  let onlineLoading = false
  let onlineOffline = false
  let onlineStatusMsg = ''
  let onlineFetchedOnce = false
  let publishAlsoOnline = true
  let publishingOnline = false

  // All Explore stages combined (deduplicated by id)
  $: allExploreStages = (() => {
    const seen = new Set()
    const list = []
    for (const s of state.publishedStages) {
      if (seen.has(s.id)) continue
      seen.add(s.id)
      list.push({ ...s, isUserStage: true })
    }
    for (const s of PRESET_STAGES) {
      if (seen.has(s.id)) continue
      seen.add(s.id)
      list.push({ ...s, isUserStage: false })
    }
    for (const s of onlineStages) {
      if (seen.has(s.id)) continue
      seen.add(s.id)
      list.push({ ...s, isOnline: true })
    }
    return list
  })()

  $: clearedPresetsCount = PRESET_STAGES.filter((s) => state.stats[s.id]?.cleared).length
  $: totalStarsEarned = Object.values(state.stats).reduce((sum, st) => sum + (st?.bestStars || 0), 0)

  // ============================================================================
  // Canvas & Animation Loop
  // ============================================================================
  let mainCanvas
  let stageCanvas
  let heroPreviewCanvas
  let stageMinimapCanvas
  let rafId = null
  let lastFrameMs = 0
  let accumulator = 0
  let animTime = 0

  // Title mini-backdrop simulation
  let titleSim = null

  // Play screen state
  let playPhase = 'ready' // 'ready' | 'running' | 'paused' | 'crashed' | 'won'
  let playSim = null
  let ghostSim = null
  let activeGhostReplay = null
  let activeGhostHero = null
  let activeGhostLabel = ''
  let attemptCount = 1
  let playStartCol = DEFAULT_START_COL
  let jumpHeld = false
  let debris = []
  let particles = []
  let showGameOverModal = false
  let gameOverDelayTimer = null
  let practiceRespawnTimer = null
  let checkpoints = []
  let lastAutoCheckpointX = 0
  let hudProgress = 0
  let hudStars = 0
  let hudTotalStars = 3
  let hudMode = 'cube'
  let hudGravityDir = 1
  $: practiceMode = Boolean(state.settings.practice)

  // Replay screen state
  let replayStage = null
  let replayHeroGrid = null
  let replayTicksData = []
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
  let showAiDrawModal = false
  let aiPromptInput = ''
  let aiGenerating = false

  // Draw Stage editor state
  let editorTool = 'block'
  let editorColor = 4
  let editorScrollCol = 0
  let editorHoverCell = null
  let editorPainting = false
  let editorUndoStack = []
  let showStageSettings = false
  let showMagicStageModal = false
  let magicDifficulty = 'Medium'
  let magicIncludePortals = true
  let editorLayoutMetrics = { groundY: 360, tilePx: 32 }
  let minimapDragging = false

  // Explore screen state
  let exploreTab = 'all' // 'all' | 'featured' | 'online' | 'mine'
  let exploreView = 'feed' // 'feed' | 'grid'
  let exploreIndex = 0
  let exploreSim = null
  let explorePauseTimer = 0
  let touchStartX = null
  let touchStartY = null

  // Leaderboard & Top Ghosts modal state
  let showBoardModal = false
  let boardStage = null
  let boardEntries = []
  let boardLoading = false
  let boardOffline = false

  // Share / Import modal state
  let showShareModal = false
  let shareCodeText = ''
  let importCodeInput = ''
  let importError = ''

  const STAGE_TOOLS = [
    { id: 'block', label: 'Block', icon: '■', color: '#42a5f5' },
    { id: 'spike', label: 'Spike ↑', icon: '▲', color: '#e53935' },
    { id: 'spike_down', label: 'Spike ↓', icon: '▼', color: '#e91e63' },
    { id: 'pad', label: 'Pad', icon: 'pad', color: '#ff9800' },
    { id: 'orb', label: 'Orb', icon: '◎', color: '#00bcd4' },
    { id: 'ship', label: 'Ship', icon: '🚀', color: '#e91e63' },
    { id: 'cube', label: 'Cube', icon: '▣', color: '#43a047' },
    { id: 'grav_up', label: 'Grav ↑', icon: '⬆', color: '#f57f17' },
    { id: 'grav_down', label: 'Grav ↓', icon: '⬇', color: '#0288d1' },
    { id: 'star', label: 'Star', icon: '★', color: '#fdd835' },
    { id: 'goal', label: 'Goal', icon: '⚑', color: '#212121' },
    { id: 'eraser', label: 'Erase', icon: '⌫', color: '#78909c' },
  ]

  // Filtered Explore stages
  $: filteredExplore = exploreTab === 'online'
    ? onlineStages
    : allExploreStages.filter((s) => {
      if (exploreTab === 'featured') return !s.isUserStage && !s.isOnline
      if (exploreTab === 'mine') return s.isUserStage || s.isMine
      return true
    })

  $: safeExploreIndex = filteredExplore.length
    ? Math.max(0, Math.min(exploreIndex, filteredExplore.length - 1))
    : 0

  $: currentExploreStage = filteredExplore[safeExploreIndex] || null

  // ============================================================================
  // Audio / Settings Toggles
  // ============================================================================
  function toggleSound() {
    state.settings.sound = !state.settings.sound
    dashAudio.setSoundEnabled(state.settings.sound)
    if (state.settings.sound) dashAudio.play('button')
    persist()
  }

  function toggleMusic() {
    state.settings.music = !state.settings.music
    dashAudio.setMusicEnabled(state.settings.music)
    dashAudio.play('button')
    persist()
  }

  function toggleGhost() {
    state.settings.ghost = !state.settings.ghost
    dashAudio.play('button')
    persist()
  }

  function togglePracticeMode(forceValue = null) {
    const next = forceValue === null ? !state.settings.practice : Boolean(forceValue)
    state.settings.practice = next
    dashAudio.play('button')
    persist()
    if (screen === 'play') {
      attemptCount = 1
      resetPlayAttempt(true)
      showToast(next ? '◆ Practice Mode ON — Auto Checkpoints!' : 'Normal Mode ON — Official Run!')
    }
  }

  function dropManualCheckpoint() {
    if (screen !== 'play' || !practiceMode || !playSim || playPhase !== 'running') return
    const cp = playSim.createCheckpoint()
    checkpoints = [...checkpoints, cp]
    lastAutoCheckpointX = cp.x
    dashAudio.play('checkpoint')
    showToast(`◆ Checkpoint #${checkpoints.length} placed!`, 1200)
  }

  function undoLastCheckpoint() {
    if (screen !== 'play' || !practiceMode || !checkpoints.length) return
    checkpoints = checkpoints.slice(0, -1)
    lastAutoCheckpointX = checkpoints.length ? checkpoints[checkpoints.length - 1].x : playStartCol
    dashAudio.play('button')
    showToast(checkpoints.length ? `↶ Back to Checkpoint #${checkpoints.length}` : '↶ Cleared checkpoints', 1200)
  }

  function respawnAtLastCheckpoint() {
    if (!playSim) return
    clearTimers()
    debris = []
    jumpHeld = false
    const lastCp = checkpoints.length ? checkpoints[checkpoints.length - 1] : null
    if (lastCp) {
      playSim.restoreCheckpoint(lastCp)
    } else {
      playSim.reset(playStartCol)
    }
    hudProgress = Math.round(playSim.progress * 100)
    hudStars = playSim.stars
    hudMode = playSim.mode
    hudGravityDir = playSim.gravityDir
    attemptCount++
    playPhase = 'running'
    accumulator = 0
  }

  // ============================================================================
  // Screen Transitions
  // ============================================================================
  function goTitle() {
    dashAudio.play('button')
    clearTimers()
    jumpHeld = false
    refreshStarUnlocks()
    screen = 'title'
    initTitleDemo()
  }

  function clearTimers() {
    if (gameOverDelayTimer) {
      clearTimeout(gameOverDelayTimer)
      gameOverDelayTimer = null
    }
    if (practiceRespawnTimer) {
      clearTimeout(practiceRespawnTimer)
      practiceRespawnTimer = null
    }
  }

  function initTitleDemo() {
    const demo = PRESET_STAGES[0]
    titleSim = new DashSim(demo, { replayTicks: demo.replayTicks })
  }

  function startPlayStage(stage, options = {}) {
    dashAudio.play('button')
    clearTimers()
    activeStage = {
      ...normalizeStage(stage),
      onlineId: stage?.onlineId || (stage?.isOnline ? stage.id : null),
      isOnline: Boolean(stage?.isOnline),
      heroGrid: stage?.heroGrid || null,
    }
    playingCustomDraft = Boolean(options.isCustomDraft)
    playReturnScreen = options.returnTo || screen
    playStartCol = options.startCol != null ? options.startCol : DEFAULT_START_COL
    activeGhostReplay = options.ghostReplayTicks || null
    activeGhostHero = options.ghostHeroGrid || null
    activeGhostLabel = options.ghostLabel || ''
    if (options.forceNormal) {
      state.settings.practice = false
      persist()
    }
    attemptCount = 1
    screen = 'play'
    resetPlayAttempt(true)
  }

  function resetPlayAttempt(waitForTap = false) {
    clearTimers()
    jumpHeld = false
    debris = []
    particles = []
    checkpoints = []
    lastAutoCheckpointX = playStartCol
    showGameOverModal = false
    playSim = new DashSim(activeStage, { recording: !practiceMode, startCol: playStartCol })
    // Attach ghost runner when enabled and starting at beginning (not in practice mode)
    const chosenGhostReplay = activeGhostReplay || activeStage.replayTicks
    if (!practiceMode && (state.settings.ghost || activeGhostReplay) && playStartCol === DEFAULT_START_COL && chosenGhostReplay?.length) {
      ghostSim = new DashSim(activeStage, { replayTicks: chosenGhostReplay })
    } else {
      ghostSim = null
    }
    hudProgress = 0
    hudStars = 0
    hudTotalStars = playSim.totalStars
    hudMode = playSim.mode
    hudGravityDir = playSim.gravityDir
    playPhase = waitForTap ? 'ready' : 'running'
    accumulator = 0
  }

  function triggerJumpDown() {
    if (screen !== 'play') return
    if (playPhase === 'ready') {
      playPhase = 'running'
      jumpHeld = true
      return
    }
    if (playPhase === 'running') {
      jumpHeld = true
      return
    }
    if (playPhase === 'crashed' && showGameOverModal) {
      retryPlay()
    }
  }

  function triggerJumpUp() {
    jumpHeld = false
  }

  function retryPlay() {
    dashAudio.play('button')
    attemptCount++
    resetPlayAttempt(false)
  }

  function togglePause() {
    dashAudio.play('button')
    if (playPhase === 'running') {
      playPhase = 'paused'
      jumpHeld = false
    } else if (playPhase === 'paused') {
      playPhase = 'running'
    }
  }

  function exitPlay() {
    dashAudio.play('button')
    clearTimers()
    jumpHeld = false
    if (playReturnScreen === 'stage') {
      openStageEditor()
    } else if (playReturnScreen === 'explore') {
      openExplore()
    } else {
      goTitle()
    }
  }

  function playNextPresetStage() {
    const idx = PRESET_STAGES.findIndex((s) => s.id === activeStage.id)
    const next = PRESET_STAGES[(idx + 1) % PRESET_STAGES.length]
    startPlayStage(next, { returnTo: playReturnScreen })
  }

  // ============================================================================
  // Replay Screen
  // ============================================================================
  function openReplay(stage, replayTicks, heroGrid = null, returnTo = screen) {
    dashAudio.play('button')
    clearTimers()
    replayStage = normalizeStage(stage)
    replayHeroGrid = heroGrid ? cloneGrid(heroGrid) : cloneGrid(state.activeHero)
    replayTicksData = replayTicks || replayStage.replayTicks || []
    replayReturnScreen = returnTo
    replaySpeed = 1
    replayPaused = false
    replayFinished = false

    // Compute exact final tick for scrubber length
    const probe = new DashSim(replayStage, { replayTicks: replayTicksData })
    while (probe.status === 'playing' && probe.tick < 2000) probe.step()
    replayMaxTick = Math.max(1, probe.tick)

    replaySim = new DashSim(replayStage, { replayTicks: replayTicksData })
    replayCurrentTick = 0
    debris = []
    accumulator = 0
    screen = 'replay'
  }

  function openLastReplay() {
    if (!state.lastReplay) return
    openReplay(state.lastReplay.stageSnapshot, state.lastReplay.replayTicks, state.lastReplay.heroGrid, screen)
  }

  function cycleReplaySpeed() {
    dashAudio.play('button')
    replaySpeed = replaySpeed === 1 ? 2 : replaySpeed === 2 ? 0.5 : 1
  }

  function seekReplay(targetTick) {
    if (!replayStage) return
    const t = Math.max(0, Math.min(replayMaxTick, Math.floor(Number(targetTick) || 0)))
    const sim = new DashSim(replayStage, { replayTicks: replayTicksData })
    while (sim.status === 'playing' && sim.tick < t) {
      sim.step()
    }
    replaySim = sim
    replayCurrentTick = sim.tick
    replayFinished = sim.status !== 'playing'
    debris = []
  }

  function exitReplay() {
    dashAudio.play('button')
    if (replayReturnScreen === 'explore') {
      openExplore()
    } else if (replayReturnScreen === 'play') {
      startPlayStage(activeStage, { isCustomDraft: playingCustomDraft, returnTo: playReturnScreen })
    } else {
      goTitle()
    }
  }

  // ============================================================================
  // Draw Hero Editor
  // ============================================================================
  function openHeroEditor() {
    dashAudio.play('button')
    clearTimers()
    refreshStarUnlocks()
    heroUndoStack = []
    showHeroPresets = false
    showAiDrawModal = false
    heroSaveName = state.activeHeroName || 'My Hero'
    screen = 'hero'
  }

  async function runAiHeroDraw(customPrompt = null) {
    const prompt = String(customPrompt ?? aiPromptInput ?? '').trim()
    if (!prompt || aiGenerating) return
    aiPromptInput = prompt
    aiGenerating = true
    dashAudio.play('button')
    try {
      // 1. Try online AI Draw first when available
      const aiRes = await requestAiDraw(prompt, state.playerName)
      let grid = null
      let name = prompt.slice(0, 18)
      let sourceLabel = 'Magic Draw'
      if (aiRes.ok && aiRes.available && aiRes.grid) {
        grid = aiRes.grid
        name = aiRes.name || name
        sourceLabel = 'AI Draw'
      } else {
        // 2. Instant deterministic Magic Draw fallback (zero wait/error)
        const magic = synthesizeMagicHero(prompt)
        grid = magic.grid
        name = magic.name
      }
      pushHeroUndo()
      state.activeHero = cloneGrid(grid)
      state.activeHeroName = name
      heroSaveName = name
      persist()
      showAiDrawModal = false
      dashAudio.play('magic')
      showToast(`✨ ${sourceLabel} created "${name}"!`)
    } finally {
      aiGenerating = false
    }
  }

  function pushHeroUndo() {
    heroUndoStack = [...heroUndoStack.slice(-24), cloneGrid(state.activeHero)]
  }

  function undoHero() {
    if (!heroUndoStack.length) return
    dashAudio.play('button')
    state.activeHero = heroUndoStack[heroUndoStack.length - 1]
    heroUndoStack = heroUndoStack.slice(0, -1)
    persist()
  }

  function clearHero() {
    dashAudio.play('button')
    pushHeroUndo()
    state.activeHero = createEmptyGrid()
    persist()
  }

  function flipHero() {
    dashAudio.play('button')
    pushHeroUndo()
    state.activeHero = state.activeHero.map((row) => [...row].reverse())
    persist()
  }

  function paintHeroCell(r, c, recordUndo = false) {
    if (r < 0 || r >= HERO_SIZE || c < 0 || c >= HERO_SIZE) return
    if (state.activeHero[r][c] === selectedHeroColor) return
    if (recordUndo) pushHeroUndo()
    state.activeHero[r][c] = selectedHeroColor
    state.activeHero = state.activeHero.map((row) => row)
    dashAudio.play('paint')
    persist()
  }

  function selectPresetHero(preset) {
    dashAudio.play('button')
    pushHeroUndo()
    state.activeHero = cloneGrid(preset.grid)
    state.activeHeroName = preset.name
    heroSaveName = preset.name
    showHeroPresets = false
    persist()
    showToast(`Loaded ${preset.name}!`)
  }

  function saveCurrentHero() {
    dashAudio.play('star')
    const name = (heroSaveName || state.activeHeroName || 'Custom Hero').trim().slice(0, 18)
    state.activeHeroName = name
    const existingIdx = state.savedHeroes.findIndex((h) => h.name.toLowerCase() === name.toLowerCase())
    const entry = { id: `hero-${Date.now().toString(36)}`, name, grid: cloneGrid(state.activeHero) }
    if (existingIdx >= 0) {
      state.savedHeroes[existingIdx] = entry
    } else {
      state.savedHeroes = [entry, ...state.savedHeroes].slice(0, 16)
    }
    persist()
    showToast(`Saved "${name}"!`)
  }

  function heroGridToSvg(grid) {
    let rects = ''
    for (let r = 0; r < HERO_SIZE; r++) {
      for (let c = 0; c < HERO_SIZE; c++) {
        const idx = grid[r]?.[c] || 0
        if (!idx) continue
        rects += `<rect x="${c}" y="${r}" width="1.04" height="1.04" fill="${getColor(idx)}"/>`
      }
    }
    return `<svg viewBox="0 0 ${HERO_SIZE} ${HERO_SIZE}" shape-rendering="crispEdges" width="100%" height="100%">${rects}</svg>`
  }

  // ============================================================================
  // Draw Stage Horizontal Editor
  // ============================================================================
  function openStageEditor() {
    dashAudio.play('button')
    clearTimers()
    refreshStarUnlocks()
    showStageSettings = false
    showMagicStageModal = false
    editorHoverCell = null
    editorPainting = false
    screen = 'stage'
    tick().then(drawMinimap)
  }

  function runMagicStageGen() {
    dashAudio.play('magic')
    pushStageUndo()
    const generated = generateMagicStage({
      length: state.draftStage.length || 60,
      theme: state.draftStage.theme || 'sunny',
      difficulty: magicDifficulty,
      includePortals: magicIncludePortals,
      seed: Date.now(),
      author: state.playerName || 'Builder',
    })
    state.draftStage = generated.stage
    customDraftVerifiedSig = ''
    customDraftVerifiedReplay = null
    editorScrollCol = 0
    showMagicStageModal = false
    persist()
    drawMinimap()
    showToast(`✨ Generated "${generated.stage.name}" (${magicDifficulty})!`)
  }

  function pushStageUndo() {
    editorUndoStack = [
      ...editorUndoStack.slice(-24),
      JSON.parse(JSON.stringify(state.draftStage)),
    ]
  }

  function undoStage() {
    if (!editorUndoStack.length) return
    dashAudio.play('button')
    state.draftStage = editorUndoStack[editorUndoStack.length - 1]
    editorUndoStack = editorUndoStack.slice(0, -1)
    persist()
    drawMinimap()
  }

  function clearStage() {
    dashAudio.play('button')
    pushStageUndo()
    state.draftStage = {
      ...state.draftStage,
      tiles: [[state.draftStage.length - 5, 0, 'goal', 5]],
      goalCol: state.draftStage.length - 5,
    }
    persist()
    drawMinimap()
  }

  function setStageSetting(key, delta) {
    dashAudio.play('button')
    const cur = state.draftStage.settings[key] || 5
    const next = Math.max(1, Math.min(9, cur + delta))
    state.draftStage = {
      ...state.draftStage,
      settings: { ...state.draftStage.settings, [key]: next },
    }
    persist()
  }

  function setStageTheme(themeId) {
    dashAudio.play('button')
    state.draftStage = { ...state.draftStage, theme: themeId }
    persist()
    drawMinimap()
  }

  function setStageLength(len) {
    dashAudio.play('button')
    pushStageUndo()
    const goalCol = Math.min(state.draftStage.goalCol, len - 4)
    const tiles = state.draftStage.tiles.filter((t) => t[0] < len - 1)
    if (!tiles.some((t) => t[2] === 'goal')) {
      tiles.push([len - 5, 0, 'goal', 5])
    }
    state.draftStage = normalizeStage({
      ...state.draftStage,
      length: len,
      goalCol: Math.max(12, goalCol),
      tiles,
    })
    editorScrollCol = Math.max(0, Math.min(editorScrollCol, Math.max(0, len - 12)))
    persist()
    drawMinimap()
  }

  function scrollEditorBy(deltaCols) {
    const maxScroll = Math.max(0, state.draftStage.length - 12)
    editorScrollCol = Math.max(0, Math.min(maxScroll, editorScrollCol + deltaCols))
    drawMinimap()
  }

  function pointerToStageCell(event) {
    if (!stageCanvas) return null
    const rect = stageCanvas.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * stageCanvas.width
    const y = ((event.clientY - rect.top) / rect.height) * stageCanvas.height
    const { groundY, tilePx } = editorLayoutMetrics
    if (y > groundY || y < 0) return null
    const col = Math.floor(x / tilePx + editorScrollCol)
    const row = Math.floor((groundY - y) / tilePx)
    if (col < 0 || col >= state.draftStage.length || row < 0 || row >= GRID_ROWS) return null
    return { col, row }
  }

  function applyStageTool(col, row, recordUndo = false) {
    // Keep spawn col 0..2 clear for safety
    if (col < 3 && editorTool !== 'eraser') {
      return
    }
    const existingIdx = state.draftStage.tiles.findIndex((t) => t[0] === col && t[1] === row)

    if (editorTool === 'eraser') {
      if (existingIdx === -1) return
      if (recordUndo) pushStageUndo()
      const nextTiles = state.draftStage.tiles.filter((_, i) => i !== existingIdx)
      state.draftStage = { ...state.draftStage, tiles: nextTiles }
      dashAudio.play('paint')
      persist()
      drawMinimap()
      return
    }

    const tileColor = editorTool === 'pad' || editorTool === 'star' || editorTool === 'grav_up'
      ? 4
      : editorTool === 'orb'
        ? (editorColor === 6 ? 6 : 4)
        : editorTool === 'ship'
          ? 7
          : editorTool === 'cube'
            ? 3
            : editorTool === 'grav_down'
              ? 6
              : editorTool === 'goal'
                ? 5
                : Math.max(1, editorColor)

    const targetRow = editorTool === 'goal' ? 0 : row
    const sameAlready = existingIdx >= 0 &&
      state.draftStage.tiles[existingIdx][2] === editorTool &&
      state.draftStage.tiles[existingIdx][3] === tileColor &&
      state.draftStage.tiles[existingIdx][1] === targetRow

    if (sameAlready) return
    if (recordUndo) pushStageUndo()

    let nextTiles = state.draftStage.tiles.filter((t) => !(t[0] === col && t[1] === targetRow))
    let nextGoalCol = state.draftStage.goalCol

    if (editorTool === 'goal') {
      // Only one goal flag per stage
      nextTiles = nextTiles.filter((t) => t[2] !== 'goal')
      nextGoalCol = col
    } else if (editorTool === 'star') {
      // Cap stars at 3 per stage (replace oldest if > 3)
      const stars = nextTiles.filter((t) => t[2] === 'star')
      if (stars.length >= 3) {
        const oldest = stars[0]
        nextTiles = nextTiles.filter((t) => t !== oldest)
      }
    }

    nextTiles.push([col, targetRow, editorTool, tileColor])
    state.draftStage = {
      ...state.draftStage,
      author: state.playerName,
      goalCol: nextGoalCol,
      tiles: nextTiles,
    }
    dashAudio.play('paint')
    persist()
    drawMinimap()
  }

  function handleStagePointerDown(e) {
    if (screen !== 'stage') return
    const cell = pointerToStageCell(e)
    editorHoverCell = cell
    if (!cell) return
    editorPainting = true
    applyStageTool(cell.col, cell.row, true)
  }

  function handleStagePointerMove(e) {
    if (screen !== 'stage') return
    const cell = pointerToStageCell(e)
    editorHoverCell = cell
    if (editorPainting && cell) {
      applyStageTool(cell.col, cell.row, false)
    }
  }

  function handleStagePointerUp() {
    editorPainting = false
  }

  function handleStageWheel(e) {
    if (screen !== 'stage') return
    e.preventDefault()
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    scrollEditorBy(delta * 0.025)
  }

  function scrubMinimap(e) {
    if (!stageMinimapCanvas) return
    const rect = stageMinimapCanvas.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const maxScroll = Math.max(0, state.draftStage.length - 12)
    editorScrollCol = frac * maxScroll
    drawMinimap()
  }

  function drawMinimap() {
    if (!stageMinimapCanvas) return
    const ctx = stageMinimapCanvas.getContext('2d')
    if (!ctx) return
    const w = stageMinimapCanvas.width
    const h = stageMinimapCanvas.height
    const theme = THEMES[state.draftStage.theme] || THEMES.sunny
    ctx.fillStyle = theme.sky
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = theme.grass
    ctx.fillRect(0, h - 5, w, 5)

    const colW = w / Math.max(1, state.draftStage.length)
    const rowH = (h - 6) / GRID_ROWS

    for (const [col, row, type, colorIdx] of state.draftStage.tiles) {
      const x = col * colW
      const y = h - 6 - (row + 1) * rowH
      ctx.fillStyle = type === 'goal'
        ? '#ffffff'
        : type === 'ship'
          ? '#e91e63'
          : type === 'cube'
            ? '#43a047'
            : type === 'grav_up'
              ? '#ff9800'
              : type === 'grav_down'
                ? '#00e5ff'
                : type === 'star' || type === 'pad' || type === 'orb'
                  ? '#fdd835'
                  : getColor(colorIdx || 1)
      ctx.fillRect(x, y, Math.max(2, colW), Math.max(2, type === 'goal' ? h - 6 : rowH))
    }

    // Visible viewport window box
    const visibleCols = stageCanvas ? stageCanvas.width / Math.max(24, editorLayoutMetrics.tilePx) : 20
    const vx = editorScrollCol * colW
    const vw = Math.min(w, visibleCols * colW)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2.5
    ctx.strokeRect(vx + 1, 1, Math.max(14, vw - 2), h - 2)
  }

  function playtestDraft(fromView = false) {
    const startCol = fromView ? Math.max(DEFAULT_START_COL, Math.floor(editorScrollCol) + 1) : DEFAULT_START_COL
    startPlayStage(
      { ...state.draftStage, author: state.playerName },
      { isCustomDraft: !fromView, returnTo: 'stage', startCol, forceNormal: !fromView }
    )
  }

  async function publishDraftToExplore(alsoOnline = publishAlsoOnline) {
    if (!draftIsVerified || !customDraftVerifiedReplay) {
      showToast('Beat your stage from START in Normal Playtest to verify & publish!')
      return
    }
    if (publishingOnline) return
    dashAudio.play('win')
    const countTiles = state.draftStage.tiles.length
    const autoDiff = state.draftStage.settings.speed >= 6 || countTiles > 35 ? 'Hard'
      : countTiles > 16 ? 'Medium' : 'Easy'
    const published = {
      ...normalizeStage({
        ...state.draftStage,
        id: `user-${Date.now().toString(36)}`,
        author: state.playerName || 'Builder',
        difficulty: autoDiff,
        replayTicks: customDraftVerifiedReplay,
      }),
      heroGrid: cloneGrid(state.activeHero),
      createdAt: Date.now(),
      onlineId: null,
      isUserStage: true,
    }
    state.publishedStages = [published, ...state.publishedStages]
    persist()

    if (alsoOnline) {
      publishingOnline = true
      try {
        const res = await publishDashStage({
          stage: published,
          heroGrid: published.heroGrid,
          replayTicks: published.replayTicks,
          author: published.author,
        })
        if (res.ok && res.stage) {
          published.onlineId = res.stage.onlineId || res.stage.id
          state.publishedStages = state.publishedStages.map((s) =>
            s.id === published.id ? { ...s, onlineId: published.onlineId } : s
          )
          onlineStages = [res.stage, ...onlineStages.filter((s) => s.id !== res.stage.id)]
          onlineOffline = false
          persist()
          showToast(`🌍 Published "${published.name}" to WORLD & Local!`)
        } else {
          showToast(`💾 Saved "${published.name}" locally (World offline)`)
        }
      } finally {
        publishingOnline = false
      }
    } else {
      showToast(`💾 Published "${published.name}" locally!`)
    }

    exploreTab = 'mine'
    exploreIndex = 0
    openExplore()
  }

  // ============================================================================
  // Explore (WORLD) Screen, Online Feed, Leaderboards & Ghosts
  // ============================================================================
  function openExplore() {
    dashAudio.play('button')
    clearTimers()
    showBoardModal = false
    screen = 'explore'
    initExploreFeedSim()
    if (!onlineFetchedOnce) {
      loadOnlineFeed(true)
    }
  }

  async function loadOnlineFeed(silent = false) {
    if (onlineLoading) return
    onlineLoading = true
    onlineStatusMsg = ''
    try {
      const res = await fetchDashFeed({ limit: 30, displayName: state.playerName })
      onlineFetchedOnce = true
      if (res.ok) {
        onlineStages = res.stages
        onlineOffline = false
        if (exploreTab === 'online') {
          exploreIndex = 0
          initExploreFeedSim()
        }
        if (!silent) showToast(`🌍 Loaded ${res.stages.length} World stages!`)
      } else {
        onlineOffline = true
        onlineStatusMsg = 'EditDash World is offline right now — play Featured & Local stages anytime!'
        if (!silent) showToast('World server offline — local stages ready!')
      }
    } finally {
      onlineLoading = false
    }
  }

  function setExploreTab(tab) {
    dashAudio.play('button')
    exploreTab = tab
    exploreIndex = 0
    if (tab === 'online' && (!onlineFetchedOnce || onlineOffline)) {
      loadOnlineFeed(true)
    }
    initExploreFeedSim()
  }

  function stepExploreCard(delta) {
    if (!filteredExplore.length) return
    dashAudio.play('button')
    exploreIndex = (safeExploreIndex + delta + filteredExplore.length) % filteredExplore.length
    initExploreFeedSim()
  }

  function initExploreFeedSim() {
    const stage = filteredExplore[safeExploreIndex]
    if (!stage) {
      exploreSim = null
      return
    }
    exploreSim = new DashSim(stage, { replayTicks: stage.replayTicks || [] })
    explorePauseTimer = 0
    accumulator = 0
  }

  function toggleLikeStage(stage) {
    if (!stage) return
    dashAudio.play('star')
    const prev = state.stats[stage.id] || { bestPct: 0, bestStars: 0, cleared: false, liked: false }
    const nextLiked = !prev.liked
    state.stats[stage.id] = { ...prev, liked: nextLiked }
    persist()

    const onlineId = stage.onlineId || (stage.isOnline ? stage.id : null)
    if (onlineId) {
      const op = nextLiked
        ? likeDashStage(onlineId, state.playerName)
        : unlikeDashStage(onlineId, state.playerName)
      op.catch(() => {})
    }
  }

  function getStageLikesCount(stage) {
    if (!stage) return 0
    const likedLocally = Boolean(state.stats[stage.id]?.liked)
    if (stage.isOnline) {
      const delta = likedLocally === Boolean(stage.likedByMe) ? 0 : likedLocally ? 1 : -1
      return Math.max(0, (stage.likes || 0) + delta)
    }
    // Friendly deterministic base likes for featured stages + user's like toggle
    const base = stage.isUserStage
      ? 1
      : 24 + ((stage.name.length * 13 + stage.length) % 68)
    return base + (likedLocally ? 1 : 0)
  }

  async function openStageBoard(stage) {
    if (!stage) return
    dashAudio.play('button')
    boardStage = stage
    boardEntries = []
    boardOffline = false
    boardLoading = true
    showBoardModal = true

    const onlineId = stage.onlineId || (stage.isOnline ? stage.id : null)
    if (onlineId) {
      const res = await fetchStageBoard(onlineId, state.playerName)
      if (res.ok) {
        boardEntries = res.entries
        boardOffline = false
      } else {
        boardOffline = true
      }
    } else {
      boardOffline = false
    }
    boardLoading = false
  }

  function raceGhostEntry(stage, entry) {
    if (!stage) return
    showBoardModal = false
    startPlayStage(stage, {
      returnTo: 'explore',
      forceNormal: true,
      ghostReplayTicks: entry?.replayTicks || stage.replayTicks || null,
      ghostHeroGrid: entry?.heroGrid || stage.heroGrid || null,
      ghostLabel: entry?.playerName || stage.topGhostName || stage.author || 'Ghost',
    })
  }

  async function deleteUserStage(stage) {
    if (!stage) return
    dashAudio.play('button')
    state.publishedStages = state.publishedStages.filter((s) => s.id !== stage.id)
    onlineStages = onlineStages.filter((s) => s.id !== stage.id)
    persist()
    const onlineId = stage.onlineId || (stage.isOnline ? stage.id : null)
    if (onlineId && stage.isMine) {
      deleteDashStage(onlineId, state.playerName).catch(() => {})
    }
    exploreIndex = 0
    initExploreFeedSim()
    showToast(`Deleted "${stage.name}"`)
  }

  function remixStage(stage) {
    if (!stage) return
    dashAudio.play('button')
    state.draftStage = normalizeStage({
      ...JSON.parse(JSON.stringify(stage)),
      id: 'draft-custom',
      name: `${stage.name} Remix`.slice(0, 24),
      author: state.playerName,
      replayTicks: null,
    })
    customDraftVerifiedSig = ''
    customDraftVerifiedReplay = null
    editorScrollCol = 0
    persist()
    openStageEditor()
    showToast(`Remixing "${stage.name}"!`)
  }

  function openShareForStage(stage) {
    dashAudio.play('button')
    shareCodeText = encodeShareCode({
      stage: stage || state.draftStage,
      hero: { name: state.activeHeroName, grid: state.activeHero },
    })
    importCodeInput = ''
    importError = ''
    showShareModal = true
  }

  function copyShareCode() {
    dashAudio.play('button')
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shareCodeText).then(
        () => showToast('Share code copied!'),
        () => showToast('Select and copy the code!')
      )
    } else {
      showToast('Select and copy the code!')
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
      if (decoded.stage) {
        const imported = {
          ...decoded.stage,
          heroGrid: decoded.hero?.grid || cloneGrid(state.activeHero),
          createdAt: Date.now(),
          isUserStage: true,
        }
        state.publishedStages = [imported, ...state.publishedStages]
        state.draftStage = normalizeStage(imported)
      }
      persist()
      showShareModal = false
      dashAudio.play('win')
      showToast(decoded.stage ? `Imported "${decoded.stage.name}"!` : `Imported hero "${decoded.hero.name}"!`)
      if (screen === 'explore') {
        exploreTab = 'mine'
        exploreIndex = 0
        initExploreFeedSim()
      }
    } catch (err) {
      importError = err?.message || 'Invalid EditDash share code'
    }
  }

  function handleExploreWheel(e) {
    if (screen !== 'explore' || exploreView !== 'feed' || showShareModal) return
    if (Math.abs(e.deltaY) < 18 && Math.abs(e.deltaX) < 18) return
    e.preventDefault()
    stepExploreCard((e.deltaY + e.deltaX) > 0 ? 1 : -1)
  }

  function handleExploreTouchStart(e) {
    if (exploreView !== 'feed' || showShareModal) return
    const t = e.touches[0]
    touchStartX = t.clientX
    touchStartY = t.clientY
  }

  function handleExploreTouchEnd(e) {
    if (touchStartX === null || exploreView !== 'feed') return
    const t = e.changedTouches[0]
    const dx = t.clientX - touchStartX
    const dy = t.clientY - touchStartY
    touchStartX = null
    touchStartY = null
    if (Math.abs(dx) > 45 || Math.abs(dy) > 45) {
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : -1) : (dy < 0 ? 1 : -1)
      stepExploreCard(dir)
    }
  }

  // ============================================================================
  // Main Fixed-Timestep Simulation & Rendering Loop
  // ============================================================================
  function spawnWinParticles(w, h) {
    const colors = ['#fdd835', '#ff6ea8', '#00bcd4', '#66bb6a', '#ff9800', '#ffffff']
    const next = []
    for (let i = 0; i < 48; i++) {
      next.push({
        x: w * (0.25 + Math.random() * 0.5),
        y: h * (0.2 + Math.random() * 0.4),
        vx: (Math.random() - 0.5) * 320,
        vy: -120 - Math.random() * 240,
        size: 6 + Math.random() * 7,
        color: colors[i % colors.length],
        life: 0.9 + Math.random() * 0.7,
        maxLife: 1.5,
      })
    }
    particles = next
  }

  function handleSimEvents(events, sim, canvasW, canvasH) {
    for (const ev of events) {
      if (ev.type === 'jump') dashAudio.play('jump')
      else if (ev.type === 'pad') dashAudio.play('pad')
      else if (ev.type === 'orb') dashAudio.play('orb')
      else if (ev.type === 'star') dashAudio.play('star')
      else if (ev.type === 'portal') {
        if (ev.portal === 'ship') dashAudio.play('portal_ship')
        else if (ev.portal === 'cube') dashAudio.play('portal_cube')
        else dashAudio.play('portal_grav')
      } else if (ev.type === 'crash') {
        dashAudio.play('crash')
        playPhase = 'crashed'
        jumpHeld = false
        debris = createCrashDebris(
          state.activeHero,
          sim.x,
          sim.y,
          sim.angle,
          sim.vx,
          sim.vy,
          sim.tick + attemptCount * 31
        )
        if (practiceMode) {
          // Practice Mode: burst debris briefly and respawn cleanly at the last checkpoint!
          practiceRespawnTimer = setTimeout(() => {
            if (screen === 'play' && practiceMode && playPhase === 'crashed') {
              respawnAtLastCheckpoint()
            }
          }, 420)
        } else {
          const pct = Math.round(sim.progress * 100)
          const prev = state.stats[activeStage.id] || { bestPct: 0, bestStars: 0, cleared: false, liked: false }
          state.stats[activeStage.id] = {
            ...prev,
            bestPct: Math.max(prev.bestPct || 0, pct),
            bestStars: Math.max(prev.bestStars || 0, sim.stars),
          }
          if (playStartCol === DEFAULT_START_COL) {
            state.lastReplay = {
              stageId: activeStage.id,
              stageSnapshot: normalizeStage(activeStage),
              heroGrid: cloneGrid(state.activeHero),
              replayTicks: sim.getReplayRle(),
              won: false,
              stars: sim.stars,
              progress: pct,
            }
          }
          persist()
          gameOverDelayTimer = setTimeout(() => {
            showGameOverModal = true
          }, 420)
        }
      } else if (ev.type === 'win') {
        dashAudio.play('win')
        playPhase = 'won'
        jumpHeld = false
        spawnWinParticles(canvasW, canvasH)
        if (!practiceMode) {
          const prev = state.stats[activeStage.id] || { bestPct: 0, bestStars: 0, cleared: false, liked: false }
          state.stats[activeStage.id] = {
            ...prev,
            bestPct: 100,
            bestStars: Math.max(prev.bestStars || 0, sim.stars),
            cleared: true,
          }
          const rle = sim.getReplayRle()
          if (playStartCol === DEFAULT_START_COL) {
            state.lastReplay = {
              stageId: activeStage.id,
              stageSnapshot: normalizeStage(activeStage),
              heroGrid: cloneGrid(state.activeHero),
              replayTicks: rle,
              won: true,
              stars: sim.stars,
              progress: 100,
            }
            if (playingCustomDraft) {
              customDraftVerifiedSig = stageSignature(state.draftStage)
              customDraftVerifiedReplay = rle
            }
            // Submit online run & ghost silently if this is an online stage
            const onlineId = activeStage.onlineId || (activeStage.isOnline ? activeStage.id : null)
            if (onlineId) {
              submitDashRun({
                stageId: onlineId,
                replayTicks: rle,
                stars: sim.stars,
                progress: 100,
                won: true,
                ticks: sim.tick,
                heroGrid: state.activeHero,
                playerName: state.playerName,
              }).catch(() => {})
            }
          }
          // Star Bank integration: dispatch earn-stars event on Normal Mode clear!
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('homework:earn-stars', {
              detail: { amount: Math.max(1, sim.stars || 1), reason: 'EditDash Clear' },
            }))
          }
          persist()
        }
      }
    }
  }

  function resizeCanvasToDisplay(canvas) {
    if (!canvas) return { w: 800, h: 480 }
    const rect = canvas.getBoundingClientRect()
    const w = Math.max(320, Math.round(rect.width))
    const h = Math.max(220, Math.round(rect.height))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    return { w, h }
  }

  function frameLoop(now) {
    if (!lastFrameMs) lastFrameMs = now
    const rawDt = Math.min(0.05, Math.max(0, (now - lastFrameMs) / 1000))
    lastFrameMs = now
    animTime += rawDt

    // Update particles
    if (particles.length) {
      particles = particles
        .map((p) => ({
          ...p,
          x: p.x + p.vx * rawDt,
          y: p.y + p.vy * rawDt,
          vy: p.vy + 460 * rawDt,
          life: p.life - rawDt,
        }))
        .filter((p) => p.life > 0)
    }

    // Update debris
    if (debris.length) {
      debris = stepDebris(debris, rawDt)
    }

    if (screen === 'hero' && heroPreviewCanvas) {
      const ctx = heroPreviewCanvas.getContext('2d')
      if (ctx) {
        const w = heroPreviewCanvas.width
        const h = heroPreviewCanvas.height
        ctx.clearRect(0, 0, w, h)
        // Mini sky + grass preview
        ctx.fillStyle = '#8fdcf6'
        ctx.fillRect(0, 0, w, h * 0.78)
        ctx.fillStyle = '#4f9a2f'
        ctx.fillRect(0, h * 0.78, w, 5)
        ctx.fillStyle = '#8fd14f'
        ctx.fillRect(0, h * 0.78 + 5, w, h * 0.22)
        const hopPhase = (animTime * 2.1) % 1
        const jumpHeight = Math.sin(hopPhase * Math.PI) * 34
        const spinDeg = hopPhase * 180
        drawHero(ctx, state.activeHero, w * 0.5, h * 0.78 - 28 - jumpHeight, 54, spinDeg, 1)
      }
    }

    if (screen === 'stage' && stageCanvas) {
      const { w, h } = resizeCanvasToDisplay(stageCanvas)
      const ctx = stageCanvas.getContext('2d')
      if (ctx) {
        editorLayoutMetrics = renderStageEditor(ctx, {
          width: w,
          height: h,
          stage: state.draftStage,
          scrollCol: editorScrollCol,
          hoverCell: editorHoverCell,
          selectedTool: editorTool,
          selectedColor: editorColor,
          timeSec: animTime,
        })
      }
    }

    if (mainCanvas && screen !== 'hero' && screen !== 'stage') {
      const { w, h } = resizeCanvasToDisplay(mainCanvas)
      const ctx = mainCanvas.getContext('2d')
      if (ctx) {
        if (screen === 'title') {
          if (!titleSim) initTitleDemo()
          accumulator += rawDt
          while (accumulator >= DT) {
            accumulator -= DT
            if (titleSim.status === 'playing') {
              titleSim.step()
            } else {
              initTitleDemo()
            }
          }
          renderGameWorld(ctx, {
            width: w,
            height: h,
            sim: titleSim,
            heroGrid: state.activeHero,
            timeSec: animTime,
          })
        } else if (screen === 'play' && playSim) {
          if (playPhase === 'running') {
            accumulator += rawDt
            while (accumulator >= DT && playPhase === 'running') {
              accumulator -= DT
              const events = playSim.step(jumpHeld)
              if (ghostSim && ghostSim.status === 'playing') {
                ghostSim.step()
              }
              handleSimEvents(events, playSim, w, h)
              // Practice Mode auto-checkpoint every ~6 safe tiles
              if (
                practiceMode &&
                playPhase === 'running' &&
                playSim.x - lastAutoCheckpointX >= 6.0 &&
                playSim.isSafeForCheckpoint()
              ) {
                const cp = playSim.createCheckpoint()
                checkpoints = [...checkpoints, cp]
                lastAutoCheckpointX = cp.x
                dashAudio.play('checkpoint')
              }
            }
            hudProgress = Math.round(playSim.progress * 100)
            hudStars = playSim.stars
            hudMode = playSim.mode
            hudGravityDir = playSim.gravityDir
          }
          renderGameWorld(ctx, {
            width: w,
            height: h,
            sim: playSim,
            ghostSim,
            heroGrid: state.activeHero,
            ghostHeroGrid: activeGhostHero || activeStage.heroGrid || null,
            checkpoints: practiceMode ? checkpoints : [],
            debris,
            particles,
            timeSec: animTime,
            showTapHint: playPhase === 'ready',
          })
        } else if (screen === 'replay' && replaySim) {
          if (!replayPaused && replaySim.status === 'playing') {
            accumulator += rawDt * replaySpeed
            while (accumulator >= DT && replaySim.status === 'playing') {
              accumulator -= DT
              const evs = replaySim.step()
              for (const ev of evs) {
                if (ev.type === 'crash') {
                  debris = createCrashDebris(
                    replayHeroGrid || state.activeHero,
                    replaySim.x,
                    replaySim.y,
                    replaySim.angle,
                    replaySim.vx,
                    replaySim.vy,
                    replaySim.tick
                  )
                }
              }
            }
            replayCurrentTick = replaySim.tick
            replayFinished = replaySim.status !== 'playing'
          }
          renderGameWorld(ctx, {
            width: w,
            height: h,
            sim: replaySim,
            heroGrid: replayHeroGrid || state.activeHero,
            debris,
            timeSec: animTime,
          })
        } else if (screen === 'explore') {
          if (!exploreSim && currentExploreStage) {
            initExploreFeedSim()
          }
          if (exploreSim) {
            if (exploreSim.status === 'playing') {
              accumulator += rawDt
              while (accumulator >= DT && exploreSim.status === 'playing') {
                accumulator -= DT
                exploreSim.step()
              }
            } else {
              explorePauseTimer += rawDt
              if (explorePauseTimer > 0.9) {
                initExploreFeedSim()
              }
            }
            renderGameWorld(ctx, {
              width: w,
              height: h,
              sim: exploreSim,
              heroGrid: currentExploreStage?.heroGrid || state.activeHero,
              timeSec: animTime,
            })
          }
        }
      }
    }

    rafId = requestAnimationFrame(frameLoop)
  }

  // ============================================================================
  // Keyboard Controls
  // ============================================================================
  function handleKeyDown(e) {
    // Do not intercept typing inside text inputs
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return

    if (screen === 'play') {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault()
        if (!e.repeat) triggerJumpDown()
      } else if (e.code === 'KeyR') {
        e.preventDefault()
        retryPlay()
      } else if (e.code === 'KeyC' && practiceMode && playPhase === 'running') {
        e.preventDefault()
        if (!e.repeat) dropManualCheckpoint()
      } else if ((e.code === 'KeyZ' || e.code === 'Backspace') && practiceMode && checkpoints.length) {
        e.preventDefault()
        if (!e.repeat) undoLastCheckpoint()
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault()
        if (playPhase === 'running' || playPhase === 'paused') togglePause()
      }
    } else if (screen === 'explore' && exploreView === 'feed' && !showShareModal && !showBoardModal) {
      if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
        e.preventDefault()
        stepExploreCard(1)
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
        e.preventDefault()
        stepExploreCard(-1)
      }
    } else if (screen === 'stage') {
      if (e.code === 'ArrowRight') {
        e.preventDefault()
        scrollEditorBy(3)
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault()
        scrollEditorBy(-3)
      }
    }
  }

  function handleKeyUp(e) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      triggerJumpUp()
    }
  }

  onMount(() => {
    refreshStarUnlocks()
    initTitleDemo()
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('pointerup', handleStagePointerUp)
    window.addEventListener('storage', refreshStarUnlocks)
    rafId = requestAnimationFrame(frameLoop)
  })

  onDestroy(() => {
    clearTimers()
    if (toastTimer) clearTimeout(toastTimer)
    if (rafId) cancelAnimationFrame(rafId)
    window.removeEventListener('keydown', handleKeyDown)
    window.removeEventListener('keyup', handleKeyUp)
    window.removeEventListener('pointerup', handleStagePointerUp)
    window.removeEventListener('storage', refreshStarUnlocks)
    dashAudio.dispose()
  })
</script>

<div class="editdash-root" data-screen={screen}>
  <!-- Shared full-viewport canvas for Title, Play, Replay, and Explore -->
  {#if screen !== 'hero' && screen !== 'stage'}
    <canvas
      bind:this={mainCanvas}
      class="world-canvas"
      class:interactive={screen === 'play'}
      on:pointerdown={(e) => {
        if (screen === 'play') {
          e.preventDefault()
          triggerJumpDown()
        }
      }}
      on:pointerup={() => {
        if (screen === 'play') triggerJumpUp()
      }}
      on:pointercancel={() => {
        if (screen === 'play') triggerJumpUp()
      }}
      on:wheel={(e) => {
        if (screen === 'explore') handleExploreWheel(e)
      }}
      on:touchstart={(e) => {
        if (screen === 'explore') handleExploreTouchStart(e)
      }}
      on:touchend={(e) => {
        if (screen === 'explore') handleExploreTouchEnd(e)
      }}
    ></canvas>
  {/if}

  <!-- ====================================================================== -->
  <!-- 1. TITLE SCREEN                                                        -->
  <!-- ====================================================================== -->
  {#if screen === 'title'}
    <div class="overlay-layer title-overlay">
      <div class="top-strip">
        <div class="name-chip">
          <span class="chip-label">NAME</span>
          <input
            class="name-input"
            type="text"
            maxlength="16"
            bind:value={state.playerName}
            on:change={persist}
            aria-label="Player name"
          />
        </div>
        <div class="badge-pill">
          CLEARED {clearedPresetsCount}/{PRESET_STAGES.length} · ★ {totalStarsEarned}
        </div>
        <div class="toggle-group">
          <button class="ed-btn ed-sm" class:btn-green={state.settings.sound} class:btn-gray={!state.settings.sound} on:click={toggleSound}>
            {state.settings.sound ? '🔊 SOUND' : '🔇 MUTE'}
          </button>
          <button class="ed-btn ed-sm" class:btn-cyan={state.settings.music} class:btn-gray={!state.settings.music} on:click={toggleMusic}>
            {state.settings.music ? '🎵 MUSIC' : '🎵 OFF'}
          </button>
          <button class="ed-btn ed-sm" class:btn-purple={state.settings.ghost} class:btn-gray={!state.settings.ghost} on:click={toggleGhost}>
            {state.settings.ghost ? '👻 GHOST' : '👻 OFF'}
          </button>
          <button class="ed-btn ed-sm" class:btn-emerald={practiceMode} class:btn-gray={!practiceMode} on:click={() => togglePracticeMode()}>
            {practiceMode ? '◆ PRACTICE' : '◆ NORMAL'}
          </button>
        </div>
      </div>

      <div class="title-center">
        <h1 class="ed-title">EDITDASH</h1>
        <div class="ed-subtitle">
          STAGE: {activeStage.name.toUpperCase()} ({activeStage.difficulty}) · HERO: {state.activeHeroName.toUpperCase()}
        </div>

        <div class="title-actions">
          <button class="ed-btn ed-xl btn-green" on:click={() => startPlayStage(activeStage, { returnTo: 'title' })}>
            ▶ PLAY
          </button>
          <div class="title-row">
            <button class="ed-btn ed-md btn-orange" on:click={openHeroEditor}>
              🖍 DRAW HERO
            </button>
            <button class="ed-btn ed-md btn-blue" on:click={openStageEditor}>
              🧱 DRAW STAGE
            </button>
            <button class="ed-btn ed-md btn-purple" on:click={openExplore}>
              🌍 EXPLORE
            </button>
            {#if state.lastReplay}
              <button class="ed-btn ed-md btn-cyan" on:click={openLastReplay}>
                🎬 REPLAY
              </button>
            {/if}
          </div>
        </div>
      </div>
    </div>

  <!-- ====================================================================== -->
  <!-- 2. PLAY / READY SCREEN                                                 -->
  <!-- ====================================================================== -->
  {:else if screen === 'play'}
    <div class="overlay-layer play-overlay">
      <div class="play-hud">
        <div class="hud-left">
          <button class="ed-btn ed-xs btn-slate" on:click={exitPlay}>← BACK</button>
          <div class="hud-stage-tag">{activeStage.name}</div>
          <div class="hud-att">ATT {attemptCount}</div>
          {#if hudMode === 'ship'}
            <div class="hud-mode-tag mode-ship">🚀 SHIP</div>
          {/if}
          {#if hudGravityDir === -1}
            <div class="hud-mode-tag mode-grav">⬆ FLIP</div>
          {/if}
          {#if activeGhostLabel && !practiceMode}
            <div class="hud-mode-tag mode-ghost">👻 {activeGhostLabel}</div>
          {/if}
        </div>

        <div class="hud-progress-wrap">
          <div class="progress-track">
            <div class="progress-fill" class:practice-fill={practiceMode} style="width: {hudProgress}%"></div>
          </div>
          <span class="progress-pct">{hudProgress}%</span>
        </div>

        <div class="hud-right">
          <div class="star-slots" aria-label="Stars collected">
            {#each Array(Math.max(3, hudTotalStars)) as _, i}
              <span class="star-slot" class:earned={i < hudStars}>★</span>
            {/each}
          </div>
          <button
            class="ed-btn ed-xs"
            class:btn-emerald={practiceMode}
            class:btn-slate={!practiceMode}
            on:click={() => togglePracticeMode()}
            title="Toggle Practice Mode"
          >
            {practiceMode ? '◆ PRAC' : '◆ NORM'}
          </button>
          <button class="ed-btn ed-xs btn-orange" on:click={retryPlay} title="Restart">↻</button>
          <button class="ed-btn ed-xs btn-blue" on:click={togglePause} title="Pause">
            {playPhase === 'paused' ? '▶' : '❚❚'}
          </button>
        </div>
      </div>

      {#if playPhase === 'ready'}
        <div class="ready-banner">
          <div class="ed-outline-msg">
            {practiceMode ? '◆ PRACTICE MODE — TAP OR SPACE TO DASH!' : 'TAP OR PRESS SPACE TO DASH!'}
          </div>
        </div>
      {/if}

      {#if practiceMode && (playPhase === 'running' || playPhase === 'ready')}
        <div
          class="practice-bar"
          on:pointerdown|stopPropagation
          role="group"
          aria-label="Practice Mode Checkpoints"
        >
          <button
            class="ed-btn ed-xs btn-emerald"
            on:click={dropManualCheckpoint}
            disabled={playPhase !== 'running'}
            title="Place Checkpoint (C)"
          >
            ◆ Checkpoint (C)
          </button>
          <button
            class="ed-btn ed-xs btn-orange"
            on:click={undoLastCheckpoint}
            disabled={!checkpoints.length}
            title="Undo Last Checkpoint (Z)"
          >
            ↶ Undo CP
          </button>
          <span class="cp-count-pill">◆ {checkpoints.length}</span>
        </div>
      {/if}

      {#if playPhase === 'paused'}
        <div class="modal-backdrop">
          <div class="ed-sheet compact-sheet">
            <h2 class="sheet-title">PAUSED</h2>
            <p class="sheet-sub">{activeStage.name} · {hudProgress}% {practiceMode ? '· ◆ PRACTICE' : ''}</p>
            <div class="sheet-btn-grid">
              <button class="ed-btn ed-md btn-green" on:click={togglePause}>▶ RESUME</button>
              <button class="ed-btn ed-md btn-orange" on:click={retryPlay}>↻ RESTART</button>
              <button
                class="ed-btn ed-md span-2"
                class:btn-emerald={practiceMode}
                class:btn-gray={!practiceMode}
                on:click={() => togglePracticeMode()}
              >
                {practiceMode ? '◆ PRACTICE: ON' : '◆ PRACTICE: OFF'}
              </button>
              <button class="ed-btn ed-md btn-blue" on:click={openStageEditor}>🧱 DRAW STAGE</button>
              <button class="ed-btn ed-md btn-slate" on:click={exitPlay}>← EXIT</button>
            </div>
          </div>
        </div>
      {/if}

      {#if playPhase === 'crashed' && showGameOverModal}
        <div class="modal-backdrop">
          <div class="ed-sheet compact-sheet">
            <h2 class="sheet-title crash-title">CRASHED!</h2>
            <p class="sheet-sub">
              {hudProgress}% · BEST {state.stats[activeStage.id]?.bestPct || hudProgress}% · ★ {hudStars}/{hudTotalStars}
            </p>
            <div class="sheet-btn-grid">
              <button class="ed-btn ed-md btn-green" on:click={retryPlay}>↻ TRY AGAIN</button>
              {#if state.lastReplay}
                <button class="ed-btn ed-md btn-cyan" on:click={openLastReplay}>🎬 WATCH REPLAY</button>
              {/if}
              <button class="ed-btn ed-md btn-orange" on:click={openHeroEditor}>🖍 DRAW HERO</button>
              <button class="ed-btn ed-md btn-blue" on:click={openStageEditor}>🧱 DRAW STAGE</button>
              <button class="ed-btn ed-md btn-purple" on:click={openExplore}>🌍 EXPLORE</button>
              <button class="ed-btn ed-md btn-slate" on:click={exitPlay}>
                {playReturnScreen === 'stage' ? '← EDITOR' : '🏠 MENU'}
              </button>
            </div>
          </div>
        </div>
      {/if}

      {#if playPhase === 'won'}
        <div class="modal-backdrop">
          <div class="ed-sheet compact-sheet">
            <h2 class="sheet-title win-title">
              {practiceMode ? 'PRACTICE CLEAR! ◆' : 'STAGE CLEAR! 🎉'}
            </h2>
            <div class="win-stars">
              {#each Array(Math.max(3, hudTotalStars)) as _, i}
                <span class="win-star" class:earned={i < hudStars}>★</span>
              {/each}
            </div>
            <p class="sheet-sub">
              {#if practiceMode}
                Great practice on {activeStage.name}! Beat Normal Mode to earn official stars &amp; publish.
              {:else}
                {activeStage.name} cleared in {attemptCount} {attemptCount === 1 ? 'attempt' : 'attempts'}!
              {/if}
            </p>
            <div class="sheet-btn-grid">
              {#if practiceMode}
                <button
                  class="ed-btn ed-md btn-green span-2"
                  on:click={() => startPlayStage(activeStage, { isCustomDraft: playingCustomDraft, returnTo: playReturnScreen, forceNormal: true })}
                >
                  ▶ TRY NORMAL MODE
                </button>
              {:else}
                {#if playingCustomDraft && draftIsVerified}
                  <button
                    class="ed-btn ed-md btn-purple span-2"
                    disabled={publishingOnline}
                    on:click={() => publishDraftToExplore(true)}
                  >
                    {publishingOnline ? '⏳ PUBLISHING...' : '🌍 PUBLISH TO WORLD & LOCAL'}
                  </button>
                  <button
                    class="ed-btn ed-sm btn-blue span-2"
                    disabled={publishingOnline}
                    on:click={() => publishDraftToExplore(false)}
                  >
                    💾 PUBLISH LOCALLY ONLY
                  </button>
                {/if}
                {#if !playingCustomDraft}
                  <button class="ed-btn ed-md btn-green" on:click={playNextPresetStage}>▶ NEXT STAGE</button>
                {/if}
                {#if state.lastReplay}
                  <button class="ed-btn ed-md btn-cyan" on:click={openLastReplay}>🎬 WATCH REPLAY</button>
                {/if}
              {/if}
              <button class="ed-btn ed-md btn-orange" on:click={retryPlay}>↻ PLAY AGAIN</button>
              <button class="ed-btn ed-md btn-purple" on:click={openExplore}>🌍 EXPLORE</button>
              <button class="ed-btn ed-md btn-slate" on:click={exitPlay}>
                {playReturnScreen === 'stage' ? '← EDITOR' : '🏠 MENU'}
              </button>
            </div>
          </div>
        </div>
      {/if}
    </div>

  <!-- ====================================================================== -->
  <!-- 3. REPLAY SCREEN                                                       -->
  <!-- ====================================================================== -->
  {:else if screen === 'replay'}
    <div class="overlay-layer replay-overlay">
      <div class="play-hud">
        <div class="hud-left">
          <button class="ed-btn ed-xs btn-slate" on:click={exitReplay}>← BACK</button>
          <span class="replay-blink">● REPLAY</span>
          <span class="hud-stage-tag">{replayStage?.name || ''}</span>
        </div>
        <div class="hud-right">
          <button class="ed-btn ed-xs btn-orange" on:click={cycleReplaySpeed}>{replaySpeed}×</button>
          <button class="ed-btn ed-xs btn-blue" on:click={() => {
            dashAudio.play('button')
            if (replayFinished) seekReplay(0)
            replayPaused = !replayPaused
          }}>
            {replayPaused || replayFinished ? '▶' : '❚❚'}
          </button>
        </div>
      </div>

      <div class="replay-bottom">
        <div class="scrubber-row">
          <button class="ed-btn ed-xs btn-cyan" on:click={() => { seekReplay(0); replayPaused = false }}>↻</button>
          <input
            class="replay-scrubber"
            type="range"
            min="0"
            max={replayMaxTick}
            value={replayCurrentTick}
            on:input={(e) => seekReplay(e.currentTarget.value)}
            aria-label="Replay scrubber"
          />
          <span class="scrubber-pct">{Math.round((replayCurrentTick / Math.max(1, replayMaxTick)) * 100)}%</span>
        </div>
        <div class="replay-actions">
          <button class="ed-btn ed-md btn-green" on:click={() => startPlayStage(replayStage, { returnTo: replayReturnScreen })}>
            ▶ PLAY THIS STAGE
          </button>
          <button class="ed-btn ed-md btn-slate" on:click={exitReplay}>BACK</button>
        </div>
      </div>
    </div>

  <!-- ====================================================================== -->
  <!-- 4. DRAW HERO EDITOR                                                    -->
  <!-- ====================================================================== -->
  {:else if screen === 'hero'}
    <div class="hero-editor-screen">
      <div class="editor-topbar">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>← BACK</button>
        <input
          class="name-input dark-input"
          type="text"
          maxlength="18"
          bind:value={heroSaveName}
          on:change={() => { state.activeHeroName = heroSaveName; persist() }}
          placeholder="Hero Name"
          aria-label="Hero name"
        />
        <button class="ed-btn ed-xs btn-magenta" on:click={() => { dashAudio.play('button'); showAiDrawModal = true }}>
          ✨ AI DRAW
        </button>
        <button class="ed-btn ed-xs btn-purple" on:click={() => { dashAudio.play('button'); showHeroPresets = true }}>
          ★ PRESETS
        </button>
        <button class="ed-btn ed-xs btn-blue" on:click={undoHero} disabled={!heroUndoStack.length}>↶ UNDO</button>
        <button class="ed-btn ed-xs btn-cyan" on:click={flipHero}>⇄ FLIP</button>
        <button class="ed-btn ed-xs btn-red" on:click={clearHero}>🗑 CLEAR</button>
        <button class="ed-btn ed-xs btn-green" on:click={goTitle}>✓ OK</button>
      </div>

      <div class="hero-workspace">
        <!-- Left Crayon & Eraser Swatch Column (EditBird 2 UI_ORDER) -->
        <div class="crayon-palette" role="group" aria-label="Crayon colors">
          {#each UI_ORDER as idx}
            <button
              class="crayon-btn"
              class:selected={selectedHeroColor === idx}
              title={COLOR_NAMES[idx]}
              aria-label={COLOR_NAMES[idx]}
              on:click={() => { selectedHeroColor = idx; dashAudio.play('button') }}
            >
              {@html CRAYON_SVGS[idx]}
            </button>
          {/each}
        </div>

        <!-- Center 12x12 EditBird Checkerboard Drawing Frame -->
        <div class="hero-grid-shell">
          <div
            class="hero-grid"
            role="application"
            aria-label="12x12 Hero Pixel Grid"
            on:pointerup={() => (heroPainting = false)}
            on:pointerleave={() => (heroPainting = false)}
          >
            {#each state.activeHero as row, r}
              {#each row as cell, c}
                <div
                  class="hero-cell"
                  class:checker={(r + c) % 2 === 1}
                  style={cell > 0 ? `background:${getColor(cell)}` : ''}
                  on:pointerdown={(e) => {
                    e.preventDefault()
                    heroPainting = true
                    paintHeroCell(r, c, true)
                  }}
                  on:pointerenter={() => {
                    if (heroPainting) paintHeroCell(r, c, false)
                  }}
                  role="button"
                  tabindex="-1"
                  aria-label="Pixel {r},{c}"
                ></div>
              {/each}
            {/each}
          </div>
        </div>

        <!-- Right Live Spinning Preview & Quick Actions -->
        <div class="hero-preview-col">
          <div class="preview-card">
            <div class="preview-label">LIVE PREVIEW</div>
            <canvas bind:this={heroPreviewCanvas} width="150" height="140" class="hero-preview-canvas"></canvas>
            <div class="preview-color-tag">
              TOOL: {COLOR_NAMES[selectedHeroColor]}
            </div>
          </div>
          <button class="ed-btn ed-sm btn-magenta" on:click={() => { dashAudio.play('button'); showAiDrawModal = true }}>
            ✨ AI DRAW
          </button>
          <button class="ed-btn ed-sm btn-orange" on:click={saveCurrentHero}>💾 SAVE HERO</button>
          <button class="ed-btn ed-sm btn-green" on:click={() => startPlayStage(activeStage, { returnTo: 'title' })}>
            ▶ PLAY
          </button>
          <button class="ed-btn ed-sm btn-blue" on:click={openStageEditor}>🧱 DRAW STAGE</button>
        </div>
      </div>

      {#if showAiDrawModal}
        <div class="modal-backdrop" on:click|self={() => (showAiDrawModal = false)} role="presentation">
          <div class="ed-sheet magic-sheet">
            <div class="sheet-head">
              <h2 class="sheet-title">✨ AI / MAGIC DRAW</h2>
              <button class="ed-btn ed-xs btn-slate" on:click={() => (showAiDrawModal = false)}>✕ CLOSE</button>
            </div>
            <p class="sheet-sub">Type anything (even with a color like "Purple Dragon"!) or tap a chip below:</p>
            <form
              class="ai-form"
              on:submit|preventDefault={() => runAiHeroDraw()}
            >
              <input
                class="name-input ai-prompt-input"
                type="text"
                maxlength="48"
                placeholder="e.g. Blue Dragon, Cute Shark, Space Cat..."
                bind:value={aiPromptInput}
                disabled={aiGenerating}
                aria-label="AI Draw prompt"
              />
              <button
                type="submit"
                class="ed-btn ed-sm btn-magenta"
                disabled={aiGenerating || !aiPromptInput.trim()}
              >
                {aiGenerating ? '✨ DRAWING...' : '✨ DRAW'}
              </button>
            </form>
            <div class="chip-grid" role="group" aria-label="Quick hero ideas">
              {#each QUICK_HERO_PROMPTS as chip}
                <button
                  type="button"
                  class="magic-chip"
                  disabled={aiGenerating}
                  on:click={() => runAiHeroDraw(chip)}
                >
                  ✨ {chip}
                </button>
              {/each}
            </div>
          </div>
        </div>
      {/if}

      {#if showHeroPresets}
        <div class="modal-backdrop" on:click|self={() => (showHeroPresets = false)} role="presentation">
          <div class="ed-sheet gallery-sheet">
            <div class="sheet-head">
              <h2 class="sheet-title">HERO GALLERY</h2>
              <button class="ed-btn ed-xs btn-slate" on:click={() => (showHeroPresets = false)}>✕ CLOSE</button>
            </div>
            <div class="hero-gallery-grid">
              {#each availablePresetHeroes as preset}
                <button class="hero-card" class:reward-card={Boolean(preset.rewardId)} on:click={() => selectPresetHero(preset)}>
                  <div class="hero-thumb">{@html heroGridToSvg(preset.grid)}</div>
                  <span>{preset.rewardId ? '🌟 ' : ''}{preset.name}</span>
                </button>
              {/each}
              {#each state.savedHeroes as saved}
                <button class="hero-card saved-card" on:click={() => selectPresetHero(saved)}>
                  <div class="hero-thumb">{@html heroGridToSvg(saved.grid)}</div>
                  <span>★ {saved.name}</span>
                </button>
              {/each}
            </div>
          </div>
        </div>
      {/if}
    </div>

  <!-- ====================================================================== -->
  <!-- 5. DRAW STAGE HORIZONTAL EDITOR                                        -->
  <!-- ====================================================================== -->
  {:else if screen === 'stage'}
    <div class="stage-editor-screen">
      <div class="editor-topbar stage-top">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>← BACK</button>
        <input
          class="name-input stage-name-input"
          type="text"
          maxlength="24"
          bind:value={state.draftStage.name}
          on:change={persist}
          aria-label="Stage name"
        />
        <button
          class="ed-btn ed-xs btn-magenta"
          on:click={() => { dashAudio.play('button'); showMagicStageModal = true }}
          title="Generate a guaranteed-beatable stage"
        >
          ✨ MAGIC STAGE
        </button>
        <button
          class="ed-btn ed-xs"
          class:btn-purple={showStageSettings}
          class:btn-cyan={!showStageSettings}
          on:click={() => { dashAudio.play('button'); showStageSettings = !showStageSettings }}
        >
          ⚙ SETTINGS
        </button>
        <button class="ed-btn ed-xs btn-blue" on:click={undoStage} disabled={!editorUndoStack.length}>↶</button>
        <button class="ed-btn ed-xs btn-orange" on:click={() => playtestDraft(true)} title="Test from current view">
          ▶ VIEW
        </button>
        <button class="ed-btn ed-xs btn-green" on:click={() => playtestDraft(false)}>
          ▶ PLAYTEST
        </button>
        <button
          class="ed-btn ed-xs"
          class:btn-purple={draftIsVerified}
          class:btn-gray={!draftIsVerified}
          disabled={publishingOnline}
          on:click={() => publishDraftToExplore(publishAlsoOnline)}
        >
          {draftIsVerified ? (publishingOnline ? '⏳...' : '✓ PUBLISH') : '🔒 PUBLISH'}
        </button>
      </div>

      <!-- Dedicated unobstructed stage canvas viewport -->
      <div class="stage-canvas-wrap">
        <canvas
          bind:this={stageCanvas}
          class="stage-canvas"
          on:pointerdown={handleStagePointerDown}
          on:pointermove={handleStagePointerMove}
          on:pointerup={handleStagePointerUp}
          on:pointercancel={handleStagePointerUp}
          on:wheel={handleStageWheel}
        ></canvas>

        {#if showStageSettings}
          <div class="stage-settings-drawer">
            <div class="stepper-row">
              <div class="stepper">
                <span class="step-lbl">SPEED</span>
                <button class="step-btn" on:click={() => setStageSetting('speed', -1)}>−</button>
                <span class="step-val">{state.draftStage.settings.speed}</span>
                <button class="step-btn" on:click={() => setStageSetting('speed', 1)}>+</button>
              </div>
              <div class="stepper">
                <span class="step-lbl">GRAVITY</span>
                <button class="step-btn" on:click={() => setStageSetting('gravity', -1)}>−</button>
                <span class="step-val">{state.draftStage.settings.gravity}</span>
                <button class="step-btn" on:click={() => setStageSetting('gravity', 1)}>+</button>
              </div>
              <div class="stepper">
                <span class="step-lbl">JUMP</span>
                <button class="step-btn" on:click={() => setStageSetting('jump', -1)}>−</button>
                <span class="step-val">{state.draftStage.settings.jump}</span>
                <button class="step-btn" on:click={() => setStageSetting('jump', 1)}>+</button>
              </div>
              <div class="stepper">
                <span class="step-lbl">LEN</span>
                {#each [40, 60, 80, 100, 120] as len}
                  <button
                    class="mini-pill"
                    class:active={state.draftStage.length === len}
                    on:click={() => setStageLength(len)}
                  >{len}</button>
                {/each}
              </div>
            </div>
            <div class="theme-row">
              <span class="step-lbl">THEME</span>
              {#each availableThemes as th}
                <button
                  class="mini-pill"
                  class:active={state.draftStage.theme === th}
                  style="border-bottom: 3px solid {THEMES[th].grassTop}"
                  on:click={() => setStageTheme(th)}
                >
                  {th === 'galaxy' ? '🌌 ' : ''}{THEMES[th].name}
                </button>
              {/each}
              <label class="online-toggle-lbl">
                <input type="checkbox" bind:checked={publishAlsoOnline} />
                <span>🌍 World</span>
              </label>
              <button class="mini-pill danger-pill" on:click={clearStage}>🗑 CLEAR</button>
              <button class="mini-pill" on:click={() => openShareForStage(state.draftStage)}>🔗 SHARE</button>
            </div>
          </div>
        {/if}

        {#if showMagicStageModal}
          <div class="modal-backdrop" on:click|self={() => (showMagicStageModal = false)} role="presentation">
            <div class="ed-sheet compact-sheet">
              <div class="sheet-head">
                <h2 class="sheet-title">✨ MAGIC STAGE</h2>
                <button class="ed-btn ed-xs btn-slate" on:click={() => (showMagicStageModal = false)}>✕ CLOSE</button>
              </div>
              <p class="sheet-sub">
                Generates a guaranteed-beatable rhythmic stage ({state.draftStage.length} tiles · {THEMES[state.draftStage.theme]?.name || 'Sunny'})!
              </p>
              <div class="magic-opts">
                <div class="magic-opt-row">
                  <span class="step-lbl">DIFFICULTY</span>
                  {#each ['Easy', 'Medium', 'Hard'] as diff}
                    <button
                      class="mini-pill"
                      class:active={magicDifficulty === diff}
                      on:click={() => { magicDifficulty = diff; dashAudio.play('button') }}
                    >
                      {diff}
                    </button>
                  {/each}
                </div>
                <div class="magic-opt-row">
                  <span class="step-lbl">PORTALS (SHIP &amp; GRAVITY)</span>
                  <button
                    class="mini-pill"
                    class:active={magicIncludePortals}
                    on:click={() => { magicIncludePortals = !magicIncludePortals; dashAudio.play('button') }}
                  >
                    {magicIncludePortals ? '🚀 ON' : 'OFF'}
                  </button>
                </div>
              </div>
              <button class="ed-btn ed-md btn-magenta" style="width: 100%; margin-top: 10px" on:click={runMagicStageGen}>
                ✨ GENERATE BEATABLE STAGE
              </button>
            </div>
          </div>
        {/if}
      </div>

      <!-- Bottom dock cleanly BELOW the canvas: Minimap + Tools + Crayon Colors -->
      <div class="stage-dock">
        <div class="minimap-row">
          <button class="ed-btn ed-xs btn-slate" on:click={() => scrollEditorBy(-6)} aria-label="Scroll left">◀</button>
          <canvas
            bind:this={stageMinimapCanvas}
            width="520"
            height="34"
            class="stage-minimap"
            on:pointerdown={(e) => { minimapDragging = true; scrubMinimap(e) }}
            on:pointermove={(e) => { if (minimapDragging) scrubMinimap(e) }}
            on:pointerup={() => (minimapDragging = false)}
            on:pointerleave={() => (minimapDragging = false)}
          ></canvas>
          <button class="ed-btn ed-xs btn-slate" on:click={() => scrollEditorBy(6)} aria-label="Scroll right">▶</button>
        </div>

        <div class="tool-dock-row">
          <div class="tool-pills">
            {#each STAGE_TOOLS as tool}
              <button
                class="tool-pill"
                class:active={editorTool === tool.id}
                style="--tcol: {tool.color}"
                on:click={() => { editorTool = tool.id; dashAudio.play('button') }}
              >
                {#if tool.icon === 'pad'}
                  <span class="pad-icon" aria-hidden="true"></span>
                {:else}
                  <span class="tool-icon">{tool.icon}</span>
                {/if}
                <span class="tool-label">{tool.label}</span>
              </button>
            {/each}
          </div>

          <div class="stage-swatches" aria-label="Tile color">
            {#each UI_ORDER.filter((idx) => idx !== ERASER) as idx}
              <button
                class="mini-crayon"
                class:selected={editorColor === idx}
                style="background:{getColor(idx)}"
                title={COLOR_NAMES[idx]}
                on:click={() => { editorColor = idx; dashAudio.play('button') }}
              ></button>
            {/each}
          </div>
        </div>
      </div>
    </div>

  <!-- ====================================================================== -->
  <!-- 6. EXPLORE (WORLD) SCREEN                                              -->
  <!-- ====================================================================== -->
  {:else if screen === 'explore'}
    <div class="overlay-layer explore-overlay">
      <div class="explore-top">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>← BACK</button>
        <div class="tab-group">
          <button class="ed-btn ed-xs" class:btn-orange={exploreTab === 'all'} class:btn-slate={exploreTab !== 'all'} on:click={() => setExploreTab('all')}>
            ALL ({allExploreStages.length})
          </button>
          <button class="ed-btn ed-xs" class:btn-orange={exploreTab === 'featured'} class:btn-slate={exploreTab !== 'featured'} on:click={() => setExploreTab('featured')}>
            FEATURED
          </button>
          <button class="ed-btn ed-xs" class:btn-emerald={exploreTab === 'online'} class:btn-slate={exploreTab !== 'online'} on:click={() => setExploreTab('online')}>
            🌍 ONLINE {onlineLoading ? '…' : onlineOffline ? '(OFF)' : `(${onlineStages.length})`}
          </button>
          <button class="ed-btn ed-xs" class:btn-orange={exploreTab === 'mine'} class:btn-slate={exploreTab !== 'mine'} on:click={() => setExploreTab('mine')}>
            MY STAGES ({state.publishedStages.length})
          </button>
        </div>
        <div class="hud-right">
          {#if exploreTab === 'online'}
            <button class="ed-btn ed-xs btn-blue" disabled={onlineLoading} on:click={() => loadOnlineFeed(false)} title="Refresh Online World">
              ↻
            </button>
          {/if}
          <button
            class="ed-btn ed-xs btn-cyan"
            on:click={() => { dashAudio.play('button'); exploreView = exploreView === 'feed' ? 'grid' : 'feed' }}
          >
            {exploreView === 'feed' ? '▦ GRID' : '▶ FEED'}
          </button>
        </div>
      </div>

      {#if exploreView === 'feed'}
        {#if currentExploreStage}
          <div class="feed-body">
            <button class="feed-nav prev" on:click={() => stepExploreCard(-1)} aria-label="Previous stage">◀</button>
            <button class="feed-nav next" on:click={() => stepExploreCard(1)} aria-label="Next stage">▶</button>

            <!-- Right-side EditBird World action rail -->
            <div class="feed-rail">
              <button
                class="rail-btn"
                class:liked={state.stats[currentExploreStage.id]?.liked}
                on:click={() => toggleLikeStage(currentExploreStage)}
              >
                <span class="rail-ico">♥</span>
                <span class="rail-lbl">{getStageLikesCount(currentExploreStage)}</span>
              </button>
              <button class="rail-btn board-rail-btn" on:click={() => openStageBoard(currentExploreStage)}>
                <span class="rail-ico">🏆</span>
                <span class="rail-lbl">BOARD</span>
              </button>
              <button
                class="rail-btn"
                on:click={() => openReplay(currentExploreStage, currentExploreStage.replayTicks, currentExploreStage.heroGrid, 'explore')}
              >
                <span class="rail-ico">🎬</span>
                <span class="rail-lbl">REPLAY</span>
              </button>
              <button class="rail-btn" on:click={() => remixStage(currentExploreStage)}>
                <span class="rail-ico">✏️</span>
                <span class="rail-lbl">REMIX</span>
              </button>
              <button class="rail-btn" on:click={() => openShareForStage(currentExploreStage)}>
                <span class="rail-ico">🔗</span>
                <span class="rail-lbl">SHARE</span>
              </button>
              {#if currentExploreStage.isUserStage || currentExploreStage.isMine}
                <button class="rail-btn danger-rail-btn" on:click={() => deleteUserStage(currentExploreStage)}>
                  <span class="rail-ico">🗑</span>
                  <span class="rail-lbl">DEL</span>
                </button>
              {/if}
            </div>

            <!-- Bottom overlay info + PLAY CTA -->
            <div class="feed-footer">
              <div class="feed-meta">
                <div class="feed-badges">
                  <span class="diff-pill diff-{currentExploreStage.difficulty.toLowerCase()}">
                    {currentExploreStage.difficulty}
                  </span>
                  {#if currentExploreStage.isOnline}
                    <span class="meta-pill online-pill">🌍 WORLD</span>
                  {/if}
                  <span class="meta-pill">{THEMES[currentExploreStage.theme]?.name || 'Sunny'}</span>
                  <span class="meta-pill">{safeExploreIndex + 1} / {filteredExplore.length}</span>
                </div>
                <h2 class="feed-stage-title">{currentExploreStage.name}</h2>
                <div class="feed-sub">
                  by {currentExploreStage.author} · BEST {state.stats[currentExploreStage.id]?.bestPct || 0}% ·
                  {'★'.repeat(state.stats[currentExploreStage.id]?.bestStars || 0)}{'☆'.repeat(3 - (state.stats[currentExploreStage.id]?.bestStars || 0))}
                </div>
              </div>
              <button
                class="ed-btn ed-lg btn-green feed-play-btn"
                on:click={() => startPlayStage(currentExploreStage, { returnTo: 'explore' })}
              >
                ▶ PLAY
              </button>
            </div>
          </div>
        {:else}
          <div class="empty-explore">
            <div class="ed-sheet compact-sheet">
              {#if exploreTab === 'online'}
                <h2 class="sheet-title">{onlineLoading ? '🌍 LOADING WORLD...' : onlineOffline ? '🌍 WORLD OFFLINE' : '🌍 NO ONLINE STAGES YET'}</h2>
                <p class="sheet-sub">
                  {onlineLoading
                    ? 'Connecting to EditDash World...'
                    : onlineOffline
                      ? (onlineStatusMsg || 'Could not reach EditDash World right now. Featured & Local stages work 100% offline!')
                      : 'Be the first to publish a stage to EditDash World!'}
                </p>
                <div class="sheet-btn-grid">
                  <button class="ed-btn ed-md btn-blue" disabled={onlineLoading} on:click={() => loadOnlineFeed(false)}>↻ RETRY</button>
                  <button class="ed-btn ed-md btn-green" on:click={() => setExploreTab('featured')}>★ FEATURED</button>
                </div>
              {:else}
                <h2 class="sheet-title">NO CUSTOM STAGES YET</h2>
                <p class="sheet-sub">Build a stage in Draw Stage, beat it in Playtest, and publish it here — or import a friend's code!</p>
                <div class="sheet-btn-grid">
                  <button class="ed-btn ed-md btn-blue" on:click={openStageEditor}>🧱 DRAW STAGE</button>
                  <button class="ed-btn ed-md btn-cyan" on:click={() => openShareForStage(state.draftStage)}>🔗 IMPORT CODE</button>
                </div>
              {/if}
            </div>
          </div>
        {/if}
      {:else}
        <!-- GRID VIEW -->
        <div class="explore-grid-sheet">
          <div class="grid-head">
            <span class="grid-count">
              {filteredExplore.length} STAGES
              {#if exploreTab === 'online' && onlineOffline} · (Offline){/if}
            </span>
            <button class="ed-btn ed-xs btn-cyan" on:click={() => openShareForStage(currentExploreStage || state.draftStage)}>
              🔗 SHARE / IMPORT
            </button>
          </div>
          {#if filteredExplore.length}
            <div class="stage-grid">
              {#each filteredExplore as st, idx}
                <div class="stage-grid-card">
                  <div class="grid-card-banner" style="background: linear-gradient(135deg, {THEMES[st.theme]?.sky || '#8fdcf6'}, {THEMES[st.theme]?.grass || '#8fd14f'})">
                    <span class="diff-pill diff-{st.difficulty.toLowerCase()}">{st.difficulty}</span>
                    <span class="grid-stars">
                      {'★'.repeat(state.stats[st.id]?.bestStars || 0)}{'☆'.repeat(3 - (state.stats[st.id]?.bestStars || 0))}
                    </span>
                  </div>
                  <div class="grid-card-body">
                    <div class="grid-card-title">{st.isOnline ? '🌍 ' : ''}{st.name}</div>
                    <div class="grid-card-meta">by {st.author} · Best {state.stats[st.id]?.bestPct || 0}%</div>
                    <div class="grid-card-actions">
                      <button class="ed-btn ed-xs btn-green" on:click={() => startPlayStage(st, { returnTo: 'explore' })}>▶ PLAY</button>
                      <button class="ed-btn ed-xs btn-orange" on:click={() => openStageBoard(st)} title="Leaderboard & Ghosts">🏆</button>
                      <button class="ed-btn ed-xs btn-cyan" on:click={() => { exploreIndex = idx; exploreView = 'feed'; initExploreFeedSim() }} title="Watch Auto-Replay">🎬</button>
                      <button class="ed-btn ed-xs btn-blue" on:click={() => remixStage(st)} title="Remix">✏️</button>
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {:else}
            <p class="sheet-sub" style="padding: 1.5rem">
              {exploreTab === 'online'
                ? (onlineOffline ? 'World server is offline right now — switch to Featured or All to play!' : 'No online stages yet!')
                : 'No stages in this tab yet — build one in Draw Stage!'}
            </p>
          {/if}
        </div>
      {/if}
    </div>
  {/if}

  <!-- Leaderboard & Top Ghosts Modal Sheet -->
  {#if showBoardModal && boardStage}
    <div class="modal-backdrop" on:click|self={() => (showBoardModal = false)} role="presentation">
      <div class="ed-sheet board-sheet">
        <div class="sheet-head">
          <h2 class="sheet-title">🏆 {boardStage.name}</h2>
          <button class="ed-btn ed-xs btn-slate" on:click={() => (showBoardModal = false)}>✕ CLOSE</button>
        </div>

        {#if boardLoading}
          <p class="sheet-sub">Loading leaderboard &amp; ghosts...</p>
        {:else}
          {#if boardOffline}
            <div class="offline-note">
              🌍 World leaderboard is offline right now — race the verified stage ghost below!
            </div>
          {/if}

          {#if boardEntries.length}
            <div class="board-list">
              {#each boardEntries as entry, i}
                <div class="board-row" class:top-rank={i === 0}>
                  <span class="board-rank">#{entry.rank || i + 1}</span>
                  <div class="board-player">
                    <div class="board-name">{entry.playerName}</div>
                    <div class="board-meta">
                      {'★'.repeat(Math.min(3, entry.stars))}{'☆'.repeat(Math.max(0, 3 - entry.stars))}
                      {#if entry.ticks > 0} · {(entry.ticks * DT).toFixed(2)}s{/if}
                    </div>
                  </div>
                  <div class="board-actions">
                    {#if entry.replayTicks?.length}
                      <button class="ed-btn ed-xs btn-purple" on:click={() => raceGhostEntry(boardStage, entry)}>
                        👻 RACE
                      </button>
                      <button
                        class="ed-btn ed-xs btn-cyan"
                        on:click={() => { showBoardModal = false; openReplay(boardStage, entry.replayTicks, entry.heroGrid, 'explore') }}
                      >
                        🎬
                      </button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {:else}
            <div class="board-list">
              {#if boardStage.replayTicks?.length}
                <div class="board-row top-rank">
                  <span class="board-rank">#1</span>
                  <div class="board-player">
                    <div class="board-name">{boardStage.topGhostName || boardStage.author} (Verified Ghost)</div>
                    <div class="board-meta">★★★ · Official Verified Run</div>
                  </div>
                  <div class="board-actions">
                    <button class="ed-btn ed-xs btn-purple" on:click={() => raceGhostEntry(boardStage, null)}>
                      👻 RACE
                    </button>
                    <button
                      class="ed-btn ed-xs btn-cyan"
                      on:click={() => { showBoardModal = false; openReplay(boardStage, boardStage.replayTicks, boardStage.heroGrid, 'explore') }}
                    >
                      🎬
                    </button>
                  </div>
                </div>
              {/if}
              <div class="board-row">
                <span class="board-rank">YOU</span>
                <div class="board-player">
                  <div class="board-name">{state.playerName}</div>
                  <div class="board-meta">
                    Best {state.stats[boardStage.id]?.bestPct || 0}% ·
                    {'★'.repeat(state.stats[boardStage.id]?.bestStars || 0)}{'☆'.repeat(3 - (state.stats[boardStage.id]?.bestStars || 0))}
                  </div>
                </div>
                <button
                  class="ed-btn ed-xs btn-green"
                  on:click={() => { showBoardModal = false; startPlayStage(boardStage, { returnTo: 'explore' }) }}
                >
                  ▶ PLAY
                </button>
              </div>
            </div>
          {/if}
        {/if}
      </div>
    </div>
  {/if}

  <!-- Share / Import Modal Sheet -->
  {#if showShareModal}
    <div class="modal-backdrop" on:click|self={() => (showShareModal = false)} role="presentation">
      <div class="ed-sheet share-sheet">
        <div class="sheet-head">
          <h2 class="sheet-title">SHARE &amp; IMPORT</h2>
          <button class="ed-btn ed-xs btn-slate" on:click={() => (showShareModal = false)}>✕ CLOSE</button>
        </div>

        <label class="share-label">
          <span>SHARE CODE (STAGE + HERO)</span>
          <textarea class="share-box" readonly rows="3" value={shareCodeText}></textarea>
        </label>
        <button class="ed-btn ed-sm btn-blue" on:click={copyShareCode}>📋 COPY CODE</button>

        <hr class="sheet-divider" />

        <label class="share-label">
          <span>IMPORT A FRIEND'S CODE (EDITDASH1:...)</span>
          <textarea
            class="share-box"
            rows="3"
            placeholder="Paste EDITDASH1:... code here"
            bind:value={importCodeInput}
          ></textarea>
        </label>
        {#if importError}
          <div class="import-error">{importError}</div>
        {/if}
        <button class="ed-btn ed-sm btn-green" on:click={handleImportCode} disabled={!importCodeInput.trim()}>
          ⬇ IMPORT STAGE &amp; HERO
        </button>
      </div>
    </div>
  {/if}

  <!-- Floating Toast -->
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

  .editdash-root {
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

  .editdash-root :global(*) {
    box-sizing: border-box;
  }

  .world-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }

  .world-canvas.interactive {
    touch-action: none;
    cursor: pointer;
  }

  .overlay-layer {
    position: absolute;
    inset: 0;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 12px 14px;
    z-index: 5;
  }

  /* ======================================================================== */
  /* EditBird 2 Chunky White-Bordered Pill Buttons                            */
  /* ======================================================================== */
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

  .ed-btn:hover:not(:disabled) {
    filter: brightness(1.07);
  }

  .ed-btn:active:not(:disabled) {
    transform: translateY(3px);
    border-bottom-width: 5px;
  }

  .ed-btn:disabled {
    opacity: 0.52;
    cursor: not-allowed;
  }

  .ed-xl { font-size: 1.7rem; padding: 10px 44px; }
  .ed-lg { font-size: 1.35rem; padding: 10px 30px; }
  .ed-md { font-size: 1.05rem; padding: 8px 18px; }
  .ed-sm { font-size: 0.9rem; padding: 6px 12px; border-width: 3px; border-bottom-width: 6px; border-radius: 13px; }
  .ed-xs { font-size: 0.82rem; padding: 4px 10px; border-width: 3px; border-bottom-width: 5px; border-radius: 11px; }

  .btn-green { background: #5cc14f; }
  .btn-emerald { background: #00c853; }
  .btn-magenta { background: #e91e63; }
  .btn-blue { background: #29a3f2; }
  .btn-orange { background: #ff9800; }
  .btn-purple { background: #9c27b0; }
  .btn-cyan { background: #00bcd4; }
  .btn-red { background: #e53935; }
  .btn-slate { background: #546e7a; }
  .btn-gray { background: #90a4ae; }

  /* ======================================================================== */
  /* Title Screen                                                             */
  /* ======================================================================== */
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
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.15);
  }

  .chip-label {
    font-size: 0.72rem;
    color: #546e7a;
  }

  .name-input {
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.95rem;
    font-weight: 700;
    color: #263238;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 9px;
    padding: 3px 8px;
    width: 122px;
    outline: none;
    pointer-events: auto;
  }

  .name-input:focus {
    border-color: #0288d1;
  }

  .badge-pill {
    background: rgba(38, 50, 56, 0.72);
    border: 3px solid #ffffff;
    border-radius: 14px;
    padding: 4px 12px;
    font-size: 0.85rem;
    color: #fdd835;
  }

  .toggle-group {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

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
    font-family: 'Pixelify Sans', sans-serif;
    font-size: clamp(2.8rem, 6vw, 4.4rem);
    line-height: 1;
    letter-spacing: 0.06em;
    color: #ffffff;
    text-shadow:
      -4px -4px 0 #1e88e5,
      4px -4px 0 #1e88e5,
      -4px 4px 0 #1e88e5,
      4px 4px 0 #1e88e5,
      0 8px 0 #0d47a1;
  }

  .ed-subtitle {
    font-size: 0.98rem;
    color: #ffffff;
    text-shadow:
      -2px -2px 0 #263238,
      2px -2px 0 #263238,
      -2px 2px 0 #263238,
      2px 2px 0 #263238;
    letter-spacing: 0.04em;
  }

  .title-actions {
    margin-top: 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .title-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }

  /* ======================================================================== */
  /* Play HUD & Ready                                                         */
  /* ======================================================================== */
  .play-hud {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }

  .hud-left,
  .hud-right {
    display: flex;
    align-items: center;
    gap: 8px;
    pointer-events: auto;
  }

  .hud-stage-tag,
  .hud-att {
    background: rgba(38, 50, 56, 0.72);
    border: 3px solid #ffffff;
    border-radius: 11px;
    padding: 3px 10px;
    font-size: 0.85rem;
    color: #ffffff;
  }

  .hud-att {
    color: #ffd54f;
  }

  .hud-progress-wrap {
    flex: 1;
    min-width: 140px;
    max-width: 340px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .progress-track {
    flex: 1;
    height: 16px;
    background: rgba(38, 50, 56, 0.6);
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
    font-size: 0.95rem;
    min-width: 42px;
    text-shadow: -2px -2px 0 #263238, 2px -2px 0 #263238, -2px 2px 0 #263238, 2px 2px 0 #263238;
  }

  .star-slots {
    display: flex;
    gap: 2px;
    background: rgba(38, 50, 56, 0.65);
    border: 3px solid #ffffff;
    border-radius: 11px;
    padding: 1px 8px;
  }

  .star-slot {
    font-size: 1.05rem;
    color: rgba(255, 255, 255, 0.35);
  }

  .star-slot.earned {
    color: #fdd835;
    text-shadow: 0 0 6px rgba(253, 216, 53, 0.8);
  }

  .ready-banner {
    margin: auto 0 18% 0;
    text-align: center;
  }

  .ed-outline-msg {
    font-size: clamp(1.2rem, 3vw, 1.75rem);
    color: #ffffff;
    text-shadow:
      -3px -3px 0 #263238,
      3px -3px 0 #263238,
      -3px 3px 0 #263238,
      3px 3px 0 #263238;
    animation: pulse-bob 1.2s ease-in-out infinite;
  }

  @keyframes pulse-bob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-6px); }
  }

  /* ======================================================================== */
  /* Modals & Light Rounded Sheets (#f5f7f8)                                  */
  /* ======================================================================== */
  .modal-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(15, 23, 42, 0.48);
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

  .compact-sheet {
    width: min(460px, 94%);
  }

  .gallery-sheet {
    width: min(640px, 96%);
  }

  .share-sheet {
    width: min(520px, 95%);
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .sheet-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
  }

  .sheet-title {
    margin: 0;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 1.75rem;
    color: #263238;
  }

  .crash-title { color: #e53935; }
  .win-title { color: #43a047; }

  .sheet-sub {
    margin: 4px 0 14px;
    font-size: 0.96rem;
    color: #546e7a;
  }

  .win-stars {
    font-size: 2.2rem;
    letter-spacing: 6px;
    margin: 4px 0;
  }

  .win-star {
    color: #cfd8dc;
  }

  .win-star.earned {
    color: #fdd835;
    text-shadow: 0 2px 0 #f57f17;
  }

  .sheet-btn-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .span-2 {
    grid-column: span 2;
  }

  /* ======================================================================== */
  /* Replay Screen                                                            */
  /* ======================================================================== */
  .replay-blink {
    background: #e53935;
    border: 3px solid #ffffff;
    border-radius: 10px;
    padding: 3px 10px;
    font-size: 0.85rem;
    animation: blink-tag 1.1s steps(2, start) infinite;
  }

  @keyframes blink-tag {
    to { opacity: 0.45; }
  }

  .replay-bottom {
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: rgba(38, 50, 56, 0.72);
    border: 3px solid #ffffff;
    border-radius: 18px;
    padding: 10px 14px;
  }

  .scrubber-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .replay-scrubber {
    flex: 1;
    accent-color: #fdd835;
    height: 10px;
    cursor: pointer;
  }

  .scrubber-pct {
    min-width: 44px;
    text-align: right;
    font-size: 0.9rem;
  }

  .replay-actions {
    display: flex;
    justify-content: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  /* ======================================================================== */
  /* Draw Hero Editor                                                         */
  /* ======================================================================== */
  .hero-editor-screen {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, #8fdcf6 0%, #b9e7e0 78%, #8fd14f 78%, #8fd14f 100%);
    display: flex;
    flex-direction: column;
    padding: 10px 14px;
    gap: 10px;
  }

  .editor-topbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    pointer-events: auto;
  }

  .dark-input {
    width: 150px;
  }

  .hero-workspace {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 112px 1fr 180px;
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
    transition: transform 0.08s ease;
  }

  .crayon-btn:hover {
    transform: scale(1.08);
  }

  .crayon-btn.selected {
    background: rgba(255, 255, 255, 0.94);
    border-color: #ffffff;
    box-shadow: 0 3px 8px rgba(15, 23, 42, 0.2);
  }

  .hero-grid-shell {
    height: 100%;
    display: grid;
    place-items: center;
    min-height: 0;
  }

  .hero-grid {
    width: min(100%, 420px, 60dvh);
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

  .hero-cell {
    background: #ffffff;
    border: 0.5px solid rgba(148, 163, 184, 0.22);
  }

  .hero-cell.checker {
    background: #e9eff4;
  }

  .hero-preview-col {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: stretch;
  }

  .preview-card {
    background: #f5f7f8;
    border: 4px solid #ffffff;
    border-radius: 18px;
    padding: 8px;
    text-align: center;
    color: #37474f;
    box-shadow: 0 6px 14px rgba(15, 23, 42, 0.14);
  }

  .preview-label {
    font-size: 0.78rem;
    color: #546e7a;
    margin-bottom: 4px;
  }

  .hero-preview-canvas {
    width: 100%;
    height: auto;
    border-radius: 10px;
    border: 2px solid #cfd8dc;
    display: block;
  }

  .preview-color-tag {
    margin-top: 5px;
    font-size: 0.78rem;
    color: #263238;
  }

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
    font-size: 0.85rem;
    color: #263238;
  }

  .hero-card:hover {
    border-color: #29a3f2;
    transform: translateY(-2px);
  }

  .hero-card.saved-card {
    border-color: #ff9800;
    background: #fff8e1;
  }

  .hero-thumb {
    width: 64px;
    height: 64px;
    background: #eef4f8;
    border-radius: 10px;
    padding: 4px;
  }

  /* ======================================================================== */
  /* Draw Stage Horizontal Editor                                             */
  /* ======================================================================== */
  .stage-editor-screen {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: #263238;
  }

  .stage-top {
    padding: 7px 10px;
    background: #37474f;
    border-bottom: 3px solid #ffffff;
    z-index: 4;
  }

  .stage-name-input {
    width: 155px;
  }

  .stage-canvas-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .stage-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    cursor: crosshair;
  }

  .stage-settings-drawer {
    position: absolute;
    top: 8px;
    left: 10px;
    right: 10px;
    max-width: 680px;
    z-index: 12;
    pointer-events: auto;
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

  .stepper-row,
  .theme-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .stepper {
    display: flex;
    align-items: center;
    gap: 4px;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 10px;
    padding: 3px 6px;
  }

  .step-lbl {
    font-size: 0.74rem;
    color: #546e7a;
    margin-right: 2px;
  }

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

  .step-val {
    min-width: 18px;
    text-align: center;
    font-size: 0.9rem;
    color: #263238;
  }

  .mini-pill {
    border: 2px solid #cfd8dc;
    background: #ffffff;
    color: #37474f;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.76rem;
    border-radius: 8px;
    padding: 3px 8px;
    cursor: pointer;
  }

  .mini-pill.active {
    background: #29a3f2;
    color: #ffffff;
    border-color: #0288d1;
  }

  .mini-pill.danger-pill {
    color: #e53935;
    border-color: #ef9a9a;
  }

  .stage-dock {
    pointer-events: auto;
    background: #263238;
    border-top: 3px solid #ffffff;
    padding: 7px 10px;
    display: flex;
    flex-direction: column;
    gap: 7px;
    z-index: 4;
  }

  .pad-icon {
    display: inline-block;
    width: 14px;
    height: 8px;
    background: #fdd835;
    border: 2px solid #ffffff;
    border-bottom-color: #ff9800;
    border-radius: 999px 999px 2px 2px;
  }

  .minimap-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .stage-minimap {
    flex: 1;
    height: 30px;
    border: 2px solid #ffffff;
    border-radius: 8px;
    cursor: ew-resize;
    touch-action: none;
    display: block;
  }

  .tool-dock-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .tool-pills {
    display: flex;
    gap: 5px;
    flex-wrap: wrap;
  }

  .tool-pill {
    font-family: 'Pixelify Sans', sans-serif;
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
    border: 2px solid rgba(255, 255, 255, 0.5);
    border-radius: 10px;
    padding: 4px 8px;
    font-size: 0.78rem;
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

  .stage-swatches {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .mini-crayon {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 2px solid rgba(255, 255, 255, 0.7);
    cursor: pointer;
  }

  .mini-crayon.selected {
    transform: scale(1.2);
    border: 3px solid #ffffff;
    box-shadow: 0 0 0 2px #263238;
  }

  /* ======================================================================== */
  /* Explore (WORLD) Screen                                                   */
  /* ======================================================================== */
  .explore-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    pointer-events: auto;
  }

  .tab-group {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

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
    top: 42%;
    transform: translateY(-50%);
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 4px solid #ffffff;
    background: rgba(38, 50, 56, 0.7);
    color: #ffffff;
    font-size: 1.2rem;
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .feed-nav.prev { left: 4px; }
  .feed-nav.next { right: 86px; }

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
    background: rgba(38, 50, 56, 0.78);
    color: #ffffff;
    font-family: 'Pixelify Sans', sans-serif;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .rail-btn.liked {
    background: #e91e63;
  }

  .rail-ico { font-size: 1.25rem; line-height: 1; }
  .rail-lbl { font-size: 0.7rem; }

  .feed-footer {
    pointer-events: auto;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    background: linear-gradient(180deg, transparent, rgba(15, 23, 42, 0.62));
    margin: 0 -14px -12px;
    padding: 18px 16px 14px;
  }

  .feed-meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .feed-badges {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .diff-pill {
    font-size: 0.74rem;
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
    font-size: 0.74rem;
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.25);
    color: #ffffff;
  }

  .feed-stage-title {
    margin: 0;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: clamp(1.45rem, 3vw, 2.05rem);
    color: #ffffff;
    text-shadow: -3px -3px 0 #263238, 3px -3px 0 #263238, -3px 3px 0 #263238, 3px 3px 0 #263238;
  }

  .feed-sub {
    font-size: 0.9rem;
    color: #fff8e1;
    text-shadow: 0 2px 3px rgba(0, 0, 0, 0.6);
  }

  .empty-explore {
    flex: 1;
    display: grid;
    place-items: center;
  }

  /* Explore Grid View */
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

  .grid-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .grid-count {
    font-size: 0.9rem;
    color: #546e7a;
  }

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

  .grid-stars {
    color: #fdd835;
    font-size: 0.95rem;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
  }

  .grid-card-body {
    padding: 8px 10px 10px;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .grid-card-title {
    font-size: 1.05rem;
    color: #263238;
  }

  .grid-card-meta {
    font-size: 0.78rem;
    color: #607d8b;
  }

  .grid-card-actions {
    margin-top: 4px;
    display: flex;
    gap: 6px;
  }

  /* ======================================================================== */
  /* Share Modal & Toast                                                      */
  /* ======================================================================== */
  .share-label {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 0.8rem;
    color: #546e7a;
  }

  .share-box {
    width: 100%;
    font-family: ui-monospace, monospace;
    font-size: 0.78rem;
    color: #263238;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 10px;
    padding: 8px;
    resize: none;
  }

  .sheet-divider {
    border: none;
    border-top: 2px dashed #cfd8dc;
    margin: 4px 0;
  }

  .import-error {
    color: #e53935;
    font-size: 0.85rem;
  }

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
    font-size: 0.92rem;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }

  /* ======================================================================== */
  /* Practice Mode, Portals HUD, AI/Magic Draw & Leaderboard Sheets           */
  /* ======================================================================== */
  .hud-mode-tag {
    border: 3px solid #ffffff;
    border-radius: 11px;
    padding: 2px 8px;
    font-size: 0.78rem;
    color: #ffffff;
  }

  .mode-ship { background: #e91e63; }
  .mode-grav { background: #ff9800; }
  .mode-ghost { background: #7b1fa2; }

  .progress-fill.practice-fill {
    background: linear-gradient(90deg, #00e676, #69f0ae);
  }

  .practice-bar {
    pointer-events: auto;
    align-self: center;
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(15, 23, 42, 0.62);
    border: 3px solid #69f0ae;
    border-radius: 16px;
    padding: 5px 10px;
    margin-bottom: 4px;
  }

  .cp-count-pill {
    font-size: 0.85rem;
    color: #69f0ae;
    padding: 0 4px;
  }

  .magic-sheet,
  .board-sheet {
    width: min(520px, 95%);
    text-align: left;
  }

  .ai-form {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 12px;
  }

  .ai-prompt-input {
    flex: 1;
    width: auto;
    padding: 7px 10px;
    font-size: 0.96rem;
  }

  .chip-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }

  .magic-chip {
    font-family: 'Pixelify Sans', sans-serif;
    background: #ffffff;
    color: #37474f;
    border: 2px solid #cfd8dc;
    border-bottom-width: 4px;
    border-radius: 12px;
    padding: 5px 11px;
    font-size: 0.85rem;
    cursor: pointer;
    transition: transform 0.08s ease, border-color 0.1s ease;
  }

  .magic-chip:hover:not(:disabled) {
    border-color: #e91e63;
    color: #ad1457;
    transform: translateY(-1px);
  }

  .magic-opts {
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 14px;
    padding: 10px 12px;
  }

  .magic-opt-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .online-toggle-lbl {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.78rem;
    color: #37474f;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 8px;
    padding: 2px 7px;
    cursor: pointer;
  }

  .hero-card.reward-card {
    border-color: #9c27b0;
    background: linear-gradient(135deg, #f3e5f5, #fff8e1);
  }

  .board-rail-btn {
    background: rgba(245, 127, 23, 0.88);
  }

  .danger-rail-btn {
    background: rgba(198, 40, 40, 0.85);
  }

  .online-pill {
    background: #00c853;
    color: #ffffff;
  }

  .offline-note {
    background: #fff8e1;
    border: 2px solid #ffe082;
    color: #5d4037;
    border-radius: 12px;
    padding: 7px 10px;
    font-size: 0.84rem;
    margin-bottom: 10px;
  }

  .board-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-height: 300px;
    overflow-y: auto;
  }

  .board-row {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #ffffff;
    border: 2px solid #cfd8dc;
    border-radius: 14px;
    padding: 8px 10px;
  }

  .board-row.top-rank {
    border-color: #fdd835;
    background: #fffde7;
  }

  .board-rank {
    min-width: 34px;
    font-size: 0.95rem;
    color: #f57f17;
    text-align: center;
  }

  .board-player {
    flex: 1;
    min-width: 0;
  }

  .board-name {
    font-size: 0.95rem;
    color: #263238;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .board-meta {
    font-size: 0.78rem;
    color: #607d8b;
  }

  .board-actions {
    display: flex;
    gap: 5px;
    align-items: center;
  }

  /* ======================================================================== */
  /* Responsive Tweaks                                                        */
  /* ======================================================================== */
  @media (max-width: 720px) {
    .editdash-root {
      height: clamp(520px, 80dvh, 660px);
      border-radius: 16px;
    }

    .hero-workspace {
      grid-template-columns: 78px 1fr;
      grid-template-rows: 1fr auto;
    }

    .hero-preview-col {
      grid-column: span 2;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
    }

    .preview-card {
      display: none;
    }

    .feed-nav.next {
      right: 76px;
    }

    .tool-label {
      display: none;
    }
  }

  :global(.game-stage.is-fullscreen) .editdash-root,
  :global(.game-stage.fill-parent) .editdash-root {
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
