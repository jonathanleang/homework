<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import { COLORS, NAMES as COLOR_NAMES, UI_ORDER, ERASER, getColor } from './editdash/palette.js'
  import { buildCrayonSvg } from './editdash/pixelArt.js'
  import {
    DT,
    GRID_COLS,
    GRID_ROWS,
    THEME_ORDER,
    TRACK_THEMES,
    TrackSim,
    normalizeTrack,
    decompressSteerInputs,
    createWallSparks,
    stepSparks,
  } from './edittrack/trackSim.js'
  import {
    CAR_SIZE,
    PRESET_CARS,
    PRESET_TRACKS,
    cloneGrid,
    createEmptyGrid,
    createBlankTrack,
  } from './edittrack/presets.js'
  import { trackAudio } from './edittrack/sfx.js'
  import {
    loadState,
    saveState,
    encodeShareCode,
    decodeShareCode,
  } from './edittrack/storage.js'
  import {
    drawCar,
    renderTrackWorld,
    renderTrackEditor,
  } from './edittrack/renderer.js'

  // ============================================================================
  // Persisted State
  // ============================================================================
  let state = loadState()
  trackAudio.setSoundEnabled(state.settings.sound)
  trackAudio.setMusicEnabled(state.settings.music)

  function persist() {
    saveState(state)
    state = state
  }

  const CRAYON_SVGS = Object.fromEntries(UI_ORDER.map((idx) => [idx, buildCrayonSvg(idx)]))
  const DIR_LABELS = ['East →', 'South ↓', 'West ←', 'North ↑']

  // ============================================================================
  // Navigation & Global UI State
  // ============================================================================
  let screen = 'title' // 'title' | 'play' | 'replay' | 'car' | 'track' | 'explore'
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

  let activeTrack = normalizeTrack(PRESET_TRACKS[0])
  let playingCustomDraft = false
  let customDraftVerifiedSig = ''
  let customDraftVerifiedReplay = null

  function trackSignature(tr) {
    return JSON.stringify({
      sd: tr.startDir,
      st: tr.settings,
      tl: tr.tiles,
    })
  }

  $: draftSig = trackSignature(state.draftTrack)
  $: draftIsVerified = Boolean(customDraftVerifiedReplay && customDraftVerifiedSig === draftSig)

  $: allExploreTracks = [
    ...state.publishedTracks.map((t) => ({ ...t, isUserTrack: true })),
    ...PRESET_TRACKS.map((t) => ({ ...t, isUserTrack: false })),
  ]

  $: clearedPresetsCount = PRESET_TRACKS.filter((t) => state.stats[t.id]?.cleared).length

  // ============================================================================
  // Canvas & Animation Loop
  // ============================================================================
  let mainCanvas
  let trackCanvas
  let carPreviewCanvas
  let rafId = null
  let lastFrameMs = 0
  let accumulator = 0
  let animTime = 0

  let titleSim = null

  // Play screen state
  let playPhase = 'countdown' // 'countdown' | 'running' | 'paused' | 'won'
  let countdownSec = 0
  let lastCountdownInt = 4
  let playSim = null
  let ghostSim = null
  let sparks = []
  let showWinModal = false
  let isNewBestTime = false
  let winBestLap = null
  let winFinalTime = 0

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
    updateSteerFlags()
  }

  // HUD readouts
  let hudLap = 1
  let hudTotalLaps = 2
  let hudCp = 0
  let hudTotalCp = 3
  let hudTime = '0.00'
  let hudSpeed = 0

  // Replay screen state
  let replayTrack = null
  let replayCarGrid = null
  let replayInputsData = []
  let replaySim = null
  let replaySpeed = 1
  let replayPaused = false
  let replayMaxTick = 300
  let replayCurrentTick = 0
  let replayFinished = false

  // Draw Car editor state
  let selectedCarColor = 1 // Red default
  let carUndoStack = []
  let carPainting = false
  let showCarPresets = false
  let carSaveName = ''

  // Draw Track editor state
  let editorTool = 'road' // 'road' | 'grass' | 'mud' | 'wall' | 'boost' | 'cp1' | 'cp2' | 'cp3' | 'finish' | 'eraser'
  let editorColor = 1 // Wall crayon color
  let editorBoostDir = 0 // 0=E, 1=S, 2=W, 3=N
  let editorHoverCell = null
  let editorPainting = false
  let editorUndoStack = []
  let showTrackSettings = false
  let editorViewport = { tilePx: 28, offsetX: 0, offsetY: 0 }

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

  const TRACK_TOOLS = [
    { id: 'road', label: 'Road', icon: '🛣️', color: '#455a64' },
    { id: 'grass', label: 'Grass', icon: '🌿', color: '#66bb6a' },
    { id: 'mud', label: 'Mud', icon: '🟤', color: '#795548' },
    { id: 'wall', label: 'Wall', icon: '🧱', color: '#e53935' },
    { id: 'boost', label: 'Boost', icon: '⚡', color: '#00bcd4' },
    { id: 'cp1', label: 'CP 1', icon: '1', color: '#fdd835' },
    { id: 'cp2', label: 'CP 2', icon: '2', color: '#00bcd4' },
    { id: 'cp3', label: 'CP 3', icon: '3', color: '#e91e63' },
    { id: 'finish', label: 'Finish', icon: '🏁', color: '#212121' },
    { id: 'eraser', label: 'Erase', icon: '⌫', color: '#78909c' },
  ]

  $: filteredExplore = allExploreTracks.filter((t) => {
    if (exploreTab === 'featured') return !t.isUserTrack
    if (exploreTab === 'mine') return t.isUserTrack
    return true
  })

  $: safeExploreIndex = filteredExplore.length
    ? Math.max(0, Math.min(exploreIndex, filteredExplore.length - 1))
    : 0

  $: currentExploreTrack = filteredExplore[safeExploreIndex] || null

  // ============================================================================
  // Audio / Settings Toggles
  // ============================================================================
  function toggleSound() {
    state.settings.sound = !state.settings.sound
    trackAudio.setSoundEnabled(state.settings.sound)
    if (state.settings.sound) trackAudio.play('button')
    persist()
  }

  function toggleMusic() {
    state.settings.music = !state.settings.music
    trackAudio.setMusicEnabled(state.settings.music)
    trackAudio.play('button')
    persist()
  }

  function toggleGhost() {
    state.settings.ghost = !state.settings.ghost
    trackAudio.play('button')
    persist()
  }

  // ============================================================================
  // Screen Transitions
  // ============================================================================
  function goTitle() {
    trackAudio.play('button')
    clearInputs()
    screen = 'title'
    initTitleDemo()
  }

  function initTitleDemo() {
    const demo = PRESET_TRACKS[0]
    titleSim = new TrackSim(demo, { replayInputs: demo.replayInputs })
  }

  function startPlayTrack(track, options = {}) {
    trackAudio.play('button')
    clearInputs()
    activeTrack = normalizeTrack(track)
    playingCustomDraft = Boolean(options.isCustomDraft)
    playReturnScreen = options.returnTo || screen
    screen = 'play'
    resetPlayAttempt()
  }

  function resetPlayAttempt() {
    clearInputs()
    sparks = []
    showWinModal = false
    isNewBestTime = false
    playSim = new TrackSim(activeTrack, { recording: true })

    // Ghost uses personal best replay if available, else track's verified replay
    const personalGhost = state.stats[activeTrack.id]?.bestGhostReplay
    const ghostData = personalGhost && personalGhost.length
      ? personalGhost
      : activeTrack.replayInputs
    ghostSim = state.settings.ghost && ghostData && ghostData.length
      ? new TrackSim(activeTrack, { replayInputs: ghostData })
      : null

    playPhase = 'countdown'
    countdownSec = 1.65
    lastCountdownInt = 3
    trackAudio.play('countdown')
    syncPlayHud()
  }

  function syncPlayHud() {
    if (!playSim) return
    hudLap = playSim.lap
    hudTotalLaps = playSim.totalLaps
    hudCp = playSim.cpIndex
    hudTotalCp = playSim.requiredCps.length
    hudTime = (playSim.tick * DT).toFixed(2)
    hudSpeed = Math.round(playSim.speed * 18)
  }

  function openCarEditor() {
    trackAudio.play('button')
    clearInputs()
    carUndoStack = []
    carSaveName = state.activeCarName || 'My Racer'
    showCarPresets = false
    screen = 'car'
  }

  function openTrackEditor() {
    trackAudio.play('button')
    clearInputs()
    editorUndoStack = []
    showTrackSettings = false
    screen = 'track'
  }

  function openExplore(tab = 'all') {
    trackAudio.play('button')
    clearInputs()
    exploreTab = tab
    exploreIndex = 0
    screen = 'explore'
    initExploreFeedSim()
  }

  function openReplay(track, inputs, carGrid = null, returnTo = null) {
    if (!track || !Array.isArray(inputs) || !inputs.length) {
      showToast('No replay saved yet — finish a race first!')
      return
    }
    trackAudio.play('button')
    clearInputs()
    replayReturnScreen = returnTo || screen
    replayTrack = normalizeTrack(track)
    replayCarGrid = carGrid ? cloneGrid(carGrid) : cloneGrid(state.activeCar)
    replayInputsData = inputs
    replaySpeed = 1
    replayPaused = false
    replayFinished = false

    const flat = decompressSteerInputs(inputs)
    replayMaxTick = Math.max(100, flat.length + 10)
    replaySim = new TrackSim(replayTrack, { replayInputs: inputs })
    replayCurrentTick = 0
    screen = 'replay'
  }

  function openLastReplay() {
    if (state.lastReplay && state.lastReplay.track && state.lastReplay.replayInputs) {
      openReplay(state.lastReplay.track, state.lastReplay.replayInputs, state.lastReplay.carGrid, 'title')
    } else {
      const demo = PRESET_TRACKS[0]
      openReplay(demo, demo.replayInputs, state.activeCar, 'title')
    }
  }

  function initExploreFeedSim() {
    explorePauseTimer = 0
    const tr = filteredExplore[safeExploreIndex]
    if (!tr) {
      exploreSim = null
      return
    }
    const inputs = tr.replayInputs && tr.replayInputs.length ? tr.replayInputs : []
    exploreSim = new TrackSim(tr, { replayInputs: inputs })
  }

  // ============================================================================
  // Race Win & Stats
  // ============================================================================
  function handlePlayWin() {
    playPhase = 'won'
    clearInputs()
    trackAudio.play('win')
    winFinalTime = playSim.finalTime || Number((playSim.tick * DT).toFixed(2))
    winBestLap = playSim.bestLapTime || winFinalTime
    const rle = playSim.getReplayRle()

    state.lastReplay = {
      track: activeTrack,
      replayInputs: rle,
      carGrid: cloneGrid(state.activeCar),
      won: true,
      finalTime: winFinalTime,
    }

    const prev = state.stats[activeTrack.id] || {}
    isNewBestTime = prev.bestTime == null || winFinalTime < prev.bestTime
    state.stats[activeTrack.id] = {
      bestTime: isNewBestTime ? winFinalTime : prev.bestTime,
      bestLap: prev.bestLap == null ? winBestLap : Math.min(prev.bestLap, winBestLap),
      bestGhostReplay: isNewBestTime ? rle : (prev.bestGhostReplay || rle),
      cleared: true,
      liked: Boolean(prev.liked),
    }

    if (playingCustomDraft) {
      customDraftVerifiedSig = trackSignature(activeTrack)
      customDraftVerifiedReplay = rle
    }

    persist()

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('homework:earn-stars', {
        detail: { amount: 2, reason: 'EditTrack Win' },
      }))
    }

    showWinModal = true
  }

  function nextPresetTrack() {
    const idx = PRESET_TRACKS.findIndex((t) => t.id === activeTrack.id)
    const next = PRESET_TRACKS[(idx + 1) % PRESET_TRACKS.length]
    startPlayTrack(next, { returnTo: playReturnScreen })
  }

  function publishCustomDraft() {
    if (!draftIsVerified) {
      showToast('Beat your track in Playtest first to publish!')
      return
    }
    const norm = normalizeTrack({
      ...state.draftTrack,
      id: `user-${Date.now().toString(36)}`,
      author: state.playerName || 'Racer',
      replayInputs: customDraftVerifiedReplay,
    })
    const entry = {
      ...norm,
      carGrid: cloneGrid(state.activeCar),
      createdAt: Date.now(),
      isUserTrack: true,
    }
    state.publishedTracks = [entry, ...state.publishedTracks]
    persist()
    trackAudio.play('win')
    showToast(`Published "${entry.name}" to Explore!`)
    showWinModal = false
    openExplore('mine')
  }

  // ============================================================================
  // Replay Controls
  // ============================================================================
  function seekReplay(targetTick) {
    if (!replayTrack) return
    const clamped = Math.max(0, Math.min(replayMaxTick, Math.floor(targetTick)))
    const sim = new TrackSim(replayTrack, { replayInputs: replayInputsData })
    while (sim.status === 'playing' && sim.tick < clamped) {
      sim.step(0)
    }
    replaySim = sim
    replayCurrentTick = sim.tick
    replayFinished = sim.status !== 'playing'
  }

  function cycleReplaySpeed() {
    trackAudio.play('button')
    replaySpeed = replaySpeed === 1 ? 2 : replaySpeed === 2 ? 0.5 : 1
  }

  function toggleReplayPause() {
    trackAudio.play('button')
    if (replayFinished) {
      seekReplay(0)
      replayPaused = false
      return
    }
    replayPaused = !replayPaused
  }

  // ============================================================================
  // Draw Car Editor Logic
  // ============================================================================
  function pushCarUndo() {
    carUndoStack = [...carUndoStack.slice(-24), cloneGrid(state.activeCar)]
  }

  function paintCarCell(r, c) {
    if (r < 0 || r >= CAR_SIZE || c < 0 || c >= CAR_SIZE) return
    const target = selectedCarColor === ERASER ? 0 : selectedCarColor
    if (state.activeCar[r][c] === target) return
    state.activeCar[r][c] = target
    state.activeCar = state.activeCar
    trackAudio.play('paint')
  }

  function onCarGridPointerDown(e) {
    e.preventDefault()
    pushCarUndo()
    carPainting = true
    applyCarPointer(e)
  }

  function onCarGridPointerMove(e) {
    if (!carPainting) return
    e.preventDefault()
    applyCarPointer(e)
  }

  function onCarGridPointerUp() {
    if (!carPainting) return
    carPainting = false
    persist()
  }

  function applyCarPointer(e) {
    const el = e.currentTarget
    const rect = el.getBoundingClientRect()
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * CAR_SIZE)
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * CAR_SIZE)
    paintCarCell(row, col)
  }

  function undoCar() {
    if (!carUndoStack.length) return
    trackAudio.play('button')
    state.activeCar = carUndoStack[carUndoStack.length - 1]
    carUndoStack = carUndoStack.slice(0, -1)
    persist()
  }

  function clearCar() {
    trackAudio.play('button')
    pushCarUndo()
    state.activeCar = createEmptyGrid()
    persist()
  }

  function flipCarH() {
    trackAudio.play('button')
    pushCarUndo()
    state.activeCar = state.activeCar.map((row) => [...row].reverse())
    persist()
  }

  function flipCarV() {
    trackAudio.play('button')
    pushCarUndo()
    state.activeCar = [...state.activeCar].reverse().map((row) => [...row])
    persist()
  }

  function selectPresetCar(car) {
    trackAudio.play('button')
    pushCarUndo()
    state.activeCar = cloneGrid(car.grid)
    state.activeCarName = car.name
    carSaveName = car.name
    showCarPresets = false
    persist()
    showToast(`Loaded "${car.name}"`)
  }

  function saveCustomCar() {
    const name = (carSaveName || '').trim().slice(0, 18) || 'My Racer'
    state.activeCarName = name
    const existing = state.savedCars.findIndex((c) => c.name.toLowerCase() === name.toLowerCase())
    const entry = {
      id: `car-${Date.now().toString(36)}`,
      name,
      grid: cloneGrid(state.activeCar),
    }
    if (existing >= 0) {
      state.savedCars[existing] = entry
      state.savedCars = [...state.savedCars]
    } else {
      state.savedCars = [entry, ...state.savedCars]
    }
    trackAudio.play('win')
    persist()
    showToast(`Saved car "${name}"!`)
  }

  function carThumbSvg(grid) {
    let rects = ''
    for (let r = 0; r < CAR_SIZE; r++) {
      for (let c = 0; c < CAR_SIZE; c++) {
        const idx = grid[r]?.[c] || 0
        if (!idx) continue
        rects += `<rect x="${c}" y="${r}" width="1.05" height="1.05" fill="${getColor(idx)}"/>`
      }
    }
    return `<svg viewBox="0 0 ${CAR_SIZE} ${CAR_SIZE}" shape-rendering="crispEdges" width="100%" height="100%">${rects}</svg>`
  }

  // ============================================================================
  // Draw Track Editor Logic
  // ============================================================================
  function pushTrackUndo() {
    editorUndoStack = [...editorUndoStack.slice(-24), normalizeTrack(state.draftTrack)]
  }

  function undoTrack() {
    if (!editorUndoStack.length) return
    trackAudio.play('button')
    state.draftTrack = editorUndoStack[editorUndoStack.length - 1]
    editorUndoStack = editorUndoStack.slice(0, -1)
    persist()
  }

  function setDraftTile(col, row, tool) {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return
    const filtered = state.draftTrack.tiles.filter(([c, r]) => !(c === col && r === row))
    if (tool === 'eraser' || tool === 'grass') {
      state.draftTrack = normalizeTrack({ ...state.draftTrack, tiles: filtered })
      return
    }
    let meta = 0
    if (tool === 'wall') meta = editorColor || 1
    else if (tool === 'boost') meta = editorBoostDir
    else if (tool === 'finish') meta = state.draftTrack.startDir
    filtered.push([col, row, tool, meta])
    state.draftTrack = normalizeTrack({ ...state.draftTrack, tiles: filtered })
  }

  function pointerToTrackCell(e) {
    if (!trackCanvas) return null
    const rect = trackCanvas.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const col = Math.floor((x - editorViewport.offsetX) / editorViewport.tilePx)
    const row = Math.floor((y - editorViewport.offsetY) / editorViewport.tilePx)
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return null
    return { col, row }
  }

  function onTrackCanvasPointerDown(e) {
    e.preventDefault()
    const cell = pointerToTrackCell(e)
    if (!cell) return
    pushTrackUndo()
    editorPainting = true
    editorHoverCell = cell
    setDraftTile(cell.col, cell.row, editorTool)
    trackAudio.play('paint')
  }

  function onTrackCanvasPointerMove(e) {
    const cell = pointerToTrackCell(e)
    editorHoverCell = cell
    if (!editorPainting || !cell) return
    e.preventDefault()
    setDraftTile(cell.col, cell.row, editorTool)
  }

  function onTrackCanvasPointerUp() {
    if (!editorPainting) return
    editorPainting = false
    persist()
  }

  function adjustDraftSetting(key, delta, min = 1, max = 9) {
    trackAudio.play('button')
    const cur = state.draftTrack.settings[key]
    state.draftTrack = normalizeTrack({
      ...state.draftTrack,
      settings: {
        ...state.draftTrack.settings,
        [key]: Math.max(min, Math.min(max, cur + delta)),
      },
    })
    persist()
  }

  function setDraftTheme(themeId) {
    trackAudio.play('button')
    state.draftTrack = normalizeTrack({ ...state.draftTrack, theme: themeId })
    persist()
  }

  function rotateStartDir() {
    trackAudio.play('button')
    const nextDir = (state.draftTrack.startDir + 1) % 4
    const updatedTiles = state.draftTrack.tiles.map((t) =>
      t[2] === 'finish' ? [t[0], t[1], 'finish', nextDir] : t
    )
    state.draftTrack = normalizeTrack({ ...state.draftTrack, startDir: nextDir, tiles: updatedTiles })
    persist()
  }

  function rotateBoostDir() {
    trackAudio.play('button')
    editorBoostDir = (editorBoostDir + 1) % 4
  }

  function clearDraftTrack() {
    trackAudio.play('button')
    pushTrackUndo()
    state.draftTrack = normalizeTrack(createBlankTrack(state.playerName || 'Racer'))
    persist()
    showToast('Reset track to starter oval!')
  }

  function playtestDraft() {
    const hasFinish = state.draftTrack.tiles.some((t) => t[2] === 'finish')
    if (!hasFinish) {
      showToast('Place at least one Finish Line tile first!')
      return
    }
    startPlayTrack(state.draftTrack, { isCustomDraft: true, returnTo: 'track' })
  }

  // ============================================================================
  // Explore Actions
  // ============================================================================
  function selectExploreTab(tab) {
    trackAudio.play('button')
    exploreTab = tab
    exploreIndex = 0
    initExploreFeedSim()
  }

  function stepExplore(delta) {
    if (!filteredExplore.length) return
    trackAudio.play('button')
    exploreIndex = (safeExploreIndex + delta + filteredExplore.length) % filteredExplore.length
    initExploreFeedSim()
  }

  function toggleLike(track) {
    trackAudio.play('button')
    const prev = state.stats[track.id] || {}
    state.stats[track.id] = { ...prev, liked: !prev.liked }
    persist()
  }

  function remixTrack(track) {
    trackAudio.play('button')
    state.draftTrack = normalizeTrack({
      ...track,
      id: `draft-${Date.now().toString(36)}`,
      name: `${track.name.slice(0, 16)} Remix`,
      author: state.playerName || 'Racer',
      replayInputs: null,
    })
    persist()
    openTrackEditor()
    showToast(`Loaded "${track.name}" into Draw Track!`)
  }

  function openShareModal(track = null) {
    trackAudio.play('button')
    const targetTrack = track || state.draftTrack
    shareCodeText = encodeShareCode({
      track: targetTrack,
      car: { name: state.activeCarName, grid: state.activeCar },
    })
    importCodeInput = ''
    importError = ''
    showShareModal = true
  }

  async function copyShareCode() {
    try {
      await navigator.clipboard.writeText(shareCodeText)
      trackAudio.play('checkpoint')
      showToast('Copied EDITTRACK1 code!')
    } catch {
      showToast('Select and copy the code box!')
    }
  }

  function handleImportCode() {
    importError = ''
    try {
      const decoded = decodeShareCode(importCodeInput)
      if (decoded.car) {
        state.activeCar = cloneGrid(decoded.car.grid)
        state.activeCarName = decoded.car.name
      }
      if (decoded.track) {
        const imported = {
          ...decoded.track,
          carGrid: decoded.car ? cloneGrid(decoded.car.grid) : cloneGrid(state.activeCar),
          createdAt: Date.now(),
          isUserTrack: true,
        }
        state.publishedTracks = [imported, ...state.publishedTracks]
        state.draftTrack = normalizeTrack(decoded.track)
        persist()
        showShareModal = false
        trackAudio.play('win')
        showToast(`Imported "${imported.name}"!`)
        openExplore('mine')
        return
      }
      persist()
      showShareModal = false
      trackAudio.play('win')
      showToast('Imported car!')
    } catch (err) {
      importError = err?.message || 'Invalid EDITTRACK1 code'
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
      } else if (e.code === 'KeyR') {
        e.preventDefault()
        resetPlayAttempt()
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

    // 1. Update simulation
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
      if (playPhase === 'countdown') {
        countdownSec -= rawDt
        const nextInt = Math.ceil(countdownSec * 1.8)
        if (nextInt > 0 && nextInt < lastCountdownInt) {
          lastCountdownInt = nextInt
          trackAudio.play('countdown')
        }
        if (countdownSec <= 0) {
          playPhase = 'running'
          trackAudio.play('go')
        }
      } else if (playPhase === 'running') {
        accumulator += rawDt
        while (accumulator >= DT) {
          accumulator -= DT
          const events = playSim.step(currentSteerInput())
          if (ghostSim && ghostSim.status === 'playing') {
            ghostSim.step(0)
          }
          if (events.includes('boost')) trackAudio.play('boost')
          if (events.includes('checkpoint')) trackAudio.play('checkpoint')
          if (events.includes('lap')) trackAudio.play('lap')
          if (events.includes('wall')) {
            trackAudio.play('wall')
            if (playSim.wallHitPos) {
              sparks = [
                ...sparks,
                ...createWallSparks(playSim.wallHitPos.x, playSim.wallHitPos.y, playSim.wallHitPos.colorIdx, 10),
              ]
            }
          }
          sparks = stepSparks(sparks, DT)
          if (playSim.status === 'won') {
            handlePlayWin()
            break
          }
        }
        syncPlayHud()
      } else {
        sparks = stepSparks(sparks, rawDt)
      }
    } else if (screen === 'replay' && replaySim) {
      if (!replayPaused && !replayFinished) {
        accumulator += rawDt * replaySpeed
        while (accumulator >= DT) {
          accumulator -= DT
          const events = replaySim.step(0)
          if (events.includes('boost')) trackAudio.play('boost')
          if (events.includes('checkpoint')) trackAudio.play('checkpoint')
          if (events.includes('lap')) trackAudio.play('lap')
          if (events.includes('win')) trackAudio.play('win')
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

    // 2. Render active canvas
    if (screen === 'title' || screen === 'play' || screen === 'replay' || screen === 'explore') {
      const target = resizeCanvasToDisplaySize(mainCanvas)
      if (target) {
        const { ctx, width, height } = target
        if (screen === 'title' && titleSim) {
          renderTrackWorld(ctx, {
            width,
            height,
            sim: titleSim,
            carGrid: state.activeCar,
            timeSec: animTime,
          })
        } else if (screen === 'play' && playSim) {
          renderTrackWorld(ctx, {
            width,
            height,
            sim: playSim,
            ghostSim: state.settings.ghost ? ghostSim : null,
            carGrid: state.activeCar,
            sparks,
            timeSec: animTime,
          })
        } else if (screen === 'replay' && replaySim) {
          renderTrackWorld(ctx, {
            width,
            height,
            sim: replaySim,
            carGrid: replayCarGrid || state.activeCar,
            timeSec: animTime,
          })
        } else if (screen === 'explore' && exploreSim) {
          renderTrackWorld(ctx, {
            width,
            height,
            sim: exploreSim,
            carGrid: currentExploreTrack?.carGrid || state.activeCar,
            timeSec: animTime,
          })
        }
      }
    } else if (screen === 'car' && carPreviewCanvas) {
      const target = resizeCanvasToDisplaySize(carPreviewCanvas)
      if (target) {
        const { ctx, width, height } = target
        ctx.fillStyle = '#455a64'
        ctx.fillRect(0, 0, width, height)
        // Scrolling road stripes
        ctx.fillStyle = '#fdd835'
        const stripeX = ((animTime * 90) % 44) - 22
        for (let x = -stripeX; x < width + 44; x += 44) {
          ctx.fillRect(x, height * 0.5 - 3, 22, 6)
        }
        drawCar(ctx, state.activeCar, width * 0.5, height * 0.5, Math.min(width, height) * 0.68, animTime * 1.15, 1.0, true)
      }
    } else if (screen === 'track' && trackCanvas) {
      const target = resizeCanvasToDisplaySize(trackCanvas)
      if (target) {
        editorViewport = renderTrackEditor(target.ctx, {
          width: target.width,
          height: target.height,
          track: state.draftTrack,
          hoverCell: editorHoverCell,
          timeSec: animTime,
        })
      }
    }

    rafId = requestAnimationFrame(loop)
  }

  onMount(async () => {
    initTitleDemo()
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('pointerup', onCarGridPointerUp)
    window.addEventListener('pointerup', onTrackCanvasPointerUp)
    await tick()
    rafId = requestAnimationFrame(loop)
  })

  onDestroy(() => {
    if (rafId) cancelAnimationFrame(rafId)
    if (toastTimer) clearTimeout(toastTimer)
    trackAudio.stopMusic()
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('pointerup', onCarGridPointerUp)
      window.removeEventListener('pointerup', onTrackCanvasPointerUp)
    }
  })
</script>

<div class="edittrack-root">
  <!-- Main World Canvas (Title, Play, Replay, Explore) -->
  {#if screen === 'title' || screen === 'play' || screen === 'replay' || screen === 'explore'}
    <canvas class="world-canvas" bind:this={mainCanvas}></canvas>
  {/if}

  <!-- ====================================================================== -->
  <!-- TITLE SCREEN                                                           -->
  <!-- ====================================================================== -->
  {#if screen === 'title'}
    <div class="overlay-layer">
      <div class="top-strip">
        <div class="name-chip">
          <span class="chip-label">RACER</span>
          <input
            class="name-input"
            type="text"
            maxlength="18"
            bind:value={state.playerName}
            on:change={persist}
            aria-label="Racer name"
          />
        </div>
        <div class="badge-pill">🏁 {clearedPresetsCount}/{PRESET_TRACKS.length} TRACKS</div>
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
        <h1 class="ed-title">EDITTRACK</h1>
        <div class="ed-subtitle">DRAW CARS • BUILD CIRCUITS • RACE GHOSTS!</div>
        <div class="title-actions">
          <button class="ed-btn ed-xl btn-green" on:click={() => startPlayTrack(PRESET_TRACKS[0], { returnTo: 'title' })}>
            ▶ PLAY
          </button>
          <div class="title-row">
            <button class="ed-btn ed-md btn-orange" on:click={openCarEditor}>🚗 DRAW CAR</button>
            <button class="ed-btn ed-md btn-blue" on:click={openTrackEditor}>🛣️ DRAW TRACK</button>
            <button class="ed-btn ed-md btn-purple" on:click={() => openExplore('all')}>🌎 EXPLORE</button>
            <button class="ed-btn ed-md btn-cyan" on:click={openLastReplay}>🎬 REPLAY</button>
          </div>
        </div>
      </div>

      <div class="bottom-hint">
        STEER WITH ◀ ▶ / A D OR TOUCH PADS • ACTIVE CAR: {state.activeCarName}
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
              trackAudio.play('button')
              clearInputs()
              if (playReturnScreen === 'track') openTrackEditor()
              else if (playReturnScreen === 'explore') openExplore(exploreTab)
              else goTitle()
            }}
          >
            ◀ BACK
          </button>
          <div class="hud-tag">{activeTrack.name}</div>
          <div class="hud-tag gold">LAP {hudLap}/{hudTotalLaps}</div>
          {#if hudTotalCp > 0}
            <div class="hud-tag cyan">CP {hudCp}/{hudTotalCp}</div>
          {/if}
        </div>
        <div class="hud-right">
          <div class="hud-tag timer">⏱ {hudTime}s</div>
          <div class="hud-tag spd">{hudSpeed} MPH</div>
          <button class="ed-btn ed-xs" class:btn-cyan={state.settings.ghost} class:btn-slate={!state.settings.ghost} on:click={toggleGhost}>
            👻
          </button>
          <button class="ed-btn ed-xs btn-orange" on:click={resetPlayAttempt}>↻</button>
          <button
            class="ed-btn ed-xs btn-blue"
            on:click={() => {
              trackAudio.play('button')
              if (playPhase === 'running') playPhase = 'paused'
              else if (playPhase === 'paused') playPhase = 'running'
            }}
          >
            {playPhase === 'paused' ? '▶' : '⏸'}
          </button>
        </div>
      </div>

      {#if playPhase === 'countdown'}
        <div class="countdown-banner">
          <div class="ed-outline-big">{Math.max(1, Math.ceil(countdownSec * 1.8))}</div>
          <div class="ed-outline-sub">GET READY TO STEER!</div>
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
          <h2 class="sheet-title">RACE PAUSED</h2>
          <p class="sheet-sub">{activeTrack.name} • Lap {hudLap}/{hudTotalLaps}</p>
          <div class="sheet-btn-grid">
            <button class="ed-btn ed-md btn-green span-2" on:click={() => (playPhase = 'running')}>▶ RESUME</button>
            <button class="ed-btn ed-md btn-orange" on:click={resetPlayAttempt}>↻ RESTART</button>
            <button class="ed-btn ed-md btn-slate" on:click={goTitle}>🏠 TITLE</button>
          </div>
        </div>
      </div>
    {/if}

    {#if showWinModal}
      <div class="modal-backdrop">
        <div class="ed-sheet compact-sheet">
          <h2 class="sheet-title win-title">🏁 FINISH! 🏁</h2>
          <p class="sheet-sub">
            {activeTrack.name} • Final Time: <strong>{winFinalTime.toFixed(2)}s</strong>
            {#if winBestLap} • Best Lap: <strong>{winBestLap.toFixed(2)}s</strong>{/if}
          </p>
          {#if isNewBestTime}
            <div class="record-badge">★ NEW RECORD & GHOST SAVED! +2 ★</div>
          {:else}
            <div class="record-badge">+2 HOMEWORK STARS EARNED! ★</div>
          {/if}
          <div class="sheet-btn-grid">
            {#if playingCustomDraft}
              <button class="ed-btn ed-md btn-green span-2" on:click={publishCustomDraft}>
                🌎 PUBLISH TRACK TO EXPLORE!
              </button>
            {:else}
              <button class="ed-btn ed-md btn-green span-2" on:click={nextPresetTrack}>
                ▶ NEXT TRACK
              </button>
            {/if}
            <button
              class="ed-btn ed-md btn-cyan"
              on:click={() => openReplay(activeTrack, playSim.getReplayRle(), state.activeCar, 'play')}
            >
              🎬 WATCH REPLAY
            </button>
            <button class="ed-btn ed-md btn-orange" on:click={resetPlayAttempt}>↻ RACE AGAIN</button>
            <button
              class="ed-btn ed-md btn-blue"
              on:click={() => (playingCustomDraft ? openTrackEditor() : openExplore('all'))}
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
  {#if screen === 'replay' && replayTrack}
    <div class="overlay-layer">
      <div class="play-hud">
        <div class="hud-left">
          <button
            class="ed-btn ed-xs btn-slate"
            on:click={() => {
              trackAudio.play('button')
              if (replayReturnScreen === 'explore') openExplore(exploreTab)
              else goTitle()
            }}
          >
            ◀ BACK
          </button>
          <span class="replay-blink">● REPLAY</span>
          <div class="hud-tag">{replayTrack.name}</div>
        </div>
        <div class="hud-right">
          <div class="hud-tag timer">⏱ {(replayCurrentTick * DT).toFixed(2)}s</div>
          <button class="ed-btn ed-xs btn-green" on:click={() => startPlayTrack(replayTrack, { returnTo: 'explore' })}>
            ▶ RACE THIS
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
          <button class="ed-btn ed-sm btn-purple" on:click={() => openShareModal(replayTrack)}>🔗 SHARE</button>
        </div>
      </div>
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- DRAW CAR EDITOR (12x12)                                                -->
  <!-- ====================================================================== -->
  {#if screen === 'car'}
    <div class="car-editor-screen">
      <div class="editor-topbar">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>◀ BACK</button>
        <input
          class="name-input dark-input"
          type="text"
          maxlength="18"
          bind:value={carSaveName}
          placeholder="Car name"
          aria-label="Car name"
        />
        <button class="ed-btn ed-xs btn-green" on:click={saveCustomCar}>💾 SAVE</button>
        <button class="ed-btn ed-xs btn-purple" on:click={() => (showCarPresets = true)}>🚗 PRESETS</button>
        <button class="ed-btn ed-xs btn-blue" on:click={flipCarH}>⇄ FLIP H</button>
        <button class="ed-btn ed-xs btn-blue" on:click={flipCarV}>⇅ FLIP V</button>
        <button class="ed-btn ed-xs btn-orange" on:click={undoCar} disabled={!carUndoStack.length}>↶ UNDO</button>
        <button class="ed-btn ed-xs btn-red" on:click={clearCar}>🗑 CLEAR</button>
      </div>

      <div class="car-workspace">
        <!-- 15-Color EditBird 2 Crayon & Eraser Palette -->
        <div class="crayon-palette" role="group" aria-label="Crayon palette">
          {#each UI_ORDER as idx}
            <button
              class="crayon-btn"
              class:selected={selectedCarColor === idx}
              title={COLOR_NAMES[idx]}
              on:click={() => {
                selectedCarColor = idx
                trackAudio.play('button')
              }}
            >
              {@html CRAYON_SVGS[idx]}
            </button>
          {/each}
        </div>

        <!-- 12x12 Checkerboard Drawing Canvas -->
        <div class="car-grid-shell">
          <div class="front-hint">TOP-DOWN CAR (FRONT FACES RIGHT →)</div>
          <div
            class="car-grid"
            on:pointerdown={onCarGridPointerDown}
            on:pointermove={onCarGridPointerMove}
            role="application"
            aria-label="12 by 12 car pixel editor"
          >
            {#each state.activeCar as row, r}
              {#each row as cell, c}
                <div
                  class="car-cell"
                  class:checker={(r + c) % 2 === 1}
                  style={cell ? `background:${COLORS[cell]};box-shadow:inset 0 0 0 1px rgba(0,0,0,0.22);` : ''}
                ></div>
              {/each}
            {/each}
          </div>
        </div>

        <!-- Live Spinning Car Preview -->
        <div class="car-preview-col">
          <div class="preview-card">
            <div class="preview-label">LIVE SPIN PREVIEW</div>
            <canvas class="car-preview-canvas" width="160" height="140" bind:this={carPreviewCanvas}></canvas>
            <div class="preview-color-tag">TOOL: {COLOR_NAMES[selectedCarColor]}</div>
          </div>
          <button
            class="ed-btn ed-md btn-green"
            on:click={() => {
              persist()
              startPlayTrack(PRESET_TRACKS[0], { returnTo: 'car' })
            }}
          >
            🏁 TEST DRIVE!
          </button>
        </div>
      </div>

      {#if showCarPresets}
        <div class="modal-backdrop" role="presentation" on:click|self={() => (showCarPresets = false)}>
          <div class="ed-sheet gallery-sheet">
            <div class="sheet-head">
              <h2 class="sheet-title">CAR GARAGE</h2>
              <button class="ed-btn ed-xs btn-slate" on:click={() => (showCarPresets = false)}>✕</button>
            </div>
            <div class="car-gallery-grid">
              {#each state.savedCars as car}
                <button class="car-card saved-card" on:click={() => selectPresetCar(car)}>
                  <div class="car-thumb">{@html carThumbSvg(car.grid)}</div>
                  <span>{car.name}</span>
                </button>
              {/each}
              {#each PRESET_CARS as car}
                <button class="car-card" on:click={() => selectPresetCar(car)}>
                  <div class="car-thumb">{@html carThumbSvg(car.grid)}</div>
                  <span>{car.name}</span>
                </button>
              {/each}
            </div>
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- DRAW TRACK EDITOR (24x16)                                              -->
  <!-- ====================================================================== -->
  {#if screen === 'track'}
    <div class="track-editor-screen">
      <div class="editor-topbar track-top">
        <button class="ed-btn ed-xs btn-slate" on:click={goTitle}>◀ BACK</button>
        <input
          class="name-input track-name-input"
          type="text"
          maxlength="24"
          bind:value={state.draftTrack.name}
          on:change={persist}
          aria-label="Track name"
        />
        <button class="ed-btn ed-xs btn-blue" on:click={() => (showTrackSettings = !showTrackSettings)}>
          ⚙ SETTINGS
        </button>
        <button class="ed-btn ed-xs btn-orange" on:click={undoTrack} disabled={!editorUndoStack.length}>
          ↶ UNDO
        </button>
        <button class="ed-btn ed-xs btn-green" on:click={playtestDraft}>▶ PLAYTEST</button>
        <button
          class="ed-btn ed-xs"
          class:btn-purple={draftIsVerified}
          class:btn-gray={!draftIsVerified}
          on:click={publishCustomDraft}
          title={draftIsVerified ? 'Publish your verified track!' : 'Beat your track in Playtest first'}
        >
          {draftIsVerified ? '🌎 PUBLISH' : '🔒 BEAT TO PUBLISH'}
        </button>
        <button class="ed-btn ed-xs btn-cyan" on:click={() => openShareModal(state.draftTrack)}>🔗 SHARE</button>
      </div>

      <div class="track-canvas-wrap">
        <canvas
          class="track-canvas"
          bind:this={trackCanvas}
          on:pointerdown={onTrackCanvasPointerDown}
          on:pointermove={onTrackCanvasPointerMove}
          on:pointerleave={() => (editorHoverCell = null)}
        ></canvas>

        {#if showTrackSettings}
          <div class="settings-drawer">
            <div class="stepper-row">
              <div class="stepper">
                <span class="step-lbl">SPEED</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('speed', -1, 1, 9)}>-</button>
                <span class="step-val">{state.draftTrack.settings.speed}</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('speed', 1, 1, 9)}>+</button>
              </div>
              <div class="stepper">
                <span class="step-lbl">GRIP</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('grip', -1, 1, 9)}>-</button>
                <span class="step-val">{state.draftTrack.settings.grip}</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('grip', 1, 1, 9)}>+</button>
              </div>
              <div class="stepper">
                <span class="step-lbl">LAPS</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('laps', -1, 1, 3)}>-</button>
                <span class="step-val">{state.draftTrack.settings.laps}</span>
                <button class="step-btn" on:click={() => adjustDraftSetting('laps', 1, 1, 3)}>+</button>
              </div>
              <button class="mini-pill active" on:click={rotateStartDir}>
                START: {DIR_LABELS[state.draftTrack.startDir]}
              </button>
            </div>
            <div class="theme-row">
              <span class="step-lbl">THEME:</span>
              {#each THEME_ORDER as th}
                <button
                  class="mini-pill"
                  class:active={state.draftTrack.theme === th}
                  on:click={() => setDraftTheme(th)}
                >
                  {TRACK_THEMES[th].name}
                </button>
              {/each}
              <button class="mini-pill danger-pill" on:click={clearDraftTrack}>RESET OVAL</button>
            </div>
          </div>
        {/if}
      </div>

      <div class="track-dock">
        <div class="tool-dock-row">
          <div class="tool-pills">
            {#each TRACK_TOOLS as t}
              <button
                class="tool-pill"
                class:active={editorTool === t.id}
                style="--tcol:{t.color}"
                on:click={() => {
                  if (t.id === 'boost' && editorTool === 'boost') rotateBoostDir()
                  else trackAudio.play('button')
                  editorTool = t.id
                }}
              >
                <span>{t.icon}</span>
                <span class="tool-label">
                  {t.id === 'boost' ? `Boost ${['→', '↓', '←', '↑'][editorBoostDir]}` : t.label}
                </span>
              </button>
            {/each}
          </div>

          <div class="wall-swatches" title="Wall Crayon Color">
            {#each UI_ORDER.filter((i) => i !== ERASER) as idx}
              <button
                class="mini-crayon"
                class:selected={editorColor === idx}
                style="background:{COLORS[idx]}"
                title="Wall color: {COLOR_NAMES[idx]}"
                on:click={() => {
                  editorColor = idx
                  editorTool = 'wall'
                  trackAudio.play('button')
                }}
              ></button>
            {/each}
          </div>
        </div>
      </div>
    </div>
  {/if}

  <!-- ====================================================================== -->
  <!-- EXPLORE (EDITBIRD WORLD LIVE FEED + GRID)                              -->
  <!-- ====================================================================== -->
  {#if screen === 'explore'}
    <div
      class="overlay-layer"
      role="region"
      aria-label="Explore tracks"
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
          <button class="ed-btn ed-xs" class:btn-purple={exploreTab === 'mine'} class:btn-slate={exploreTab !== 'mine'} on:click={() => selectExploreTab('mine')}>MY TRACKS</button>
        </div>
        <div class="tab-group">
          <button class="ed-btn ed-xs btn-cyan" on:click={() => openShareModal(currentExploreTrack)}>🔗 SHARE/IMPORT</button>
          <button class="ed-btn ed-xs btn-green" on:click={() => (exploreView = exploreView === 'feed' ? 'grid' : 'feed')}>
            {exploreView === 'feed' ? '▦ GRID' : '▶ FEED'}
          </button>
        </div>
      </div>

      {#if exploreView === 'feed'}
        {#if currentExploreTrack}
          <div class="feed-body">
            <button class="feed-nav prev" on:click={() => stepExplore(-1)} aria-label="Previous track">◀</button>
            <button class="feed-nav next" on:click={() => stepExplore(1)} aria-label="Next track">▶</button>

            <div class="feed-rail">
              <button
                class="rail-btn"
                class:liked={state.stats[currentExploreTrack.id]?.liked}
                on:click={() => toggleLike(currentExploreTrack)}
              >
                <span class="rail-ico">{state.stats[currentExploreTrack.id]?.liked ? '♥' : '♡'}</span>
                <span class="rail-lbl">LIKE</span>
              </button>
              <button
                class="rail-btn"
                on:click={() => openReplay(currentExploreTrack, currentExploreTrack.replayInputs, currentExploreTrack.carGrid, 'explore')}
              >
                <span class="rail-ico">🎬</span>
                <span class="rail-lbl">REPLAY</span>
              </button>
              <button class="rail-btn" on:click={() => remixTrack(currentExploreTrack)}>
                <span class="rail-ico">🛠</span>
                <span class="rail-lbl">REMIX</span>
              </button>
              <button class="rail-btn" on:click={() => openShareModal(currentExploreTrack)}>
                <span class="rail-ico">🔗</span>
                <span class="rail-lbl">SHARE</span>
              </button>
            </div>

            <div class="feed-footer">
              <div class="feed-meta">
                <div class="feed-badges">
                  <span class="diff-pill diff-{currentExploreTrack.difficulty.toLowerCase()}">{currentExploreTrack.difficulty}</span>
                  <span class="meta-pill">{TRACK_THEMES[currentExploreTrack.theme]?.name || 'Sunny Meadow'}</span>
                  <span class="meta-pill">{currentExploreTrack.settings.laps} LAPS</span>
                </div>
                <h2 class="feed-stage-title">{currentExploreTrack.name}</h2>
                <div class="feed-sub">
                  by {currentExploreTrack.author}
                  {#if state.stats[currentExploreTrack.id]?.bestTime}
                    • Best {state.stats[currentExploreTrack.id].bestTime.toFixed(2)}s
                  {/if}
                  • {safeExploreIndex + 1}/{filteredExplore.length}
                </div>
              </div>
              <button
                class="ed-btn ed-lg btn-green"
                on:click={() => startPlayTrack(currentExploreTrack, { returnTo: 'explore' })}
              >
                ▶ RACE!
              </button>
            </div>
          </div>
        {:else}
          <div class="empty-explore">
            <div class="ed-sheet compact-sheet">
              <h2 class="sheet-title">NO TRACKS YET!</h2>
              <p class="sheet-sub">Build a circuit in Draw Track, beat it, and publish it here!</p>
              <button class="ed-btn ed-md btn-blue" on:click={openTrackEditor}>🛣️ OPEN DRAW TRACK</button>
            </div>
          </div>
        {/if}
      {:else}
        <div class="explore-grid-sheet">
          <div class="grid-head">
            <strong>{exploreTab.toUpperCase()} TRACKS</strong>
            <span class="grid-count">{filteredExplore.length} tracks</span>
          </div>
          <div class="stage-grid">
            {#each filteredExplore as tr, idx}
              <div class="stage-grid-card">
                <div class="grid-card-banner" style="background:{TRACK_THEMES[tr.theme]?.bgOuter || '#4f9a2f'}">
                  <span class="diff-pill diff-{tr.difficulty.toLowerCase()}">{tr.difficulty}</span>
                  <span class="grid-badge">{tr.settings.laps} LAPS</span>
                </div>
                <div class="grid-card-body">
                  <div class="grid-card-title">{tr.name}</div>
                  <div class="grid-card-meta">
                    by {tr.author}
                    {#if state.stats[tr.id]?.bestTime}
                      • 🏆 {state.stats[tr.id].bestTime.toFixed(2)}s
                    {/if}
                  </div>
                  <div class="grid-card-actions">
                    <button class="ed-btn ed-xs btn-green" on:click={() => startPlayTrack(tr, { returnTo: 'explore' })}>▶ RACE</button>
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
                    <button class="ed-btn ed-xs btn-blue" on:click={() => remixTrack(tr)}>🛠</button>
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
          <h2 class="sheet-title">SHARE / IMPORT TRACK</h2>
          <button class="ed-btn ed-xs btn-slate" on:click={() => (showShareModal = false)}>✕</button>
        </div>
        <label class="share-label">
          YOUR EDITTRACK1 CODE (INCLUDES TRACK + CAR):
          <textarea class="share-box" rows="3" readonly value={shareCodeText}></textarea>
        </label>
        <button class="ed-btn ed-sm btn-blue" on:click={copyShareCode}>📋 COPY SHARE CODE</button>

        <hr class="sheet-divider" />

        <label class="share-label">
          PASTE A FRIEND'S EDITTRACK1:... CODE:
          <textarea class="share-box" rows="3" bind:value={importCodeInput} placeholder="EDITTRACK1:..."></textarea>
        </label>
        {#if importError}
          <div class="import-error">{importError}</div>
        {/if}
        <button class="ed-btn ed-sm btn-green" on:click={handleImportCode}>⬇ IMPORT TRACK</button>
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

  .edittrack-root {
    position: relative;
    width: 100%;
    max-width: 1040px;
    height: clamp(540px, 76dvh, 690px);
    margin: 0 auto;
    border-radius: 22px;
    border: 4px solid #ffffff;
    box-shadow: 0 14px 36px rgba(15, 23, 42, 0.24);
    overflow: hidden;
    background: #4f9a2f;
    font-family: 'Pixelify Sans', system-ui, -apple-system, sans-serif;
    color: #ffffff;
    user-select: none;
    -webkit-user-select: none;
    box-sizing: border-box;
    text-align: left;
  }

  .edittrack-root :global(*) {
    box-sizing: border-box;
  }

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
      -4px -4px 0 #e53935,
      4px -4px 0 #e53935,
      -4px 4px 0 #e53935,
      4px 4px 0 #e53935,
      0 8px 0 #8e0000;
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

  .title-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }

  .bottom-hint {
    text-align: center;
    font-size: 0.8rem;
    color: #fff8e1;
    text-shadow: -2px -2px 0 #263238, 2px -2px 0 #263238, -2px 2px 0 #263238, 2px 2px 0 #263238;
  }

  /* Play HUD & Touch Steer Pads */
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

  .hud-tag.gold { color: #fdd835; }
  .hud-tag.cyan { color: #80deea; }
  .hud-tag.timer { color: #a5d6a7; min-width: 78px; text-align: center; }
  .hud-tag.spd { color: #ffab91; }

  .countdown-banner {
    margin: auto 0;
    text-align: center;
  }

  .ed-outline-big {
    font-size: 4.5rem;
    color: #fdd835;
    text-shadow: -4px -4px 0 #263238, 4px -4px 0 #263238, -4px 4px 0 #263238, 4px 4px 0 #263238;
  }

  .ed-outline-sub {
    font-size: 1.3rem;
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
    transition: transform 0.05s ease, background 0.08s ease;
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
  .win-title { color: #43a047; }
  .sheet-sub { margin: 4px 0 12px; font-size: 0.96rem; color: #546e7a; }

  .record-badge {
    display: inline-block;
    background: #fff8e1;
    border: 3px solid #fdd835;
    color: #e65100;
    border-radius: 12px;
    padding: 4px 12px;
    font-size: 0.9rem;
    margin-bottom: 12px;
  }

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

  /* Draw Car Editor */
  .car-editor-screen {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, #8fdcf6 0%, #b9e7e0 76%, #7ec850 76%, #7ec850 100%);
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

  .car-workspace {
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

  .car-grid-shell {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 0;
  }

  .front-hint {
    font-size: 0.78rem;
    color: #263238;
    background: rgba(255, 255, 255, 0.82);
    padding: 2px 10px;
    border-radius: 999px;
  }

  .car-grid {
    width: min(100%, 400px, 56dvh);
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

  .car-cell {
    background: #ffffff;
    border: 0.5px solid rgba(148, 163, 184, 0.22);
  }

  .car-cell.checker { background: #e9eff4; }

  .car-preview-col {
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
  }

  .preview-label { font-size: 0.76rem; color: #546e7a; margin-bottom: 4px; }
  .car-preview-canvas { width: 100%; height: auto; border-radius: 10px; border: 2px solid #cfd8dc; display: block; }
  .preview-color-tag { margin-top: 5px; font-size: 0.76rem; color: #263238; }

  .car-gallery-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
    gap: 10px;
  }

  .car-card {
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

  .car-card:hover { border-color: #29a3f2; transform: translateY(-2px); }
  .car-card.saved-card { border-color: #ff9800; background: #fff8e1; }
  .car-thumb { width: 64px; height: 64px; background: #455a64; border-radius: 10px; padding: 6px; }

  /* Draw Track Editor */
  .track-editor-screen {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: #263238;
  }

  .track-top {
    padding: 7px 10px;
    background: #37474f;
    border-bottom: 3px solid #ffffff;
    z-index: 4;
  }

  .track-name-input { width: 148px; }

  .track-canvas-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .track-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    cursor: crosshair;
  }

  .settings-drawer {
    position: absolute;
    top: 8px;
    left: 10px;
    right: 10px;
    max-width: 720px;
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

  .stepper-row, .theme-row {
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

  .track-dock {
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

  .wall-swatches { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }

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

  .meta-pill, .grid-badge {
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
    .edittrack-root { height: clamp(520px, 80dvh, 660px); border-radius: 16px; }
    .car-workspace { grid-template-columns: 78px 1fr; grid-template-rows: 1fr auto; }
    .car-preview-col { grid-column: span 2; flex-direction: row; align-items: center; justify-content: space-between; }
    .preview-card { display: none; }
    .steer-pad { min-width: 120px; padding: 12px 18px; font-size: 1.05rem; }
    .tool-label { display: none; }
  }

  :global(.game-stage.is-fullscreen) .edittrack-root,
  :global(.game-stage.fill-parent) .edittrack-root {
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
