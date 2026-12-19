<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import { starBank, awardStars } from './starBank.js'
  import { COLORS, NAMES as COLOR_NAMES, UI_ORDER } from './editdash/palette.js'
  import { buildShapeIconSvg } from './editcraft/shapes.js'
  import {
    TEXTURE_PRESETS,
    TEXTURE_PRESET_BY_ID,
    TINTABLE_TEXTURE_IDS,
    QUICK_PRESET_IDS,
    QUICK_TEXTURE_PROMPTS,
    buildTintedTextureDef,
    resolveTextureDef,
    getTextureLabel,
    makeTexturePreviewDataUrl,
  } from './editcraft/blockTextures.js'
  import { cacheCustomTexture } from './editcraft/storage.js'
  import {
    THEME_LIST,
    SEGMENT_TYPES,
    SEGMENT_BY_ID,
    POWERUP_TYPES,
    POWERUP_BY_ID,
    MIN_COURSE_SEGMENTS,
    MAX_COURSE_SEGMENTS,
    SURF_SHAPES,
  } from './editsurf/constants.js'
  import { validateCourse, PRESET_COURSES, normalizeCourse } from './editsurf/course.js'
  import {
    PRESET_RUNNERS,
    PRESET_BOARDS,
    TRAIN_STYLES,
    RIG_PARTS,
    RUNNER_GRID,
    BOARD_GRID,
    normalizeStudioBlocks,
    normalizeTrainConfig,
  } from './editsurf/presets.js'
  import {
    createRunnerState,
    stepRunner,
    switchLane,
    requestJump,
    requestRoll,
    activateHoverboard,
    explodeNearbyObstacles,
  } from './editsurf/physics.js'
  import { createTrack } from './editsurf/track.js'
  import { encodeSurfShareCode, decodeSurfShareCode } from './editsurf/share.js'
  import { QUICK_SURF_PROMPTS, generateLocalSurf } from './editsurf/aiFallback.js'
  import {
    requestAiSurf,
    publishSurfPack,
    fetchSurfWorldFeed,
    likeSurfItem,
    unlikeSurfItem,
    deleteSurfItem,
    fetchCommunityTextures,
    requestAiTexture,
  } from './editsurf/api.js'
  import { loadSurfState, saveSurfState } from './editsurf/storage.js'
  import { surfAudio } from './editsurf/sfx.js'

  export let standalone = false
  export let isFullscreen = false
  export let onToggleFullscreen = null

  let state = loadSurfState()
  surfAudio.setSoundEnabled(state.settings.sound)
  surfAudio.setMusicEnabled(state.settings.music)

  const PALETTE_SWATCHES = UI_ORDER.filter((i) => i !== 0)
  const STUDIO_SHAPES = SURF_SHAPES

  let canvasEl = null
  let world = null
  let sim = null
  let track = null

  let appMode = 'play' // 'play' | 'studio' | 'course'
  let studioTab = 'runner' // 'runner' | 'board' | 'train'
  let theme = state.theme
  let playMode = state.playMode
  let paused = false
  let showMobileControls = false
  let showHint = true

  // Studio working copies
  let studioBlocks = state.activeRunner.blocks.map((b) => ({ ...b }))
  let trainCfg = { ...state.trainConfig }
  let courseDraft = normalizeCourse(state.course)
  let studioTool = 'place'
  let selectedShape = 'box'
  let selectedColor = 1
  let selectedTexture = ''
  let selectedRot = 0
  let selectedPart = 'auto'
  let undoStack = []
  let redoStack = []

  // Course Designer state
  let courseBrush = 'coins'
  let courseValidation = validateCourse(courseDraft)

  // HUD (updated at ~12Hz during play)
  let hud = {
    score: 0,
    distance: 0,
    coins: 0,
    multiplier: 1,
    boards: 1,
    boardActive: false,
    chaserClose: 0,
    jetpack: 0,
    magnet: 0,
    sneakers: 0,
    multiplierTimer: 0,
    boardTimer: 0,
    speed: 0,
  }
  let hornWarning = false
  let hornTimer = null
  let runSummary = null
  let runStars = 0
  let nextDistStar = 200
  let nextCoinStar = 25
  let hudAccumulator = 0

  // Modals & drawers
  let showAiModal = false
  let showWorldDrawer = false
  let showTextureModal = false
  let texModalTab = 'presets'
  let communityTextures = []
  let communityLoading = false
  let communityOffline = false
  let texPrompt = ''
  let texLoading = false

  let drawerTab = 'featured'
  let onlineItems = []
  let onlineLoading = false
  let onlineOffline = false
  let feedSort = 'newest'
  let feedTheme = 'all'
  let shareInput = ''
  let publishBusy = false

  let aiPrompt = ''
  let aiKind = 'pack'
  let aiTheme = 'auto'
  let aiLoading = false
  let aiResult = null
  let aiBadge = ''

  let toastMsg = ''
  let toastTimer = null

  const solidSwatchUrls = new Map()
  function makeSolidSwatchDataUrl(colorIdx) {
    const hex = COLORS[colorIdx] || '#e53935'
    if (!solidSwatchUrls.has(hex)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><rect width="16" height="16" fill="${hex}"/></svg>`
      solidSwatchUrls.set(hex, `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`)
    }
    return solidSwatchUrls.get(hex)
  }

  $: isSolidBrush = !selectedTexture || selectedTexture === 'solid'
  $: activeTexDef = TINTABLE_TEXTURE_IDS.has(selectedTexture)
    ? buildTintedTextureDef(TEXTURE_PRESET_BY_ID[selectedTexture], COLORS[selectedColor] || '#42a5f5')
    : resolveTextureDef(selectedTexture, selectedColor, state.customTextures)
  $: activeTexThumb = isSolidBrush ? makeSolidSwatchDataUrl(selectedColor) : makeTexturePreviewDataUrl(activeTexDef)
  $: activeTexLabel = isSolidBrush
    ? `${COLOR_NAMES[selectedColor] || 'Red'} Crayon · Solid`
    : getTextureLabel(selectedTexture, selectedColor, state.customTextures)
  $: courseValidation = validateCourse(courseDraft)

  function persist() {
    saveSurfState(state)
    state = state
  }

  function showToast(msg, ms = 2400) {
    toastMsg = msg
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toastMsg = ''), ms)
  }

  function syncHud() {
    if (!sim) return
    hud = {
      score: Math.floor(sim.score),
      distance: Math.floor(sim.distance),
      coins: sim.coins,
      multiplier: sim.multiplier,
      boards: sim.boards,
      boardActive: sim.boardActive,
      chaserClose: sim.chaserClose,
      jetpack: sim.jetpackTimer,
      magnet: sim.magnetTimer,
      sneakers: sim.sneakersTimer,
      multiplierTimer: sim.multiplierTimer,
      boardTimer: sim.boardTimer,
      speed: sim.speed,
    }
  }

  // ==========================================================================
  // Game Lifecycle & Star Bank Milestones
  // ==========================================================================
  function applyVisualConfig() {
    if (!world) return
    world.setCustomTextures(state.customTextures)
    world.setTheme(theme)
    world.setRunner(state.activeRunner.blocks)
    world.setBoard(state.activeBoard.blocks)
    world.setTrainConfig(trainCfg)
  }

  function startRun() {
    if (!world) return
    sim = createRunnerState({ boards: 1 })
    track = createTrack({
      mode: playMode,
      course: courseDraft,
      seed: (Date.now() ^ Math.floor(Math.random() * 0xffff)) >>> 0,
    })
    track.onReleaseObstacle = (ob) => world?._releaseObstacle(ob)
    track.onReleaseCoin = (c) => world?._releaseCoin(c)
    track.onReleasePowerup = (p) => world?._releasePowerup(p)
    sim.finishS = track.finishS

    applyVisualConfig()
    world.setMode('play')
    world.setSimState(sim)
    world.setTrack(track, playMode)
    world.reset()

    state.theme = theme
    state.playMode = playMode
    state.trainConfig = { ...trainCfg }
    state.course = normalizeCourse(courseDraft)
    state.stats.totalRuns += 1
    persist()

    runSummary = null
    paused = false
    runStars = 0
    nextDistStar = 200
    nextCoinStar = 25
    hudAccumulator = 0
    hornWarning = false
    if (hornTimer) clearTimeout(hornTimer)
    syncHud()
    if (state.settings.music && state.settings.sound) surfAudio.startMusic()
  }

  function awardRunStars(amount, reason) {
    if (amount <= 0) return
    runStars += amount
    awardStars(amount, reason)
  }

  function endRun(finished) {
    surfAudio.stopMusic()
    if (finished) {
      awardRunStars(5, 'EditSurf Course Complete! 🏁')
      state.stats.coursesFinished += 1
    } else if (sim.distance >= 100 && runStars === 0) {
      awardRunStars(1, 'EditSurf Great Run!')
    }
    const dist = Math.floor(sim.distance)
    const isBest = dist > state.stats.bestDistance
    state.stats.bestDistance = Math.max(state.stats.bestDistance, dist)
    state.stats.bestScore = Math.max(state.stats.bestScore, Math.floor(sim.score))
    state.stats.totalCoins += sim.coins
    persist()
    syncHud()
    runSummary = {
      finished,
      distance: dist,
      coins: sim.coins,
      score: Math.floor(sim.score),
      stars: runStars,
      isBest,
      reason: sim.endReason,
    }
  }

  function handleFrame(dt) {
    if (appMode !== 'play' || !sim || !track || paused || sim.status !== 'running') return
    track.ensureAhead(sim.distance, sim.jetpackTimer > 0)
    track.pruneBehind(sim.distance)
    const events = stepRunner(sim, null, dt, track)

    for (const ev of events) {
      switch (ev.type) {
        case 'coin':
          surfAudio.play('coin')
          if (sim.coins >= nextCoinStar) {
            awardRunStars(1, `EditSurf ${sim.coins} Coins! 🪙`)
            nextCoinStar += 25
          }
          break
        case 'jump':
          surfAudio.play('jump')
          break
        case 'roll':
        case 'fastdrop':
          surfAudio.play('roll')
          break
        case 'lane':
          surfAudio.play('lane')
          break
        case 'stumble':
          surfAudio.play('stumble')
          world?.triggerShake(0.42)
          showToast('🦉 The Owl Inspector is catching up! Watch out!', 2200)
          break
        case 'board_save': {
          surfAudio.play('explode')
          surfAudio.play('board_pop')
          const destroyed = explodeNearbyObstacles(track, sim.distance, 14)
          for (const ob of destroyed) {
            world?.spawnBurst((ob.lane - 1) * 2.4, 1.2, sim.distance - ob.s, [0xf97316, 0xfacc15, 0x38bdf8], 14, 4.5, 6)
          }
          world?.triggerShake(0.6)
          showToast('🛹 Hoverboard shield saved you! 💥', 2200)
          break
        }
        case 'board_on':
          surfAudio.play('board')
          break
        case 'powerup':
          surfAudio.play('powerup')
          showToast(`${POWERUP_BY_ID[ev.kind]?.emoji || '✨'} ${POWERUP_BY_ID[ev.kind]?.label || 'Power-up'}!`, 1600)
          break
        case 'crash':
          surfAudio.play('crash')
          world?.triggerShake(0.75)
          endRun(false)
          break
        case 'caught':
          surfAudio.play('caught')
          world?.triggerShake(0.55)
          endRun(false)
          break
        case 'finish':
          surfAudio.play('finish')
          world?.spawnConfetti(sim.distance - (track.finishS || sim.distance))
          endRun(true)
          break
        default:
          break
      }
    }

    if (sim.status === 'running' && sim.distance >= nextDistStar) {
      awardRunStars(1, `EditSurf ${nextDistStar}m Milestone! 🏃`)
      nextDistStar += 200
    }

    if (track.warnings.length > 0) {
      track.warnings.length = 0
      surfAudio.play('horn')
      hornWarning = true
      if (hornTimer) clearTimeout(hornTimer)
      hornTimer = setTimeout(() => (hornWarning = false), 1500)
    }

    hudAccumulator += dt
    if (hudAccumulator >= 0.08) {
      hudAccumulator = 0
      syncHud()
    }
  }

  function togglePause() {
    if (appMode !== 'play' || runSummary) return
    paused = !paused
    if (paused) surfAudio.stopMusic()
    else if (state.settings.music && state.settings.sound) surfAudio.startMusic()
    surfAudio.play('button')
  }

  function enterPlay(reset = true) {
    appMode = 'play'
    showAiModal = false
    showWorldDrawer = false
    if (reset || !sim || sim.status !== 'running') startRun()
    else {
      world?.setMode('play')
      world?.setSimState(sim)
      if (state.settings.music && state.settings.sound) surfAudio.startMusic()
    }
  }

  function enterStudio(tab = 'runner') {
    appMode = 'studio'
    studioTab = tab
    paused = false
    surfAudio.stopMusic()
    if (tab === 'board') studioBlocks = state.activeBoard.blocks.map((b) => ({ ...b }))
    else if (tab === 'runner') studioBlocks = state.activeRunner.blocks.map((b) => ({ ...b }))
    else trainCfg = { ...state.trainConfig }
    undoStack = []
    redoStack = []
    world?.setCustomTextures(state.customTextures)
    world?.setTheme(theme)
    world?.setMode('studio', { kind: tab === 'board' ? 'board' : 'runner', blocks: studioBlocks })
    world?.setStudioBrush({ shape: selectedShape, color: selectedColor, texture: selectedTexture, rot: selectedRot, part: selectedPart })
    world?.setStudioTool(studioTool)
  }

  function enterCourseDesigner() {
    appMode = 'course'
    paused = false
    surfAudio.stopMusic()
    courseDraft = normalizeCourse(courseDraft)
    world?.setTheme(theme)
    world?.setMode('studio', { kind: 'runner', blocks: state.activeRunner.blocks })
  }

  function setTheme(nextTheme) {
    theme = nextTheme
    state.theme = nextTheme
    persist()
    world?.setTheme(nextTheme)
    surfAudio.play('button')
  }

  function toggleSound() {
    state.settings.sound = !state.settings.sound
    surfAudio.setSoundEnabled(state.settings.sound)
    if (!state.settings.sound) surfAudio.stopMusic()
    else if (appMode === 'play' && !paused && state.settings.music) surfAudio.startMusic()
    persist()
  }

  function toggleMusic() {
    state.settings.music = !state.settings.music
    surfAudio.setMusicEnabled(state.settings.music)
    if (!state.settings.music) surfAudio.stopMusic()
    else if (appMode === 'play' && !paused && state.settings.sound) surfAudio.startMusic()
    persist()
    surfAudio.play('button')
  }

  // ==========================================================================
  // Play Controls (Keyboard + Touch HUD)
  // ==========================================================================
  function doLeft() { if (sim && !paused) switchLane(sim, -1) }
  function doRight() { if (sim && !paused) switchLane(sim, 1) }
  function doJump() { if (sim && !paused) { requestJump(sim); showHint = false } }
  function doRoll() { if (sim && !paused) { requestRoll(sim); showHint = false } }
  function doBoard() {
    if (!sim || paused) return
    if (activateHoverboard(sim)) surfAudio.play('board')
    else if (sim.boards <= 0) showToast('Grab a 🛹 Hoverboard power-up or pick one up on the track!', 1800)
  }

  function isTyping(e) {
    const tag = e.target?.tagName?.toLowerCase()
    return tag === 'input' || tag === 'textarea' || tag === 'select'
  }

  function onKeyDown(e) {
    if (isTyping(e)) return
    const k = e.key.toLowerCase()

    if ((k === 'p' || e.key === 'Escape') && appMode === 'play' && !showAiModal && !showWorldDrawer) {
      e.preventDefault()
      togglePause()
      return
    }

    if (appMode === 'play') {
      if (runSummary) {
        if (e.code === 'Space' || k === 'enter') {
          e.preventDefault()
          startRun()
        }
        return
      }
      if (paused) return
      if (e.key === 'ArrowLeft' || k === 'a') { e.preventDefault(); doLeft() }
      else if (e.key === 'ArrowRight' || k === 'd') { e.preventDefault(); doRight() }
      else if (e.key === 'ArrowUp' || k === 'w' || e.code === 'Space') { e.preventDefault(); doJump() }
      else if (e.key === 'ArrowDown' || k === 's') { e.preventDefault(); doRoll() }
      else if (k === 'e' || k === 'shift') { e.preventDefault(); doBoard() }
      return
    }

    if (appMode === 'studio' && studioTab !== 'train') {
      if ((e.metaKey || e.ctrlKey) && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redoStudio()
        else undoStudio()
        return
      }
      if (k === 'r') {
        e.preventDefault()
        selectedRot = (selectedRot + 1) % 4
        syncBrush()
      } else if (k === 'x') {
        studioTool = studioTool === 'erase' ? 'place' : 'erase'
        world?.setStudioTool(studioTool)
      }
    }
  }

  // ==========================================================================
  // 3D Studio Editor (Runner & Hoverboard)
  // ==========================================================================
  function syncBrush() {
    world?.setStudioBrush({ shape: selectedShape, color: selectedColor, texture: selectedTexture, rot: selectedRot, part: selectedPart })
  }

  function pushUndo() {
    undoStack = [...undoStack.slice(-39), studioBlocks.map((b) => ({ ...b }))]
    redoStack = []
  }

  function commitStudioBlocks(next, sfxName = 'place') {
    studioBlocks = normalizeStudioBlocks(next, studioTab === 'board' ? BOARD_GRID : RUNNER_GRID)
    if (studioTab === 'board') {
      state.activeBoard = { ...state.activeBoard, id: 'custom-board', name: state.activeBoard.name || 'My Board', blocks: studioBlocks }
    } else {
      state.activeRunner = { ...state.activeRunner, id: 'custom-runner', name: state.activeRunner.name || 'My Runner', blocks: studioBlocks }
    }
    persist()
    world?.syncStudioBlocks(studioBlocks)
    surfAudio.play(sfxName)
  }

  function handlePlaceBlock(blk) {
    pushUndo()
    const filtered = studioBlocks.filter((b) => !(b.x === blk.x && b.y === blk.y && b.z === blk.z))
    commitStudioBlocks([...filtered, blk], 'place')
  }

  function handleRemoveBlock(blk) {
    pushUndo()
    commitStudioBlocks(studioBlocks.filter((b) => !(b.x === blk.x && b.y === blk.y && b.z === blk.z)), 'break')
  }

  function undoStudio() {
    if (undoStack.length === 0) return
    const prev = undoStack[undoStack.length - 1]
    undoStack = undoStack.slice(0, -1)
    redoStack = [...redoStack, studioBlocks.map((b) => ({ ...b }))]
    commitStudioBlocks(prev, 'button')
  }

  function redoStudio() {
    if (redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    redoStack = redoStack.slice(0, -1)
    undoStack = [...undoStack, studioBlocks.map((b) => ({ ...b }))]
    commitStudioBlocks(next, 'button')
  }

  function clearStudio() {
    if (studioBlocks.length === 0) return
    pushUndo()
    commitStudioBlocks([], 'break')
    showToast('Cleared the pad — tap to build something new!')
  }

  function loadRunnerPreset(p) {
    pushUndo()
    state.activeRunner = { id: p.id, name: p.name, blocks: p.blocks.map((b) => ({ ...b })) }
    studioBlocks = state.activeRunner.blocks.map((b) => ({ ...b }))
    persist()
    world?.syncStudioBlocks(studioBlocks)
    surfAudio.play('place')
    showToast(`Loaded ${p.emoji} ${p.name}!`)
  }

  function loadBoardPreset(p) {
    pushUndo()
    state.activeBoard = { id: p.id, name: p.name, blocks: p.blocks.map((b) => ({ ...b })) }
    studioBlocks = state.activeBoard.blocks.map((b) => ({ ...b }))
    persist()
    world?.syncStudioBlocks(studioBlocks)
    surfAudio.play('place')
    showToast(`Loaded ${p.emoji} ${p.name}!`)
  }

  function selectTrainStyle(style) {
    trainCfg = { ...trainCfg, styleId: style.id, primary: style.primary, accent: style.accent, texture: style.texture, roofTexture: style.roofTexture, name: style.name }
    state.trainConfig = { ...trainCfg }
    persist()
    world?.setTrainConfig(trainCfg)
    surfAudio.play('button')
  }

  function updateTrainPart(patch) {
    trainCfg = normalizeTrainConfig({ ...trainCfg, ...patch })
    state.trainConfig = { ...trainCfg }
    persist()
    world?.setTrainConfig(trainCfg)
  }

  // ==========================================================================
  // Texture Picker (24 Built-in Minecraft + EditBird Crayons + Community AI)
  // ==========================================================================
  function openTextureModal() {
    showTextureModal = true
    texModalTab = 'presets'
    surfAudio.play('button')
  }

  async function loadCommunity() {
    communityLoading = true
    communityOffline = false
    const res = await fetchCommunityTextures({ limit: 36, displayName: state.settings.author })
    communityLoading = false
    if (res.ok) {
      communityTextures = res.textures
      if (!state.customTextures) state.customTextures = {}
      for (const t of res.textures) cacheCustomTexture(t, state.customTextures)
      persist()
      world?.setCustomTextures(state.customTextures)
    } else {
      communityOffline = true
    }
  }

  function pickPresetTexture(id) {
    selectedTexture = id
    syncBrush()
    showTextureModal = false
    surfAudio.play('button')
  }

  function pickCrayonTexture(idx) {
    selectedColor = idx
    selectedTexture = ''
    syncBrush()
    showTextureModal = false
    surfAudio.play('button')
  }

  function pickCustomTexture(tex) {
    if (!state.customTextures) state.customTextures = {}
    cacheCustomTexture(tex, state.customTextures)
    persist()
    world?.setCustomTextures(state.customTextures)
    selectedTexture = tex.key
    syncBrush()
    showTextureModal = false
    surfAudio.play('ai')
  }

  async function generateAiTexture() {
    const clean = texPrompt.trim()
    if (!clean || texLoading) return
    texLoading = true
    try {
      const res = await requestAiTexture({ prompt: clean, displayName: state.settings.author })
      if (res.texture) {
        if (!state.customTextures) state.customTextures = {}
        cacheCustomTexture(res.texture, state.customTextures)
        persist()
        world?.setCustomTextures(state.customTextures)
        texPrompt = ''
        if (texModalTab === 'community' && res.source === 'deepseek') loadCommunity()
        pickCustomTexture(res.texture)
        showToast(res.source === 'deepseek' ? '✨ DeepSeek AI crafted your texture!' : '⚡ Smart Builder crafted your texture!')
      }
    } finally {
      texLoading = false
    }
  }

  // ==========================================================================
  // 3-Lane Course Designer
  // ==========================================================================
  function paintCourseCell(segIdx, lane) {
    const segs = courseDraft.segments.map((s, i) => {
      if (i !== segIdx) return s
      const lanes = [...s.lanes]
      lanes[lane] = courseBrush
      return { ...s, lanes }
    })
    courseDraft = { ...courseDraft, segments: segs }
  }

  function cycleSegmentPowerup(segIdx) {
    const order = POWERUP_TYPES.map((p) => p.id)
    const segs = courseDraft.segments.map((s, i) => {
      if (i !== segIdx) return s
      const nextIdx = (order.indexOf(s.powerup) + 1) % order.length
      return { ...s, powerup: order[nextIdx] }
    })
    courseDraft = { ...courseDraft, segments: segs }
    surfAudio.play('button')
  }

  function cyclePowerupLane(segIdx) {
    const segs = courseDraft.segments.map((s, i) =>
      i === segIdx ? { ...s, powerupLane: (s.powerupLane + 1) % 3 } : s
    )
    courseDraft = { ...courseDraft, segments: segs }
  }

  function setCourseLength(delta) {
    const len = courseDraft.segments.length
    if (delta > 0 && len < MAX_COURSE_SEGMENTS) {
      courseDraft = {
        ...courseDraft,
        segments: [...courseDraft.segments, { lanes: ['empty', 'coins', 'empty'], powerup: 'none', powerupLane: 1 }],
      }
    } else if (delta < 0 && len > MIN_COURSE_SEGMENTS) {
      courseDraft = { ...courseDraft, segments: courseDraft.segments.slice(0, -1) }
    }
    surfAudio.play('button')
  }

  function loadCoursePreset(c) {
    courseDraft = normalizeCourse(c)
    setTheme(c.theme)
    state.course = normalizeCourse(courseDraft)
    persist()
    surfAudio.play('place')
    showToast(`Loaded 🛤️ ${c.name}!`)
  }

  function saveCourse() {
    state.course = normalizeCourse({ ...courseDraft, name: courseDraft.name || 'My Course' })
    state.theme = theme
    state.playMode = playMode
    persist()
    surfAudio.play('place')
    showToast(`💾 Saved course (${courseValidation.valid ? 'Fair ✅' : 'Check warnings ⚠️'})!`)
  }

  function playCourse() {
    saveCourse()
    enterPlay(true)
  }

  // ==========================================================================
  // DeepSeek AI Creator + Offline Smart Builder
  // ==========================================================================
  function openAiModal() {
    showAiModal = true
    aiResult = null
    surfAudio.play('button')
  }

  async function runAiBuild() {
    const clean = aiPrompt.trim()
    if (!clean || aiLoading) {
      if (!clean) showToast('Describe what you want to build — or tap a quick idea!')
      return
    }
    aiLoading = true
    aiResult = null
    try {
      const res = await requestAiSurf({
        prompt: clean,
        kind: aiKind,
        theme: aiTheme,
        displayName: state.settings.author,
      })
      if (res.ok && res.available && res.pack) {
        aiResult = { ...res.pack, kind: res.kind, theme: res.theme, name: res.name, source: 'deepseek' }
        aiBadge = '✨ DeepSeek AI'
      } else {
        aiResult = generateLocalSurf(clean, aiKind, aiTheme, state.settings.author)
        aiBadge = '⚡ Smart Offline Builder'
      }
      surfAudio.play('ai')
    } finally {
      aiLoading = false
    }
  }

  function applyAiResult() {
    if (!aiResult) return
    const pack = aiResult
    if (pack.customTextures) {
      if (!state.customTextures) state.customTextures = {}
      for (const [k, v] of Object.entries(pack.customTextures)) cacheCustomTexture({ key: k, ...v }, state.customTextures)
    }
    const applyAll = pack.kind === 'pack'
    if ((applyAll || pack.kind === 'runner') && pack.runner && pack.runner.length > 0) {
      state.activeRunner = { id: `ai-runner-${Date.now().toString(36)}`, name: pack.runnerName || pack.name, blocks: pack.runner }
    }
    if ((applyAll || pack.kind === 'board') && pack.board && pack.board.length > 0) {
      state.activeBoard = { id: `ai-board-${Date.now().toString(36)}`, name: pack.boardName || pack.name, blocks: pack.board }
    }
    if ((applyAll || pack.kind === 'train') && pack.train) {
      trainCfg = normalizeTrainConfig(pack.train)
      state.trainConfig = { ...trainCfg }
    }
    if ((applyAll || pack.kind === 'course') && pack.course) {
      courseDraft = normalizeCourse(pack.course)
      state.course = normalizeCourse(courseDraft)
    }
    if (pack.theme) theme = pack.theme
    state.stats.packsCreated += 1
    persist()
    showAiModal = false
    applyVisualConfig()

    if (pack.kind === 'course' && pack.course) {
      enterCourseDesigner()
    } else if (pack.kind === 'board') {
      enterStudio('board')
    } else if (pack.kind === 'train') {
      enterStudio('train')
    } else {
      enterStudio('runner')
    }
    showToast(`${aiBadge}: "${pack.name}" loaded!`, 3000)
  }

  // ==========================================================================
  // World Drawer, Saved Packs, Online World & EDITSURF1 Share Codes
  // ==========================================================================
  function openWorldDrawer(tab = 'featured') {
    showWorldDrawer = true
    drawerTab = tab
    surfAudio.play('button')
    if (tab === 'online') loadOnlineFeed()
  }

  async function loadOnlineFeed() {
    onlineLoading = true
    onlineOffline = false
    const res = await fetchSurfWorldFeed({
      sort: feedSort,
      theme: feedTheme,
      limit: 24,
      offset: 0,
      displayName: state.settings.author,
    })
    onlineLoading = false
    if (res.ok) onlineItems = res.items
    else onlineOffline = true
  }

  function currentPackPayload() {
    return {
      kind: 'pack',
      name: `${state.activeRunner.name || 'My Runner'} Pack`,
      theme,
      author: state.settings.author || 'Surfer',
      runnerName: state.activeRunner.name || 'My Runner',
      boardName: state.activeBoard.name || 'My Board',
      runner: state.activeRunner.blocks,
      board: state.activeBoard.blocks,
      train: trainCfg,
      course: normalizeCourse(courseDraft),
      customTextures: state.customTextures,
    }
  }

  function saveCurrentPack() {
    const pack = currentPackPayload()
    const entry = {
      id: `pack-${Date.now().toString(36)}`,
      name: pack.name,
      kind: 'pack',
      theme,
      author: pack.author,
      runner: pack.runner.map((b) => ({ ...b })),
      board: pack.board.map((b) => ({ ...b })),
      train: { ...trainCfg },
      course: normalizeCourse(courseDraft),
      createdAt: Date.now(),
    }
    state.savedPacks = [entry, ...state.savedPacks.filter((p) => p.name !== entry.name)].slice(0, 32)
    state.stats.packsCreated += 1
    persist()
    surfAudio.play('place')
    showToast(`💾 Saved "${entry.name}" to My Packs!`)
  }

  function loadPack(p) {
    if (!p) return
    if (p.runner?.length) state.activeRunner = { id: String(p.id), name: p.runnerName || p.name, blocks: p.runner.map((b) => ({ ...b })) }
    if (p.board?.length) state.activeBoard = { id: String(p.id), name: p.boardName || p.name, blocks: p.board.map((b) => ({ ...b })) }
    if (p.train) trainCfg = normalizeTrainConfig(p.train)
    if (p.course) courseDraft = normalizeCourse(p.course)
    if (p.theme) theme = p.theme
    state.theme = theme
    state.trainConfig = { ...trainCfg }
    state.course = normalizeCourse(courseDraft)
    if (p.customTextures) {
      if (!state.customTextures) state.customTextures = {}
      for (const [k, v] of Object.entries(p.customTextures)) cacheCustomTexture({ key: k, ...v }, state.customTextures)
    }
    persist()
    showWorldDrawer = false
    enterStudio(p.kind === 'board' ? 'board' : p.kind === 'course' ? 'runner' : 'runner')
    if (p.kind === 'course') enterCourseDesigner()
    showToast(`Loaded "${p.name}"!`)
  }

  function deleteSavedPack(id) {
    state.savedPacks = state.savedPacks.filter((p) => p.id !== id)
    persist()
    surfAudio.play('break')
  }

  async function publishCurrentPack() {
    if (publishBusy) return
    publishBusy = true
    saveCurrentPack()
    const pack = currentPackPayload()
    const res = await publishSurfPack({
      name: pack.name,
      authorName: state.settings.author,
      theme,
      kind: 'pack',
      pack,
    })
    publishBusy = false
    if (res.ok) {
      showToast('🌍 Published to EditSurf Online World!')
      if (drawerTab === 'online') loadOnlineFeed()
    } else {
      showToast('Saved locally! (Online World is offline right now)')
    }
  }

  async function toggleLikeOnline(item) {
    const was = item.likedByMe
    item.likedByMe = !was
    item.likes = Math.max(0, (item.likes || 0) + (was ? -1 : 1))
    onlineItems = onlineItems
    surfAudio.play('button')
    if (was) await unlikeSurfItem(item.onlineId, state.settings.author)
    else await likeSurfItem(item.onlineId, state.settings.author)
  }

  async function deleteOnlineItem(item) {
    const res = await deleteSurfItem(item.onlineId, state.settings.author)
    if (res.ok) {
      onlineItems = onlineItems.filter((x) => x.onlineId !== item.onlineId)
      showToast('Deleted from Online World')
    } else {
      showToast(res.error || 'Could not delete online item')
    }
  }

  async function copyShareCode() {
    const code = encodeSurfShareCode(currentPackPayload(), state.customTextures)
    try {
      await navigator.clipboard?.writeText(code)
      showToast('📋 Copied EDITSURF1 share code!')
    } catch {
      showToast('Share code ready — long-press to copy!')
    }
    shareInput = code
    surfAudio.play('button')
  }

  function importShareCode() {
    const target = {}
    const res = decodeSurfShareCode(shareInput, target)
    if (!res.ok) {
      showToast(res.error || 'Invalid EDITSURF1 code')
      return
    }
    if (!state.customTextures) state.customTextures = {}
    for (const [k, v] of Object.entries(res.customTextures || target)) {
      cacheCustomTexture({ key: k, ...v }, state.customTextures)
    }
    shareInput = ''
    loadPack({ ...res.pack, id: `import-${Date.now().toString(36)}`, customTextures: target })
    showToast('📥 Imported EDITSURF1 pack!')
  }

  // ==========================================================================
  // Lifecycle
  // ==========================================================================
  onMount(async () => {
    await tick()
    if (canvasEl) {
      const { EditSurfWorld3D } = await import('./editsurf/world3d.js')
      if (!canvasEl) return
      world = new EditSurfWorld3D(canvasEl, {
        onFrame: handleFrame,
        onSwipe: (dir) => {
          if (dir === 'left') doLeft()
          else if (dir === 'right') doRight()
          else if (dir === 'up') doJump()
          else if (dir === 'down') doRoll()
        },
        onPlaceBlock: handlePlaceBlock,
        onRemoveBlock: handleRemoveBlock,
      })
      applyVisualConfig()
      startRun()
      if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
        showMobileControls = true
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.__editsurf = {
      get world() { return world },
      get sim() { return sim },
      get track() { return track },
      get mode() { return appMode },
    }
    setTimeout(() => (showHint = false), 6500)
  })

  onDestroy(() => {
    window.removeEventListener('keydown', onKeyDown)
    if (toastTimer) clearTimeout(toastTimer)
    if (hornTimer) clearTimeout(hornTimer)
    surfAudio.stopMusic()
    world?.dispose()
    world = null
  })
</script>

<section class="surf-shell" class:standalone aria-label="EditSurf 3D">
  <header class="top-bar">
    <div class="brand-chip" aria-label="EditSurf 3D">
      <span class="brand-emoji">🛹</span>
      <span class="brand-name">EditSurf <strong>3D</strong></span>
    </div>

    <nav class="mode-nav" aria-label="EditSurf modes">
      <button class="nav-btn" class:active={appMode === 'play'} data-action="tab-play" on:click={() => enterPlay(true)}>
        ▶ Play
      </button>
      <button class="nav-btn" class:active={appMode === 'studio'} data-action="tab-studio" on:click={() => enterStudio('runner')}>
        🧱 Studio
      </button>
      <button class="nav-btn" class:active={appMode === 'course'} data-action="tab-course" on:click={enterCourseDesigner}>
        🛤️ Course
      </button>
      <button class="nav-btn ai-nav" data-action="open-ai" on:click={openAiModal}>
        ✨ AI
      </button>
      <button class="nav-btn world-nav" data-action="open-world" on:click={() => openWorldDrawer('featured')}>
        🌍 World
      </button>
    </nav>

    <div class="top-right">
      <div class="theme-pills" role="group" aria-label="World theme">
        {#each THEME_LIST as t}
          <button
            class="theme-pill"
            class:active={theme === t.id}
            title={t.name}
            aria-label={t.name}
            data-theme={t.id}
            on:click={() => setTheme(t.id)}
          >
            <span>{t.emoji}</span><span class="theme-label">{t.name.split(' ')[0]}</span>
          </button>
        {/each}
      </div>
      <span class="star-pill" title="Star Bank">⭐ {$starBank.balance}</span>
      <button class="icon-btn" data-action="toggle-sound" on:click={toggleSound} aria-label="Toggle Sound" title="Sound">
        {state.settings.sound ? '🔊' : '🔇'}
      </button>
      <button class="icon-btn" data-action="toggle-music" on:click={toggleMusic} aria-label="Toggle Music" title="Music">
        {state.settings.music ? '🎵' : '🚫🎵'}
      </button>
      {#if onToggleFullscreen}
        <button
          type="button"
          class="nav-btn fs-nav-btn"
          class:active={isFullscreen}
          data-action="toggle-fullscreen"
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen'}
          on:click={(e) => {
            e.currentTarget?.blur?.()
            onToggleFullscreen()
          }}
        >
          <span class="fs-btn-ico" aria-hidden="true">
            {#if isFullscreen}
              <svg viewBox="0 0 20 20" fill="none"><path d="M7 3v4H3M13 3v4h4M7 17v-4H3M13 17v-4h4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            {:else}
              <svg viewBox="0 0 20 20" fill="none"><path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            {/if}
          </span>
          <span class="fs-btn-label">{isFullscreen ? 'Exit' : 'Full'}</span>
        </button>
      {/if}
    </div>
  </header>

  <div class="stage-wrap" class:course-layout={appMode === 'course'}>
    <canvas bind:this={canvasEl} class="surf-canvas" aria-label="EditSurf 3D WebGL canvas"></canvas>

    <!-- ==================== PLAY MODE HUD ==================== -->
    {#if appMode === 'play'}
      <div class="hud-top-left">
        <div class="stat-card">
          <div class="stat-row main-score">
            <span class="stat-label">SCORE</span>
            <span class="stat-val">{hud.score.toLocaleString()}</span>
            {#if hud.multiplier > 1}<span class="mult-badge">2×</span>{/if}
          </div>
          <div class="stat-sub">
            <span>🏃 {hud.distance}m</span>
            <span class="coin-stat">🪙 {hud.coins}</span>
          </div>
        </div>

        {#if hud.jetpack > 0 || hud.magnet > 0 || hud.sneakers > 0 || hud.multiplierTimer > 0 || hud.boardTimer > 0}
          <div class="powerup-bars">
            {#if hud.jetpack > 0}
              <div class="pu-bar jetpack"><span>🚀 Jetpack</span><i style="width:{(hud.jetpack / 7.5) * 100}%"></i></div>
            {/if}
            {#if hud.magnet > 0}
              <div class="pu-bar magnet"><span>🧲 Magnet</span><i style="width:{(hud.magnet / 9) * 100}%"></i></div>
            {/if}
            {#if hud.sneakers > 0}
              <div class="pu-bar sneakers"><span>👟 Sneakers</span><i style="width:{(hud.sneakers / 9) * 100}%"></i></div>
            {/if}
            {#if hud.multiplierTimer > 0}
              <div class="pu-bar mult"><span>✖️ 2× Score</span><i style="width:{(hud.multiplierTimer / 12) * 100}%"></i></div>
            {/if}
            {#if hud.boardTimer > 0}
              <div class="pu-bar board"><span>🛹 Shield</span><i style="width:{(hud.boardTimer / 12) * 100}%"></i></div>
            {/if}
          </div>
        {/if}
      </div>

      <div class="hud-top-right">
        <button class="board-stock-btn" class:ready={hud.boards > 0 && !hud.boardActive} data-action="hud-board" on:click={doBoard} title="Activate Hoverboard (E / Shift)">
          🛹 <strong>×{hud.boards}</strong>
          <span class="key-hint">{hud.boardActive ? 'ACTIVE' : 'E'}</span>
        </button>
        <button class="pause-btn" data-action="pause" on:click={togglePause} aria-label="Pause game">⏸️</button>
      </div>

      {#if hud.chaserClose > 0.4 && !runSummary}
        <div class="chaser-alert" role="alert">🦉 Owl Inspector is right behind you! Don't stumble again!</div>
      {/if}
      {#if hornWarning && !runSummary}
        <div class="horn-alert" role="alert">🚄 HONK! Oncoming train ahead — switch lanes!</div>
      {/if}

      {#if showHint && !runSummary && !paused}
        <div class="play-hint-pill">
          ← → Switch Lane · ↑ / Space Jump · ↓ Roll · E Hoverboard · Swipe on mobile!
        </div>
      {/if}

      <button
        class="mobile-toggle"
        class:active={showMobileControls}
        on:click={() => (showMobileControls = !showMobileControls)}
        aria-label="Toggle touch controls"
      >
        🎮
      </button>

      {#if showMobileControls && !runSummary && !paused}
        <div class="touch-controls" aria-label="Touch controls">
          <button class="tc-btn" data-action="ctrl-left" aria-label="Move left" on:click={doLeft}>←</button>
          <div class="tc-mid">
            <button class="tc-btn jump" data-action="ctrl-jump" aria-label="Jump" on:click={doJump}>↑</button>
            <button class="tc-btn roll" data-action="ctrl-roll" aria-label="Roll" on:click={doRoll}>↓</button>
          </div>
          <button class="tc-btn" data-action="ctrl-right" aria-label="Move right" on:click={doRight}>→</button>
          <button class="tc-btn board" data-action="ctrl-board" aria-label="Hoverboard" on:click={doBoard}>🛹</button>
        </div>
      {/if}

      {#if paused && !runSummary}
        <div class="overlay-dim">
          <div class="modal-card pause-card">
            <h2>⏸️ Paused</h2>
            <p>Take a breather, surfer!</p>
            <div class="modal-actions col">
              <button class="cta-btn primary" data-action="resume" on:click={togglePause}>▶ Resume Run</button>
              <button class="cta-btn secondary" on:click={() => startRun()}>↺ Restart</button>
              <button class="cta-btn studio" on:click={() => enterStudio('runner')}>🧱 Edit in Studio</button>
            </div>
          </div>
        </div>
      {/if}

      {#if runSummary}
        <div class="overlay-dim">
          <div class="modal-card summary-card" class:finished={runSummary.finished}>
            <div class="summary-emoji">{runSummary.finished ? '🏁🎉' : runSummary.reason === 'caught' ? '🦉💨' : '💥🚆'}</div>
            <h2>
              {#if runSummary.finished}
                Course Complete!
              {:else if runSummary.reason === 'caught'}
                Caught by the Owl Inspector!
              {:else}
                Train Crash!
              {/if}
            </h2>
            {#if runSummary.isBest && runSummary.distance > 0}
              <span class="best-badge">🏆 New Best Distance!</span>
            {/if}
            <div class="summary-grid">
              <div class="sum-stat"><span>Distance</span><strong>{runSummary.distance}m</strong></div>
              <div class="sum-stat"><span>Coins</span><strong>🪙 {runSummary.coins}</strong></div>
              <div class="sum-stat"><span>Score</span><strong>{runSummary.score.toLocaleString()}</strong></div>
              <div class="sum-stat stars"><span>Stars Earned</span><strong>+{runSummary.stars} ⭐</strong></div>
            </div>
            <div class="modal-actions">
              <button class="cta-btn primary" data-action="play-again" on:click={() => startRun()}>▶ Play Again</button>
              <button class="cta-btn studio" data-action="summary-studio" on:click={() => enterStudio('runner')}>🧱 Edit in Studio</button>
              <button class="cta-btn secondary" on:click={enterCourseDesigner}>🛤️ Edit Course</button>
            </div>
          </div>
        </div>
      {/if}
    {/if}

    <!-- ==================== 3D STUDIO DOCK ==================== -->
    {#if appMode === 'studio'}
      <div class="studio-top-strip">
        <div class="studio-tabs" role="tablist" aria-label="Studio tabs">
          <button class="stab" class:active={studioTab === 'runner'} data-action="studio-tab-runner" on:click={() => enterStudio('runner')}>🏃 Runner</button>
          <button class="stab" class:active={studioTab === 'board'} data-action="studio-tab-board" on:click={() => enterStudio('board')}>🛹 Hoverboard</button>
          <button class="stab" class:active={studioTab === 'train'} data-action="studio-tab-train" on:click={() => enterStudio('train')}>🚆 Train Style</button>
        </div>
        <div class="studio-quick">
          <span class="block-count">{studioTab === 'train' ? trainCfg.name : `${studioBlocks.length} blocks`}</span>
          <button class="cta-btn small primary" data-action="studio-play" on:click={() => enterPlay(true)}>▶ Play</button>
        </div>
      </div>

      <div class="studio-hint">Drag to orbit · Scroll/Pinch to zoom · Click to place · Right-click / Break to remove</div>

      <div class="studio-dock">
        {#if studioTab === 'runner' || studioTab === 'board'}
          <div class="preset-row">
            <span class="row-label">{studioTab === 'runner' ? 'Runners' : 'Boards'}</span>
            <div class="chip-scroll">
              {#each studioTab === 'runner' ? PRESET_RUNNERS : PRESET_BOARDS as p}
                <button
                  class="preset-chip"
                  class:active={(studioTab === 'runner' ? state.activeRunner.id : state.activeBoard.id) === p.id}
                  data-preset-id={p.id}
                  on:click={() => (studioTab === 'runner' ? loadRunnerPreset(p) : loadBoardPreset(p))}
                >
                  <span class="pc-emoji">{p.emoji}</span>{p.name}
                </button>
              {/each}
            </div>
          </div>

          <div class="tool-row">
            <div class="shape-strip">
              {#each STUDIO_SHAPES as s}
                <button
                  class="shape-btn"
                  class:active={selectedShape === s && studioTool === 'place'}
                  title={s.label}
                  aria-label={s.label}
                  data-shape={s.id}
                  on:click={() => { selectedShape = s; studioTool = 'place'; world?.setStudioTool('place'); syncBrush() }}
                >
                  <span class="shape-svg">{@html buildShapeIconSvg(s.id, selectedColor)}</span>
                  <span class="shape-lbl">{s.label}</span>
                </button>
              {/each}
              <button
                class="shape-btn erase"
                class:active={studioTool === 'erase'}
                title="Break (X)"
                aria-label="Break"
                data-action="studio-erase"
                on:click={() => { studioTool = 'erase'; world?.setStudioTool('erase') }}
              >
                <span class="shape-svg">⛏️</span><span class="shape-lbl">Break</span>
              </button>
            </div>
            <div class="edit-actions">
              <button class="icon-btn" on:click={undoStudio} disabled={undoStack.length === 0} aria-label="Undo">↩️</button>
              <button class="icon-btn" on:click={redoStudio} disabled={redoStack.length === 0} aria-label="Redo">↪️</button>
              <button class="icon-btn" on:click={() => { selectedRot = (selectedRot + 1) % 4; syncBrush(); surfAudio.play('button') }} aria-label="Rotate block">🔄</button>
              <button class="icon-btn danger" on:click={clearStudio} aria-label="Clear pad">🗑️</button>
            </div>
          </div>

          {#if studioTab === 'runner'}
            <div class="part-row">
              <span class="row-label">Rig Part</span>
              <div class="chip-scroll">
                {#each RIG_PARTS as part}
                  <button class="mini-chip" class:active={selectedPart === part.id} data-part={part.id} on:click={() => { selectedPart = part.id; syncBrush() }}>
                    {part.emoji} {part.label}
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          <div class="color-row">
            <div class="crayon-strip">
              {#each PALETTE_SWATCHES as idx}
                <button
                  class="crayon"
                  class:active={selectedColor === idx && isSolidBrush}
                  style="background:{COLORS[idx]}"
                  title="{COLOR_NAMES[idx]} · Solid"
                  aria-label="Solid {COLOR_NAMES[idx]}"
                  data-color={idx}
                  on:click={() => { selectedColor = idx; selectedTexture = ''; syncBrush() }}
                ></button>
              {/each}
            </div>
            <button class="tex-btn" data-action="open-textures" data-texture-mode={isSolidBrush ? 'solid' : 'textured'} title="Tap to mix in a pixel texture accent" on:click={openTextureModal}>
              <img src={activeTexThumb} alt="" /> <span>{activeTexLabel}</span> ▾
            </button>
          </div>
        {:else}
          <!-- Train Style Editor -->
          <div class="preset-row">
            <span class="row-label">Train Styles</span>
            <div class="chip-scroll">
              {#each TRAIN_STYLES as ts}
                <button class="preset-chip" class:active={trainCfg.styleId === ts.id} data-train-style={ts.id} on:click={() => selectTrainStyle(ts)}>
                  <span class="pc-emoji">{ts.emoji}</span>{ts.name}
                </button>
              {/each}
            </div>
          </div>
          <div class="train-pickers">
            <div class="tp-group">
              <span class="row-label">Primary Color</span>
              <div class="crayon-strip">
                {#each PALETTE_SWATCHES as idx}
                  <button class="crayon sm" class:active={trainCfg.primary === idx} style="background:{COLORS[idx]}" aria-label="Primary {COLOR_NAMES[idx]}" on:click={() => updateTrainPart({ primary: idx })}></button>
                {/each}
              </div>
            </div>
            <div class="tp-group">
              <span class="row-label">Accent Color</span>
              <div class="crayon-strip">
                {#each PALETTE_SWATCHES as idx}
                  <button class="crayon sm" class:active={trainCfg.accent === idx} style="background:{COLORS[idx]}" aria-label="Accent {COLOR_NAMES[idx]}" on:click={() => updateTrainPart({ accent: idx })}></button>
                {/each}
              </div>
            </div>
            <div class="tp-group">
              <span class="row-label">Body Texture</span>
              <div class="chip-scroll">
                <button class="tex-mini" class:active={!trainCfg.texture || trainCfg.texture === 'solid'} on:click={() => updateTrainPart({ texture: '' })}>
                  <img src={makeSolidSwatchDataUrl(trainCfg.primary)} alt="" />Solid
                </button>
                {#each QUICK_PRESET_IDS as tid}
                  <button class="tex-mini" class:active={trainCfg.texture === tid} on:click={() => updateTrainPart({ texture: tid })}>
                    <img src={makeTexturePreviewDataUrl(TEXTURE_PRESET_BY_ID[tid])} alt="" />{TEXTURE_PRESET_BY_ID[tid].name}
                  </button>
                {/each}
              </div>
            </div>
            <div class="tp-group">
              <span class="row-label">Roof Texture</span>
              <div class="chip-scroll">
                <button class="tex-mini" class:active={!trainCfg.roofTexture || trainCfg.roofTexture === 'solid'} on:click={() => updateTrainPart({ roofTexture: '' })}>
                  <img src={makeSolidSwatchDataUrl(trainCfg.accent)} alt="" />Solid
                </button>
                {#each ['carbon', 'metal_plate', 'snow', 'leaves', 'roof_tile', 'gold_block', 'circuit'] as tid}
                  <button class="tex-mini" class:active={trainCfg.roofTexture === tid} on:click={() => updateTrainPart({ roofTexture: tid })}>
                    <img src={makeTexturePreviewDataUrl(TEXTURE_PRESET_BY_ID[tid])} alt="" />{TEXTURE_PRESET_BY_ID[tid].name}
                  </button>
                {/each}
              </div>
            </div>
          </div>
        {/if}
      </div>
    {/if}

    <!-- ==================== 3-LANE COURSE DESIGNER ==================== -->
    {#if appMode === 'course'}
      <aside class="course-panel" aria-label="3-Lane Course Designer">
        <div class="course-head">
          <div>
            <h2>🛤️ Course Designer</h2>
            <input class="course-name-input" bind:value={courseDraft.name} maxlength="26" aria-label="Course name" />
          </div>
          <div class="seg-count-ctrl">
            <button on:click={() => setCourseLength(-1)} disabled={courseDraft.segments.length <= MIN_COURSE_SEGMENTS} aria-label="Remove segment">−</button>
            <span>{courseDraft.segments.length} segs</span>
            <button on:click={() => setCourseLength(1)} disabled={courseDraft.segments.length >= MAX_COURSE_SEGMENTS} aria-label="Add segment">+</button>
          </div>
        </div>

        <div class="fairness-banner" class:ok={courseValidation.valid} class:bad={!courseValidation.valid} data-action="fairness-status">
          {#if courseValidation.valid}
            ✅ Fair course! Every segment has a reachable path.
          {:else}
            ⚠️ {courseValidation.errors[0]?.message}
            {#if courseValidation.errors.length > 1}(+{courseValidation.errors.length - 1} more){/if}
          {/if}
        </div>

        <div class="course-presets">
          {#each PRESET_COURSES as pc}
            <button class="mini-chip" class:active={courseDraft.name === pc.name} data-course-preset={pc.id} on:click={() => loadCoursePreset(pc)}>
              {THEME_LIST.find((t) => t.id === pc.theme)?.emoji} {pc.name}
            </button>
          {/each}
        </div>

        <div class="brush-palette" role="group" aria-label="Tile brush">
          {#each SEGMENT_TYPES as st}
            <button
              class="brush-btn"
              class:active={courseBrush === st.id}
              style="--bc:{st.color}"
              data-brush={st.id}
              on:click={() => (courseBrush = st.id)}
            >
              <span>{st.emoji}</span><span>{st.short}</span>
            </button>
          {/each}
        </div>

        <div class="course-grid-wrap">
          <div class="course-grid-head">
            <span>#</span><span>← Left</span><span>Center</span><span>Right →</span><span>Power-up</span>
          </div>
          <div class="course-grid">
            {#each courseDraft.segments as seg, i}
              {@const segErr = courseValidation.errors.some((e) => e.segmentIndex === i)}
              <div class="course-row" class:row-err={segErr} data-segment={i}>
                <span class="seg-num">{i + 1}</span>
                {#each [0, 1, 2] as lane}
                  {@const tile = SEGMENT_BY_ID[seg.lanes[lane]]}
                  <button
                    class="lane-cell"
                    style="--tc:{tile.color}"
                    data-cell="{i}-{lane}"
                    title="Segment {i + 1} {tile.label}"
                    on:click={() => paintCourseCell(i, lane)}
                  >
                    <span>{tile.emoji}</span>
                  </button>
                {/each}
                <div class="pu-cell">
                  <button class="pu-cycle" data-pu="{i}" title="Tap to change power-up" on:click={() => cycleSegmentPowerup(i)}>
                    {POWERUP_BY_ID[seg.powerup]?.emoji || '—'}
                  </button>
                  {#if seg.powerup !== 'none'}
                    <button class="pu-lane" data-pu-lane="{i}" title="Power-up lane" on:click={() => cyclePowerupLane(i)}>
                      {['L', 'C', 'R'][seg.powerupLane]}
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        </div>

        <div class="mode-toggle-row">
          <button class="mode-opt" class:active={playMode === 'endless'} data-action="mode-endless" on:click={() => { playMode = 'endless'; saveCourse() }}>
            ♾️ Endless Mix
          </button>
          <button class="mode-opt" class:active={playMode === 'course'} data-action="mode-course" on:click={() => { playMode = 'course'; saveCourse() }}>
            🏁 My Course
          </button>
        </div>

        <div class="course-actions">
          <button class="cta-btn primary" data-action="play-course" on:click={playCourse}>
            ▶ {playMode === 'course' ? 'Run My Course' : 'Run Endless Mix'}
          </button>
          <button class="cta-btn secondary" on:click={saveCourse}>💾 Save</button>
          <button class="cta-btn studio" on:click={() => enterStudio('runner')}>🧱 Blocks</button>
        </div>
      </aside>
      <div class="course-preview-hint"><span>🎥 Live 3D Runner Preview · Switch to 🧱 Studio to customize!</span></div>
    {/if}

    {#if toastMsg}
      <div class="surf-toast" class:play-toast={appMode === 'play'} role="status">{toastMsg}</div>
    {/if}
  </div>

  <!-- ==================== AI CREATOR MODAL ==================== -->
  {#if showAiModal}
    <div class="modal-overlay">
      <button class="modal-backdrop" aria-label="Close AI modal" on:click={() => (showAiModal = false)}></button>
      <div class="modal-card wide" role="dialog" aria-modal="true" aria-labelledby="ai-title">
        <button class="close-x" on:click={() => (showAiModal = false)} aria-label="Close">✕</button>
        <h2 id="ai-title">✨ DeepSeek AI Surf Creator</h2>
        <p class="modal-sub">Describe a runner, hoverboard, train, course, or a whole pack — works offline too!</p>

        <form class="ai-form" on:submit|preventDefault={runAiBuild}>
          <input
            class="ai-input"
            data-action="ai-prompt"
            bind:value={aiPrompt}
            maxlength="160"
            placeholder="e.g. a pink candy ninja cat with a rocket hoverboard and a rooftop course…"
          />
          <div class="ai-opts">
            <label>
              Build
              <select bind:value={aiKind} data-action="ai-kind">
                <option value="pack">🎁 Full Pack</option>
                <option value="runner">🏃 Runner</option>
                <option value="board">🛹 Hoverboard</option>
                <option value="train">🚆 Train Style</option>
                <option value="course">🛤️ Course</option>
              </select>
            </label>
            <label>
              Theme
              <select bind:value={aiTheme} data-action="ai-theme">
                <option value="auto">🎲 Auto</option>
                {#each THEME_LIST as t}
                  <option value={t.id}>{t.emoji} {t.name}</option>
                {/each}
              </select>
            </label>
            <button class="cta-btn primary" type="submit" data-action="ai-build" disabled={aiLoading}>
              {aiLoading ? '⏳ Building…' : '✨ Build with AI'}
            </button>
          </div>
        </form>

        <div class="quick-chips">
          {#each QUICK_SURF_PROMPTS as qp}
            <button class="mini-chip" on:click={() => { aiPrompt = qp.prompt; aiKind = qp.kind; aiTheme = qp.theme }}>
              {qp.label}
            </button>
          {/each}
        </div>

        {#if aiLoading}
          <div class="ai-status">🧠 Asking AI Creator to design 3D blocks & fair tracks…</div>
        {:else if aiResult}
          <div class="ai-preview">
            <div class="ai-preview-head">
              <strong>{aiBadge}: {aiResult.name}</strong>
              <span>{THEME_LIST.find((t) => t.id === aiResult.theme)?.emoji} {THEME_LIST.find((t) => t.id === aiResult.theme)?.name}</span>
            </div>
            <p>{aiResult.summary}</p>
            <button class="cta-btn primary" data-action="ai-apply" on:click={applyAiResult}>✅ Use This Creation</button>
          </div>
        {/if}
      </div>
    </div>
  {/if}

  <!-- ==================== WORLD & PRESETS DRAWER ==================== -->
  {#if showWorldDrawer}
    <div class="modal-overlay">
      <button class="modal-backdrop" aria-label="Close World drawer" on:click={() => (showWorldDrawer = false)}></button>
      <div class="modal-card wide world-card" role="dialog" aria-modal="true" aria-labelledby="world-title">
        <button class="close-x" on:click={() => (showWorldDrawer = false)} aria-label="Close">✕</button>
        <h2 id="world-title">🌍 EditSurf World & Packs</h2>

        <div class="drawer-tabs">
          <button class="dtab" class:active={drawerTab === 'featured'} data-action="drawer-featured" on:click={() => (drawerTab = 'featured')}>⭐ Featured</button>
          <button class="dtab" class:active={drawerTab === 'mine'} data-action="drawer-mine" on:click={() => (drawerTab = 'mine')}>💾 My Packs ({state.savedPacks.length})</button>
          <button class="dtab" class:active={drawerTab === 'online'} data-action="drawer-online" on:click={() => { drawerTab = 'online'; loadOnlineFeed() }}>🌐 Online World</button>
        </div>

        <div class="drawer-toolbar">
          <input class="author-input" bind:value={state.settings.author} maxlength="18" placeholder="Your name" aria-label="Author name" on:change={persist} />
          <button class="cta-btn small secondary" on:click={saveCurrentPack}>💾 Save Pack</button>
          <button class="cta-btn small studio" on:click={publishCurrentPack} disabled={publishBusy}>
            {publishBusy ? '⏳ Publishing…' : '🌍 Publish'}
          </button>
          <button class="cta-btn small primary" data-action="copy-share" on:click={copyShareCode}>📋 Copy EDITSURF1 Code</button>
        </div>

        <div class="share-import-row">
          <input bind:value={shareInput} placeholder="Paste EDITSURF1:… share code" aria-label="Share code" data-action="share-input" />
          <button class="cta-btn small primary" data-action="import-share" on:click={importShareCode}>📥 Import</button>
        </div>

        <div class="drawer-body">
          {#if drawerTab === 'featured'}
            <h3>🏃 Premade Runners</h3>
            <div class="pack-grid">
              {#each PRESET_RUNNERS as p}
                <div class="pack-card">
                  <span class="pack-emoji">{p.emoji}</span>
                  <strong>{p.name}</strong>
                  <span>{p.blocks.length} blocks</span>
                  <button class="cta-btn tiny primary" on:click={() => { loadRunnerPreset(p); enterStudio('runner'); showWorldDrawer = false }}>✏️ Edit</button>
                </div>
              {/each}
            </div>
            <h3>🛹 Premade Hoverboards</h3>
            <div class="pack-grid">
              {#each PRESET_BOARDS as p}
                <div class="pack-card">
                  <span class="pack-emoji">{p.emoji}</span>
                  <strong>{p.name}</strong>
                  <span>{p.blocks.length} blocks</span>
                  <button class="cta-btn tiny primary" on:click={() => { loadBoardPreset(p); enterStudio('board'); showWorldDrawer = false }}>✏️ Edit</button>
                </div>
              {/each}
            </div>
            <h3>🛤️ Premade Courses</h3>
            <div class="pack-grid">
              {#each PRESET_COURSES as c}
                <div class="pack-card">
                  <span class="pack-emoji">{THEME_LIST.find((t) => t.id === c.theme)?.emoji}</span>
                  <strong>{c.name}</strong>
                  <span>{c.segments.length} segments</span>
                  <button class="cta-btn tiny primary" on:click={() => { loadCoursePreset(c); playMode = 'course'; enterPlay(true); showWorldDrawer = false }}>▶ Run</button>
                </div>
              {/each}
            </div>
          {:else if drawerTab === 'mine'}
            {#if state.savedPacks.length === 0}
              <p class="empty-note">No saved packs yet — customize a runner, board & course, then tap 💾 Save Pack!</p>
            {:else}
              <div class="pack-grid">
                {#each state.savedPacks as p}
                  <div class="pack-card">
                    <span class="pack-emoji">🎁</span>
                    <strong>{p.name}</strong>
                    <span>{THEME_LIST.find((t) => t.id === p.theme)?.name}</span>
                    <div class="pack-btns">
                      <button class="cta-btn tiny primary" on:click={() => loadPack(p)}>📂 Load</button>
                      <button class="cta-btn tiny danger" on:click={() => deleteSavedPack(p.id)}>🗑️</button>
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          {:else}
            <div class="feed-filters">
              <select bind:value={feedSort} on:change={loadOnlineFeed} aria-label="Sort feed">
                <option value="newest">🆕 Newest</option>
                <option value="likes">❤️ Most Liked</option>
              </select>
              <select bind:value={feedTheme} on:change={loadOnlineFeed} aria-label="Filter theme">
                <option value="all">All Themes</option>
                {#each THEME_LIST as t}<option value={t.id}>{t.emoji} {t.name}</option>{/each}
              </select>
              <button class="cta-btn tiny secondary" on:click={loadOnlineFeed}>🔄 Refresh</button>
            </div>
            {#if onlineLoading}
              <p class="empty-note">Loading Online World…</p>
            {:else if onlineOffline}
              <p class="empty-note">🌐 Online World is offline right now. Your local packs & EDITSURF1 share codes work anywhere!</p>
            {:else if onlineItems.length === 0}
              <p class="empty-note">No packs published yet — be the first to publish!</p>
            {:else}
              <div class="pack-grid">
                {#each onlineItems as item}
                  <div class="pack-card">
                    <span class="pack-emoji">{THEME_LIST.find((t) => t.id === item.theme)?.emoji || '🌍'}</span>
                    <strong>{item.name}</strong>
                    <span>by {item.authorName}</span>
                    <div class="pack-btns">
                      <button class="cta-btn tiny primary" on:click={() => loadPack({ ...item.pack, id: item.onlineId })}>📂 Load</button>
                      <button class="cta-btn tiny like" class:liked={item.likedByMe} on:click={() => toggleLikeOnline(item)}>
                        {item.likedByMe ? '❤️' : '🤍'} {item.likes}
                      </button>
                      {#if item.isMine}
                        <button class="cta-btn tiny danger" on:click={() => deleteOnlineItem(item)}>🗑️</button>
                      {/if}
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          {/if}
        </div>
      </div>
    </div>
  {/if}

  <!-- ==================== TEXTURE PICKER MODAL ==================== -->
  {#if showTextureModal}
    <div class="modal-overlay">
      <button class="modal-backdrop" aria-label="Close textures" on:click={() => (showTextureModal = false)}></button>
      <div class="modal-card wide" role="dialog" aria-modal="true" aria-labelledby="tex-title">
        <button class="close-x" on:click={() => (showTextureModal = false)} aria-label="Close">✕</button>
        <h2 id="tex-title">🎨 Block Colors & Textures</h2>
        <p class="tex-sub">Pick a clean <strong>Solid Crayon</strong> for calm, bright blocks — then add pixel textures on a few accent blocks!</p>

        <form class="tex-ai-row" on:submit|preventDefault={generateAiTexture}>
          <input bind:value={texPrompt} placeholder="Ask AI for a 16×16 texture (e.g. lava cracks, rainbow checker)…" maxlength="100" />
          <button class="cta-btn small primary" type="submit" disabled={texLoading}>{texLoading ? '⏳…' : '✨ AI Texture'}</button>
        </form>
        <div class="quick-chips">
          {#each QUICK_TEXTURE_PROMPTS as qp}
            <button class="mini-chip" on:click={() => { texPrompt = qp.prompt; generateAiTexture() }}>{qp.label}</button>
          {/each}
        </div>

        <div class="drawer-tabs">
          <button class="dtab" class:active={texModalTab === 'presets'} on:click={() => (texModalTab = 'presets')}>🧱 Minecraft 16×16</button>
          <button class="dtab" class:active={texModalTab === 'crayons'} on:click={() => (texModalTab = 'crayons')}>🖍️ Solid Crayons</button>
          <button class="dtab" class:active={texModalTab === 'community'} on:click={() => { texModalTab = 'community'; loadCommunity() }}>🌐 Community AI</button>
        </div>

        <div class="tex-grid">
          {#if texModalTab === 'presets'}
            {#each TEXTURE_PRESETS as tp}
              <button class="tex-card" class:active={selectedTexture === tp.id} on:click={() => pickPresetTexture(tp.id)}>
                <img src={makeTexturePreviewDataUrl(tp)} alt="" />
                <span>{tp.name}</span>
              </button>
            {/each}
          {:else if texModalTab === 'crayons'}
            {#each PALETTE_SWATCHES as idx}
              <button class="tex-card" class:active={isSolidBrush && selectedColor === idx} on:click={() => pickCrayonTexture(idx)}>
                <img src={makeSolidSwatchDataUrl(idx)} alt="" />
                <span>Solid {COLOR_NAMES[idx]}</span>
              </button>
            {/each}
          {:else if communityLoading}
            <p class="empty-note">Loading shared community textures…</p>
          {:else if communityOffline}
            <p class="empty-note">Community textures are offline — try generating an AI texture above!</p>
          {:else if communityTextures.length === 0}
            <p class="empty-note">No community textures yet — generate one with AI!</p>
          {:else}
            {#each communityTextures as ct}
              <button class="tex-card" on:click={() => pickCustomTexture(ct)}>
                <img src={makeTexturePreviewDataUrl(ct)} alt="" />
                <span>✨ {ct.name}</span>
              </button>
            {/each}
          {/if}
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  .surf-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: min(84vh, 800px);
    min-height: 580px;
    margin: 0 auto;
    border-radius: 1.4rem;
    overflow: hidden;
    background: #0f172a;
    border: 4px solid #ffffff;
    box-shadow: 0 18px 42px rgba(15, 23, 42, 0.22);
    font-family: 'Pixelify Sans', system-ui, -apple-system, sans-serif;
    color: #f8fafc;
    text-align: left;
    box-sizing: border-box;
  }
  .surf-shell.standalone {
    width: 100%;
    height: 100%;
    min-height: 0;
    max-height: none;
    margin: 0;
    border: none;
    border-radius: 0;
    box-shadow: none;
  }
  .nav-btn.fs-nav-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.26rem;
    padding: 0.28rem 0.56rem;
    font-size: 0.82rem;
    white-space: nowrap;
    background: rgba(15, 23, 42, 0.55);
    border-color: rgba(255, 255, 255, 0.36);
    color: #ffffff;
  }
  .nav-btn.fs-nav-btn.active {
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    border-color: #e0e7ff;
    color: #ffffff;
  }
  .fs-btn-ico {
    display: inline-flex;
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }
  .fs-btn-ico svg {
    width: 100%;
    height: 100%;
  }
  .surf-shell *,
  .surf-shell *::before,
  .surf-shell *::after {
    box-sizing: border-box;
  }

  /* ---------- Top Bar ---------- */
  .top-bar {
    position: relative;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    padding: 0.42rem 0.6rem;
    background: linear-gradient(90deg, #1e1b4b 0%, #312e81 50%, #4c1d95 100%);
    border-bottom: 3px solid rgba(255, 255, 255, 0.16);
    flex-shrink: 0;
  }
  .brand-chip {
    display: flex;
    align-items: center;
    gap: 0.32rem;
    padding: 0.24rem 0.56rem;
    border-radius: 999px;
    background: linear-gradient(135deg, #f97316, #ec4899);
    border: 2px solid rgba(255, 255, 255, 0.55);
    font-weight: 900;
    font-size: 0.94rem;
    white-space: nowrap;
  }
  .brand-emoji { font-size: 1.1rem; }
  .brand-name strong { color: #fef08a; }
  .mode-nav {
    display: flex;
    gap: 0.24rem;
    flex-wrap: wrap;
  }
  .nav-btn {
    border: 2px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.08);
    color: #e2e8f0;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.84rem;
    padding: 0.3rem 0.58rem;
    border-radius: 999px;
    cursor: pointer;
    transition: transform 0.12s ease, background 0.15s ease;
  }
  .nav-btn:hover { background: rgba(255, 255, 255, 0.18); transform: translateY(-1px); }
  .nav-btn.active {
    background: linear-gradient(135deg, #22c55e, #10b981);
    border-color: #bbf7d0;
    color: #052e16;
    box-shadow: 0 4px 10px rgba(34, 197, 94, 0.35);
  }
  .nav-btn.ai-nav { background: linear-gradient(135deg, #7c3aed, #a855f7); border-color: #ddd6fe; color: #fff; }
  .nav-btn.world-nav { background: linear-gradient(135deg, #0284c7, #06b6d4); border-color: #bae6fd; color: #fff; }

  .top-right {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 0.28rem;
    flex-wrap: wrap;
  }
  .theme-pills {
    display: flex;
    gap: 0.16rem;
    background: rgba(15, 23, 42, 0.45);
    padding: 0.18rem;
    border-radius: 999px;
    border: 1.5px solid rgba(255, 255, 255, 0.15);
  }
  .theme-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.18rem;
    border: none;
    background: transparent;
    color: #cbd5e1;
    font-family: inherit;
    font-size: 0.76rem;
    font-weight: 800;
    padding: 0.22rem 0.42rem;
    border-radius: 999px;
    cursor: pointer;
  }
  .theme-pill.active { background: #f8fafc; color: #1e1b4b; }
  .star-pill {
    padding: 0.28rem 0.6rem;
    border-radius: 999px;
    background: linear-gradient(135deg, #fef08a, #f59e0b);
    color: #78350f;
    font-weight: 900;
    font-size: 0.85rem;
    border: 2px solid #fff;
    white-space: nowrap;
  }
  .icon-btn {
    border: 2px solid rgba(255, 255, 255, 0.25);
    background: rgba(255, 255, 255, 0.12);
    color: #fff;
    width: 2.15rem;
    height: 2.15rem;
    border-radius: 0.7rem;
    font-size: 1rem;
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    transition: transform 0.1s ease;
  }
  .icon-btn:hover:not(:disabled) { transform: translateY(-1px); background: rgba(255, 255, 255, 0.22); }
  .icon-btn:disabled { opacity: 0.38; cursor: default; }
  .icon-btn.danger { background: rgba(220, 38, 38, 0.35); border-color: #fca5a5; }

  /* ---------- Stage & Canvas ---------- */
  .stage-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  .surf-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    outline: none;
  }
  @media (min-width: 920px) {
    .stage-wrap.course-layout .surf-canvas {
      left: 412px;
      width: calc(100% - 412px);
    }
  }

  /* ---------- Play HUD ---------- */
  .hud-top-left {
    position: absolute;
    top: 0.75rem;
    left: 0.75rem;
    z-index: 10;
    pointer-events: none;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .stat-card {
    background: rgba(15, 23, 42, 0.78);
    backdrop-filter: blur(8px);
    border: 2.5px solid rgba(255, 255, 255, 0.32);
    border-radius: 1.05rem;
    padding: 0.45rem 0.8rem;
    min-width: 158px;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.3);
  }
  .stat-row { display: flex; align-items: baseline; gap: 0.45rem; }
  .stat-label { font-size: 0.68rem; font-weight: 800; letter-spacing: 0.08em; color: #93c5fd; }
  .stat-val { font-size: 1.55rem; font-weight: 900; line-height: 1.05; color: #fff; }
  .mult-badge {
    background: linear-gradient(135deg, #a855f7, #ec4899);
    color: #fff;
    font-size: 0.78rem;
    font-weight: 900;
    padding: 0.08rem 0.4rem;
    border-radius: 999px;
    animation: pulseGlow 0.8s ease-in-out infinite alternate;
  }
  .stat-sub {
    display: flex;
    justify-content: space-between;
    gap: 0.8rem;
    margin-top: 0.2rem;
    font-size: 0.92rem;
    font-weight: 800;
    color: #e2e8f0;
  }
  .coin-stat { color: #fde047; }

  .powerup-bars { display: flex; flex-direction: column; gap: 0.25rem; width: 172px; }
  .pu-bar {
    position: relative;
    overflow: hidden;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.78);
    border: 1.5px solid rgba(255, 255, 255, 0.35);
    padding: 0.16rem 0.55rem;
    font-size: 0.74rem;
    font-weight: 800;
  }
  .pu-bar span { position: relative; z-index: 1; }
  .pu-bar i {
    position: absolute;
    inset: 0 auto 0 0;
    opacity: 0.45;
    transition: width 0.15s linear;
  }
  .pu-bar.jetpack i { background: #f97316; }
  .pu-bar.magnet i { background: #ec4899; }
  .pu-bar.sneakers i { background: #22c55e; }
  .pu-bar.mult i { background: #8b5cf6; }
  .pu-bar.board i { background: #06b6d4; }

  .hud-top-right {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    z-index: 10;
    display: flex;
    gap: 0.45rem;
    align-items: center;
  }
  .board-stock-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    border: 2.5px solid rgba(255, 255, 255, 0.35);
    background: rgba(15, 23, 42, 0.78);
    color: #cbd5e1;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.95rem;
    padding: 0.38rem 0.7rem;
    border-radius: 999px;
    cursor: pointer;
  }
  .board-stock-btn.ready {
    border-color: #67e8f9;
    color: #fff;
    box-shadow: 0 0 14px rgba(34, 211, 238, 0.45);
  }
  .key-hint {
    font-size: 0.66rem;
    background: rgba(255, 255, 255, 0.2);
    padding: 0.1rem 0.35rem;
    border-radius: 0.4rem;
  }
  .pause-btn {
    width: 2.6rem;
    height: 2.6rem;
    border-radius: 50%;
    border: 2.5px solid rgba(255, 255, 255, 0.4);
    background: rgba(15, 23, 42, 0.78);
    color: #fff;
    font-size: 1.1rem;
    cursor: pointer;
  }

  .chaser-alert,
  .horn-alert {
    position: absolute;
    top: 0.85rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 12;
    padding: 0.4rem 0.95rem;
    border-radius: 999px;
    font-weight: 900;
    font-size: 0.88rem;
    white-space: nowrap;
    pointer-events: none;
    animation: alertPop 0.25s ease;
  }
  .chaser-alert { background: #7c2d12; border: 2px solid #fdba74; color: #ffedd5; }
  .horn-alert { background: #991b1b; border: 2px solid #fca5a5; color: #fff; top: 3.3rem; }

  .play-hint-pill {
    position: absolute;
    bottom: 1rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 9;
    background: rgba(15, 23, 42, 0.8);
    border: 2px solid rgba(255, 255, 255, 0.3);
    color: #e2e8f0;
    padding: 0.42rem 0.95rem;
    border-radius: 999px;
    font-size: 0.82rem;
    font-weight: 700;
    pointer-events: none;
    white-space: nowrap;
  }

  .mobile-toggle {
    position: absolute;
    right: 0.75rem;
    bottom: 0.85rem;
    z-index: 11;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.4);
    background: rgba(15, 23, 42, 0.75);
    color: #fff;
    font-size: 1.15rem;
    cursor: pointer;
  }
  .mobile-toggle.active { background: #4f46e5; border-color: #c7d2fe; }

  .touch-controls {
    position: absolute;
    bottom: 0.8rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 11;
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }
  .tc-mid { display: flex; flex-direction: column; gap: 0.35rem; }
  .tc-btn {
    width: 3.3rem;
    height: 3.3rem;
    border-radius: 1rem;
    border: 3px solid rgba(255, 255, 255, 0.65);
    background: linear-gradient(135deg, rgba(79, 70, 229, 0.88), rgba(124, 58, 237, 0.88));
    color: #fff;
    font-size: 1.45rem;
    font-weight: 900;
    cursor: pointer;
    box-shadow: 0 6px 14px rgba(15, 23, 42, 0.35);
    touch-action: manipulation;
  }
  .tc-btn:active { transform: scale(0.92); }
  .tc-btn.jump { background: linear-gradient(135deg, #16a34a, #22c55e); height: 2.9rem; }
  .tc-btn.roll { background: linear-gradient(135deg, #ea580c, #f97316); height: 2.9rem; }
  .tc-btn.board { background: linear-gradient(135deg, #0891b2, #06b6d4); }

  /* ---------- Overlays & Modals ---------- */
  .overlay-dim {
    position: absolute;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    padding: 1rem;
    background: rgba(15, 23, 42, 0.58);
    backdrop-filter: blur(4px);
    overflow-y: auto;
  }
  .modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 90;
    display: grid;
    place-items: center;
    padding: 1rem;
  }
  .modal-backdrop {
    position: absolute;
    inset: 0;
    border: none;
    background: rgba(15, 23, 42, 0.68);
    backdrop-filter: blur(5px);
    cursor: pointer;
  }
  .modal-card {
    position: relative;
    z-index: 1;
    width: min(100%, 380px);
    max-height: 92vh;
    overflow-y: auto;
    padding: 1.4rem 1.35rem;
    border-radius: 1.5rem;
    background: linear-gradient(160deg, #ffffff 0%, #f8fafc 100%);
    color: #1e293b;
    border: 4px solid #c7d2fe;
    box-shadow: 0 24px 60px rgba(15, 23, 42, 0.5);
    text-align: center;
  }
  .modal-card.wide { width: min(100%, 680px); text-align: left; }
  .modal-card h2 { margin: 0 0 0.35rem; font-size: 1.5rem; font-weight: 900; color: #1e1b4b; }
  .modal-card h3 { margin: 0.9rem 0 0.45rem; font-size: 1.05rem; font-weight: 900; color: #312e81; }
  .modal-sub { color: #64748b; font-size: 0.92rem; margin-bottom: 0.85rem; }
  .modal-card.summary-card.finished { border-color: #6ee7b7; background: linear-gradient(160deg, #ecfdf5, #ffffff); }
  .summary-emoji { font-size: 2.6rem; line-height: 1.1; }
  .best-badge {
    display: inline-block;
    margin-bottom: 0.5rem;
    padding: 0.2rem 0.75rem;
    border-radius: 999px;
    background: #fef3c7;
    border: 2px solid #fbbf24;
    color: #92400e;
    font-weight: 900;
    font-size: 0.82rem;
  }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.55rem;
    margin: 0.85rem 0 1rem;
  }
  .sum-stat {
    display: flex;
    flex-direction: column;
    padding: 0.6rem;
    border-radius: 1rem;
    background: #f1f5f9;
    border: 2px solid #e2e8f0;
  }
  .sum-stat span { font-size: 0.78rem; font-weight: 800; color: #64748b; }
  .sum-stat strong { font-size: 1.35rem; font-weight: 900; color: #0f172a; }
  .sum-stat.stars { background: #fef9c3; border-color: #fde047; }
  .sum-stat.stars strong { color: #a16207; }

  .modal-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem; }
  .modal-actions.col { flex-direction: column; }
  .cta-btn {
    border: none;
    border-radius: 999px;
    padding: 0.65rem 1.15rem;
    font-family: inherit;
    font-weight: 900;
    font-size: 0.95rem;
    cursor: pointer;
    transition: transform 0.12s ease, filter 0.12s ease;
  }
  .cta-btn:hover:not(:disabled) { transform: translateY(-2px); filter: brightness(1.05); }
  .cta-btn:disabled { opacity: 0.55; cursor: default; }
  .cta-btn.primary { background: linear-gradient(135deg, #4f46e5, #7c3aed); color: #fff; box-shadow: 0 6px 14px rgba(79, 70, 229, 0.32); }
  .cta-btn.secondary { background: #e2e8f0; color: #1e293b; border: 2px solid #cbd5e1; }
  .cta-btn.studio { background: linear-gradient(135deg, #059669, #10b981); color: #fff; }
  .cta-btn.danger { background: #fee2e2; color: #991b1b; border: 2px solid #fca5a5; }
  .cta-btn.like { background: #fce7f3; color: #9d174d; }
  .cta-btn.like.liked { background: #ec4899; color: #fff; }
  .cta-btn.small { padding: 0.42rem 0.85rem; font-size: 0.84rem; }
  .cta-btn.tiny { padding: 0.28rem 0.65rem; font-size: 0.76rem; }

  .close-x {
    position: absolute;
    top: 0.7rem;
    right: 0.7rem;
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    border: none;
    background: #e2e8f0;
    color: #334155;
    font-weight: 900;
    cursor: pointer;
  }

  /* ---------- 3D Studio Dock ---------- */
  .studio-top-strip {
    position: absolute;
    top: 0.65rem;
    left: 0.65rem;
    right: 0.65rem;
    z-index: 12;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    pointer-events: none;
  }
  .studio-tabs, .studio-quick {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 0.3rem;
    background: rgba(15, 23, 42, 0.82);
    border: 2px solid rgba(255, 255, 255, 0.28);
    border-radius: 999px;
    padding: 0.25rem;
  }
  .stab {
    border: none;
    background: transparent;
    color: #cbd5e1;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.86rem;
    padding: 0.34rem 0.75rem;
    border-radius: 999px;
    cursor: pointer;
  }
  .stab.active { background: linear-gradient(135deg, #f97316, #ec4899); color: #fff; }
  .block-count { font-size: 0.8rem; font-weight: 800; color: #bae6fd; padding: 0 0.45rem; }
  .studio-hint {
    position: absolute;
    top: 3.65rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 9;
    background: rgba(15, 23, 42, 0.68);
    padding: 0.24rem 0.8rem;
    border-radius: 999px;
    font-size: 0.74rem;
    font-weight: 700;
    color: #e2e8f0;
    pointer-events: none;
    white-space: nowrap;
  }

  .studio-dock {
    position: absolute;
    left: 0.65rem;
    right: 0.65rem;
    bottom: 0.65rem;
    z-index: 12;
    max-height: 48%;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
    padding: 0.6rem 0.75rem;
    border-radius: 1.15rem;
    background: rgba(15, 23, 42, 0.88);
    backdrop-filter: blur(10px);
    border: 2.5px solid rgba(255, 255, 255, 0.24);
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.4);
  }
  .preset-row, .part-row, .tool-row, .color-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .tool-row { justify-content: space-between; flex-wrap: wrap; }
  .color-row { justify-content: space-between; flex-wrap: wrap; }
  .row-label {
    flex-shrink: 0;
    font-size: 0.76rem;
    font-weight: 900;
    color: #93c5fd;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .chip-scroll {
    display: flex;
    gap: 0.32rem;
    overflow-x: auto;
    padding-bottom: 0.15rem;
    scrollbar-width: thin;
  }
  .preset-chip, .mini-chip {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    border: 2px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.08);
    color: #f1f5f9;
    font-family: inherit;
    font-weight: 700;
    font-size: 0.8rem;
    padding: 0.28rem 0.62rem;
    border-radius: 999px;
    cursor: pointer;
  }
  .preset-chip.active, .mini-chip.active {
    background: linear-gradient(135deg, #0ea5e9, #6366f1);
    border-color: #bae6fd;
    color: #fff;
  }
  .pc-emoji { font-size: 1rem; }

  .shape-strip { display: flex; gap: 0.28rem; overflow-x: auto; }
  .shape-btn {
    flex-shrink: 0;
    width: 3.4rem;
    display: grid;
    justify-items: center;
    gap: 0.1rem;
    padding: 0.24rem 0.15rem;
    border-radius: 0.7rem;
    border: 2px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.07);
    color: #e2e8f0;
    font-family: inherit;
    cursor: pointer;
  }
  .shape-btn.active { background: #312e81; border-color: #a5b4fc; box-shadow: 0 0 0 2px rgba(165, 180, 252, 0.35); }
  .shape-btn.erase.active { background: #7f1d1d; border-color: #fca5a5; }
  .shape-svg { width: 1.65rem; height: 1.65rem; display: grid; place-items: center; font-size: 1.2rem; }
  .shape-svg :global(svg) { width: 100%; height: 100%; }
  .shape-lbl { font-size: 0.62rem; font-weight: 800; }
  .edit-actions { display: flex; gap: 0.25rem; }

  .crayon-strip { display: flex; flex-wrap: wrap; gap: 0.25rem; }
  .crayon {
    width: 1.55rem;
    height: 1.55rem;
    border-radius: 0.45rem;
    border: 2px solid rgba(255, 255, 255, 0.4);
    cursor: pointer;
    padding: 0;
  }
  .crayon.active { border-color: #fff; box-shadow: 0 0 0 2.5px #38bdf8; transform: scale(1.08); }
  .crayon.sm { width: 1.25rem; height: 1.25rem; }
  .tex-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: 2px solid #67e8f9;
    background: rgba(8, 145, 178, 0.3);
    color: #ecfeff;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.8rem;
    padding: 0.24rem 0.6rem;
    border-radius: 0.7rem;
    cursor: pointer;
  }
  .tex-btn img { width: 1.4rem; height: 1.4rem; image-rendering: pixelated; border-radius: 0.25rem; }

  .train-pickers { display: flex; flex-direction: column; gap: 0.45rem; }
  .tp-group { display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap; }
  .tp-group .row-label { width: 100px; }
  .tex-mini {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    border: 2px solid rgba(255, 255, 255, 0.2);
    background: rgba(255, 255, 255, 0.07);
    color: #e2e8f0;
    font-family: inherit;
    font-size: 0.74rem;
    font-weight: 700;
    padding: 0.18rem 0.45rem;
    border-radius: 0.5rem;
    cursor: pointer;
  }
  .tex-mini.active { border-color: #67e8f9; background: rgba(8, 145, 178, 0.35); }
  .tex-mini img { width: 1.15rem; height: 1.15rem; image-rendering: pixelated; }

  /* ---------- Course Designer ---------- */
  .course-panel {
    position: absolute;
    top: 0;
    left: 0;
    bottom: 0;
    z-index: 14;
    width: min(100%, 412px);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    background: rgba(15, 23, 42, 0.94);
    backdrop-filter: blur(10px);
    border-right: 3px solid rgba(255, 255, 255, 0.2);
    overflow: hidden;
  }
  @media (max-width: 919px) {
    .course-panel { width: 100%; border-right: none; background: rgba(15, 23, 42, 0.92); }
    .course-preview-hint { display: none; }
    .theme-label { display: none; }
    .play-hint-pill { display: none; }
  }
  .course-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
  .course-head h2 { margin: 0; font-size: 1.25rem; font-weight: 900; color: #fff; }
  .course-name-input {
    margin-top: 0.25rem;
    width: 100%;
    border: 2px solid rgba(255, 255, 255, 0.25);
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.95rem;
    padding: 0.3rem 0.6rem;
    border-radius: 0.6rem;
  }
  .seg-count-ctrl {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    background: rgba(255, 255, 255, 0.08);
    border-radius: 999px;
    padding: 0.2rem;
    font-size: 0.78rem;
    font-weight: 800;
    white-space: nowrap;
  }
  .seg-count-ctrl button {
    width: 1.65rem;
    height: 1.65rem;
    border-radius: 50%;
    border: none;
    background: #4f46e5;
    color: #fff;
    font-weight: 900;
    cursor: pointer;
  }
  .seg-count-ctrl button:disabled { opacity: 0.35; }
  .fairness-banner {
    padding: 0.42rem 0.65rem;
    border-radius: 0.75rem;
    font-size: 0.78rem;
    font-weight: 800;
    line-height: 1.3;
  }
  .fairness-banner.ok { background: rgba(6, 95, 70, 0.55); border: 2px solid #34d399; color: #d1fae5; }
  .fairness-banner.bad { background: rgba(127, 29, 29, 0.65); border: 2px solid #f87171; color: #fee2e2; }
  .course-presets { display: flex; flex-wrap: wrap; gap: 0.28rem; }
  .brush-palette { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0.22rem; }
  .brush-btn {
    display: grid;
    justify-items: center;
    gap: 0.05rem;
    padding: 0.24rem 0.1rem;
    border-radius: 0.55rem;
    border: 2px solid rgba(255, 255, 255, 0.18);
    background: rgba(255, 255, 255, 0.06);
    color: #e2e8f0;
    font-family: inherit;
    font-size: 0.62rem;
    font-weight: 800;
    cursor: pointer;
  }
  .brush-btn span:first-child { font-size: 1rem; }
  .brush-btn.active { border-color: var(--bc); background: rgba(255, 255, 255, 0.18); box-shadow: 0 0 0 2px var(--bc); }

  .course-grid-wrap {
    flex: 1;
    min-height: 110px;
    display: flex;
    flex-direction: column;
    border: 2px solid rgba(255, 255, 255, 0.16);
    border-radius: 0.8rem;
    overflow: hidden;
  }
  .course-grid-head {
    display: grid;
    grid-template-columns: 26px repeat(3, 1fr) 66px;
    gap: 0.25rem;
    padding: 0.3rem 0.4rem;
    background: rgba(255, 255, 255, 0.1);
    font-size: 0.7rem;
    font-weight: 900;
    color: #bae6fd;
    text-align: center;
    flex-shrink: 0;
  }
  .course-grid { flex: 1; overflow-y: auto; padding: 0.3rem; display: flex; flex-direction: column; gap: 0.22rem; }
  .course-row {
    display: grid;
    grid-template-columns: 26px repeat(3, 1fr) 66px;
    gap: 0.25rem;
    align-items: center;
    padding: 0.14rem;
    border-radius: 0.55rem;
  }
  .course-row.row-err { background: rgba(220, 38, 38, 0.28); }
  .seg-num { font-size: 0.74rem; font-weight: 900; color: #94a3b8; text-align: center; }
  .lane-cell {
    height: 2.05rem;
    border-radius: 0.45rem;
    border: 2px solid color-mix(in srgb, var(--tc) 70%, #ffffff);
    background: color-mix(in srgb, var(--tc) 32%, #1e293b);
    color: #fff;
    font-size: 1.05rem;
    cursor: pointer;
    transition: transform 0.08s ease;
  }
  .lane-cell:hover { transform: scale(1.05); }
  .pu-cell { display: flex; gap: 0.18rem; justify-content: center; }
  .pu-cycle, .pu-lane {
    height: 1.9rem;
    min-width: 1.9rem;
    border-radius: 0.45rem;
    border: 1.5px solid rgba(255, 255, 255, 0.3);
    background: rgba(255, 255, 255, 0.1);
    color: #fff;
    font-family: inherit;
    font-size: 0.95rem;
    cursor: pointer;
  }
  .pu-lane { font-size: 0.7rem; font-weight: 900; min-width: 1.4rem; background: #4f46e5; }
  .mode-toggle-row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.35rem; }
  .mode-opt {
    border: 2px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.06);
    color: #cbd5e1;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.82rem;
    padding: 0.38rem;
    border-radius: 0.7rem;
    cursor: pointer;
  }
  .mode-opt.active { background: linear-gradient(135deg, #059669, #10b981); border-color: #a7f3d0; color: #fff; }
  .course-actions { display: flex; gap: 0.35rem; flex-wrap: wrap; }
  .course-actions .cta-btn.primary { flex: 1; }
  .course-preview-hint {
    position: absolute;
    bottom: 0.8rem;
    left: 412px;
    right: 0;
    z-index: 8;
    display: flex;
    justify-content: center;
    padding: 0 1rem;
    pointer-events: none;
  }
  .course-preview-hint span {
    max-width: 100%;
    background: rgba(15, 23, 42, 0.78);
    border: 1.5px solid rgba(255, 255, 255, 0.24);
    padding: 0.34rem 0.85rem;
    border-radius: 999px;
    font-size: 0.76rem;
    font-weight: 700;
    line-height: 1.3;
    text-align: center;
    white-space: normal;
  }

  /* ---------- Toast ---------- */
  .surf-toast {
    position: absolute;
    top: 4.1rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 40;
    max-width: 90%;
    padding: 0.45rem 1rem;
    border-radius: 999px;
    background: rgba(30, 27, 75, 0.95);
    border: 2px solid #a5b4fc;
    color: #fff;
    font-weight: 800;
    font-size: 0.86rem;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.4);
    pointer-events: none;
    animation: alertPop 0.22s ease;
  }
  .surf-toast.play-toast {
    top: auto;
    bottom: 3.9rem;
  }

  /* ---------- AI / World / Texture Modals ---------- */
  .ai-form { display: flex; flex-direction: column; gap: 0.55rem; }
  .ai-input, .share-import-row input, .tex-ai-row input, .author-input {
    width: 100%;
    border: 2px solid #cbd5e1;
    border-radius: 0.8rem;
    padding: 0.6rem 0.8rem;
    font-family: inherit;
    font-size: 0.95rem;
    color: #0f172a;
    background: #fff;
  }
  .ai-opts { display: flex; gap: 0.55rem; align-items: flex-end; flex-wrap: wrap; }
  .ai-opts label { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.78rem; font-weight: 800; color: #475569; }
  .ai-opts select, .feed-filters select {
    border: 2px solid #cbd5e1;
    border-radius: 0.65rem;
    padding: 0.45rem 0.6rem;
    font-family: inherit;
    font-weight: 700;
    color: #1e293b;
    background: #fff;
  }
  .quick-chips { display: flex; flex-wrap: wrap; gap: 0.3rem; margin: 0.6rem 0; }
  .modal-card .mini-chip { background: #eef2ff; border-color: #c7d2fe; color: #3730a3; }
  .ai-status { padding: 0.75rem; border-radius: 0.8rem; background: #f5f3ff; color: #5b21b6; font-weight: 800; }
  .ai-preview { padding: 0.8rem; border-radius: 1rem; background: #ecfdf5; border: 2px solid #6ee7b7; display: grid; gap: 0.45rem; justify-items: start; }
  .ai-preview-head { display: flex; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; width: 100%; color: #065f46; }

  .drawer-tabs { display: flex; gap: 0.3rem; margin: 0.65rem 0; border-bottom: 2px solid #e2e8f0; padding-bottom: 0.4rem; flex-wrap: wrap; }
  .dtab {
    border: none;
    background: #f1f5f9;
    color: #475569;
    font-family: inherit;
    font-weight: 800;
    font-size: 0.84rem;
    padding: 0.38rem 0.75rem;
    border-radius: 999px;
    cursor: pointer;
  }
  .dtab.active { background: #4f46e5; color: #fff; }
  .drawer-toolbar { display: flex; gap: 0.4rem; flex-wrap: wrap; align-items: center; }
  .author-input { width: 130px; padding: 0.42rem 0.65rem; font-size: 0.84rem; }
  .share-import-row { display: flex; gap: 0.4rem; margin-top: 0.45rem; }
  .share-import-row input { padding: 0.42rem 0.65rem; font-size: 0.8rem; }
  .drawer-body { max-height: 42vh; overflow-y: auto; margin-top: 0.5rem; padding-right: 0.2rem; }
  .pack-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 0.55rem; }
  .pack-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.22rem;
    padding: 0.65rem 0.5rem;
    border-radius: 0.95rem;
    background: #f8fafc;
    border: 2px solid #e2e8f0;
    text-align: center;
  }
  .pack-card strong { font-size: 0.9rem; color: #1e293b; }
  .pack-card > span:not(.pack-emoji) { font-size: 0.74rem; color: #64748b; }
  .pack-emoji { font-size: 1.8rem; }
  .pack-btns { display: flex; gap: 0.25rem; flex-wrap: wrap; justify-content: center; }
  .empty-note { padding: 1rem; border-radius: 0.8rem; background: #f8fafc; color: #64748b; font-weight: 700; text-align: center; }
  .feed-filters { display: flex; gap: 0.4rem; margin-bottom: 0.6rem; flex-wrap: wrap; }

  .tex-sub { margin: 0.15rem 0 0.65rem; font-size: 0.82rem; color: #64748b; line-height: 1.35; }
  .tex-ai-row { display: flex; gap: 0.4rem; }
  .tex-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 0.5rem;
    max-height: 38vh;
    overflow-y: auto;
  }
  .tex-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.28rem;
    padding: 0.5rem 0.35rem;
    border-radius: 0.75rem;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 800;
    color: #334155;
    cursor: pointer;
  }
  .tex-card.active { border-color: #6366f1; background: #eef2ff; }
  .tex-card img { width: 2.6rem; height: 2.6rem; image-rendering: pixelated; border-radius: 0.4rem; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.15); }

  @keyframes pulseGlow {
    from { transform: scale(1); }
    to { transform: scale(1.1); }
  }
  @keyframes alertPop {
    from { opacity: 0; transform: translateX(-50%) translateY(-8px); }
    to { opacity: 1; transform: translateX(-50%) translateY(0); }
  }

  @media (max-width: 680px) {
    .surf-shell { min-height: 520px; height: calc(100vh - 7.5rem); border-radius: 1rem; }
    .surf-shell.standalone { height: 100%; min-height: 0; border-radius: 0; }
    .top-bar { padding: 0.4rem 0.5rem; gap: 0.35rem; }
    .brand-name { display: none; }
    .nav-btn { font-size: 0.78rem; padding: 0.3rem 0.55rem; }
    .studio-hint { display: none; }
    .studio-dock { max-height: 56%; left: 0.4rem; right: 0.4rem; bottom: 0.4rem; padding: 0.45rem; }
    .studio-top-strip { left: 0.4rem; right: 0.4rem; top: 0.4rem; flex-wrap: wrap; }
    .stab { font-size: 0.75rem; padding: 0.28rem 0.5rem; }
    .shape-btn { width: 2.9rem; }
    .summary-grid { gap: 0.4rem; }
    .chaser-alert { font-size: 0.74rem; max-width: 92%; white-space: normal; text-align: center; }
  }
</style>
