<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import { COLORS, NAMES as COLOR_NAMES, UI_ORDER } from './editdash/palette.js'
  import {
    HOTBAR_ITEMS,
    SHAPE_BY_ID,
    blockKey,
    normalizeBlocks,
    rotateBlocksY,
    mirrorBlocksX,
    suggestRealm,
    buildShapeIconSvg,
  } from './editcraft/shapes.js'
  import { PRESET_BLUEPRINTS } from './editcraft/presets.js'
  import { DT, REALM_INFO, createSimState, stepSim } from './editcraft/vehiclePhysics.js'
  import { QUICK_AI_PROMPTS, generateLocalCraft } from './editcraft/aiFallback.js'
  import {
    loadState,
    saveState,
    encodeShareCode,
    decodeShareCode,
    cacheCustomTexture,
  } from './editcraft/storage.js'
  import {
    requestAiCraft,
    fetchCraftWorldFeed,
    publishCraftBuild,
    likeCraftBuild,
    unlikeCraftBuild,
    deleteCraftBuild,
    requestAiTexture,
    fetchCommunityTextures,
    likeCommunityTexture,
    unlikeCommunityTexture,
    markCommunityTextureUsed,
  } from './editcraft/api.js'
  import {
    TEXTURE_CATEGORIES,
    TEXTURE_PRESETS,
    TEXTURE_PRESET_BY_ID,
    QUICK_PRESET_IDS,
    QUICK_TEXTURE_PROMPTS,
    buildCrayonTextureDef,
    resolveTextureDef,
    getTextureLabel,
    makeTexturePreviewDataUrl,
  } from './editcraft/blockTextures.js'
  import {
    createVoxelWorld,
    resetVoxelWorld,
    breakVoxel,
    placeVoxel,
    exportDiffs,
    applyDiffs,
    PLACEABLE_VOXEL_TYPES,
  } from './editcraft/voxelWorld.js'
  import { craftAudio, playBreak, playPlace } from './editcraft/sfx.js'

  // ==========================================================================
  // Props & Persisted State
  // ==========================================================================
  export let standalone = false
  export let isFullscreen = false
  export let onToggleFullscreen = null

  let state = loadState()
  craftAudio.setSoundEnabled(state.settings.sound)

  function persist() {
    saveState(state)
    state = state
  }

  // Palette swatches (exclude 0 Eraser since hotbar has its own Break slot)
  const PALETTE_SWATCHES = UI_ORDER.filter((idx) => idx !== 0)

  // ==========================================================================
  // Editor & Mode State
  // ==========================================================================
  let mode = 'build' // 'build' | 'play'
  let activeRealm = state.currentBuild.realm || 'land'
  let buildName = state.currentBuild.name || 'Turbo Buggy'
  let blocks = normalizeBlocks(state.currentBuild.blocks)

  let selectedShape = 'box'
  let selectedColor = 1
  let selectedRot = 0
  let selectedTexture = ''
  let materialStripMode = 'textures' // 'textures' | 'colors'

  let undoStack = []
  let redoStack = []

  // Status & badges
  let toastMsg = ''
  let toastTimer = null
  let aiBadgeText = ''

  function showToast(msg, ms = 2400) {
    toastMsg = msg
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toastMsg = ''
    }, ms)
  }

  function emitStars(amount, reason = 'EditCraft 3D') {
    if (typeof window === 'undefined') return
    try {
      window.dispatchEvent(new CustomEvent('homework:earn-stars', { detail: { amount, reason } }))
    } catch {
      // Ignore outside browser
    }
  }

  $: suggestedRealm = suggestRealm(blocks)
  $: suggestedInfo = REALM_INFO[suggestedRealm] || REALM_INFO.land
  $: activeRealmInfo = REALM_INFO[activeRealm] || REALM_INFO.land

  $: activeTexDef = resolveTextureDef(selectedTexture, selectedColor, state.customTextures)
  $: activeMaterialLabel = getTextureLabel(selectedTexture, selectedColor, state.customTextures)
  $: activeMaterialThumb = makeTexturePreviewDataUrl(activeTexDef)

  $: recentCustomTextures = (state.recentTextureKeys || [])
    .map((k) => state.customTextures?.[k])
    .filter((t) => t && t.rows && t.palette)
    .slice(0, 5)

  $: quickPresetTextures = QUICK_PRESET_IDS.map((id) => TEXTURE_PRESET_BY_ID[id]).filter(Boolean)

  // Dynamic hotbar SVG icons tinted with the currently selected texture or crayon color
  $: hotbarIcons = Object.fromEntries(
    HOTBAR_ITEMS.map((item) => [
      item.id,
      buildShapeIconSvg(
        item.id,
        item.id === 'erase' ? 0 : selectedColor,
        item.id === 'erase' ? null : activeTexDef
      ),
    ])
  )

  // ==========================================================================
  // 3D World & Physics Loop
  // ==========================================================================
  let canvasEl
  let world = null
  let sim = null
  let simAccum = 0

  // HUD live readouts & Minecraft Voxel World Tool state
  let hudSpeed = 0
  let hudAlt = 0
  let hudRings = 0
  let hudTotalRings = 0
  let allRingsBanner = false

  let playTool = 'break' // 'break' | 'place' | 'drive'
  let selectedVoxelType = 'grass'
  let brokenCount = 0
  const voxelWorlds = {}

  function realmVoxelKey(realmId) {
    if (realmId === 'building') return 'land'
    return ['land', 'sea', 'air', 'space'].includes(realmId) ? realmId : 'land'
  }

  function getVoxelWorld(realmId) {
    const rk = realmVoxelKey(realmId)
    if (!voxelWorlds[rk]) {
      const vw = createVoxelWorld(rk)
      const savedDiffs = state.voxelDiffs?.[rk]
      if (savedDiffs && Object.keys(savedDiffs).length > 0) {
        applyDiffs(vw, savedDiffs)
      }
      voxelWorlds[rk] = vw
    }
    return voxelWorlds[rk]
  }

  function countRealmBroken(rk) {
    const diffs = state.voxelDiffs?.[rk]
    if (!diffs) return 0
    let n = 0
    for (const v of Object.values(diffs)) {
      if (v === null) n++
    }
    return n
  }

  function setPlayTool(tool) {
    playTool = tool
    world?.setPlayTool(playTool, selectedVoxelType)
    craftAudio.play('button')
  }

  function setPlaceVoxelType(type) {
    selectedVoxelType = type
    playTool = 'place'
    world?.setPlayTool('place', selectedVoxelType)
    craftAudio.play('button')
  }

  function handleVoxelBreak(gx, gy, gz) {
    const rk = realmVoxelKey(activeRealm)
    const vw = getVoxelWorld(rk)
    const res = breakVoxel(vw, gx, gy, gz)
    if (!res.ok) {
      if (res.reason === 'bedrock') {
        showToast('🪨 Bedrock is unbreakable!', 1500)
      }
      return res
    }
    playBreak()
    brokenCount += 1
    state.stats.blocksBroken = (state.stats.blocksBroken || 0) + 1
    if (!state.voxelDiffs) state.voxelDiffs = { land: {}, sea: {}, air: {}, space: {} }
    state.voxelDiffs[rk] = exportDiffs(vw)
    persist()
    if (res.isGold) {
      emitStars(1, 'EditCraft Gold Ore')
      showToast('✨ Mined Gold Ore! +1 ⭐', 1800)
    }
    return res
  }

  function handleVoxelPlace(gx, gy, gz, type) {
    const rk = realmVoxelKey(activeRealm)
    const vw = getVoxelWorld(rk)
    const res = placeVoxel(vw, gx, gy, gz, type)
    if (!res.ok) return res
    playPlace()
    if (!state.voxelDiffs) state.voxelDiffs = { land: {}, sea: {}, air: {}, space: {} }
    state.voxelDiffs[rk] = exportDiffs(vw)
    persist()
    return res
  }

  function resetCurrentVoxelWorld() {
    const rk = realmVoxelKey(activeRealm)
    const fresh = resetVoxelWorld(rk)
    voxelWorlds[rk] = fresh
    if (!state.voxelDiffs) state.voxelDiffs = { land: {}, sea: {}, air: {}, space: {} }
    state.voxelDiffs[rk] = {}
    persist()
    brokenCount = 0
    world?.setVoxelWorld(fresh)
    craftAudio.play('stamp')
    showToast('🔄 World blocks reset!', 1800)
  }

  // Controls (keyboard + multi-touch buttons)
  let keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    up: false,
    down: false,
    boost: false,
  }
  let touchInput = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    up: false,
    down: false,
    boost: false,
  }

  function combinedInput() {
    return {
      forward: keys.forward || touchInput.forward,
      backward: keys.backward || touchInput.backward,
      left: keys.left || touchInput.left,
      right: keys.right || touchInput.right,
      up: keys.up || touchInput.up,
      down: keys.down || touchInput.down,
      boost: keys.boost || touchInput.boost,
    }
  }

  function clearAllInputs() {
    for (const k of Object.keys(keys)) {
      keys[k] = false
      touchInput[k] = false
    }
  }

  function pushUndoSnapshot() {
    undoStack = [...undoStack.slice(-29), blocks.map((b) => ({ ...b }))]
    redoStack = []
  }

  function syncBlocksToWorld(animateDrop = false) {
    state.currentBuild = {
      name: buildName,
      realm: suggestRealm(blocks),
      blocks: blocks.map((b) => ({ ...b })),
    }
    persist()
    world?.setBlocks(blocks, { animateDrop })
  }

  function handlePlaceBlock(newBlock) {
    if (blocks.length >= 400) {
      showToast('Max 400 blocks reached!')
      return
    }
    pushUndoSnapshot()
    const key = blockKey(newBlock.x, newBlock.y, newBlock.z)
    const filtered = blocks.filter((b) => blockKey(b.x, b.y, b.z) !== key)
    blocks = normalizeBlocks([...filtered, newBlock])
    craftAudio.play('place')
    syncBlocksToWorld(false)
  }

  function handleRemoveBlock(targetBlock) {
    const key = blockKey(targetBlock.x, targetBlock.y, targetBlock.z)
    const next = blocks.filter((b) => blockKey(b.x, b.y, b.z) !== key)
    if (next.length === blocks.length) return
    pushUndoSnapshot()
    blocks = next
    craftAudio.play('break')
    syncBlocksToWorld(false)
  }

  function undo() {
    if (undoStack.length === 0) return
    redoStack = [...redoStack, blocks.map((b) => ({ ...b }))]
    blocks = undoStack[undoStack.length - 1]
    undoStack = undoStack.slice(0, -1)
    craftAudio.play('button')
    syncBlocksToWorld(false)
  }

  function redo() {
    if (redoStack.length === 0) return
    undoStack = [...undoStack, blocks.map((b) => ({ ...b }))]
    blocks = redoStack[redoStack.length - 1]
    redoStack = redoStack.slice(0, -1)
    craftAudio.play('button')
    syncBlocksToWorld(false)
  }

  function rotatePlacementOrCraft() {
    selectedRot = (selectedRot + 1) % 4
    world?.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
    craftAudio.play('rotate')
    showToast(`Rotated ${selectedRot * 90}°`)
  }

  function rotateWholeCraft() {
    if (blocks.length === 0) return
    pushUndoSnapshot()
    blocks = rotateBlocksY(blocks, 1)
    craftAudio.play('rotate')
    syncBlocksToWorld(false)
    showToast('Turned creation 90°!')
  }

  function mirrorCraft() {
    if (blocks.length === 0) return
    pushUndoSnapshot()
    blocks = mirrorBlocksX(blocks)
    craftAudio.play('rotate')
    syncBlocksToWorld(false)
    showToast('Mirrored left ↔ right!')
  }

  function clearBuild() {
    if (blocks.length === 0) return
    pushUndoSnapshot()
    blocks = []
    buildName = 'New Craft'
    aiBadgeText = ''
    craftAudio.play('break')
    syncBlocksToWorld(false)
    showToast('Cleared build pad!')
  }

  function selectShape(shapeId) {
    selectedShape = shapeId
    const info = SHAPE_BY_ID[shapeId]
    if (info && shapeId !== 'erase' && shapeId === 'glass' && !selectedTexture && selectedColor !== 6) {
      selectedColor = 6
    }
    world?.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
    craftAudio.play('button')
  }

  function selectColor(colorIdx) {
    selectedColor = colorIdx
    selectedTexture = ''
    if (selectedShape === 'erase') selectedShape = 'box'
    world?.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
    craftAudio.play('button')
  }

  function selectPresetTexture(preset) {
    if (!preset) return
    selectedTexture = preset.id
    if (preset.defaultColor) selectedColor = preset.defaultColor
    if (selectedShape === 'erase') selectedShape = 'box'
    world?.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
    craftAudio.play('button')
  }

  function rememberRecentCustomKey(key) {
    if (!key) return
    const prev = Array.isArray(state.recentTextureKeys) ? state.recentTextureKeys : []
    state.recentTextureKeys = [key, ...prev.filter((k) => k !== key)].slice(0, 12)
  }

  function selectCustomTexture(tex, closeStudio = false) {
    if (!tex) return
    if (!state.customTextures) state.customTextures = {}
    const norm = cacheCustomTexture(tex, state.customTextures)
    if (!norm) return
    rememberRecentCustomKey(norm.key)
    persist()
    selectedTexture = norm.key
    if (selectedShape === 'erase') selectedShape = 'box'
    world?.setCustomTextures(state.customTextures)
    world?.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
    craftAudio.play('button')
    if (norm.source !== 'local') {
      tex.uses = (tex.uses || 0) + 1
      communityTextures = communityTextures
      markCommunityTextureUsed(norm.id, state.settings.author)
    }
    if (closeStudio) {
      showTextureModal = false
      showToast(`🎨 Using "${norm.name}" texture!`, 2000)
    }
  }

  function toggleSound() {
    state.settings.sound = !state.settings.sound
    craftAudio.setSoundEnabled(state.settings.sound)
    persist()
    if (state.settings.sound) craftAudio.play('button')
  }

  // ==========================================================================
  // Mode & Realm Switching
  // ==========================================================================
  function enterBuildMode() {
    mode = 'build'
    sim = null
    allRingsBanner = false
    clearAllInputs()
    world?.setMode('build', activeRealm, null)
    world?.setCustomTextures(state.customTextures)
    world?.setBlocks(blocks, { animateDrop: false })
    world?.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
    craftAudio.play('button')
  }

  function enterPlayRealm(realmId) {
    if (blocks.length === 0) {
      showToast('Place some blocks or pick a preset first!')
      return
    }
    mode = 'play'
    activeRealm = REALM_INFO[realmId] ? realmId : suggestedRealm
    clearAllInputs()
    allRingsBanner = false
    const rk = realmVoxelKey(activeRealm)
    const vw = getVoxelWorld(rk)
    brokenCount = countRealmBroken(rk)
    sim = createSimState(activeRealm, blocks, vw)
    simAccum = 0
    hudSpeed = 0
    hudAlt = Math.round(sim.y)
    hudRings = 0
    hudTotalRings = sim.rings.length
    world?.setTownBuildings(state.townBuildings)
    world?.setMode('play', activeRealm, sim, vw)
    world?.setPlayTool(playTool, selectedVoxelType)
    craftAudio.play('launch')
  }

  function resetPlayPosition() {
    if (mode !== 'play') return
    enterPlayRealm(activeRealm)
    showToast('Reset position!')
  }

  function handleWorldFrame(dt) {
    if (mode !== 'play' || !sim) return
    const vw = getVoxelWorld(activeRealm)
    simAccum += dt
    let steps = 0
    let ringHit = null
    while (simAccum >= DT && steps < 4) {
      const res = stepSim(sim, combinedInput(), DT, vw)
      if (res.collectedRing) ringHit = res.collectedRing
      if (res.allRingsCleared && !allRingsBanner) {
        allRingsBanner = true
        emitStars(5, 'EditCraft 3D Course Clear')
        showToast('🏆 All rings cleared! +5 ⭐', 3200)
      }
      simAccum -= DT
      steps++
    }
    if (ringHit) {
      craftAudio.play('ring')
      state.stats.ringsCollected = (state.stats.ringsCollected || 0) + 1
      persist()
      emitStars(2, 'EditCraft 3D')
      showToast(`✨ Ring ${sim.ringsCollected}/${sim.rings.length}! +2 ⭐`, 1600)
    }
    world?.syncSim(sim, ringHit)
    hudSpeed = Math.round(Math.abs(sim.speed) * 3.2)
    hudAlt = Math.max(0, Math.round(sim.y))
    hudRings = sim.ringsCollected
    hudTotalRings = sim.rings.length
  }

  // ==========================================================================
  // Stamp Building to Island Town
  // ==========================================================================
  function stampBuildingToTown() {
    if (blocks.length === 0) {
      showToast('Build something first to stamp onto your Island!')
      return
    }
    const idx = state.townBuildings.length
    // Place buildings neatly in a scenic ring around the town plaza
    const angle = (idx * 1.15) + 0.5
    const radius = 24 + (idx % 3) * 8
    const bx = Math.round(Math.cos(angle) * radius)
    const bz = Math.round(Math.sin(angle) * radius)
    const stamped = {
      id: `town-${Date.now().toString(36)}`,
      name: buildName || 'Town Building',
      x: bx,
      z: bz,
      rotY: -angle + Math.PI * 0.5,
      blocks: blocks.map((b) => ({ ...b })),
    }
    state.townBuildings = [...state.townBuildings.slice(-11), stamped]
    persist()
    world?.setTownBuildings(state.townBuildings)
    craftAudio.play('stamp')
    emitStars(2, 'EditCraft Town Stamp')
    showToast(`🏗️ Stamped "${stamped.name}" to your Land Island!`)
  }

  // ==========================================================================
  // Texture Studio Modal (24 Presets + DeepSeek AI Creator + Shared Community)
  // ==========================================================================
  let showTextureModal = false
  let texModalTab = 'presets' // 'presets' | 'community'
  let presetCategoryFilter = 'All'
  let texPrompt = ''
  let texAiLoading = false
  let texAiStatus = ''
  let latestCreatedTexture = null

  let communityTextures = []
  let communityLoading = false
  let communityOffline = false
  let communitySort = 'newest' // 'newest' | 'likes'
  let communityQuery = ''

  $: presetsByCategory = TEXTURE_CATEGORIES.map((cat) => ({
    category: cat,
    items: TEXTURE_PRESETS.filter((p) => p.category === cat),
  })).filter((g) => presetCategoryFilter === 'All' || g.category === presetCategoryFilter)

  $: mergedCommunityTextures = (() => {
    const byKey = new Map()
    for (const item of communityTextures) {
      if (item?.key) byKey.set(item.key, item)
    }
    for (const [k, localItem] of Object.entries(state.customTextures || {})) {
      if (localItem && !byKey.has(k)) {
        byKey.set(k, localItem)
      }
    }
    const q = communityQuery.trim().toLowerCase()
    let arr = Array.from(byKey.values())
    if (q) {
      arr = arr.filter(
        (t) =>
          t.name?.toLowerCase().includes(q) ||
          t.prompt?.toLowerCase().includes(q) ||
          t.author?.toLowerCase().includes(q)
      )
    }
    if (communitySort === 'likes') {
      arr.sort((a, b) => (b.likes || 0) - (a.likes || 0) || (b.createdAt || 0) - (a.createdAt || 0))
    } else {
      arr.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    }
    return arr
  })()

  function openTextureModal(tab = 'presets') {
    showTextureModal = true
    texModalTab = tab
    craftAudio.play('button')
    if (tab === 'community') {
      loadCommunityTextureFeed()
    }
  }

  function switchTexModalTab(tab) {
    texModalTab = tab
    craftAudio.play('button')
    if (tab === 'community' && communityTextures.length === 0) {
      loadCommunityTextureFeed()
    }
  }

  async function loadCommunityTextureFeed() {
    communityLoading = true
    communityOffline = false
    const res = await fetchCommunityTextures({
      sort: communitySort,
      q: communityQuery,
      displayName: state.settings.author,
    })
    communityLoading = false
    if (res.ok) {
      communityTextures = res.textures
      if (!state.customTextures) state.customTextures = {}
      for (const t of res.textures) {
        cacheCustomTexture(t, state.customTextures)
      }
      persist()
      world?.setCustomTextures(state.customTextures)
    } else {
      communityOffline = true
    }
  }

  function pickQuickTexturePrompt(chip) {
    texPrompt = chip.prompt
    craftAudio.play('button')
  }

  async function runAiTextureCreate() {
    const clean = texPrompt.trim()
    if (!clean) {
      texAiStatus = 'Type a pixel texture idea — or tap a quick chip!'
      return
    }
    texAiLoading = true
    texAiStatus = '🎨 Painting crisp 16×16 pixel texture with DeepSeek AI…'
    try {
      const res = await requestAiTexture(clean, state.settings.author)
      if (!res.ok || !res.texture) {
        texAiStatus = res.error || 'Could not generate texture'
        return
      }
      const tex = res.texture
      latestCreatedTexture = tex
      if (!state.customTextures) state.customTextures = {}
      cacheCustomTexture(tex, state.customTextures)
      rememberRecentCustomKey(tex.key)
      persist()

      // Sync to community list & select immediately for painting!
      communityTextures = [tex, ...communityTextures.filter((x) => x.key !== tex.key)]
      selectedTexture = tex.key
      materialStripMode = 'textures'
      if (selectedShape === 'erase') selectedShape = 'box'
      world?.setCustomTextures(state.customTextures)
      world?.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
      craftAudio.play('ai')

      if (res.available && res.source === 'deepseek') {
        texAiStatus = '✨ Created with DeepSeek & shared for all players!'
      } else {
        texAiStatus = '✨ Created locally (offline)!'
      }
      showToast(`🎨 Selected "${tex.name}"!`, 2200)
    } finally {
      texAiLoading = false
    }
  }

  async function toggleLikeTexture(tex) {
    const wasLiked = Boolean(tex.liked)
    tex.liked = !wasLiked
    tex.likes = Math.max(0, (tex.likes || 0) + (wasLiked ? -1 : 1))
    if (state.customTextures?.[tex.key]) {
      state.customTextures[tex.key].liked = tex.liked
      state.customTextures[tex.key].likes = tex.likes
      persist()
    }
    communityTextures = communityTextures
    craftAudio.play('button')
    if (tex.source !== 'local') {
      if (wasLiked) {
        await unlikeCommunityTexture(tex.id, state.settings.author)
      } else {
        await likeCommunityTexture(tex.id, state.settings.author)
      }
    }
  }

  // ==========================================================================
  // AI Builder Modal (DeepSeek backend -> seamless Smart Builder fallback)
  // ==========================================================================
  let showAiModal = false
  let aiPrompt = ''
  let aiRealmHint = 'auto'
  let aiMode = 'replace' // 'replace' | 'edit'
  let aiLoading = false
  let aiStatusMsg = ''

  function openAiModal() {
    showAiModal = true
    aiStatusMsg = ''
    craftAudio.play('button')
  }

  function pickQuickPrompt(item) {
    aiPrompt = item.prompt
    aiRealmHint = item.realm
    aiMode = 'replace'
    craftAudio.play('button')
  }

  async function runAiBuild() {
    const clean = aiPrompt.trim()
    if (!clean) {
      aiStatusMsg = 'Type what you want to build — or tap a quick idea!'
      return
    }
    aiLoading = true
    aiStatusMsg = 'Asking AI Builder to craft 3D blocks…'
    try {
      const apiRes = await requestAiCraft({
        prompt: clean,
        realm: aiRealmHint,
        mode: aiMode,
        existingBlocks: blocks,
        displayName: state.settings.author,
      })

      let result
      if (apiRes.ok && apiRes.available && apiRes.craft) {
        result = apiRes.craft
        aiBadgeText = '✨ DeepSeek AI'
      } else {
        result = generateLocalCraft(clean, aiRealmHint, blocks, aiMode)
        aiBadgeText = '⚡ Smart Builder'
      }

      pushUndoSnapshot()
      blocks = normalizeBlocks(result.blocks)
      buildName = result.name || clean.slice(0, 24)
      activeRealm = result.realm || suggestRealm(blocks)
      state.stats.buildsCreated = (state.stats.buildsCreated || 0) + 1
      persist()

      showAiModal = false
      if (mode !== 'build') {
        enterBuildMode()
      }
      world?.setBlocks(blocks, { animateDrop: true })
      craftAudio.play('ai')
      showToast(`${aiBadgeText}: ${result.summary}`, 3000)
    } finally {
      aiLoading = false
    }
  }

  // ==========================================================================
  // World & Presets Drawer (Featured, My Builds, Online World, Share Codes)
  // ==========================================================================
  let showWorldDrawer = false
  let drawerTab = 'featured' // 'featured' | 'mine' | 'online'
  let onlineBuilds = []
  let onlineLoading = false
  let onlineOffline = false
  let shareCodeInput = ''
  let copiedShareCode = ''
  let publishBusy = false

  function openWorldDrawer(tab = 'featured') {
    showWorldDrawer = true
    drawerTab = tab
    craftAudio.play('button')
    if (tab === 'online') loadOnlineFeed()
  }

  async function loadOnlineFeed() {
    onlineLoading = true
    onlineOffline = false
    const res = await fetchCraftWorldFeed({ limit: 24, displayName: state.settings.author })
    onlineLoading = false
    if (res.ok) {
      onlineBuilds = res.builds
    } else {
      onlineOffline = true
    }
  }

  function loadBlueprint(bp, autoPlay = false) {
    if (!bp || !Array.isArray(bp.blocks) || bp.blocks.length === 0) return
    pushUndoSnapshot()
    if (bp.customTextures && typeof bp.customTextures === 'object') {
      if (!state.customTextures) state.customTextures = {}
      for (const [k, v] of Object.entries(bp.customTextures)) {
        cacheCustomTexture({ key: k, ...v }, state.customTextures)
      }
      world?.setCustomTextures(state.customTextures)
    }
    blocks = normalizeBlocks(bp.blocks)
    buildName = bp.name || 'Loaded Craft'
    activeRealm = bp.realm || suggestRealm(blocks)
    aiBadgeText = ''
    showWorldDrawer = false
    syncBlocksToWorld(!autoPlay)
    if (autoPlay) {
      enterPlayRealm(activeRealm)
    } else {
      if (mode !== 'build') enterBuildMode()
      world?.setBlocks(blocks, { animateDrop: true })
      craftAudio.play('place')
      showToast(`Loaded "${buildName}"!`)
    }
  }

  function saveToMyBuilds() {
    if (blocks.length === 0) {
      showToast('Place some blocks first!')
      return
    }
    const entry = {
      id: `my-${Date.now().toString(36)}`,
      name: buildName.trim() || 'My Craft',
      realm: suggestRealm(blocks),
      author: state.settings.author || 'Builder',
      blocks: blocks.map((b) => ({ ...b })),
      createdAt: Date.now(),
    }
    state.savedBuilds = [entry, ...state.savedBuilds.filter((x) => x.name !== entry.name)].slice(0, 24)
    persist()
    craftAudio.play('stamp')
    showToast(`💾 Saved "${entry.name}" to My Builds!`)
  }

  function deleteMyBuild(id) {
    state.savedBuilds = state.savedBuilds.filter((b) => b.id !== id)
    persist()
    craftAudio.play('break')
  }

  async function publishCurrentOnline() {
    if (blocks.length === 0) {
      showToast('Build something first!')
      return
    }
    publishBusy = true
    saveToMyBuilds()
    const res = await publishCraftBuild({
      build: { name: buildName, realm: suggestRealm(blocks), blocks },
      author: state.settings.author,
      customTextures: state.customTextures,
    })
    publishBusy = false
    if (res.ok) {
      craftAudio.play('ai')
      showToast('🌍 Published to EditCraft Online World!')
      if (drawerTab === 'online') loadOnlineFeed()
    } else {
      showToast('Saved locally! (Online World is currently offline)')
    }
  }

  async function toggleLikeOnline(item) {
    const wasLiked = item.likedByMe
    item.likedByMe = !wasLiked
    item.likes = Math.max(0, (item.likes || 0) + (wasLiked ? -1 : 1))
    onlineBuilds = onlineBuilds
    craftAudio.play('button')
    if (wasLiked) {
      await unlikeCraftBuild(item.onlineId, state.settings.author)
    } else {
      await likeCraftBuild(item.onlineId, state.settings.author)
    }
  }

  async function deleteOnlineItem(item) {
    const res = await deleteCraftBuild(item.onlineId, state.settings.author)
    if (res.ok) {
      onlineBuilds = onlineBuilds.filter((x) => x.onlineId !== item.onlineId)
      showToast('Deleted from Online World')
    }
  }

  async function copyShareCode() {
    if (blocks.length === 0) {
      showToast('Place some blocks first!')
      return
    }
    const code = encodeShareCode(
      {
        name: buildName,
        realm: suggestRealm(blocks),
        author: state.settings.author,
        blocks,
      },
      state.customTextures
    )
    copiedShareCode = code
    try {
      await navigator.clipboard?.writeText(code)
      showToast('📋 Copied EDITCRAFT1 share code!')
    } catch {
      showToast('Share code ready below — copy it!')
    }
    craftAudio.play('button')
  }

  function importShareCode() {
    if (!state.customTextures) state.customTextures = {}
    const res = decodeShareCode(shareCodeInput, state.customTextures)
    if (!res.ok) {
      showToast(res.error || 'Invalid share code')
      return
    }
    persist()
    world?.setCustomTextures(state.customTextures)
    shareCodeInput = ''
    loadBlueprint(res.build, false)
  }

  // ==========================================================================
  // Keyboard Shortcuts (Build Hotbar + Play Driving/Flying)
  // ==========================================================================
  function isTypingInField(e) {
    const tag = e.target?.tagName?.toLowerCase()
    return tag === 'input' || tag === 'textarea' || tag === 'select'
  }

  function onKeyDown(e) {
    if (isTypingInField(e)) return
    const k = e.key.toLowerCase()

    if (mode === 'build') {
      if ((e.metaKey || e.ctrlKey) && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (k === 'r') {
        e.preventDefault()
        rotatePlacementOrCraft()
        return
      }
      if (k === 'm') {
        e.preventDefault()
        mirrorCraft()
        return
      }
      const match = HOTBAR_ITEMS.find((item) => item.key.toLowerCase() === k)
      if (match) {
        e.preventDefault()
        selectShape(match.id)
      }
      return
    }

    // Play Mode Controls
    if (k === 'w' || e.key === 'ArrowUp') { keys.forward = true; e.preventDefault() }
    if (k === 's' || e.key === 'ArrowDown') { keys.backward = true; e.preventDefault() }
    if (k === 'a' || e.key === 'ArrowLeft') { keys.left = true; e.preventDefault() }
    if (k === 'd' || e.key === 'ArrowRight') { keys.right = true; e.preventDefault() }
    if (k === 'q') { keys.up = true; e.preventDefault() }
    if (k === 'e') { keys.down = true; e.preventDefault() }
    if (e.code === 'Space') {
      keys.boost = true
      if (activeRealm === 'land' || activeRealm === 'building') {
        keys.up = true
        craftAudio.play('jump')
      }
      e.preventDefault()
    }
  }

  function onKeyUp(e) {
    const k = e.key.toLowerCase()
    if (k === 'w' || e.key === 'ArrowUp') keys.forward = false
    if (k === 's' || e.key === 'ArrowDown') keys.backward = false
    if (k === 'a' || e.key === 'ArrowLeft') keys.left = false
    if (k === 'd' || e.key === 'ArrowRight') keys.right = false
    if (k === 'q') keys.up = false
    if (k === 'e') keys.down = false
    if (e.code === 'Space') {
      keys.boost = false
      if (activeRealm === 'land' || activeRealm === 'building') keys.up = false
    }
  }

  function setTouch(field, val, e) {
    e?.preventDefault?.()
    touchInput[field] = val
    if (val && field === 'up' && (activeRealm === 'land' || activeRealm === 'building')) {
      craftAudio.play('jump')
    }
  }

  onMount(async () => {
    await tick()
    if (canvasEl) {
      const { EditCraftWorld3D } = await import('./editcraft/world3d.js')
      if (!canvasEl) return
      world = new EditCraftWorld3D(canvasEl, {
        onPlaceBlock: handlePlaceBlock,
        onRemoveBlock: handleRemoveBlock,
        onVoxelBreak: handleVoxelBreak,
        onVoxelPlace: handleVoxelPlace,
        onFrame: handleWorldFrame,
      })
      world.setCustomTextures(state.customTextures)
      world.setTownBuildings(state.townBuildings)
      world.setBlocks(blocks, { animateDrop: true })
      world.setTool(selectedShape, selectedColor, selectedRot, selectedTexture)
      world.setMode('build', activeRealm, null)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
  })

  onDestroy(() => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    if (toastTimer) clearTimeout(toastTimer)
    world?.dispose()
    world = null
  })
</script>

<section class="craft-shell" class:standalone aria-label="EditCraft 3D Studio">
  <!-- TOP STUDIO / REALM BAR -->
  <header class="top-bar">
    <div class="realm-tabs" role="tablist" aria-label="Realms">
      <button
        class="realm-tab"
        class:active={mode === 'build'}
        on:click={enterBuildMode}
      >
        <span>🔨</span> Build
      </button>
      <button
        class="realm-tab land"
        class:active={mode === 'play' && activeRealm === 'land'}
        on:click={() => enterPlayRealm('land')}
      >
        <span>🚗</span> Land
      </button>
      <button
        class="realm-tab sea"
        class:active={mode === 'play' && activeRealm === 'sea'}
        on:click={() => enterPlayRealm('sea')}
      >
        <span>⛵</span> Sea
      </button>
      <button
        class="realm-tab air"
        class:active={mode === 'play' && activeRealm === 'air'}
        on:click={() => enterPlayRealm('air')}
      >
        <span>✈️</span> Air
      </button>
      <button
        class="realm-tab space"
        class:active={mode === 'play' && activeRealm === 'space'}
        on:click={() => enterPlayRealm('space')}
      >
        <span>🚀</span> Space
      </button>
    </div>

    <div class="top-actions">
      <button class="action-btn ai-btn" on:click={openAiModal}>
        ✨ AI Build
      </button>
      <button class="action-btn world-btn" on:click={() => openWorldDrawer('featured')}>
        📦 World &amp; Presets
      </button>

      {#if mode === 'build'}
        <div class="mini-tools">
          <button class="icon-btn" on:click={undo} disabled={undoStack.length === 0} title="Undo (Ctrl+Z)" aria-label="Undo">↩️</button>
          <button class="icon-btn" on:click={redo} disabled={redoStack.length === 0} title="Redo" aria-label="Redo">↪️</button>
          <button class="icon-btn" on:click={rotatePlacementOrCraft} title="Rotate Block (R)" aria-label="Rotate Block">🔄</button>
          <button class="icon-btn" on:click={rotateWholeCraft} title="Turn Whole Creation 90°" aria-label="Turn Creation">🧭</button>
          <button class="icon-btn" on:click={mirrorCraft} title="Mirror Creation (M)" aria-label="Mirror">🪞</button>
          <button class="icon-btn danger" on:click={clearBuild} title="Clear Pad" aria-label="Clear Pad">🗑️</button>
        </div>
      {/if}

      <button class="icon-btn sound-btn" on:click={toggleSound} title="Toggle Sound" aria-label="Toggle Sound">
        {state.settings.sound ? '🔊' : '🔇'}
      </button>
      {#if onToggleFullscreen}
        <button
          type="button"
          class="action-btn fs-btn"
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

  <!-- 3D CANVAS STAGE -->
  <div class="stage-wrap">
    <canvas bind:this={canvasEl} class="stage-canvas"></canvas>

    <!-- BUILD MODE OVERLAY HUD -->
    {#if mode === 'build'}
      <div class="build-info-bar">
        <input
          class="craft-name-input"
          bind:value={buildName}
          maxlength="26"
          aria-label="Creation name"
          on:change={() => syncBlocksToWorld(false)}
        />
        <span class="pill-chip">{blocks.length} blocks</span>
        {#if aiBadgeText}
          <span class="pill-chip ai-chip">{aiBadgeText}</span>
        {/if}
        <button class="pill-cta launch-cta" on:click={() => enterPlayRealm(suggestedRealm)}>
          ▶ {suggestedInfo.playLabel} ({suggestedInfo.emoji})
        </button>
        <button class="pill-cta town-cta" on:click={stampBuildingToTown} title="Place this building on your Land Island!">
          🏗️ Stamp to Town ({state.townBuildings.length})
        </button>
      </div>

      <div class="build-hint-pill">
        Tap to Place · Drag to Orbit · Scroll/Pinch to Zoom · Right-Click to Break
      </div>

      <!-- MINECRAFT-STYLE BOTTOM BLOCK HOTBAR + TEXTURE / COLOR STRIP -->
      <div class="bottom-dock">
        <div class="material-strip" role="toolbar" aria-label="Block textures and colors">
          <div class="mat-mode-toggle" role="group" aria-label="Material palette mode">
            <button
              class="mat-mode-btn"
              class:active={materialStripMode === 'textures'}
              on:click={() => { materialStripMode = 'textures'; craftAudio.play('button') }}
            >
              🧱 Textures
            </button>
            <button
              class="mat-mode-btn"
              class:active={materialStripMode === 'colors'}
              on:click={() => { materialStripMode = 'colors'; craftAudio.play('button') }}
            >
              🖍️ Colors
            </button>
          </div>

          <div class="mat-swatch-scroll" role="group" aria-label="Quick material swatches">
            {#if materialStripMode === 'textures'}
              {#each recentCustomTextures as ctex (ctex.key)}
                <button
                  class="tex-swatch ai-tex-swatch"
                  class:active={selectedTexture === ctex.key && selectedShape !== 'erase'}
                  title={`✨ ${ctex.name} (AI Texture)`}
                  aria-label={ctex.name}
                  on:click={() => selectCustomTexture(ctex, false)}
                >
                  <img src={makeTexturePreviewDataUrl(ctex)} alt="" class="pixel-img" />
                  <span class="ai-dot" aria-hidden="true">✨</span>
                </button>
              {/each}
              {#each quickPresetTextures as preset (preset.id)}
                <button
                  class="tex-swatch"
                  class:active={selectedTexture === preset.id && selectedShape !== 'erase'}
                  title={preset.name}
                  aria-label={preset.name}
                  on:click={() => selectPresetTexture(preset)}
                >
                  <img src={makeTexturePreviewDataUrl(preset)} alt="" class="pixel-img" />
                </button>
              {/each}
            {:else}
              {#each PALETTE_SWATCHES as colorIdx}
                <button
                  class="swatch"
                  class:active={!selectedTexture && selectedColor === colorIdx && selectedShape !== 'erase'}
                  style="background-image: url('{makeTexturePreviewDataUrl(buildCrayonTextureDef(colorIdx))}')"
                  title={`${COLOR_NAMES[colorIdx]} Crayon`}
                  aria-label={`${COLOR_NAMES[colorIdx]} Crayon`}
                  on:click={() => selectColor(colorIdx)}
                ></button>
              {/each}
            {/if}
          </div>

          <div class="mat-right-group">
            <span class="using-badge" data-testid="using-material-badge" title={`Currently painting with ${activeMaterialLabel}`}>
              <img src={activeMaterialThumb} alt="" class="using-thumb pixel-img" />
              <span class="using-text">Using: {activeMaterialLabel}</span>
            </span>

            <button
              class="all-tex-btn"
              data-testid="open-texture-studio"
              on:click={() => openTextureModal('presets')}
            >
              🎨 All &amp; AI Textures
            </button>
          </div>
        </div>

        <div class="mc-hotbar" role="toolbar" aria-label="3D Shape Hotbar">
          {#each HOTBAR_ITEMS as item}
            <button
              class="mc-slot"
              class:active={selectedShape === item.id}
              class:erase-slot={item.id === 'erase'}
              title={`${item.label} (${item.key})`}
              on:click={() => selectShape(item.id)}
            >
              <span class="slot-key">{item.key}</span>
              <span class="slot-icon" aria-hidden="true">{@html hotbarIcons[item.id]}</span>
              <span class="slot-label">{item.short}</span>
            </button>
          {/each}
        </div>
      </div>
    {:else}
      <!-- PLAY MODE HUD -->
      <div class="play-hud-top">
        <div class="hud-stats">
          <span class="hud-pill realm-badge">{activeRealmInfo.emoji} {activeRealmInfo.label}</span>
          <span class="hud-pill">⚡ {hudSpeed} km/h</span>
          {#if activeRealm === 'air' || activeRealm === 'space'}
            <span class="hud-pill">☁️ Alt {hudAlt}m</span>
          {/if}
          <span class="hud-pill ring-pill">⭕ {hudRings} / {hudTotalRings}</span>
        </div>

        <div class="hud-actions">
          <button class="hud-btn" on:click={resetPlayPosition}>↺ Reset</button>
          <button class="hud-btn back-build" on:click={enterBuildMode}>🔁 Back to Build</button>
        </div>
      </div>

      <!-- COMPACT MINECRAFT WORLD TOOL PILL BAR -->
      <div class="voxel-tool-dock">
        <div class="voxel-tool-bar" role="toolbar" aria-label="Minecraft World Tools">
          <button
            class="vtool-btn"
            class:active={playTool === 'break'}
            on:click={() => setPlayTool('break')}
            title="Click or tap world blocks to mine and break them"
          >
            ⛏️ Break
          </button>
          <button
            class="vtool-btn"
            class:active={playTool === 'place'}
            on:click={() => setPlayTool('place')}
            title="Click or tap world faces to place voxel blocks"
          >
            🧱 Place
          </button>
          <button
            class="vtool-btn"
            class:active={playTool === 'drive'}
            on:click={() => setPlayTool('drive')}
            title="Free look and drive without editing world blocks"
          >
            🎮 Drive
          </button>
          <span class="vtool-badge" data-testid="broken-count" title="World blocks broken">
            ⛏️ {brokenCount}
          </span>
          <button
            class="vtool-btn reset-world-btn"
            on:click={resetCurrentVoxelWorld}
            title="Restore all broken and placed world blocks"
          >
            🔄 Reset World
          </button>
        </div>

        {#if playTool === 'place'}
          <div class="voxel-mat-bar" role="group" aria-label="World Block Materials">
            {#each PLACEABLE_VOXEL_TYPES as mat}
              <button
                class="vmat-chip"
                class:active={selectedVoxelType === mat.id}
                on:click={() => setPlaceVoxelType(mat.id)}
              >
                <span class="vmat-dot" style="background: {mat.swatch}"></span>
                {mat.label}
              </button>
            {/each}
          </div>
        {/if}
      </div>

      {#if allRingsBanner}
        <div class="clear-banner">🏆 Course Complete! You flew through every ring!</div>
      {/if}

      <!-- ERGONOMIC TRANSLUCENT IPAD / TOUCH CONTROLS -->
      <div class="touch-controls">
        <div class="touch-pad-left">
          <button
            class="touch-btn"
            on:pointerdown={(e) => setTouch('left', true, e)}
            on:pointerup={(e) => setTouch('left', false, e)}
            on:pointerleave={(e) => setTouch('left', false, e)}
            on:pointercancel={(e) => setTouch('left', false, e)}
            aria-label="Turn Left"
          >⬅️</button>
          <button
            class="touch-btn"
            on:pointerdown={(e) => setTouch('right', true, e)}
            on:pointerup={(e) => setTouch('right', false, e)}
            on:pointerleave={(e) => setTouch('right', false, e)}
            on:pointercancel={(e) => setTouch('right', false, e)}
            aria-label="Turn Right"
          >➡️</button>
        </div>

        <div class="play-keys-hint">
          {#if playTool === 'break'}
            Tap block to Break · Drag to Look · {activeRealm === 'air' || activeRealm === 'space' ? 'WASD + Q/E Fly' : 'WASD Drive'}
          {:else if playTool === 'place'}
            Tap face to Place · Right-Click Break · {activeRealm === 'air' || activeRealm === 'space' ? 'WASD + Q/E Fly' : 'WASD Drive'}
          {:else if activeRealm === 'air' || activeRealm === 'space'}
            WASD / Arrows · Q/E Climb/Dive · Space Boost
          {:else}
            WASD / Arrows to Drive · Space Jump/Boost
          {/if}
        </div>

        <div class="touch-pad-right">
          <button
            class="touch-btn brake-btn"
            on:pointerdown={(e) => setTouch(activeRealm === 'air' || activeRealm === 'space' ? 'down' : 'backward', true, e)}
            on:pointerup={(e) => setTouch(activeRealm === 'air' || activeRealm === 'space' ? 'down' : 'backward', false, e)}
            on:pointerleave={(e) => setTouch(activeRealm === 'air' || activeRealm === 'space' ? 'down' : 'backward', false, e)}
            on:pointercancel={(e) => setTouch(activeRealm === 'air' || activeRealm === 'space' ? 'down' : 'backward', false, e)}
          >
            {activeRealm === 'air' || activeRealm === 'space' ? '⬇️ Dive' : '⬇️ Brake'}
          </button>
          <button
            class="touch-btn jump-btn"
            on:pointerdown={(e) => { setTouch('up', true, e); setTouch('boost', true, e) }}
            on:pointerup={(e) => { setTouch('up', false, e); setTouch('boost', false, e) }}
            on:pointerleave={(e) => { setTouch('up', false, e); setTouch('boost', false, e) }}
            on:pointercancel={(e) => { setTouch('up', false, e); setTouch('boost', false, e) }}
          >
            {activeRealm === 'air' || activeRealm === 'space' ? '⬆️ Climb' : '🚀 Jump'}
          </button>
          <button
            class="touch-btn gas-btn"
            on:pointerdown={(e) => setTouch('forward', true, e)}
            on:pointerup={(e) => setTouch('forward', false, e)}
            on:pointerleave={(e) => setTouch('forward', false, e)}
            on:pointercancel={(e) => setTouch('forward', false, e)}
          >
            🔥 Gas
          </button>
        </div>
      </div>
    {/if}

    {#if toastMsg}
      <div class="toast-pill" role="status" aria-live="polite">{toastMsg}</div>
    {/if}
  </div>

  <!-- TEXTURE STUDIO MODAL (24 PRESETS + DEEPSEEK AI + SHARED COMMUNITY) -->
  {#if showTextureModal}
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Textures and AI Studio">
      <div class="modal-card tex-studio-modal">
        <div class="modal-head">
          <div class="tex-head-title">
            <h2>🎨 Textures &amp; AI Studio</h2>
            <span class="tex-head-using">
              <img src={activeMaterialThumb} alt="" class="using-thumb pixel-img" />
              Using: {activeMaterialLabel}
            </span>
          </div>
          <button class="close-x" on:click={() => (showTextureModal = false)} aria-label="Close">✕</button>
        </div>

        <!-- DeepSeek AI 16x16 Texture Creator -->
        <div class="tex-ai-creator">
          <div class="tex-ai-preview-box">
            <img
              src={makeTexturePreviewDataUrl(latestCreatedTexture || activeTexDef)}
              alt="16x16 Pixel Texture Preview"
              class="tex-ai-big-preview pixel-img"
            />
            <span class="tex-ai-size-tag">16×16 PX</span>
          </div>

          <div class="tex-ai-controls">
            <form class="tex-ai-form" on:submit|preventDefault={runAiTextureCreate}>
              <input
                class="ai-input tex-prompt-input"
                type="text"
                placeholder='Describe a block texture (e.g. "emerald dragon scales", "cheese")...'
                bind:value={texPrompt}
                maxlength="100"
                aria-label="AI texture prompt"
              />
              <button class="ai-go-btn tex-ask-btn" type="submit" disabled={texAiLoading}>
                {texAiLoading ? '⏳ Painting…' : '✨ Ask DeepSeek'}
              </button>
            </form>

            <div class="tex-quick-chips">
              {#each QUICK_TEXTURE_PROMPTS as chip}
                <button
                  type="button"
                  class="tex-qchip"
                  on:click={() => pickQuickTexturePrompt(chip)}
                >
                  {chip.label}
                </button>
              {/each}
            </div>

            {#if texAiStatus}
              <div class="tex-ai-status" role="status">{texAiStatus}</div>
            {/if}
          </div>
        </div>

        <!-- Studio Tabs -->
        <div class="drawer-tabs tex-studio-tabs">
          <button
            class="dtab"
            class:active={texModalTab === 'presets'}
            on:click={() => switchTexModalTab('presets')}
          >
            🧱 Presets ({TEXTURE_PRESETS.length})
          </button>
          <button
            class="dtab"
            class:active={texModalTab === 'community'}
            on:click={() => switchTexModalTab('community')}
          >
            🌐 Shared AI Textures ({mergedCommunityTextures.length})
          </button>
        </div>

        {#if texModalTab === 'presets'}
          <div class="tex-cat-pills">
            {#each ['All', ...TEXTURE_CATEGORIES] as cat}
              <button
                class="hint-pill"
                class:active={presetCategoryFilter === cat}
                on:click={() => (presetCategoryFilter = cat)}
              >
                {cat === 'All' ? '✨ All (24)' : cat}
              </button>
            {/each}
          </div>

          <div class="tex-presets-scroll">
            {#each presetsByCategory as group (group.category)}
              <div class="tex-cat-section">
                <h3 class="tex-cat-heading">{group.category}</h3>
                <div class="tex-preset-grid">
                  {#each group.items as preset (preset.id)}
                    <button
                      class="tex-preset-card"
                      class:active={selectedTexture === preset.id}
                      on:click={() => {
                        selectPresetTexture(preset)
                        showToast(`🧱 Using ${preset.name}!`, 1600)
                      }}
                    >
                      <img src={makeTexturePreviewDataUrl(preset)} alt={preset.name} class="preset-card-img pixel-img" />
                      <span class="preset-card-name">{preset.name}</span>
                      {#if selectedTexture === preset.id}
                        <span class="preset-active-pill">✓ Active</span>
                      {/if}
                    </button>
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        {:else}
          <div class="community-tex-bar">
            <div class="comm-sort-group">
              <button
                class="hint-pill"
                class:active={communitySort === 'newest'}
                on:click={() => { communitySort = 'newest'; loadCommunityTextureFeed() }}
              >
                🕒 Newest
              </button>
              <button
                class="hint-pill"
                class:active={communitySort === 'likes'}
                on:click={() => { communitySort = 'likes'; loadCommunityTextureFeed() }}
              >
                ❤️ Most Liked
              </button>
            </div>

            <form class="comm-search-form" on:submit|preventDefault={loadCommunityTextureFeed}>
              <input
                class="comm-search-input"
                type="text"
                placeholder="Search shared AI textures…"
                bind:value={communityQuery}
                aria-label="Search shared AI textures"
              />
              <button class="small-btn" type="submit">🔍</button>
            </form>
          </div>

          {#if communityLoading}
            <div class="empty-note">🌐 Loading Shared AI Texture Library…</div>
          {:else if mergedCommunityTextures.length === 0}
            <div class="empty-note">
              {communityOffline
                ? 'Shared library is offline right now — type any idea above and tap "✨ Ask DeepSeek" to paint your own 16×16 texture!'
                : 'No matching AI textures yet — create the first one above with ✨ Ask DeepSeek!'}
            </div>
          {:else}
            <div class="comm-tex-grid">
              {#each mergedCommunityTextures as tex (tex.key)}
                <div class="comm-tex-card" class:active={selectedTexture === tex.key}>
                  <div class="comm-tex-top">
                    <img src={makeTexturePreviewDataUrl(tex)} alt={tex.name} class="comm-card-img pixel-img" />
                    <div class="comm-tex-meta">
                      <div class="comm-tex-name">{tex.name}</div>
                      <div class="comm-tex-prompt">"{tex.prompt}"</div>
                      <div class="comm-tex-author">
                        by {tex.author} · 🧱 {tex.uses || 0} uses
                      </div>
                    </div>
                  </div>
                  <div class="comm-tex-actions">
                    <button
                      class="bp-btn like"
                      class:liked={tex.liked}
                      on:click={() => toggleLikeTexture(tex)}
                      title="Like texture"
                    >
                      {tex.liked ? '❤️' : '🤍'} {tex.likes || 0}
                    </button>
                    <button
                      class="bp-btn play use-tex-btn"
                      on:click={() => selectCustomTexture(tex, true)}
                    >
                      {selectedTexture === tex.key ? '✓ Using' : '🎨 Use Texture'}
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        {/if}
      </div>
    </div>
  {/if}

  <!-- AI BUILDER MODAL -->
  {#if showAiModal}
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="AI 3D Builder">
      <div class="modal-card ai-modal">
        <div class="modal-head">
          <h2>✨ AI 3D Builder</h2>
          <button class="close-x" on:click={() => (showAiModal = false)} aria-label="Close">✕</button>
        </div>

        <p class="modal-sub">
          Describe anything to build in 3D — or ask to upgrade your current creation!
        </p>

        <div class="ai-mode-row">
          <button
            class="seg-btn"
            class:active={aiMode === 'replace'}
            on:click={() => (aiMode = 'replace')}
          >
            🆕 Replace Build
          </button>
          <button
            class="seg-btn"
            class:active={aiMode === 'edit'}
            on:click={() => (aiMode = 'edit')}
          >
            🛠️ Edit / Add to Current
          </button>
        </div>

        <form class="ai-form" on:submit|preventDefault={runAiBuild}>
          <input
            class="ai-input"
            type="text"
            placeholder={aiMode === 'edit' ? 'e.g. add wings and orange thrusters...' : 'e.g. red race car, pirate ship, treehouse...'}
            bind:value={aiPrompt}
            maxlength="140"
          />
          <button class="ai-go-btn" type="submit" disabled={aiLoading}>
            {aiLoading ? '⏳ Building…' : '✨ Build 3D!'}
          </button>
        </form>

        <div class="realm-hint-row">
          <span class="hint-label">Realm:</span>
          {#each ['auto', 'building', 'land', 'sea', 'air', 'space'] as r}
            <button
              class="hint-pill"
              class:active={aiRealmHint === r}
              on:click={() => (aiRealmHint = r)}
            >
              {r === 'auto' ? '✨ Auto' : `${REALM_INFO[r].emoji} ${REALM_INFO[r].label}`}
            </button>
          {/each}
        </div>

        <div class="quick-chips">
          {#each QUICK_AI_PROMPTS as chip}
            <button class="quick-chip" on:click={() => pickQuickPrompt(chip)}>
              {chip.label}
            </button>
          {/each}
        </div>

        {#if aiStatusMsg}
          <div class="ai-status">{aiStatusMsg}</div>
        {/if}
      </div>
    </div>
  {/if}

  <!-- WORLD & PRESETS DRAWER -->
  {#if showWorldDrawer}
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="World and Presets">
      <div class="modal-card world-modal">
        <div class="modal-head">
          <h2>📦 World &amp; Blueprints</h2>
          <button class="close-x" on:click={() => (showWorldDrawer = false)} aria-label="Close">✕</button>
        </div>

        <div class="drawer-tabs">
          <button class="dtab" class:active={drawerTab === 'featured'} on:click={() => (drawerTab = 'featured')}>
            ⭐ Featured ({PRESET_BLUEPRINTS.length})
          </button>
          <button class="dtab" class:active={drawerTab === 'mine'} on:click={() => (drawerTab = 'mine')}>
            💾 My Builds ({state.savedBuilds.length})
          </button>
          <button class="dtab" class:active={drawerTab === 'online'} on:click={() => { drawerTab = 'online'; loadOnlineFeed() }}>
            🌍 Online World
          </button>
        </div>

        <div class="share-toolbar">
          <button class="small-btn primary" on:click={saveToMyBuilds}>💾 Save Current</button>
          <button class="small-btn accent" on:click={publishCurrentOnline} disabled={publishBusy}>
            {publishBusy ? '⏳ Publishing…' : '🌍 Publish Online'}
          </button>
          <button class="small-btn" on:click={copyShareCode}>📋 Copy Share Code</button>
        </div>

        {#if copiedShareCode}
          <div class="share-code-box">
            <input readonly value={copiedShareCode} on:focus={(e) => e.target.select()} aria-label="Generated share code" />
          </div>
        {/if}

        <div class="import-row">
          <input
            class="import-input"
            bind:value={shareCodeInput}
            placeholder="Paste EDITCRAFT1:... share code"
            aria-label="Import share code"
          />
          <button class="small-btn" on:click={importShareCode}>📥 Import</button>
        </div>

        <div class="blueprint-grid">
          {#if drawerTab === 'featured'}
            {#each PRESET_BLUEPRINTS as bp}
              <div class="bp-card">
                <div class="bp-top">
                  <span class="bp-emoji">{bp.emoji}</span>
                  <div class="bp-meta">
                    <div class="bp-name">{bp.name}</div>
                    <div class="bp-sub">{REALM_INFO[bp.realm]?.emoji} {REALM_INFO[bp.realm]?.label} · {bp.blocks.length} blocks</div>
                  </div>
                </div>
                <p class="bp-desc">{bp.description}</p>
                <div class="bp-actions">
                  <button class="bp-btn edit" on:click={() => loadBlueprint(bp, false)}>✏️ Edit</button>
                  <button class="bp-btn play" on:click={() => loadBlueprint(bp, true)}>
                    ▶ {REALM_INFO[bp.realm]?.playLabel || 'Play'}
                  </button>
                </div>
              </div>
            {/each}
          {:else if drawerTab === 'mine'}
            {#if state.savedBuilds.length === 0}
              <div class="empty-note">No saved builds yet — tap "💾 Save Current" above to save your creation!</div>
            {:else}
              {#each state.savedBuilds as bp}
                <div class="bp-card">
                  <div class="bp-top">
                    <span class="bp-emoji">{REALM_INFO[bp.realm]?.emoji || '🧱'}</span>
                    <div class="bp-meta">
                      <div class="bp-name">{bp.name}</div>
                      <div class="bp-sub">{REALM_INFO[bp.realm]?.label || 'Build'} · {bp.blocks.length} blocks</div>
                    </div>
                  </div>
                  <div class="bp-actions">
                    <button class="bp-btn edit" on:click={() => loadBlueprint(bp, false)}>✏️ Edit</button>
                    <button class="bp-btn play" on:click={() => loadBlueprint(bp, true)}>▶ Play</button>
                    <button class="bp-btn del" on:click={() => deleteMyBuild(bp.id)} aria-label="Delete">🗑️</button>
                  </div>
                </div>
              {/each}
            {/if}
          {:else}
            {#if onlineLoading}
              <div class="empty-note">🌍 Loading EditCraft Online World…</div>
            {:else if onlineOffline}
              <div class="empty-note">EditCraft Online World is offline right now — enjoy all 8 Featured blueprints, AI Smart Builder, and Share Codes!</div>
            {:else if onlineBuilds.length === 0}
              <div class="empty-note">No online builds yet — be the first to publish yours!</div>
            {:else}
              {#each onlineBuilds as bp}
                <div class="bp-card">
                  <div class="bp-top">
                    <span class="bp-emoji">{REALM_INFO[bp.realm]?.emoji || '🧱'}</span>
                    <div class="bp-meta">
                      <div class="bp-name">{bp.name}</div>
                      <div class="bp-sub">by {bp.author} · {bp.blocks.length} blocks</div>
                    </div>
                  </div>
                  <div class="bp-actions">
                    <button class="bp-btn edit" on:click={() => loadBlueprint(bp, false)}>✏️ Edit</button>
                    <button class="bp-btn play" on:click={() => loadBlueprint(bp, true)}>▶ Play</button>
                    <button class="bp-btn like" class:liked={bp.likedByMe} on:click={() => toggleLikeOnline(bp)}>
                      {bp.likedByMe ? '❤️' : '🤍'} {bp.likes}
                    </button>
                    {#if bp.isMine}
                      <button class="bp-btn del" on:click={() => deleteOnlineItem(bp)} aria-label="Delete">🗑️</button>
                    {/if}
                  </div>
                </div>
              {/each}
            {/if}
          {/if}
        </div>
      </div>
    </div>
  {/if}
</section>

<style>
  @font-face {
    font-family: 'Pixelify Sans';
    src: url('../assets/fonts/PixelifySans-Bold.ttf') format('truetype');
    font-weight: 700;
    font-style: normal;
    font-display: swap;
  }

  .craft-shell {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: min(82vh, 760px);
    min-height: 540px;
    border-radius: 1.4rem;
    overflow: hidden;
    background: #0f172a;
    border: 4px solid #ffffff;
    box-shadow: 0 18px 42px rgba(15, 23, 42, 0.22);
    font-family: 'Pixelify Sans', system-ui, -apple-system, sans-serif;
    user-select: none;
    text-align: left;
  }

  .craft-shell.standalone {
    width: 100%;
    height: 100%;
    min-height: 0;
    max-height: none;
    margin: 0;
    border: none;
    border-radius: 0;
    box-shadow: none;
  }

  .action-btn.fs-btn {
    background: linear-gradient(135deg, #334155, #1e293b);
    border-color: #94a3b8;
    color: #f8fafc;
    padding: 0.34rem 0.62rem;
    font-size: 0.86rem;
    white-space: nowrap;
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
  .action-btn.fs-btn:hover {
    background: linear-gradient(135deg, #475569, #334155);
    border-color: #38bdf8;
  }
  .action-btn.fs-btn.active {
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    border-color: #e0e7ff;
    color: #ffffff;
  }

  /* ---------- Top Bar ---------- */
  .top-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.35rem;
    padding: 0.44rem 0.55rem;
    background: linear-gradient(90deg, #1e293b 0%, #0f172a 100%);
    border-bottom: 3px solid #334155;
    z-index: 10;
  }

  .realm-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .realm-tab {
    border: 2px solid #475569;
    background: #1e293b;
    color: #e2e8f0;
    border-radius: 0.7rem;
    padding: 0.32rem 0.56rem;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.88rem;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.24rem;
    transition: transform 0.1s ease, background 0.15s ease;
  }
  .realm-tab:hover {
    background: #334155;
  }
  .realm-tab.active {
    background: #10b981;
    border-color: #ecfdf5;
    color: #ffffff;
    box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.4);
  }
  .realm-tab.land.active { background: #f97316; }
  .realm-tab.sea.active { background: #0284c7; }
  .realm-tab.air.active { background: #38bdf8; color: #0f172a; }
  .realm-tab.space.active { background: #6366f1; }

  .top-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }

  .action-btn {
    border: 2px solid #ffffff;
    border-radius: 0.75rem;
    padding: 0.38rem 0.75rem;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.9rem;
    color: #ffffff;
    cursor: pointer;
    box-shadow: 0 3px 0 rgba(0, 0, 0, 0.35);
    transition: transform 0.1s ease;
  }
  .action-btn:active { transform: translateY(2px); }
  .ai-btn {
    background: linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%);
  }
  .world-btn {
    background: linear-gradient(135deg, #0284c7 0%, #06b6d4 100%);
  }

  .mini-tools {
    display: inline-flex;
    gap: 0.24rem;
  }

  .icon-btn {
    width: 2.05rem;
    height: 2.05rem;
    border-radius: 0.55rem;
    border: 2px solid #475569;
    background: #334155;
    color: #ffffff;
    font-size: 0.95rem;
    cursor: pointer;
    display: grid;
    place-items: center;
  }
  .icon-btn:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }
  .icon-btn.danger:hover {
    background: #dc2626;
    border-color: #fca5a5;
  }

  /* ---------- 3D Stage ---------- */
  .stage-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: #7dd3fc;
  }

  .stage-canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: crosshair;
  }

  /* ---------- Build HUD ---------- */
  .build-info-bar {
    position: absolute;
    top: 0.6rem;
    left: 0.65rem;
    right: 0.65rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    pointer-events: none;
  }
  .build-info-bar > * {
    pointer-events: auto;
  }

  .craft-name-input {
    width: 10.5rem;
    border: 2px solid #1e293b;
    border-radius: 0.7rem;
    padding: 0.32rem 0.6rem;
    background: rgba(255, 255, 255, 0.92);
    color: #0f172a;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.95rem;
    box-shadow: 0 3px 8px rgba(15, 23, 42, 0.16);
  }

  .pill-chip {
    background: rgba(15, 23, 42, 0.78);
    color: #f8fafc;
    border: 2px solid rgba(255, 255, 255, 0.35);
    border-radius: 999px;
    padding: 0.26rem 0.65rem;
    font-size: 0.84rem;
  }
  .ai-chip {
    background: linear-gradient(135deg, #7c3aed, #db2777);
    border-color: #fde68a;
  }

  .pill-cta {
    border: 2px solid #ffffff;
    border-radius: 999px;
    padding: 0.3rem 0.78rem;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.86rem;
    color: #ffffff;
    cursor: pointer;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.25);
  }
  .launch-cta {
    background: linear-gradient(135deg, #16a34a, #10b981);
  }
  .town-cta {
    background: linear-gradient(135deg, #d97706, #f59e0b);
  }

  .build-hint-pill {
    position: absolute;
    top: 3.35rem;
    left: 0.65rem;
    background: rgba(15, 23, 42, 0.56);
    color: #f1f5f9;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.74rem;
    font-weight: 600;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    pointer-events: none;
  }

  /* ---------- Minecraft Bottom Hotbar ---------- */
  .bottom-dock {
    position: absolute;
    left: 0.5rem;
    right: 0.5rem;
    bottom: 0.5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.38rem;
    pointer-events: none;
  }

  .material-strip {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.36rem;
    max-width: 100%;
    padding: 0.26rem 0.46rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.86);
    border: 2px solid rgba(255, 255, 255, 0.36);
    backdrop-filter: blur(6px);
    box-shadow: 0 6px 16px rgba(15, 23, 42, 0.35);
    pointer-events: auto;
  }

  .mat-mode-toggle {
    display: inline-flex;
    background: rgba(30, 41, 59, 0.95);
    border: 1.5px solid #475569;
    border-radius: 999px;
    padding: 2px;
    gap: 2px;
  }

  .mat-mode-btn {
    border: none;
    border-radius: 999px;
    padding: 0.22rem 0.56rem;
    background: transparent;
    color: #cbd5e1;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.76rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .mat-mode-btn.active {
    background: #10b981;
    color: #ffffff;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  }

  .mat-swatch-scroll {
    display: flex;
    align-items: center;
    gap: 0.24rem;
    flex: 1 1 auto;
    min-width: 0;
    max-width: 440px;
    overflow-x: auto;
    padding: 2px 4px;
    scrollbar-width: none;
  }
  .mat-swatch-scroll::-webkit-scrollbar {
    display: none;
  }

  .pixel-img {
    image-rendering: pixelated;
    image-rendering: crisp-edges;
  }

  .tex-swatch {
    position: relative;
    flex: 0 0 auto;
    width: 1.82rem;
    height: 1.82rem;
    padding: 0;
    border-radius: 0.36rem;
    border: 2px solid #475569;
    background: #1e293b;
    cursor: pointer;
    overflow: hidden;
    transition: transform 0.1s ease, border-color 0.12s ease;
  }
  .tex-swatch:hover {
    transform: scale(1.12);
    border-color: #e2e8f0;
  }
  .tex-swatch.active {
    transform: scale(1.16);
    border-color: #ffffff;
    box-shadow: 0 0 0 2.5px #facc15;
  }
  .tex-swatch img {
    width: 100%;
    height: 100%;
    display: block;
  }
  .ai-tex-swatch {
    border-color: #a855f7;
  }
  .ai-dot {
    position: absolute;
    right: -1px;
    bottom: -2px;
    font-size: 0.58rem;
    line-height: 1;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.85));
  }

  .swatch {
    flex: 0 0 auto;
    width: 1.65rem;
    height: 1.65rem;
    border-radius: 0.36rem;
    border: 2px solid rgba(15, 23, 42, 0.85);
    background-size: 100% 100%;
    image-rendering: pixelated;
    cursor: pointer;
    transition: transform 0.1s ease;
    box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.22);
  }
  .swatch:hover { transform: scale(1.14); }
  .swatch.active {
    transform: scale(1.18);
    border-color: #ffffff;
    box-shadow: 0 0 0 2.5px #facc15;
  }

  .mat-right-group {
    display: inline-flex;
    align-items: center;
    gap: 0.34rem;
  }

  .using-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.34rem;
    padding: 0.2rem 0.56rem;
    border-radius: 999px;
    background: rgba(30, 41, 59, 0.96);
    border: 1.5px solid #facc15;
    color: #fef08a;
    font-size: 0.76rem;
    white-space: nowrap;
  }
  .using-thumb {
    width: 1.05rem;
    height: 1.05rem;
    border-radius: 0.2rem;
    border: 1px solid rgba(255, 255, 255, 0.7);
    flex: 0 0 auto;
  }

  .all-tex-btn {
    border: 2px solid #ffffff;
    border-radius: 999px;
    padding: 0.24rem 0.7rem;
    background: linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%);
    color: #ffffff;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.78rem;
    cursor: pointer;
    white-space: nowrap;
    box-shadow: 0 2px 8px rgba(139, 92, 246, 0.45);
  }
  .all-tex-btn:hover {
    filter: brightness(1.08);
  }

  .mc-hotbar {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    max-width: 100%;
    overflow-x: auto;
    padding: 0.3rem 0.36rem;
    border-radius: 0.85rem;
    background: rgba(30, 41, 59, 0.92);
    border: 3px solid #64748b;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45), inset 0 2px 0 rgba(255, 255, 255, 0.15);
    pointer-events: auto;
    scrollbar-width: thin;
  }

  .mc-slot {
    position: relative;
    flex: 0 0 auto;
    width: 3.2rem;
    height: 3.45rem;
    border-radius: 0.48rem;
    border: 2px solid #475569;
    background: linear-gradient(180deg, #475569 0%, #334155 100%);
    box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 0.15rem;
    cursor: pointer;
    color: #f8fafc;
    font-family: 'Pixelify Sans', sans-serif;
    transition: transform 0.08s ease;
  }
  .mc-slot:hover {
    border-color: #cbd5e1;
    transform: translateY(-2px);
  }
  .mc-slot.active {
    border: 3px solid #facc15;
    background: linear-gradient(180deg, #64748b 0%, #475569 100%);
    box-shadow: 0 0 0 2px #ffffff, 0 0 14px rgba(250, 204, 21, 0.75);
    transform: translateY(-3px);
  }
  .mc-slot.erase-slot {
    background: linear-gradient(180deg, #7f1d1d 0%, #450a0a 100%);
    border-color: #ef4444;
  }
  .slot-key {
    position: absolute;
    top: 2px;
    left: 4px;
    font-size: 0.62rem;
    color: #cbd5e1;
    line-height: 1;
  }
  .slot-icon {
    width: 2.05rem;
    height: 2.05rem;
    display: grid;
    place-items: center;
  }
  .slot-icon :global(svg) {
    width: 100%;
    height: 100%;
  }
  .slot-label {
    font-size: 0.66rem;
    line-height: 1;
    margin-top: 1px;
    white-space: nowrap;
  }

  /* ---------- Play HUD ---------- */
  .play-hud-top {
    position: absolute;
    top: 0.65rem;
    left: 0.7rem;
    right: 0.7rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    pointer-events: none;
  }
  .hud-stats, .hud-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    pointer-events: auto;
  }

  .hud-pill {
    background: rgba(15, 23, 42, 0.78);
    color: #ffffff;
    border: 2px solid rgba(255, 255, 255, 0.35);
    border-radius: 999px;
    padding: 0.32rem 0.75rem;
    font-size: 0.92rem;
    backdrop-filter: blur(4px);
  }
  .ring-pill {
    border-color: #facc15;
    color: #fef08a;
  }
  .hud-btn {
    border: 2px solid #ffffff;
    border-radius: 999px;
    padding: 0.35rem 0.85rem;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.9rem;
    color: #ffffff;
    background: rgba(30, 41, 59, 0.88);
    cursor: pointer;
  }
  .hud-btn.back-build {
    background: linear-gradient(135deg, #10b981, #059669);
  }

  /* ---------- Minecraft World Tool Pill Bar ---------- */
  .voxel-tool-dock {
    position: absolute;
    top: 3.35rem;
    left: 0.7rem;
    right: 0.7rem;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.35rem;
    pointer-events: none;
    z-index: 8;
  }

  .voxel-tool-bar {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.32rem;
    padding: 0.28rem 0.38rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.8);
    border: 2px solid rgba(255, 255, 255, 0.35);
    backdrop-filter: blur(6px);
    pointer-events: auto;
    box-shadow: 0 6px 16px rgba(15, 23, 42, 0.28);
  }

  .vtool-btn {
    border: 2px solid transparent;
    border-radius: 999px;
    padding: 0.24rem 0.66rem;
    background: rgba(51, 65, 85, 0.82);
    color: #f1f5f9;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.82rem;
    cursor: pointer;
    transition: transform 0.08s ease, background 0.12s ease;
  }
  .vtool-btn:hover {
    background: rgba(71, 85, 105, 0.95);
  }
  .vtool-btn.active {
    background: linear-gradient(135deg, #f59e0b, #ea580c);
    border-color: #fef08a;
    color: #ffffff;
    box-shadow: 0 0 10px rgba(250, 204, 21, 0.55);
  }
  .vtool-btn.reset-world-btn {
    background: rgba(30, 41, 59, 0.9);
    border-color: rgba(148, 163, 184, 0.5);
  }
  .vtool-btn.reset-world-btn:hover {
    background: #334155;
    border-color: #ffffff;
  }

  .vtool-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.22rem 0.58rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.92);
    border: 2px solid #38bdf8;
    color: #bae6fd;
    font-size: 0.8rem;
  }

  .voxel-mat-bar {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.26rem;
    padding: 0.26rem 0.42rem;
    border-radius: 0.85rem;
    background: rgba(15, 23, 42, 0.84);
    border: 2px solid rgba(255, 255, 255, 0.35);
    backdrop-filter: blur(6px);
    pointer-events: auto;
  }

  .vmat-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    border: 2px solid #475569;
    border-radius: 999px;
    padding: 0.18rem 0.52rem;
    background: #1e293b;
    color: #e2e8f0;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.76rem;
    cursor: pointer;
  }
  .vmat-chip:hover {
    border-color: #cbd5e1;
  }
  .vmat-chip.active {
    border-color: #facc15;
    background: #334155;
    color: #fef08a;
    box-shadow: 0 0 8px rgba(250, 204, 21, 0.45);
  }
  .vmat-dot {
    width: 0.68rem;
    height: 0.68rem;
    border-radius: 0.18rem;
    border: 1px solid rgba(255, 255, 255, 0.6);
    display: inline-block;
  }

  .clear-banner {
    position: absolute;
    top: 6.4rem;
    left: 50%;
    transform: translateX(-50%);
    background: linear-gradient(135deg, #f59e0b, #eab308);
    color: #1e293b;
    border: 3px solid #ffffff;
    border-radius: 999px;
    padding: 0.45rem 1.2rem;
    font-size: 1.02rem;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.3);
  }

  /* ---------- Play Touch Controls ---------- */
  .touch-controls {
    position: absolute;
    left: 0.75rem;
    right: 0.75rem;
    bottom: 0.75rem;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.5rem;
    pointer-events: none;
  }

  .touch-pad-left, .touch-pad-right {
    display: flex;
    gap: 0.45rem;
    pointer-events: auto;
  }

  .touch-btn {
    min-width: 3.8rem;
    height: 3.6rem;
    padding: 0 0.8rem;
    border-radius: 1rem;
    border: 2.5px solid rgba(255, 255, 255, 0.7);
    background: rgba(15, 23, 42, 0.55);
    color: #ffffff;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 1rem;
    backdrop-filter: blur(5px);
    cursor: pointer;
    touch-action: none;
  }
  .touch-btn:active {
    transform: scale(0.94);
    background: rgba(15, 23, 42, 0.82);
  }
  .gas-btn {
    background: rgba(234, 88, 12, 0.78);
  }
  .jump-btn {
    background: rgba(14, 165, 233, 0.78);
  }

  .play-keys-hint {
    background: rgba(15, 23, 42, 0.62);
    color: #e2e8f0;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.76rem;
    font-weight: 600;
    padding: 0.28rem 0.75rem;
    border-radius: 999px;
  }

  /* ---------- Toast ---------- */
  .toast-pill {
    position: absolute;
    bottom: 8.65rem;
    left: 50%;
    transform: translateX(-50%);
    background: #0f172a;
    color: #fef08a;
    border: 2.5px solid #facc15;
    border-radius: 999px;
    padding: 0.4rem 1.05rem;
    font-size: 0.92rem;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
    z-index: 25;
    pointer-events: none;
    white-space: nowrap;
  }

  /* ---------- Modals ---------- */
  .modal-backdrop {
    position: absolute;
    inset: 0;
    z-index: 40;
    background: rgba(15, 23, 42, 0.64);
    backdrop-filter: blur(4px);
    display: grid;
    place-items: center;
    padding: 0.85rem;
  }

  .modal-card {
    width: min(620px, 100%);
    max-height: 92%;
    overflow-y: auto;
    background: #ffffff;
    color: #1e293b;
    border-radius: 1.35rem;
    border: 4px solid #38bdf8;
    padding: 1rem 1.15rem 1.15rem;
    box-shadow: 0 20px 50px rgba(15, 23, 42, 0.45);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .ai-modal {
    border-color: #a855f7;
  }
  .world-modal {
    width: min(760px, 100%);
  }
  .tex-studio-modal {
    width: min(780px, 100%);
    border-color: #a855f7;
    gap: 0.65rem;
  }

  .tex-head-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.6rem;
  }
  .tex-head-using {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.22rem 0.62rem;
    border-radius: 999px;
    background: #0f172a;
    color: #fef08a;
    border: 2px solid #facc15;
    font-size: 0.8rem;
  }

  .tex-ai-creator {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.68rem;
    border-radius: 1rem;
    background: linear-gradient(135deg, #faf5ff 0%, #eff6ff 100%);
    border: 2px solid #d8b4fe;
  }
  .tex-ai-preview-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.22rem;
    flex: 0 0 auto;
  }
  .tex-ai-big-preview {
    width: 4.2rem;
    height: 4.2rem;
    border-radius: 0.55rem;
    border: 3px solid #1e293b;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.22);
    background: #1e293b;
  }
  .tex-ai-size-tag {
    font-size: 0.68rem;
    color: #6b21a8;
  }
  .tex-ai-controls {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.42rem;
  }
  .tex-ai-form {
    display: flex;
    gap: 0.4rem;
  }
  .tex-prompt-input {
    padding: 0.46rem 0.7rem;
    font-size: 0.9rem;
  }
  .tex-ask-btn {
    padding: 0.46rem 0.9rem;
    font-size: 0.9rem;
  }
  .tex-quick-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .tex-qchip {
    border: 1.5px solid #d8b4fe;
    border-radius: 999px;
    padding: 0.18rem 0.54rem;
    background: #ffffff;
    color: #581c87;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.75rem;
    cursor: pointer;
  }
  .tex-qchip:hover {
    background: #f3e8ff;
    border-color: #9333ea;
  }
  .tex-ai-status {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.82rem;
    font-weight: 700;
    color: #7c3aed;
  }

  .tex-cat-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.32rem;
  }

  .tex-presets-scroll {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }
  .tex-cat-heading {
    margin: 0 0 0.35rem;
    font-size: 0.92rem;
    color: #334155;
  }
  .tex-preset-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 0.45rem;
  }
  .tex-preset-card {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    padding: 0.48rem 0.35rem;
    border-radius: 0.8rem;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    color: #0f172a;
    font-family: 'Pixelify Sans', sans-serif;
    cursor: pointer;
    transition: transform 0.08s ease, border-color 0.12s ease;
  }
  .tex-preset-card:hover {
    border-color: #94a3b8;
    transform: translateY(-2px);
  }
  .tex-preset-card.active {
    border-color: #8b5cf6;
    background: #f5f3ff;
    box-shadow: 0 0 0 2px #c4b5fd;
  }
  .preset-card-img {
    width: 2.75rem;
    height: 2.75rem;
    border-radius: 0.4rem;
    border: 2px solid #1e293b;
  }
  .preset-card-name {
    font-size: 0.76rem;
    text-align: center;
    line-height: 1.15;
  }
  .preset-active-pill {
    font-size: 0.65rem;
    color: #6d28d9;
  }

  .community-tex-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
  }
  .comm-sort-group {
    display: flex;
    gap: 0.3rem;
  }
  .comm-search-form {
    display: flex;
    gap: 0.3rem;
    flex: 1;
    min-width: 200px;
    max-width: 300px;
  }
  .comm-search-input {
    flex: 1;
    border: 2px solid #cbd5e1;
    border-radius: 0.65rem;
    padding: 0.32rem 0.58rem;
    background: #ffffff;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.84rem;
    color: #0f172a;
  }
  .comm-tex-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(225px, 1fr));
    gap: 0.55rem;
  }
  .comm-tex-card {
    border: 2px solid #e2e8f0;
    border-radius: 0.95rem;
    padding: 0.6rem;
    background: #f8fafc;
    display: flex;
    flex-direction: column;
    gap: 0.48rem;
  }
  .comm-tex-card.active {
    border-color: #8b5cf6;
    background: #faf5ff;
  }
  .comm-tex-top {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }
  .comm-card-img {
    width: 3.1rem;
    height: 3.1rem;
    border-radius: 0.45rem;
    border: 2px solid #1e293b;
    flex: 0 0 auto;
  }
  .comm-tex-meta {
    min-width: 0;
    flex: 1;
  }
  .comm-tex-name {
    font-size: 0.92rem;
    color: #0f172a;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .comm-tex-prompt {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.74rem;
    color: #475569;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .comm-tex-author {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.71rem;
    color: #64748b;
  }
  .comm-tex-actions {
    display: flex;
    gap: 0.35rem;
    margin-top: auto;
  }
  .use-tex-btn {
    background: linear-gradient(135deg, #8b5cf6, #7c3aed);
  }

  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .modal-head h2 {
    margin: 0;
    font-size: 1.35rem;
    color: #1e1b4b;
  }
  .close-x {
    width: 2.1rem;
    height: 2.1rem;
    border-radius: 50%;
    border: none;
    background: #e2e8f0;
    color: #0f172a;
    font-size: 1rem;
    cursor: pointer;
  }
  .modal-sub {
    margin: 0;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.9rem;
    color: #475569;
  }

  .ai-mode-row {
    display: flex;
    gap: 0.4rem;
  }
  .seg-btn {
    flex: 1;
    border: 2px solid #cbd5e1;
    border-radius: 0.75rem;
    padding: 0.45rem 0.6rem;
    background: #f8fafc;
    color: #334155;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.9rem;
    cursor: pointer;
  }
  .seg-btn.active {
    background: #7c3aed;
    border-color: #6d28d9;
    color: #ffffff;
  }

  .ai-form {
    display: flex;
    gap: 0.45rem;
  }
  .ai-input {
    flex: 1;
    border: 2.5px solid #cbd5e1;
    border-radius: 0.85rem;
    padding: 0.6rem 0.8rem;
    background: #ffffff;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.98rem;
    color: #0f172a;
  }
  .ai-input:focus {
    outline: none;
    border-color: #8b5cf6;
  }
  .ai-go-btn {
    border: none;
    border-radius: 0.85rem;
    padding: 0.6rem 1.05rem;
    background: linear-gradient(135deg, #8b5cf6, #ec4899);
    color: #ffffff;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 1rem;
    cursor: pointer;
    white-space: nowrap;
  }
  .ai-go-btn:disabled { opacity: 0.6; }

  .realm-hint-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .hint-label {
    font-size: 0.85rem;
    color: #475569;
  }
  .hint-pill {
    border: 2px solid #e2e8f0;
    border-radius: 999px;
    padding: 0.24rem 0.65rem;
    background: #f8fafc;
    color: #334155;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.82rem;
    cursor: pointer;
  }
  .hint-pill.active {
    background: #0ea5e9;
    border-color: #0284c7;
    color: #ffffff;
  }

  .quick-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .quick-chip {
    border: 2px solid #e9d5ff;
    border-radius: 0.75rem;
    padding: 0.38rem 0.72rem;
    background: #faf5ff;
    color: #581c87;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.88rem;
    cursor: pointer;
  }
  .quick-chip:hover {
    background: #f3e8ff;
    border-color: #a855f7;
  }
  .ai-status {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.86rem;
    font-weight: 600;
    color: #7c3aed;
  }

  /* ---------- World Drawer ---------- */
  .drawer-tabs {
    display: flex;
    gap: 0.35rem;
  }
  .dtab {
    flex: 1;
    border: 2px solid #cbd5e1;
    border-radius: 0.75rem;
    padding: 0.45rem;
    background: #f1f5f9;
    color: #334155;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.9rem;
    cursor: pointer;
  }
  .dtab.active {
    background: #0284c7;
    border-color: #0369a1;
    color: #ffffff;
  }

  .share-toolbar, .import-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .small-btn {
    border: 2px solid #cbd5e1;
    border-radius: 0.7rem;
    padding: 0.36rem 0.72rem;
    background: #f8fafc;
    color: #1e293b;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.84rem;
    cursor: pointer;
  }
  .small-btn.primary {
    background: #10b981;
    border-color: #059669;
    color: #ffffff;
  }
  .small-btn.accent {
    background: #6366f1;
    border-color: #4f46e5;
    color: #ffffff;
  }
  .share-code-box input, .import-input {
    flex: 1;
    width: 100%;
    border: 2px solid #cbd5e1;
    border-radius: 0.65rem;
    padding: 0.36rem 0.6rem;
    background: #ffffff;
    color: #0f172a;
    font-family: monospace;
    font-size: 0.8rem;
  }

  .blueprint-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 0.65rem;
  }

  .bp-card {
    border: 2px solid #e2e8f0;
    border-radius: 1rem;
    padding: 0.7rem;
    background: #f8fafc;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }
  .bp-top {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .bp-emoji {
    font-size: 1.7rem;
  }
  .bp-name {
    font-size: 1rem;
    color: #0f172a;
  }
  .bp-sub {
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.76rem;
    color: #64748b;
  }
  .bp-desc {
    margin: 0;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.78rem;
    color: #475569;
    line-height: 1.3;
  }
  .bp-actions {
    display: flex;
    gap: 0.35rem;
    margin-top: auto;
  }
  .bp-btn {
    flex: 1;
    border: none;
    border-radius: 0.65rem;
    padding: 0.4rem 0.5rem;
    font-family: 'Pixelify Sans', sans-serif;
    font-size: 0.84rem;
    cursor: pointer;
  }
  .bp-btn.edit {
    background: #e2e8f0;
    color: #1e293b;
  }
  .bp-btn.play {
    background: #10b981;
    color: #ffffff;
  }
  .bp-btn.like {
    flex: 0 0 auto;
    background: #fee2e2;
    color: #b91c1c;
  }
  .bp-btn.del {
    flex: 0 0 auto;
    background: #fee2e2;
    color: #dc2626;
  }

  .empty-note {
    grid-column: 1 / -1;
    padding: 1.4rem;
    text-align: center;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.92rem;
    color: #64748b;
    background: #f8fafc;
    border-radius: 0.9rem;
    border: 2px dashed #cbd5e1;
  }

  @media (max-width: 720px) {
    .play-keys-hint, .build-hint-pill {
      display: none;
    }
    .material-strip {
      flex-wrap: wrap;
      justify-content: center;
      border-radius: 0.9rem;
    }
    .mc-slot {
      width: 3rem;
      height: 3.25rem;
    }
    .touch-btn {
      min-width: 3.1rem;
      height: 3.1rem;
      font-size: 0.86rem;
    }
  }
</style>
