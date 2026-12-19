<script>
  import { onMount, onDestroy, tick } from 'svelte'
  import { starBank, awardStars } from './starBank.js'
  import { muted, toggleMuted } from './gameAudio.js'
  import { COLORS, NAMES as COLOR_NAMES, UI_ORDER } from './editdash/palette.js'
  import {
    BUILDING_DEFS,
    TROOP_DEFS,
    TROOP_LIST,
    SPELL_DEFS,
    SPELL_LIST,
    THEMES,
    THEME_BY_ID,
    CASTLE_COLORS,
    TROOP_COLORS,
    DT,
    clampTheme,
  } from './editclash/constants.js'
  import {
    CAMPAIGN_BASES,
    AUTO_LAYOUTS,
    normalizeBaseLayout,
    validateBaseLayout,
    createStarterVillage,
    generateLocalVillage,
    encodeClashShareCode,
    decodeClashShareCode,
  } from './editclash/bases.js'
  import {
    ClashSim,
    runReplay,
    runScriptedRaid,
    buildingCenter,
    buildingAABB,
  } from './editclash/sim.js'
  import { EditClashWorld3D } from './editclash/world3d.js'
  import { clashAudio } from './editclash/sfx.js'
  import {
    loadClashStore,
    listSavedPlayers,
    authenticateOrCreate,
    playAsGuest,
    signOutPlayer,
    getActiveSession,
    updateActiveProfile,
    refreshProfileFromCloud,
  } from './editclash/accounts.js'
  import {
    requestClashAiBuild,
    publishClashBase,
    fetchClashWorldFeed,
    submitClashWorldRaid,
    fetchClashWorldReplays,
    likeClashItem,
    unlikeClashItem,
    deleteClashItem,
    fetchCommunityTextures,
    isValidUsername,
  } from './editclash/api.js'
  import {
    TEXTURE_PRESETS,
    TEXTURE_PRESET_BY_ID,
    TINTABLE_TEXTURE_IDS,
    buildTintedTextureDef,
    makeTexturePreviewDataUrl,
  } from './editcraft/blockTextures.js'
  import { cacheCustomTexture } from './editcraft/storage.js'

  export let standalone = false
  export let isFullscreen = false
  export let onToggleFullscreen = null
  let topbarHeight = 58

  const SWATCHES = UI_ORDER.filter((i) => i !== 0)
  const BUILD_PALETTE = [
    'town_hall',
    'cannon',
    'archer_tower',
    'wizard_tower',
    'air_rocket',
    'gold_mine',
    'star_vault',
    'wall',
    'spring_pad',
    'confetti_bomb',
    'tree',
    'flag',
  ]
  const QUICK_TEXTURES = ['', 'stone_brick', 'cobble', 'red_brick', 'oak_plank', 'checker', 'gold_block', 'space_hull', 'circuit']

  let hostEl = null
  let canvasEl = null
  let world = null
  let sim = null
  let accumulator = 0
  let hudTimer = 0
  let rafSpeed = 1

  // Session & Profile
  let session = null
  let profile = null
  let savedPlayers = []
  let showLoginModal = true
  let loginUsername = ''
  let loginPin = ''
  let loginBusy = false
  let loginError = ''
  let loginOfflineNote = ''
  let pinInputEl = null

  // Navigation & Mode
  let appMode = 'build' // 'build' | 'raid' | 'studio'
  let battleState = 'idle' // 'idle' | 'fighting' | 'ended'
  let isReplay = false
  let replayQueue = []
  let replayCursor = 0
  let speed = 1
  let showWorldModal = false
  let showAiModal = false
  let showTextureModal = false
  let textureTarget = 'wall' // 'wall' | 'tower'
  let showPlayerMenu = false
  let showHelp = false

  // Build state
  let village = null
  let selectedBuildType = null
  let deleteMode = false
  let movingBuildingId = null
  let isPaintingWalls = false
  let lastBrushCell = ''
  let brushCells = new Set()
  let buildCounts = {}

  // Raid state
  let selectedCampaignIdx = 1
  let activeEnemyBase = null
  let activeRaidArmy = null
  let selectedTroop = 'giant'
  let selectedSpell = null
  let battleSummary = null
  let starsAwardedThisRaid = 0
  let hud = {
    stars: 0,
    pct: 0,
    ticks: 0,
    timeLeft: 180,
    armyLeft: {},
    troopsAlive: 0,
    townHallDown: false,
  }

  // Studio & AI
  let aiPrompt = ''
  let aiTheme = 'auto'
  let aiBusy = false
  let aiPreview = null
  let aiSource = ''
  let communityTextures = []
  let communityLoading = false
  let communityOffline = false

  // World & Defense Log
  let worldTab = 'browse' // 'browse' | 'defense' | 'share'
  let feedSort = 'newest'
  let feedTheme = 'all'
  let worldItems = []
  let worldLoading = false
  let worldOffline = false
  let shareInput = ''
  let publishBusy = false
  let replayListItem = null
  let replayList = []
  let replayListLoading = false

  let toastMsg = ''
  let toastKind = 'info'
  let toastTimer = null

  $: isMuted = $muted
  $: activeThemeId = village?.theme || 'sunny'
  $: if (profile) {
    clashAudio.setSoundEnabled(profile.settings.sound && !isMuted)
    clashAudio.setMusicEnabled(profile.settings.music && !isMuted)
  }

  function showToast(msg, kind = 'info', ms = 2600) {
    toastMsg = msg
    toastKind = kind
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => (toastMsg = ''), ms)
  }

  function currentTheme() {
    return village?.theme || 'sunny'
  }

  function syncProfileVisuals() {
    if (!profile || !village) return
    village = normalizeBaseLayout({
      ...village,
      theme: village.theme,
      castleColor: profile.castleColor,
      troopColor: profile.troopColor,
      wallTexture: profile.wallTexture,
      towerTexture: profile.towerTexture,
    })
    world?.setCustomTextures(profile.customTextures)
    world?.setStyle({
      castleColor: profile.castleColor,
      troopColor: profile.troopColor,
      wallTexture: profile.wallTexture,
      towerTexture: profile.towerTexture,
    })
  }

  function recalcBuildCounts() {
    const counts = {}
    for (const b of village?.buildings || []) {
      counts[b.type] = (counts[b.type] || 0) + 1
    }
    buildCounts = counts
  }

  function persistProfile(patch = null) {
    if (!session) return
    const next = patch ? { ...profile, ...patch } : profile
    profile = updateActiveProfile(next) || next
    savedPlayers = listSavedPlayers(loadClashStore())
  }

  // ==========================================================================
  // Session & Login
  // ==========================================================================
  function enterSession(sess) {
    teardownBattle()
    session = sess
    profile = sess.profile
    clashAudio.setSoundEnabled(profile.settings.sound && !isMuted)
    clashAudio.setMusicEnabled(profile.settings.music && !isMuted)
    village = normalizeBaseLayout(profile.village, 'sunny')
    recalcBuildCounts()
    showLoginModal = false
    showPlayerMenu = false
    appMode = 'build'
    battleState = 'idle'
    selectedBuildType = null
    deleteMode = false
    movingBuildingId = null
    selectedTroop = 'giant'
    selectedSpell = null
    battleSummary = null
    world?.reset()
    world?.setCustomTextures(profile.customTextures)
    world?.setMode('build')
    world?.setBase(village)
    world?.resetView()
    syncProfileVisuals()
    world?.setBase(village)
    refreshProfileFromCloud().then((res) => {
      if (res.ok && res.profile) {
        profile = res.profile
        village = normalizeBaseLayout(profile.village, 'sunny')
        syncProfileVisuals()
        if (appMode === 'build') world?.setBase(village)
      }
    })
  }

  async function handleLogin() {
    if (loginBusy) return
    loginError = ''
    loginOfflineNote = ''
    const uname = loginUsername.trim()
    if (!isValidUsername(uname)) {
      loginError = 'Username must be 2–20 letters, numbers, spaces, _ or -'
      return
    }
    if (!/^\d{4}$/.test(loginPin)) {
      loginError = 'Enter your 4-digit PIN'
      return
    }
    loginBusy = true
    try {
      const res = await authenticateOrCreate({ username: uname, pin: loginPin })
      if (!res.ok) {
        loginError = res.error || 'Could not sign in'
        return
      }
      clashAudio.play('click')
      enterSession(getActiveSession())
      if (res.offline) {
        showToast('📡 Offline mode — village saved on this device!', 'info', 3000)
      } else if (res.created) {
        showToast(`🎉 Welcome to EditClash, ${res.username}!`, 'success')
      } else {
        showToast(`👋 Welcome back, ${res.username}!`, 'success')
      }
    } finally {
      loginBusy = false
    }
  }

  function handleGuest() {
    clashAudio.play('click')
    playAsGuest('sunny')
    enterSession(getActiveSession())
    showToast('👤 Playing as Guest — progress saved locally', 'info')
  }

  function handleSwitchPlayer() {
    teardownBattle()
    signOutPlayer()
    session = null
    profile = null
    savedPlayers = listSavedPlayers(loadClashStore())
    loginPin = ''
    loginError = ''
    showPlayerMenu = false
    showLoginModal = true
  }

  function quickPickPlayer(name) {
    loginUsername = name
    loginPin = ''
    loginError = ''
    tick().then(() => pinInputEl?.focus())
  }

  function pressPinDigit(d) {
    if (loginPin.length >= 4) return
    loginPin += String(d)
    clashAudio.play('click')
  }

  function onPinKeydown(e) {
    if (e.key >= '0' && e.key <= '9') {
      e.preventDefault()
      pressPinDigit(e.key)
    } else if (e.key === 'Backspace') {
      e.preventDefault()
      loginPin = loginPin.slice(0, -1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      handleLogin()
    } else if (e.key === 'Escape') {
      loginPin = ''
    }
  }

  // ==========================================================================
  // Battle Lifecycle (zero zombie meshes on every transition)
  // ==========================================================================
  function teardownBattle() {
    sim = null
    accumulator = 0
    battleState = 'idle'
    isReplay = false
    replayQueue = []
    replayCursor = 0
    speed = 1
    battleSummary = null
    isPaintingWalls = false
    movingBuildingId = null
    world?.reset()
    world?.hideGhost()
    world?.setSpellCursor(null, 0, 0, false)
  }

  function switchMode(nextMode) {
    if (appMode === nextMode && battleState === 'idle') return
    clashAudio.play('click')
    toastMsg = ''
    teardownBattle()
    appMode = nextMode
    selectedBuildType = null
    deleteMode = false
    selectedSpell = null
    showPlayerMenu = false
    if (nextMode === 'build') {
      world?.setMode('build')
      world?.setBase(village)
      recalcBuildCounts()
    } else if (nextMode === 'raid') {
      world?.setMode('raid')
      const base = CAMPAIGN_BASES.find((b) => b.campaignIndex === selectedCampaignIdx) || CAMPAIGN_BASES[0]
      activeEnemyBase = base
      world?.setBase(base)
    } else if (nextMode === 'studio') {
      world?.setMode('build')
      world?.setBase(village)
    }
  }

  function selectCampaign(idx) {
    if (battleState === 'fighting') return
    clashAudio.play('click')
    teardownBattle()
    selectedCampaignIdx = idx
    const base = CAMPAIGN_BASES.find((b) => b.campaignIndex === idx) || CAMPAIGN_BASES[0]
    activeEnemyBase = base
    world?.setMode('raid')
    world?.setBase(base)
  }

  function startRaid({ replay = null, attackBase = null, armyOverride = null, isTest = false } = {}) {
    if (!world) return
    toastMsg = ''
    teardownBattle()
    const base = attackBase || activeEnemyBase || CAMPAIGN_BASES[0]
    activeEnemyBase = base
    appMode = 'raid'
    world.setMode(isReplay ? 'replay' : 'raid')
    world.setBase(base)
    world.resetView()

    const army = replay?.army || armyOverride || base.army || {
      brawler: 8, archer: 6, giant: 3, wallbreaker: 3, dragon: 2, healer: 2, zap: 3, heal: 2,
    }
    activeRaidArmy = { ...army }
    const seed = replay?.seed ?? ((Date.now() ^ (base.campaignIndex || 1) * 7919) >>> 0)
    sim = new ClashSim({ base, army, seed, isTest })
    isReplay = Boolean(replay)
    replayQueue = replay ? [...replay.actions].sort((a, b) => a.tick - b.tick) : []
    replayCursor = 0
    world.setSim(sim)
    selectedTroop = 'giant'
    selectedSpell = null
    starsAwardedThisRaid = 0
    battleState = 'fighting'
    accumulator = 0
    syncHud()
    if (profile?.settings.music && !isMuted) clashAudio.startMusic()
    showToast(isReplay ? '📺 Watching replay…' : '⚔️ Tap the outer grass border to deploy troops!', 'info', 2800)
  }

  function watchLastReplay() {
    if (!battleSummary?.replay) return
    clashAudio.play('click')
    startRaid({ replay: battleSummary.replay, attackBase: battleSummary.baseSnapshot })
  }

  function attackAgain() {
    if (!battleSummary) return
    clashAudio.play('click')
    startRaid({ attackBase: battleSummary.baseSnapshot, armyOverride: battleSummary.army })
  }

  function nextCampaignBase() {
    const nextIdx = Math.min(CAMPAIGN_BASES.length, (battleSummary?.campaignIndex || selectedCampaignIdx) + 1)
    selectedCampaignIdx = nextIdx
    clashAudio.play('click')
    startRaid({ attackBase: CAMPAIGN_BASES[nextIdx - 1] })
  }

  function returnToVillage() {
    clashAudio.play('click')
    switchMode('build')
  }

  function endBattleEarly() {
    if (sim && battleState === 'fighting' && !isReplay) {
      sim.retreat()
      onBattleEnded()
    } else if (isReplay) {
      returnToVillage()
    }
  }

  function syncHud() {
    if (!sim) return
    hud = {
      stars: sim.stats.stars,
      pct: sim.stats.destructionPct,
      ticks: sim.tick,
      timeLeft: Math.max(0, Math.ceil(180 - sim.tick / 30)),
      armyLeft: { ...sim.armyLeft },
      troopsAlive: sim.aliveTroops.length,
      townHallDown: sim.stats.townHallDown,
    }
  }

  function onBattleEnded() {
    if (!sim || battleState === 'ended') return
    battleState = 'ended'
    clashAudio.stopMusic()
    const summary = sim.getSummary()
    const baseSnapshot = activeEnemyBase
    battleSummary = {
      ...summary,
      replay: sim.getReplay(),
      baseSnapshot,
      army: activeRaidArmy,
      campaignIndex: baseSnapshot?.campaignIndex || null,
      isTest: Boolean(sim.isTest),
    }
    syncHud()

    if (isReplay) {
      showToast(`📺 Replay finished: ${summary.stars}⭐ · ${summary.destructionPct}%`, 'info')
      return
    }

    if (summary.stars > 0) {
      clashAudio.play('victory')
    } else {
      clashAudio.play('defeat')
    }

    if (session && !session.isGuest) {
      const starsToAward = summary.stars
      if (starsToAward > 0) {
        awardStars(starsToAward, `Raid ${summary.stars}⭐ Victory`)
        starsAwardedThisRaid = starsToAward
      }

      const patch = { ...profile }
      const isCampaign = Boolean(baseSnapshot?.campaignIndex)
      if (isCampaign) {
        const idx = baseSnapshot.campaignIndex
        const prevBest = profile.campaignStars[idx] || 0
        patch.campaignStars = { ...profile.campaignStars, [idx]: Math.max(prevBest, summary.stars) }
        if (summary.stars > prevBest) {
          const bonus = (summary.stars - prevBest) * (baseSnapshot.starReward || 2)
          awardStars(bonus, `Campaign ${idx} Best Medal`)
          patch.coins = (profile.coins || 0) + summary.stars * 60 + 40
        }
        if (summary.stars > 0) {
          patch.campaignReplays = { ...profile.campaignReplays, [idx]: battleSummary.replay }
        }
        const totalStars = Object.values(patch.campaignStars).reduce((a, b) => a + b, 0)
        if (totalStars >= 8 && !profile.milestones.campaignClear) {
          patch.milestones = { ...patch.milestones, campaignClear: true }
          awardStars(5, 'Campaign Clear Milestone')
        }
        if (Object.values(patch.campaignStars).filter((s) => s === 3).length === 8 && !profile.milestones.allThreeStars) {
          patch.milestones = { ...patch.milestones, allThreeStars: true }
          awardStars(10, 'All 24 Campaign Stars!')
        }
      } else if (sim.isTest) {
        patch.coins = (profile.coins || 0) + summary.stars * 25
      } else if (baseSnapshot?.onlineId) {
        patch.coins = (profile.coins || 0) + summary.stars * 45 + Math.floor(summary.destructionPct / 2)
        submitClashWorldRaid({
          id: baseSnapshot.onlineId,
          stars: summary.stars,
          destructionPct: summary.destructionPct,
          durationTicks: summary.ticks,
          replay: battleSummary.replay,
          token: session.token,
        }).catch(() => {})
      }
      patch.replays = [battleSummary.replay, ...(profile.replays || [])].slice(0, 10)
      if (summary.stars >= 1 && !profile.milestones.firstWin) {
        patch.milestones = { ...patch.milestones, firstWin: true }
        awardStars(2, 'First Raid Victory')
      }
      persistProfile(patch)
    }
  }

  // ==========================================================================
  // Build Mode Operations
  // ==========================================================================
  function commitVillage(nextVillage, toast = null) {
    const check = validateBaseLayout(nextVillage)
    if (!check.valid) {
      showToast(check.errors[0]?.message || 'Invalid layout', 'error')
      return false
    }
    village = normalizeBaseLayout(nextVillage, currentTheme())
    syncProfileVisuals()
    persistProfile({ village, castleColor: profile.castleColor, troopColor: profile.troopColor })
    world?.setBase(village)
    recalcBuildCounts()
    if (toast) showToast(toast, 'success')
    return true
  }

  function canPlaceAt(type, gx, gz, ignoreId = null) {
    const def = BUILDING_DEFS[type]
    if (!def || !village) return false
    const existingIds = new Set(village.buildings.filter((b) => b.id !== ignoreId).map((b) => b.id))
    for (let dz = 0; dz < def.h; dz++) {
      for (let dx = 0; dx < def.w; dx++) {
        const cx = gx + dx
        const cz = gz + dz
        if (cx < 1 || cz < 1 || cx > 14 || cz > 14) return false
        const occ = village.buildings.find((b) => {
          if (!existingIds.has(b.id)) return false
          const od = BUILDING_DEFS[b.type]
          return cx >= b.gx && cx < b.gx + od.w && cz >= b.gz && cz < b.gz + od.h
        })
        if (occ) return false
      }
    }
    return true
  }

  function selectBuildTool(type) {
    clashAudio.play('click')
    deleteMode = false
    movingBuildingId = null
    if (selectedBuildType === type) {
      selectedBuildType = null
      world?.hideGhost()
      return
    }
    if (type === 'town_hall' && buildCounts.town_hall >= 1) {
      showToast('You already have a Town Hall — drag it to move!', 'info')
      selectedBuildType = null
      return
    }
    selectedBuildType = type
    if (type === 'wall') showToast('🧱 Wall Brush: tap or drag across the lawn!', 'info', 2000)
  }

  function toggleDeleteMode() {
    clashAudio.play('click')
    deleteMode = !deleteMode
    selectedBuildType = null
    movingBuildingId = null
    world?.hideGhost()
  }

  function placeBuildingAt(type, gx, gz) {
    if (!village || !canPlaceAt(type, gx, gz)) {
      clashAudio.play('invalid')
      return false
    }
    const b = { id: `b_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`, type, gx, gz }
    const next = { ...village, buildings: [...village.buildings, b] }
    village = normalizeBaseLayout(next, currentTheme())
    persistProfile({ village })
    world?.setBase(village)
    recalcBuildCounts()
    clashAudio.play('place')
    return true
  }

  function removeBuilding(id) {
    if (!village) return
    const b = village.buildings.find((x) => x.id === id)
    if (!b) return
    if (b.type === 'town_hall') {
      showToast('Every village needs its Town Hall!', 'error')
      clashAudio.play('invalid')
      return
    }
    village = { ...village, buildings: village.buildings.filter((x) => x.id !== id) }
    persistProfile({ village })
    world?.setBase(village)
    recalcBuildCounts()
    clashAudio.play('delete')
  }

  function moveBuildingTo(id, gx, gz) {
    if (!village || !canPlaceAt(village.buildings.find((b) => b.id === id)?.type, gx, gz, id)) {
      clashAudio.play('invalid')
      return false
    }
    village = {
      ...village,
      buildings: village.buildings.map((b) => (b.id === id ? { ...b, gx, gz } : b)),
    }
    persistProfile({ village })
    world?.setBase(village)
    clashAudio.play('place')
    return true
  }

  function applyAutoLayout(templateId) {
    const tpl = AUTO_LAYOUTS.find((t) => t.id === templateId)
    if (!tpl) return
    clashAudio.play('ai')
    const generated = tpl.build(currentTheme())
    commitVillage({
      ...generated,
      id: 'my-village',
      name: village.name,
      author: session?.username || 'Builder',
      castleColor: profile.castleColor,
      troopColor: profile.troopColor,
      wallTexture: profile.wallTexture,
      towerTexture: profile.towerTexture,
    }, `✨ Applied ${tpl.name} layout!`)
  }

  function testAttackOwnBase() {
    clashAudio.play('click')
    const testBase = {
      ...village,
      id: 'test-village',
      name: `${village.name} (Test)`,
      army: { brawler: 8, archer: 6, giant: 3, wallbreaker: 3, dragon: 2, healer: 2, zap: 3, heal: 2 },
    }
    startRaid({ attackBase: testBase, isTest: true })
  }

  // ==========================================================================
  // Canvas Pointer Callbacks (Build placement / wall brush / move + Raid deploy)
  // ==========================================================================
  function findBuildingAtCell(gx, gz) {
    if (!village) return null
    for (let i = village.buildings.length - 1; i >= 0; i--) {
      const b = village.buildings[i]
      const def = BUILDING_DEFS[b.type]
      if (gx >= b.gx && gx < b.gx + def.w && gz >= b.gz && gz < b.gz + def.h) return b
    }
    return null
  }

  function onCanvasTap(e, pt, drag) {
    if (!pt || !world) return
    if (drag?.button === 2) return
    if (battleState === 'fighting' && !isReplay) {
      if (selectedSpell) {
        const res = sim.castSpell(selectedSpell, pt.x, pt.z)
        if (res.ok) {
          clashAudio.play('click')
          if ((sim.armyLeft[selectedSpell] || 0) <= 0) {
            selectedSpell = null
            world.setSpellCursor(null, 0, 0, false)
          }
        } else {
          showToast(res.reason, 'error', 1500)
        }
        syncHud()
        return
      }
      if (selectedTroop) {
        if (!pt.isDeployZone) {
          showToast('Drop troops on the glowing outer grass border!', 'info', 1500)
          clashAudio.play('invalid')
          return
        }
        const res = sim.deployTroop(selectedTroop, pt.x, pt.z)
        if (!res.ok) showToast(res.reason, 'error', 1500)
        syncHud()
        return
      }
      return
    }

    if (appMode === 'build' && battleState === 'idle') {
      if (deleteMode) {
        const id = (pt.inBounds ? findBuildingAtCell(pt.gx, pt.gz)?.id : null) || world.pickBuilding(e.clientX, e.clientY)
        if (id) removeBuilding(id)
        return
      }
      if (movingBuildingId) {
        if (pt.inBounds) {
          const b = village.buildings.find((x) => x.id === movingBuildingId)
          if (b && moveBuildingTo(movingBuildingId, pt.gx, pt.gz)) {
            movingBuildingId = null
            world.hideGhost()
          }
        }
        return
      }
      if (selectedBuildType) {
        if (pt.inBounds) placeBuildingAt(selectedBuildType, pt.gx, pt.gz)
        else clashAudio.play('invalid')
        return
      }
      const id = (pt.inBounds ? findBuildingAtCell(pt.gx, pt.gz)?.id : null) || world.pickBuilding(e.clientX, e.clientY)
      if (id) {
        movingBuildingId = id
        const b = village.buildings.find((x) => x.id === id)
        if (b) {
          world.setGhost(b.type, b.gx, b.gz, true, id)
          showToast(`✋ Moving ${BUILDING_DEFS[b.type].name} — tap a new tile (or Delete)`, 'info', 2200)
        }
      }
    }
  }

  function onCanvasHover(e, pt) {
    if (!world || !pt) return
    if (appMode === 'build' && battleState === 'idle') {
      if (movingBuildingId) {
        const b = village.buildings.find((x) => x.id === movingBuildingId)
        if (b && pt.inBounds) {
          world.setGhost(b.type, pt.gx, pt.gz, canPlaceAt(b.type, pt.gx, pt.gz, movingBuildingId), movingBuildingId)
        }
        return
      }
      if (selectedBuildType) {
        if (pt.inBounds) {
          if (isPaintingWalls && selectedBuildType === 'wall') {
            const key = `${pt.gx},${pt.gz}`
            if (key !== lastBrushCell) {
              lastBrushCell = key
              if (canPlaceAt('wall', pt.gx, pt.gz)) {
                brushCells.add(key)
                world.setGhost('wall', pt.gx, pt.gz, true)
              }
            }
          } else {
            world.setGhost(selectedBuildType, pt.gx, pt.gz, canPlaceAt(selectedBuildType, pt.gx, pt.gz))
          }
        } else {
          world.hideGhost()
        }
      }
    } else if (battleState === 'fighting' && !isReplay) {
      if (selectedSpell && pt.inBounds) {
        world.setSpellCursor(selectedSpell, pt.x, pt.z, true)
      } else {
        world.setSpellCursor(null, 0, 0, false)
      }
    }
  }

  function onCanvasPointerDown(e, pt) {
    if (appMode === 'build' && battleState === 'idle' && selectedBuildType === 'wall' && pt?.inBounds && e.button === 0) {
      isPaintingWalls = true
      brushCells = new Set()
      lastBrushCell = `${pt.gx},${pt.gz}`
      if (canPlaceAt('wall', pt.gx, pt.gz)) {
        brushCells.add(lastBrushCell)
        world?.setGhost('wall', pt.gx, pt.gz, true)
      }
    }
  }

  function onCanvasPointerUp() {
    if (isPaintingWalls && brushCells.size > 0 && village) {
      const stamp = Date.now().toString(36)
      const added = [...brushCells].map((key, i) => {
        const [gx, gz] = key.split(',').map(Number)
        return { id: `w_${stamp}_${i}`, type: 'wall', gx, gz }
      })
      village = normalizeBaseLayout({ ...village, buildings: [...village.buildings, ...added] }, currentTheme())
      persistProfile({ village })
      world?.hideGhost()
      world?.setBase(village)
      recalcBuildCounts()
      clashAudio.play('place')
    }
    brushCells = new Set()
    isPaintingWalls = false
    lastBrushCell = ''
  }

  // ==========================================================================
  // Studio, Themes, Textures & DeepSeek AI Architect
  // ==========================================================================
  function setTheme(themeId) {
    clashAudio.play('click')
    village = normalizeBaseLayout({ ...village, theme: themeId }, themeId)
    world?.setTheme(themeId)
    persistProfile({ village })
  }

  function setCastleColor(c) {
    clashAudio.play('click')
    profile = { ...profile, castleColor: c }
    village = { ...village, castleColor: c }
    world?.setStyle({ castleColor: c })
    if (appMode !== 'raid' || battleState === 'idle') world?.setBase(village)
    persistProfile({ castleColor: c, village })
  }

  function setTroopColor(c) {
    clashAudio.play('click')
    profile = { ...profile, troopColor: c }
    village = { ...village, troopColor: c }
    world?.setStyle({ troopColor: c })
    persistProfile({ troopColor: c, village })
  }

  function openTexturePicker(target) {
    textureTarget = target
    showTextureModal = true
    clashAudio.play('click')
    if (communityTextures.length === 0 && !communityLoading) {
      communityLoading = true
      fetchCommunityTextures({ limit: 36, displayName: session?.username || 'Builder' })
        .then((res) => {
          communityTextures = res.textures || []
          communityOffline = Boolean(res.offline)
        })
        .catch(() => {
          communityOffline = true
        })
        .finally(() => {
          communityLoading = false
        })
    }
  }

  function chooseTexture(texKey) {
    clashAudio.play('click')
    const patch = textureTarget === 'wall' ? { wallTexture: texKey } : { towerTexture: texKey }
    if (texKey && !TEXTURE_PRESET_BY_ID[texKey]) {
      const found = communityTextures.find((t) => t.key === texKey)
      if (found) {
        cacheCustomTexture(found, profile.customTextures)
        patch.customTextures = { ...profile.customTextures, [found.key]: found }
      }
    }
    village = { ...village, ...patch }
    world?.setCustomTextures({ ...profile.customTextures, ...patch.customTextures })
    world?.setStyle(patch)
    world?.setBase(village)
    persistProfile({ ...patch, village })
    showTextureModal = false
  }

  async function runAiArchitect() {
    if (aiBusy || !aiPrompt.trim()) return
    aiBusy = true
    aiPreview = null
    clashAudio.play('ai')
    try {
      let result = null
      try {
        const res = await requestClashAiBuild({
          prompt: aiPrompt.trim(),
          theme: aiTheme,
          token: session?.token,
          displayName: session?.username || 'Builder',
        })
        if (res.ok && res.available && res.base) {
          result = res.base
          aiSource = res.offline ? 'offline' : 'deepseek'
        }
      } catch {
        result = null
      }
      if (!result) {
        await new Promise((r) => setTimeout(r, 450))
        result = generateLocalVillage({ prompt: aiPrompt.trim(), theme: aiTheme })
        aiSource = 'offline'
      }
      aiPreview = result
    } finally {
      aiBusy = false
    }
  }

  function previewAiOnIsland() {
    if (!aiPreview || !world) return
    clashAudio.play('click')
    world.setBase({
      ...aiPreview,
      castleColor: aiPreview.castleColor ?? profile.castleColor,
      troopColor: profile.troopColor,
    })
    showToast('👀 Previewing AI village — Apply to keep it!', 'info')
  }

  function applyAiVillage() {
    if (!aiPreview) return
    clashAudio.play('place')
    const next = commitVillage({
      ...aiPreview,
      id: 'my-village',
      author: session?.username || 'Builder',
      castleColor: aiPreview.castleColor ?? profile.castleColor,
      troopColor: profile.troopColor,
      wallTexture: aiPreview.wallTexture || profile.wallTexture,
      towerTexture: aiPreview.towerTexture || profile.towerTexture,
    }, `✨ Built "${aiPreview.name}" (${aiSource === 'deepseek' ? 'DeepSeek AI' : 'Architect'})!`)
    if (next) {
      if (!profile.milestones.aiArchitect) {
        persistProfile({ milestones: { ...profile.milestones, aiArchitect: true } })
        awardStars(2, 'AI Architect Milestone')
      }
      showAiModal = false
      switchMode('build')
    }
  }

  // ==========================================================================
  // Online World, Share Codes & Defense Log
  // ==========================================================================
  async function loadWorldFeed() {
    worldLoading = true
    try {
      const res = await fetchClashWorldFeed({
        sort: feedSort,
        theme: feedTheme,
        limit: 24,
        offset: 0,
        token: session?.token,
      })
      worldOffline = Boolean(res.offline || !res.ok)
      const remote = res.items || []
      if (worldOffline || remote.length === 0) {
        const localFeatured = [
          ...CAMPAIGN_BASES.slice(0, 4).map((b, i) => ({
            id: -(i + 1),
            name: b.name,
            authorName: 'EditClash',
            theme: b.theme,
            base: b,
            stars: 3,
            raids: 24 + i * 13,
            likes: 12 + i * 7,
            likedByMe: false,
            isMine: false,
            offlineFeatured: true,
            createdAt: Math.floor(Date.now() / 1000) - (i + 1) * 3600,
          })),
        ]
        worldItems = [...localFeatured, ...remote]
      } else {
        worldItems = remote
      }
    } catch {
      worldOffline = true
      worldItems = []
    } finally {
      worldLoading = false
    }
  }

  function openWorldModal(tab = 'browse') {
    clashAudio.play('click')
    worldTab = tab
    showWorldModal = true
    if (tab === 'browse') loadWorldFeed()
  }

  async function toggleLike(item) {
    if (item.offlineFeatured || item.id < 0) {
      item.likedByMe = !item.likedByMe
      item.likes += item.likedByMe ? 1 : -1
      worldItems = [...worldItems]
      clashAudio.play('click')
      return
    }
    const nextLiked = !item.likedByMe
    item.likedByMe = nextLiked
    item.likes += nextLiked ? 1 : -1
    worldItems = [...worldItems]
    clashAudio.play('click')
    const res = nextLiked
      ? await likeClashItem(item.id, session?.token)
      : await unlikeClashItem(item.id, session?.token)
    if (!res.ok) showToast('Saved like locally (offline)', 'info', 1500)
  }

  async function removeWorldItem(item) {
    clashAudio.play('click')
    if (item.id > 0 && session?.token) {
      const res = await deleteClashItem(item.id, session.token)
      if (!res.ok && !res.offline) {
        showToast(res.error || 'Could not delete', 'error')
        return
      }
    }
    worldItems = worldItems.filter((w) => w.id !== item.id)
    persistProfile({ publishedIds: (profile.publishedIds || []).filter((id) => id !== item.id) })
    showToast('🗑 Village unpublished', 'info')
  }

  function raidWorldItem(item) {
    clashAudio.play('click')
    showWorldModal = false
    const base = {
      ...item.base,
      id: `world-${item.id}`,
      onlineId: item.id > 0 ? item.id : null,
      name: item.name,
      author: item.authorName,
      army: { brawler: 8, archer: 6, giant: 3, wallbreaker: 3, dragon: 2, healer: 2, zap: 3, heal: 2 },
    }
    startRaid({ attackBase: base })
  }

  async function watchWorldReplays(item) {
    clashAudio.play('click')
    replayListItem = item
    replayList = []
    replayListLoading = true
    if (item.id > 0 && !worldOffline) {
      const res = await fetchClashWorldReplays({ id: item.id, token: session?.token })
      replayList = res.replays || []
    }
    if (replayList.length === 0) {
      // Offer a deterministic 3-star replay of this village generated locally
      const simDemo = runScriptedRaid({
        base: item.base,
        army: item.base.army || { brawler: 8, archer: 6, giant: 3, wallbreaker: 3, dragon: 2, healer: 2, zap: 3, heal: 2 },
        seed: 42,
      })
      replayList = [{
        id: 'local-3star',
        stars: simDemo.stats.stars,
        destructionPct: simDemo.stats.destructionPct,
        attacker: 'EditClash Pro',
        replay: { ...simDemo.getReplay(), base: item.base },
      }]
    }
    replayListLoading = false
  }

  function playWorldReplay(entry) {
    if (!replayListItem) return
    clashAudio.play('click')
    showWorldModal = false
    startRaid({
      replay: entry.replay,
      attackBase: {
        ...replayListItem.base,
        id: `world-${replayListItem.id}`,
        onlineId: replayListItem.id > 0 ? replayListItem.id : null,
      },
    })
  }

  async function publishMyVillage() {
    if (publishBusy) return
    publishBusy = true
    clashAudio.play('click')
    try {
      const res = await publishClashBase({
        base: village,
        token: session?.token,
        authorName: session?.username || 'Builder',
        customTextures: profile.customTextures,
      })
      if (res.ok) {
        const id = Number.isInteger(res.id) ? res.id : null
        persistProfile({
          publishedIds: id ? [...new Set([id, ...(profile.publishedIds || [])])] : profile.publishedIds,
          milestones: { ...profile.milestones, firstPublish: true },
        })
        awardStars(2, 'Published Village to World')
        showToast(id ? `🌍 Published to World! (#${id})` : '🌍 Village published!', 'success')
        loadWorldFeed()
      } else if (res.offline) {
        const code = encodeClashShareCode(village, profile.customTextures)
        persistProfile({ milestones: { ...profile.milestones, firstPublish: true } })
        awardStars(1, 'Village Share Code Created')
        showToast('📡 World offline — share code copied instead!', 'info', 3200)
        copyText(code)
      } else {
        showToast(res.error || 'Publish failed', 'error')
      }
    } finally {
      publishBusy = false
    }
  }

  function copyShareCode() {
    const code = encodeClashShareCode(village, profile.customTextures)
    copyText(code)
    clashAudio.play('click')
    showToast('📋 EDITCLASH1 share code copied!', 'success')
  }

  async function copyText(text) {
    try {
      await navigator.clipboard?.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
    }
  }

  function importShareCode() {
    const target = {}
    const res = decodeClashShareCode(shareInput, target)
    if (!res.ok) {
      showToast(res.error || 'Invalid share code', 'error')
      clashAudio.play('invalid')
      return
    }
    const importedTextures = { ...profile.customTextures }
    for (const [k, v] of Object.entries(res.customTextures || {})) {
      cacheCustomTexture(v, importedTextures)
      importedTextures[k] = v
    }
    const ok = commitVillage({
      ...res.base,
      id: 'my-village',
      author: session?.username || 'Builder',
    }, `📥 Imported "${res.base.name}"!`)
    if (ok) {
      persistProfile({
        village,
        wallTexture: res.base.wallTexture || profile.wallTexture,
        towerTexture: res.base.towerTexture || profile.towerTexture,
        customTextures: importedTextures,
      })
      world?.setCustomTextures(importedTextures)
      shareInput = ''
      showWorldModal = false
      switchMode('build')
    }
  }

  function simulateDefenseEntry() {
    if (!village) return
    clashAudio.play('click')
    const raiderName = ['Chick Commander', 'Owl Raider', 'Dragon Kid', 'Shield Pro'][Math.floor(Math.random() * 4)]
    const res = runScriptedRaid({
      base: village,
      army: { brawler: 6, archer: 4, giant: 2, wallbreaker: 2, dragon: 1, healer: 1, zap: 2, heal: 1 },
      seed: (Date.now() & 0xffff) >>> 0,
    })
    const s = res.getSummary()
    const entry = {
      id: `def_${Date.now().toString(36)}`,
      attacker: raiderName,
      stars: s.stars,
      destructionPct: s.destructionPct,
      ticks: s.ticks,
      at: Math.floor(Date.now() / 1000),
      replay: { ...res.getReplay(), base: village },
    }
    const log = [entry, ...(profile.defenseLog || [])].slice(0, 20)
    const milestones = { ...profile.milestones }
    if (s.stars === 0 && !milestones.defenseWin) {
      milestones.defenseWin = true
      awardStars(3, 'Base Defended!')
    }
    persistProfile({ defenseLog: log, milestones })
    showToast(`🛡️ ${raiderName} raided your base: ${s.stars}⭐ (${s.destructionPct}%)`, 'info', 3200)
  }

  function watchDefenseReplay(entry) {
    if (!entry.replay) return
    clashAudio.play('click')
    showWorldModal = false
    startRaid({
      replay: entry.replay,
      attackBase: { ...village, id: 'defense-replay', name: `${village.name} (Defense)` },
    })
  }

  function toggleSound() {
    toggleMuted()
    clashAudio.play('click')
  }

  function toggleMusic() {
    if (!profile) return
    const next = !profile.settings.music
    profile = { ...profile, settings: { ...profile.settings, music: next } }
    clashAudio.setMusicEnabled(next && !isMuted)
    if (next && battleState === 'fighting' && !isMuted) clashAudio.startMusic()
    else clashAudio.stopMusic()
    persistProfile({ settings: profile.settings })
  }

  // ==========================================================================
  // Mount / Destroy
  // ==========================================================================
  onMount(() => {
    const store = loadClashStore()
    savedPlayers = listSavedPlayers(store)
    const active = getActiveSession()
    if (active) {
      session = active
      profile = active.profile
      village = normalizeBaseLayout(profile.village, 'sunny')
      showLoginModal = false
    } else {
      showLoginModal = true
    }

    world = new EditClashWorld3D(canvasEl, {
      onFrame: (dt, elapsed) => {
        if (sim && battleState === 'fighting') {
          // Feed recorded replay actions at exact ticks
          if (isReplay) {
            while (replayCursor < replayQueue.length && replayQueue[replayCursor].tick === sim.tick) {
              const act = replayQueue[replayCursor]
              if (act.type === 'deploy') sim.deployTroop(act.kind, act.x, act.z, { record: false })
              else if (act.type === 'spell') sim.castSpell(act.kind, act.x, act.z, { record: false })
              else if (act.type === 'retreat') sim.retreat()
              replayCursor += 1
            }
          }
          accumulator += Math.min(0.12, dt) * speed
          const maxSteps = speed > 1 ? 12 : 6
          let steps = 0
          while (accumulator >= DT && battleState === 'fighting' && steps < maxSteps) {
            const events = sim.step()
            world.handleSimEvents(events)
            accumulator -= DT
            steps += 1
            if (isReplay) {
              while (replayCursor < replayQueue.length && replayQueue[replayCursor].tick === sim.tick) {
                const act = replayQueue[replayCursor]
                if (act.type === 'deploy') sim.deployTroop(act.kind, act.x, act.z, { record: false })
                else if (act.type === 'spell') sim.castSpell(act.kind, act.x, act.z, { record: false })
                else if (act.type === 'retreat') sim.retreat()
                replayCursor += 1
              }
            }
            if (sim.status === 'ended') {
              onBattleEnded()
              break
            }
          }
          hudTimer += dt
          if (hudTimer >= 0.1) {
            hudTimer = 0
            syncHud()
          }
          world.syncFromSim(dt, elapsed)
        }
      },
      onTap: onCanvasTap,
      onHover: onCanvasHover,
      onDragMove: onCanvasHover,
      onPointerDown: onCanvasPointerDown,
      onPointerUp: onCanvasPointerUp,
      isDraggingBuilding: () => Boolean(movingBuildingId),
      isBrushPainting: () => isPaintingWalls,
    })

    if (profile) {
      clashAudio.setSoundEnabled(profile.settings.sound && !isMuted)
      clashAudio.setMusicEnabled(profile.settings.music && !isMuted)
      world.setCustomTextures(profile.customTextures)
      world.setMode('build')
      world.setBase(village)
      syncProfileVisuals()
      world.setBase(village)
      recalcBuildCounts()
    } else {
      const previewBase = createStarterVillage('sunny', 'Builder')
      world.setBase(previewBase)
    }

    const onKey = (e) => {
      if (e.key === 'r' || e.key === 'R') {
        if (!showLoginModal && !showWorldModal && !showAiModal) world?.resetView()
      }
      if (e.key === 'Escape') {
        if (movingBuildingId) {
          movingBuildingId = null
          world?.hideGhost()
        } else if (selectedBuildType) {
          selectedBuildType = null
          world?.hideGhost()
        } else if (selectedSpell) {
          selectedSpell = null
          world?.setSpellCursor(null, 0, 0, false)
        }
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && movingBuildingId && appMode === 'build') {
        if (document.activeElement?.tagName !== 'INPUT') {
          removeBuilding(movingBuildingId)
          movingBuildingId = null
          world?.hideGhost()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    window.__editclash = {
      get world() { return world },
      get sim() { return sim },
      get mode() { return appMode },
      get battleState() { return battleState },
      get profile() { return profile },
      get session() { return session },
      stats: () => world?.getSceneStats() ?? null,
    }
    return () => {
      window.removeEventListener('keydown', onKey)
      delete window.__editclash
    }
  })

  onDestroy(() => {
    clashAudio.stopMusic()
    if (toastTimer) clearTimeout(toastTimer)
    world?.dispose()
    world = null
    sim = null
  })
</script>

<div class="ec-host" class:standalone bind:this={hostEl}>
  <canvas class="ec-canvas" bind:this={canvasEl} aria-label="EditClash 3D village island"></canvas>

  <!-- Top Bar -->
  <header class="ec-topbar" bind:clientHeight={topbarHeight}>
    <div class="ec-brand">
      <span class="ec-logo" aria-hidden="true">⚔️</span>
      <div class="ec-brand-text">
        <span class="ec-title">EditClash <em>3D</em></span>
        <span class="ec-subtitle">{THEME_BY_ID[activeThemeId]?.emoji} {THEME_BY_ID[activeThemeId]?.name}</span>
      </div>
    </div>

    <nav class="ec-mode-tabs" aria-label="Game modes">
      <button type="button" class:active={appMode === 'build'} data-mode="build" on:click={() => switchMode('build')}>
        🏰 <span>Build</span>
      </button>
      <button type="button" class:active={appMode === 'raid'} data-mode="raid" on:click={() => switchMode('raid')}>
        ⚔️ <span>Raid</span>
      </button>
      <button type="button" class:active={appMode === 'studio'} data-mode="studio" on:click={() => switchMode('studio')}>
        🎨 <span>Studio</span>
      </button>
      <button type="button" data-action="open-world" on:click={() => openWorldModal('browse')}>
        🌍 <span>World</span>
      </button>
    </nav>

    <div class="ec-top-actions">
      <div class="ec-pill ec-stars" title="Star Bank balance">⭐ {$starBank.balance}</div>
      <button type="button" class="ec-icon-btn" data-action="reset-view" title="Reset camera view (R)" on:click={() => world?.resetView()}>🎥</button>
      <button type="button" class="ec-icon-btn" data-action="toggle-sound" title="Sound on/off" on:click={toggleSound}>
        {isMuted ? '🔇' : '🔊'}
      </button>
      <button type="button" class="ec-icon-btn" class:on={profile?.settings.music && !isMuted} data-action="toggle-music" title="Chiptune music" on:click={toggleMusic}>
        🎵
      </button>
      {#if onToggleFullscreen}
        <button
          type="button"
          class="ec-fs-btn"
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
          <span class="ec-fs-ico" aria-hidden="true">
            {#if isFullscreen}
              <svg viewBox="0 0 20 20" fill="none"><path d="M7 3v4H3M13 3v4h4M7 17v-4H3M13 17v-4h4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            {:else}
              <svg viewBox="0 0 20 20" fill="none"><path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
            {/if}
          </span>
          <span class="ec-fs-label">{isFullscreen ? 'Exit' : 'Full'}</span>
        </button>
      {/if}
      <div class="ec-player-wrap">
        <button type="button" class="ec-player-badge" data-action="player-menu" on:click={() => (showPlayerMenu = !showPlayerMenu)}>
          👤 <strong>{session?.username || 'Player'}</strong> ▾
        </button>
        {#if showPlayerMenu}
          <div class="ec-dropdown">
            <button type="button" data-action="open-defense-log" on:click={() => { showPlayerMenu = false; openWorldModal('defense') }}>
              🛡️ Defense Log ({profile?.defenseLog?.length || 0})
            </button>
            <button type="button" data-action="copy-share" on:click={() => { showPlayerMenu = false; copyShareCode() }}>
              📋 Copy Village Share Code
            </button>
            <button type="button" data-action="open-help" on:click={() => { showPlayerMenu = false; showHelp = true }}>
              ❓ How to Play
            </button>
            <button type="button" class="danger" data-action="switch-player" on:click={handleSwitchPlayer}>
              🔄 Switch Player
            </button>
          </div>
        {/if}
      </div>
    </div>
  </header>

  <!-- Battle Status Banner -->
  {#if appMode === 'raid' && battleState !== 'idle'}
    <section class="ec-battle-banner" aria-label="Battle status">
      <div class="ec-battle-info">
        <span class="ec-enemy-name">{isReplay ? '📺 Replay:' : '⚔️'} {activeEnemyBase?.name}</span>
        <div class="ec-live-stars" aria-label="{hud.stars} stars">
          {#each [1, 2, 3] as s}
            <span class:lit={hud.stars >= s}>★</span>
          {/each}
        </div>
      </div>
      <div class="ec-battle-meter">
        <div class="ec-meter-track">
          <div class="ec-meter-fill" style="width: {hud.pct}%"></div>
          <span class="ec-meter-50" style="left: 50%"></span>
        </div>
        <span class="ec-pct">{hud.pct}%</span>
      </div>
      <div class="ec-battle-controls">
        <span class="ec-timer">⏱ {hud.timeLeft}s</span>
        <button type="button" class="ec-mini-btn" data-action="toggle-speed" on:click={() => (speed = speed === 1 ? 2 : 1)}>
          {speed}× Speed
        </button>
        <button type="button" class="ec-mini-btn stop" data-action="end-battle" on:click={endBattleEarly}>
          {isReplay ? '⏹ Exit Replay' : '🏳️ End Battle'}
        </button>
      </div>
    </section>
  {/if}

  <!-- Build Toolbar -->
  {#if appMode === 'build' && battleState === 'idle'}
    <section class="ec-build-panel" aria-label="Build village toolbar">
      <div class="ec-build-actions">
        <div class="ec-auto-group">
          <span class="ec-panel-label">✨ Auto-Layout:</span>
          {#each AUTO_LAYOUTS as tpl}
            <button type="button" class="ec-chip" data-auto-layout={tpl.id} title={tpl.desc} on:click={() => applyAutoLayout(tpl.id)}>
              {tpl.emoji} {tpl.name}
            </button>
          {/each}
        </div>
        <div class="ec-build-right">
          <button type="button" class="ec-action-btn delete-btn" class:armed={deleteMode} data-action="delete-tool" on:click={toggleDeleteMode}>
            🗑️ Delete
          </button>
          <button type="button" class="ec-action-btn test" data-action="test-attack" on:click={testAttackOwnBase}>⚔️ Test Attack</button>
          <button type="button" class="ec-action-btn publish" data-action="publish" disabled={publishBusy} on:click={publishMyVillage}>
            🌍 {publishBusy ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </div>
      <div class="ec-build-palette">
        {#each BUILD_PALETTE as type}
          {@const def = BUILDING_DEFS[type]}
          {@const count = buildCounts[type] || 0}
          <button
            type="button"
            class="ec-build-card"
            class:selected={selectedBuildType === type}
            data-building={type}
            title={def.desc}
            on:click={() => selectBuildTool(type)}
          >
            <span class="ec-b-emoji">{def.emoji}</span>
            <span class="ec-b-name">{def.name}</span>
            {#if count > 0}<span class="ec-b-count">×{count}</span>{/if}
          </button>
        {/each}
      </div>
      {#if movingBuildingId}
        <div class="ec-build-hint">
          ✋ Moving building — tap a green tile to place, or
          <button type="button" class="ec-link-btn" on:click={() => { removeBuilding(movingBuildingId); movingBuildingId = null; world?.hideGhost() }}>
            🗑️ Delete
          </button>
          <button type="button" class="ec-link-btn" on:click={() => { movingBuildingId = null; world?.hideGhost() }}>✕ Cancel</button>
        </div>
      {:else}
        <div class="ec-build-hint subtle">
          {deleteMode ? '🗑️ Tap any building or wall to remove it' : selectedBuildType === 'wall' ? '🧱 Drag on the lawn to brush walls · Outer grass ring stays open for raiders' : 'Tap a building to place · Drag existing buildings to move · Right-drag to orbit · Scroll to zoom'}
        </div>
      {/if}
    </section>
  {/if}

  <!-- Studio Panel -->
  {#if appMode === 'studio' && battleState === 'idle'}
    <aside class="ec-studio-panel" aria-label="Studio customization">
      <h3>🎨 Village Studio</h3>
      <div class="ec-studio-section">
        <span class="ec-studio-label">Theme World</span>
        <div class="ec-theme-grid">
          {#each THEMES as t}
            <button type="button" class="ec-theme-card" class:active={activeThemeId === t.id} data-theme={t.id} on:click={() => setTheme(t.id)}>
              <span>{t.emoji}</span> {t.name}
            </button>
          {/each}
        </div>
      </div>
      <div class="ec-studio-section">
        <span class="ec-studio-label">🏰 Castle Crayon Color</span>
        <div class="ec-swatches">
          {#each CASTLE_COLORS as c}
            <button
              type="button"
              class="ec-swatch"
              class:active={profile?.castleColor === c}
              style="background: {COLORS[c]}"
              title={COLOR_NAMES[c]}
              data-castle-color={c}
              on:click={() => setCastleColor(c)}
            ></button>
          {/each}
        </div>
      </div>
      <div class="ec-studio-section">
        <span class="ec-studio-label">🛡️ Troop Crayon Color</span>
        <div class="ec-swatches">
          {#each TROOP_COLORS as c}
            <button
              type="button"
              class="ec-swatch"
              class:active={profile?.troopColor === c}
              style="background: {COLORS[c]}"
              title={COLOR_NAMES[c]}
              data-troop-color={c}
              on:click={() => setTroopColor(c)}
            ></button>
          {/each}
        </div>
      </div>
      <div class="ec-studio-section">
        <span class="ec-studio-label">🧱 Pixel-Texture Accents (16×16)</span>
        <div class="ec-tex-row">
          <button type="button" class="ec-tex-btn" data-action="pick-wall-tex" on:click={() => openTexturePicker('wall')}>
            Walls: {profile?.wallTexture ? TEXTURE_PRESET_BY_ID[profile.wallTexture]?.name || '✨ Custom' : 'Stone Brick'}
          </button>
          <button type="button" class="ec-tex-btn" data-action="pick-tower-tex" on:click={() => openTexturePicker('tower')}>
            Towers: {profile?.towerTexture ? TEXTURE_PRESET_BY_ID[profile.towerTexture]?.name || '✨ Custom' : 'Solid'}
          </button>
        </div>
      </div>
      <button type="button" class="ec-ai-launch" data-action="open-ai" on:click={() => { showAiModal = true; aiPreview = null }}>
        ✨ DeepSeek AI Architect
      </button>
      <button type="button" class="ec-action-btn test wide" data-action="studio-test" on:click={testAttackOwnBase}>⚔️ Test Attack This Village</button>
    </aside>
  {/if}

  <!-- Campaign Selector (Raid idle) -->
  {#if appMode === 'raid' && battleState === 'idle'}
    <section class="ec-campaign-panel" aria-label="Campaign bases">
      <div class="ec-camp-head">
        <div>
          <h3>⚔️ Campaign Raids</h3>
          <p>Pick a village, then tap <strong>Attack!</strong> Deploy all 6 troops & cast spells to earn 3 stars!</p>
        </div>
        <button type="button" class="ec-action-btn test" data-action="start-raid" on:click={() => startRaid()}>
          ⚔️ Attack Base {selectedCampaignIdx}!
        </button>
      </div>
      <div class="ec-camp-list">
        {#each CAMPAIGN_BASES as b}
          {@const medal = profile?.campaignStars?.[b.campaignIndex] || 0}
          <button
            type="button"
            class="ec-camp-card"
            class:active={selectedCampaignIdx === b.campaignIndex}
            data-campaign={b.campaignIndex}
            on:click={() => selectCampaign(b.campaignIndex)}
          >
            <span class="ec-camp-num">#{b.campaignIndex}</span>
            <span class="ec-camp-theme">{THEME_BY_ID[b.theme]?.emoji}</span>
            <span class="ec-camp-name">{b.name}</span>
            <span class="ec-camp-stars">
              {#each [1, 2, 3] as s}<span class:lit={medal >= s}>★</span>{/each}
            </span>
          </button>
        {/each}
      </div>
    </section>
  {/if}

  <!-- Troop & Spell Deck -->
  {#if appMode === 'raid' && battleState !== 'idle'}
    <section class="ec-deck" aria-label="Troop and spell deck">
      <div class="ec-deck-row">
        {#each TROOP_LIST as t}
          {@const left = hud.armyLeft[t.id] ?? activeRaidArmy?.[t.id] ?? 0}
          <button
            type="button"
            class="ec-troop-card"
            class:selected={selectedTroop === t.id && !selectedSpell}
            class:empty={left <= 0}
            disabled={left <= 0 || isReplay}
            data-troop={t.id}
            title={t.desc}
            on:click={() => { selectedTroop = t.id; selectedSpell = null; world?.setSpellCursor(null, 0, 0, false); clashAudio.play('click') }}
          >
            <span class="ec-t-emoji">{t.emoji}</span>
            <span class="ec-t-name">{t.short}</span>
            <span class="ec-t-count">{left}</span>
          </button>
        {/each}
        <div class="ec-deck-divider"></div>
        {#each SPELL_LIST as sp}
          {@const left = hud.armyLeft[sp.id] ?? activeRaidArmy?.[sp.id] ?? 0}
          <button
            type="button"
            class="ec-troop-card spell"
            class:selected={selectedSpell === sp.id}
            class:empty={left <= 0}
            disabled={left <= 0 || isReplay}
            data-spell={sp.id}
            title={sp.desc}
            on:click={() => { selectedSpell = selectedSpell === sp.id ? null : sp.id; selectedTroop = null; clashAudio.play('click') }}
          >
            <span class="ec-t-emoji">{sp.emoji}</span>
            <span class="ec-t-name">{sp.id === 'zap' ? 'Zap' : 'Heal'}</span>
            <span class="ec-t-count">{left}</span>
          </button>
        {/each}
      </div>
      <div class="ec-deck-hint">
        {isReplay
          ? '📺 Deterministic replay in progress…'
          : selectedSpell
            ? `✨ Tap anywhere on the island to cast ${SPELL_DEFS[selectedSpell].name}!`
            : selectedTroop
              ? `👉 Tap the glowing outer grass border to drop ${TROOP_DEFS[selectedTroop].name} · Tap a spell to cast anywhere`
              : 'Select a troop or spell below!'}
      </div>
    </section>
  {/if}

  <!-- Victory / Defeat Summary Card -->
  {#if battleState === 'ended' && battleSummary}
    <div class="ec-overlay">
      <div class="ec-result-card" role="dialog" aria-labelledby="ec-result-title">
        <div class="ec-result-burst" aria-hidden="true">{battleSummary.stars >= 2 ? '🏆' : battleSummary.stars === 1 ? '🎉' : '🛡️'}</div>
        <h2 id="ec-result-title">
          {isReplay ? '📺 Replay Complete!' : battleSummary.stars >= 2 ? 'Victory!' : battleSummary.stars === 1 ? 'Good Raid!' : 'Defeated!'}
        </h2>
        <div class="ec-result-stars">
          {#each [1, 2, 3] as s}
            <span class:lit={battleSummary.stars >= s} style="animation-delay: {s * 0.18}s">★</span>
          {/each}
        </div>
        <p class="ec-result-stats">
          <strong>{battleSummary.destructionPct}%</strong> destroyed ·
          {battleSummary.townHallDown ? '🏰 Town Hall down!' : '🏰 Town Hall survived'} ·
          ⏱ {battleSummary.seconds}s
        </p>
        {#if !isReplay && starsAwardedThisRaid > 0}
          <div class="ec-result-reward">+{starsAwardedThisRaid} ⭐ added to Star Bank!</div>
        {/if}
        <div class="ec-result-actions">
          <button type="button" data-action="watch-replay" on:click={watchLastReplay}>📺 Watch Replay</button>
          <button type="button" class="primary" data-action="attack-again" on:click={attackAgain}>🔁 Attack Again</button>
          {#if battleSummary.campaignIndex && battleSummary.campaignIndex < CAMPAIGN_BASES.length && !isReplay}
            <button type="button" class="next" data-action="next-base" on:click={nextCampaignBase}>➡️ Next Base</button>
          {/if}
          <button type="button" data-action="return-village" on:click={returnToVillage}>🏰 Return to Village</button>
        </div>
      </div>
    </div>
  {/if}

  <!-- Login / Switch Player Modal -->
  {#if showLoginModal}
    <div class="ec-overlay login-overlay">
      <div class="ec-login-card" role="dialog" aria-modal="true" aria-labelledby="ec-login-title">
        <div class="ec-login-mascot" aria-hidden="true">🏰⚔️🐥</div>
        <h2 id="ec-login-title">Welcome to EditClash 3D!</h2>
        <p class="ec-login-sub">Enter a username & 4-digit PIN to save your village in the cloud, or play instantly as a guest.</p>

        {#if savedPlayers.length > 0}
          <div class="ec-saved-players">
            <span class="ec-login-label">Saved players:</span>
            <div class="ec-saved-chips">
              {#each savedPlayers as p}
                <button type="button" class="ec-chip" data-saved-player={p.username} on:click={() => quickPickPlayer(p.username)}>
                  👤 {p.username}
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <label class="ec-login-label" for="ec-username">Username</label>
        <input
          id="ec-username"
          class="ec-text-input"
          type="text"
          bind:value={loginUsername}
          maxlength="20"
          placeholder="e.g. Leo"
          autocomplete="username"
          data-input="username"
        />

        <span class="ec-login-label">4-Digit PIN</span>
        <div class="ec-pin-wrap">
          <div class="ec-pin-dots" aria-label="PIN entry">
            {#each [0, 1, 2, 3] as i}
              <span class="ec-pin-dot" class:filled={loginPin.length > i}>●</span>
            {/each}
          </div>
          <input
            bind:this={pinInputEl}
            class="ec-pin-hidden"
            type="password"
            inputmode="numeric"
            maxlength="4"
            value={loginPin}
            on:input={(e) => (loginPin = e.currentTarget.value.replace(/\D/g, '').slice(0, 4))}
            on:keydown={onPinKeydown}
            aria-label="4 digit PIN"
            data-input="pin"
          />
        </div>

        <div class="ec-keypad" aria-label="PIN keypad">
          {#each [1, 2, 3, 4, 5, 6, 7, 8, 9] as d}
            <button type="button" class="ec-key" data-pin-digit={d} on:click={() => pressPinDigit(d)}>{d}</button>
          {/each}
          <button type="button" class="ec-key util" data-pin-clear on:click={() => (loginPin = '')}>Clear</button>
          <button type="button" class="ec-key" data-pin-digit="0" on:click={() => pressPinDigit(0)}>0</button>
          <button type="button" class="ec-key util" data-pin-backspace on:click={() => (loginPin = loginPin.slice(0, -1))}>⌫</button>
        </div>

        {#if loginError}
          <p class="ec-login-error" role="alert">⚠️ {loginError}</p>
        {/if}
        {#if loginOfflineNote}
          <p class="ec-login-note">{loginOfflineNote}</p>
        {/if}

        <div class="ec-login-actions">
          <button type="button" class="ec-login-play" data-action="login-submit" disabled={loginBusy} on:click={handleLogin}>
            {loginBusy ? '⏳ Connecting…' : '▶ Play & Save Village'}
          </button>
          <button type="button" class="ec-login-guest" data-action="play-guest" on:click={handleGuest}>
            👤 Play as Guest
          </button>
        </div>
      </div>
    </div>
  {/if}

  <!-- World Modal -->
  {#if showWorldModal}
    <div class="ec-overlay">
      <div class="ec-modal wide-modal" role="dialog" aria-modal="true" aria-labelledby="ec-world-title">
        <div class="ec-modal-head">
          <h2 id="ec-world-title">🌍 Online World & Defense Log</h2>
          <button type="button" class="ec-close" data-action="close-world" on:click={() => (showWorldModal = false)}>✕</button>
        </div>
        <div class="ec-modal-tabs">
          <button type="button" class:active={worldTab === 'browse'} data-world-tab="browse" on:click={() => { worldTab = 'browse'; loadWorldFeed() }}>🏘️ Browse Villages</button>
          <button type="button" class:active={worldTab === 'defense'} data-world-tab="defense" on:click={() => (worldTab = 'defense')}>🛡️ Defense Log ({profile?.defenseLog?.length || 0})</button>
          <button type="button" class:active={worldTab === 'share'} data-world-tab="share" on:click={() => (worldTab = 'share')}>📋 Share Codes</button>
        </div>

        {#if worldTab === 'browse'}
          <div class="ec-filter-bar">
            <div class="ec-filter-group">
              {#each [['newest', '🆕 Newest'], ['likes', '❤️ Top Liked'], ['raids', '⚔️ Most Raided']] as [id, label]}
                <button type="button" class="ec-chip" class:active={feedSort === id} data-sort={id} on:click={() => { feedSort = id; loadWorldFeed() }}>{label}</button>
              {/each}
            </div>
            <select class="ec-select" bind:value={feedTheme} data-input="feed-theme" on:change={loadWorldFeed}>
              <option value="all">All Themes</option>
              {#each THEMES as t}<option value={t.id}>{t.emoji} {t.name}</option>{/each}
            </select>
          </div>
          {#if worldOffline}
            <p class="ec-offline-banner">📡 World server unreachable — showing featured bases & local villages. You can still raid, replay & share codes!</p>
          {/if}
          {#if replayListItem}
            <div class="ec-replay-box">
              <div class="ec-replay-box-head">
                <strong>📺 Replays: {replayListItem.name}</strong>
                <button type="button" class="ec-link-btn" on:click={() => (replayListItem = null)}>← Back to villages</button>
              </div>
              {#if replayListLoading}
                <p>Loading replays…</p>
              {:else}
                {#each replayList as r}
                  <div class="ec-replay-row">
                    <span>{'⭐'.repeat(Math.max(1, r.stars))} · {r.destructionPct}% · by {r.attacker}</span>
                    <button type="button" class="ec-action-btn test" data-action="play-world-replay" on:click={() => playWorldReplay(r)}>▶ Watch</button>
                  </div>
                {/each}
              {/if}
            </div>
          {:else if worldLoading}
            <p class="ec-loading">⏳ Loading world villages…</p>
          {:else}
            <div class="ec-world-grid">
              {#each worldItems as item (item.id)}
                <article class="ec-world-card">
                  <div class="ec-world-top">
                    <span class="ec-world-theme">{THEME_BY_ID[item.theme]?.emoji}</span>
                    <div>
                      <h4>{item.name}</h4>
                      <span class="ec-world-author">by {item.authorName} · {item.base.buildings.length} buildings</span>
                    </div>
                  </div>
                  <div class="ec-world-meta">
                    <span>⭐ {item.stars}/3 best</span>
                    <span>⚔️ {item.raids} raids</span>
                    <span>❤️ {item.likes}</span>
                  </div>
                  <div class="ec-world-actions">
                    <button type="button" class="ec-action-btn test" data-action="raid-world" on:click={() => raidWorldItem(item)}>⚔️ Raid</button>
                    <button type="button" class="ec-chip" data-action="world-replays" on:click={() => watchWorldReplays(item)}>📺 Replays</button>
                    <button type="button" class="ec-chip" class:liked={item.likedByMe} data-action="like-world" on:click={() => toggleLike(item)}>
                      {item.likedByMe ? '❤️' : '🤍'} {item.likes}
                    </button>
                    {#if item.isMine || profile?.publishedIds?.includes(item.id)}
                      <button type="button" class="ec-chip danger" data-action="delete-world" on:click={() => removeWorldItem(item)}>🗑️</button>
                    {/if}
                  </div>
                </article>
              {/each}
            </div>
          {/if}
        {:else if worldTab === 'defense'}
          <div class="ec-defense-head">
            <p>Raids against <strong>{village?.name}</strong>. Villages auto-repair after every battle!</p>
            <button type="button" class="ec-action-btn publish" data-action="simulate-defense" on:click={simulateDefenseEntry}>🎲 Simulate Incoming Raid</button>
          </div>
          {#if (profile?.defenseLog || []).length === 0}
            <p class="ec-empty">🛡️ No defenses yet! Publish your base or simulate an incoming raid to test your walls & traps.</p>
          {:else}
            <div class="ec-defense-list">
              {#each profile.defenseLog as d (d.id)}
                <div class="ec-defense-row">
                  <span class="ec-def-attacker">⚔️ <strong>{d.attacker || 'Guest'}</strong></span>
                  <span>{'⭐'.repeat(d.stars)}{'☆'.repeat(3 - d.stars)}</span>
                  <span>💥 {d.destructionPct}%</span>
                  <span>⏱ {Math.round(d.ticks / 30)}s</span>
                  {#if d.replay}
                    <button type="button" class="ec-chip" data-action="watch-defense" on:click={() => watchDefenseReplay(d)}>📺 Replay</button>
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        {:else}
          <div class="ec-share-section">
            <h4>📤 Share Your Village</h4>
            <p>Anyone can paste this code to import your exact village layout, colors & pixel textures!</p>
            <textarea class="ec-share-code" readonly rows="3" value={village ? encodeClashShareCode(village, profile?.customTextures) : ''}></textarea>
            <button type="button" class="ec-action-btn publish" data-action="copy-share-modal" on:click={copyShareCode}>📋 Copy Share Code</button>
            <hr />
            <h4>📥 Import a Village</h4>
            <textarea class="ec-share-code" rows="3" bind:value={shareInput} placeholder="Paste EDITCLASH1:... code here" data-input="share-code"></textarea>
            <button type="button" class="ec-action-btn test" data-action="import-share" on:click={importShareCode}>📥 Import Village</button>
          </div>
        {/if}
      </div>
    </div>
  {/if}

  <!-- AI Architect Modal -->
  {#if showAiModal}
    <div class="ec-overlay">
      <div class="ec-modal" role="dialog" aria-modal="true" aria-labelledby="ec-ai-title">
        <div class="ec-modal-head">
          <h2 id="ec-ai-title">✨ DeepSeek AI Architect</h2>
          <button type="button" class="ec-close" data-action="close-ai" on:click={() => (showAiModal = false)}>✕</button>
        </div>
        <p>Describe your dream village! DeepSeek AI (or our offline architect) builds a valid 16×16 layout with walls, defenses & traps.</p>
        <textarea
          class="ec-ai-prompt"
          rows="3"
          bind:value={aiPrompt}
          placeholder="e.g. A cozy candy castle with a double wall ring and lots of trees"
          data-input="ai-prompt"
        ></textarea>
        <div class="ec-chip-row">
          {#each ['🏰 Ring fortress', '🍭 Pink candy maze', '🦖 Dino diamond den', '🚀 Space dragon base'] as suggestion}
            <button type="button" class="ec-chip" on:click={() => (aiPrompt = suggestion)}>{suggestion}</button>
          {/each}
        </div>
        <label class="ec-studio-label" for="ec-ai-theme">Theme</label>
        <select id="ec-ai-theme" class="ec-select full" bind:value={aiTheme} data-input="ai-theme">
          <option value="auto">✨ Auto (match prompt)</option>
          {#each THEMES as t}<option value={t.id}>{t.emoji} {t.name}</option>{/each}
        </select>
        <div class="ec-modal-actions">
          <button type="button" class="ec-action-btn publish" data-action="ai-generate" disabled={aiBusy || !aiPrompt.trim()} on:click={runAiArchitect}>
            {aiBusy ? '🏗️ Architecting…' : '✨ Generate Village'}
          </button>
          {#if aiPreview}
            <button type="button" class="ec-action-btn" data-action="ai-preview" on:click={previewAiOnIsland}>👀 Preview</button>
            <button type="button" class="ec-action-btn test" data-action="ai-apply" on:click={applyAiVillage}>✅ Apply to My Village</button>
          {/if}
        </div>
        {#if aiPreview}
          <div class="ec-ai-preview-info">
            <strong>{aiPreview.name}</strong> · {THEME_BY_ID[aiPreview.theme]?.name} · {aiPreview.buildings.length} buildings
            <span class="ec-source-pill">{aiSource === 'deepseek' ? '☁️ DeepSeek AI' : '📡 Offline Architect'}</span>
          </div>
        {/if}
      </div>
    </div>
  {/if}

  <!-- Texture Picker Modal -->
  {#if showTextureModal}
    <div class="ec-overlay">
      <div class="ec-modal wide-modal" role="dialog" aria-modal="true" aria-labelledby="ec-tex-title">
        <div class="ec-modal-head">
          <h2 id="ec-tex-title">🧱 Choose {textureTarget === 'wall' ? 'Wall' : 'Tower'} Pixel Texture</h2>
          <button type="button" class="ec-close" data-action="close-textures" on:click={() => (showTextureModal = false)}>✕</button>
        </div>
        <p class="ec-muted">Clean solid colors stay default; pick a 16×16 pixel accent for your walls or tower spires!</p>
        <div class="ec-tex-grid">
          <button type="button" class="ec-tex-swatch" data-texture="" on:click={() => chooseTexture('')}>
            <span class="ec-tex-solid"></span>
            <span>{textureTarget === 'wall' ? 'Classic Stone' : 'Clean Solid'}</span>
          </button>
          {#each TEXTURE_PRESETS as preset}
            <button type="button" class="ec-tex-swatch" data-texture={preset.id} on:click={() => chooseTexture(preset.id)}>
              <img src={makeTexturePreviewDataUrl(TINTABLE_TEXTURE_IDS.has(preset.id) ? buildTintedTextureDef(preset, COLORS[profile?.castleColor || 8]) : preset)} alt="" />
              <span>{preset.name}</span>
            </button>
          {/each}
          {#each communityTextures as tex (tex.key)}
            <button type="button" class="ec-tex-swatch" data-texture={tex.key} on:click={() => chooseTexture(tex.key)}>
              <img src={makeTexturePreviewDataUrl(tex)} alt="" />
              <span>✨ {tex.name}</span>
            </button>
          {/each}
        </div>
        {#if communityLoading}<p class="ec-muted">⏳ Loading shared AI textures…</p>{/if}
        {#if communityOffline}<p class="ec-muted">📡 Community textures offline — all 24 built-in pixel presets ready!</p>{/if}
      </div>
    </div>
  {/if}

  <!-- Help Modal -->
  {#if showHelp}
    <div class="ec-overlay">
      <div class="ec-modal" role="dialog" aria-modal="true">
        <div class="ec-modal-head">
          <h2>❓ How to Play EditClash 3D</h2>
          <button type="button" class="ec-close" on:click={() => (showHelp = false)}>✕</button>
        </div>
        <ul class="ec-help-list">
          <li>🏰 <strong>Build:</strong> Place buildings instantly on the 14×14 lawn. Drag walls to paint, drag buildings to move, and test-attack your own base!</li>
          <li>⚔️ <strong>Raid:</strong> Pick 1 of 8 campaign bases. Tap the outer grass ring to deploy 6 unique troops; tap anywhere to cast ⚡ Lightning Zap or 💚 Heal Ring.</li>
          <li>⭐ <strong>Stars:</strong> Earn 1 star for 50% destruction, 1 for destroying the Town Hall, and 1 for 100% clear! Stars go straight into your Star Bank.</li>
          <li>🛡️ <strong>Troops:</strong> Giants tank defenses, Wall Breakers pop walls, Dragons fly over walls, and Healer Fairies mend ground buddies.</li>
          <li>🎥 <strong>Camera:</strong> Drag to pan, right-drag (or Shift-drag) to orbit, scroll/pinch to zoom, and press <kbd>R</kbd> or 🎥 to reset view.</li>
        </ul>
      </div>
    </div>
  {/if}

  {#if toastMsg}
    <div class="ec-toast {toastKind}" style="top: {Math.max(76, topbarHeight + 20)}px" role="status">{toastMsg}</div>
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

  .ec-host {
    position: relative;
    width: 100%;
    height: min(82vh, 800px);
    min-height: 560px;
    border-radius: 1.5rem;
    overflow: hidden;
    background: #7dd3fc;
    border: 3px solid #ffffff;
    box-shadow: 0 16px 40px rgba(30, 41, 59, 0.18);
    font-family: 'Pixelify Sans', system-ui, -apple-system, sans-serif;
    color: #1e293b;
    text-align: left;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
  }

  .ec-host.standalone {
    width: 100%;
    height: 100%;
    min-height: 0;
    max-height: none;
    border-radius: 0;
    border: none;
    box-shadow: none;
  }

  .ec-fs-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.26rem;
    padding: 0.32rem 0.58rem;
    border-radius: 0.75rem;
    border: 2px solid #cbd5e1;
    background: #1e293b;
    color: #ffffff;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    line-height: 1.1;
    cursor: pointer;
    white-space: nowrap;
    transition: transform 0.1s ease, background 0.15s ease, border-color 0.15s ease;
  }
  .ec-fs-ico {
    display: inline-flex;
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }
  .ec-fs-ico svg {
    width: 100%;
    height: 100%;
  }
  .ec-fs-btn:hover {
    background: #334155;
    border-color: #38bdf8;
    transform: translateY(-1px);
  }
  .ec-fs-btn.active {
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    border-color: #c7d2fe;
    color: #ffffff;
  }

  .ec-canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    cursor: grab;
  }
  .ec-canvas:active {
    cursor: grabbing;
  }

  /* ---------- Top Bar ---------- */
  .ec-topbar {
    position: absolute;
    top: 0.65rem;
    left: 0.65rem;
    right: 0.65rem;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    padding: 0.36rem 0.5rem;
    border-radius: 1.1rem;
    background: rgba(255, 255, 255, 0.92);
    border: 2px solid rgba(255, 255, 255, 0.95);
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.14);
    backdrop-filter: blur(8px);
    flex-wrap: wrap;
  }
  .ec-brand {
    display: flex;
    align-items: center;
    gap: 0.36rem;
  }
  .ec-logo {
    font-size: 1.4rem;
    line-height: 1;
    filter: drop-shadow(0 2px 2px rgba(15, 23, 42, 0.15));
  }
  .ec-brand-text {
    display: grid;
    line-height: 1.05;
  }
  .ec-title {
    font-size: 1.08rem;
    font-weight: 700;
    color: #1e1b4b;
    white-space: nowrap;
  }
  .ec-title em {
    font-style: normal;
    color: #d97706;
  }
  .ec-subtitle {
    font-size: 0.7rem;
    color: #64748b;
    font-family: system-ui, sans-serif;
    font-weight: 700;
    white-space: nowrap;
  }

  .ec-mode-tabs {
    display: flex;
    gap: 0.18rem;
    background: #f1f5f9;
    padding: 0.16rem;
    border-radius: 0.9rem;
  }
  .ec-mode-tabs button {
    border: none;
    background: transparent;
    color: #475569;
    font-family: inherit;
    font-size: 0.88rem;
    font-weight: 700;
    padding: 0.34rem 0.52rem;
    border-radius: 0.7rem;
    cursor: pointer;
    transition: transform 0.1s ease, background 0.15s ease, color 0.15s ease;
    white-space: nowrap;
  }
  .ec-mode-tabs button:hover {
    background: #e2e8f0;
  }
  .ec-mode-tabs button:active {
    transform: scale(0.95);
  }
  .ec-mode-tabs button.active {
    background: linear-gradient(135deg, #f59e0b, #f97316);
    color: #ffffff;
    box-shadow: 0 3px 8px rgba(217, 119, 6, 0.35);
  }

  .ec-top-actions {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }
  .ec-pill {
    padding: 0.24rem 0.52rem;
    border-radius: 999px;
    font-size: 0.88rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .ec-stars {
    background: linear-gradient(135deg, #fef08a, #fbbf24);
    color: #78350f;
    border: 2px solid #ffffff;
    box-shadow: 0 2px 6px rgba(217, 119, 6, 0.25);
  }
  .ec-icon-btn {
    width: 1.95rem;
    height: 1.95rem;
    display: grid;
    place-items: center;
    border-radius: 0.7rem;
    border: 2px solid #e2e8f0;
    background: #ffffff;
    font-size: 0.96rem;
    cursor: pointer;
    opacity: 0.65;
    transition: transform 0.1s ease, opacity 0.15s ease;
  }
  .ec-icon-btn.on,
  .ec-icon-btn:hover {
    opacity: 1;
    border-color: #93c5fd;
  }
  .ec-icon-btn:active {
    transform: scale(0.92);
  }

  .ec-player-wrap {
    position: relative;
  }
  .ec-player-badge {
    border: 2px solid #c7d2fe;
    background: linear-gradient(135deg, #eef2ff, #e0e7ff);
    color: #312e81;
    font-family: inherit;
    font-size: 0.92rem;
    font-weight: 700;
    padding: 0.34rem 0.7rem;
    border-radius: 999px;
    cursor: pointer;
    white-space: nowrap;
  }
  .ec-dropdown {
    position: absolute;
    right: 0;
    top: calc(100% + 0.45rem);
    min-width: 220px;
    background: #ffffff;
    border: 3px solid #e0e7ff;
    border-radius: 1rem;
    box-shadow: 0 14px 32px rgba(15, 23, 42, 0.22);
    padding: 0.35rem;
    display: grid;
    gap: 0.2rem;
    z-index: 40;
  }
  .ec-dropdown button {
    border: none;
    background: transparent;
    text-align: left;
    padding: 0.55rem 0.65rem;
    border-radius: 0.65rem;
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: 700;
    color: #1e293b;
    cursor: pointer;
  }
  .ec-dropdown button:hover {
    background: #f1f5f9;
  }
  .ec-dropdown button.danger {
    color: #dc2626;
    background: #fef2f2;
  }

  /* ---------- Battle Banner ---------- */
  .ec-battle-banner {
    position: absolute;
    top: 4.35rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 18;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.34rem 0.65rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.86);
    color: #ffffff;
    border: 2px solid rgba(255, 255, 255, 0.22);
    box-shadow: 0 8px 22px rgba(15, 23, 42, 0.3);
    backdrop-filter: blur(6px);
    max-width: calc(100% - 1.5rem);
    flex-wrap: nowrap;
    white-space: nowrap;
  }
  .ec-battle-info {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }
  .ec-enemy-name {
    font-size: 0.9rem;
    font-weight: 700;
    white-space: nowrap;
  }
  .ec-live-stars {
    display: flex;
    gap: 0.08rem;
    font-size: 1.2rem;
    line-height: 1;
  }
  .ec-live-stars span {
    color: #475569;
    transition: color 0.2s ease, transform 0.2s ease;
  }
  .ec-live-stars span.lit {
    color: #fbbf24;
    text-shadow: 0 0 8px rgba(251, 191, 36, 0.7);
    transform: scale(1.12);
  }
  .ec-battle-meter {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 150px;
  }
  .ec-meter-track {
    position: relative;
    width: 120px;
    height: 0.75rem;
    border-radius: 999px;
    background: #334155;
    overflow: hidden;
  }
  .ec-meter-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #22c55e, #facc15);
    transition: width 0.25s ease;
  }
  .ec-meter-50 {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #ffffff;
  }
  .ec-pct {
    font-size: 1rem;
    font-weight: 700;
    color: #fef08a;
    min-width: 2.8rem;
  }
  .ec-battle-controls {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }
  .ec-timer {
    font-size: 0.95rem;
    color: #e2e8f0;
  }
  .ec-mini-btn {
    border: 2px solid #475569;
    background: #1e293b;
    color: #f8fafc;
    font-family: inherit;
    font-size: 0.85rem;
    font-weight: 700;
    padding: 0.28rem 0.6rem;
    border-radius: 999px;
    cursor: pointer;
  }
  .ec-mini-btn.stop {
    border-color: #fca5a5;
    background: #7f1d1d;
  }

  /* ---------- Bottom Panels (Build / Campaign / Deck) ---------- */
  .ec-build-panel,
  .ec-campaign-panel,
  .ec-deck {
    position: absolute;
    left: 0.65rem;
    right: 0.65rem;
    bottom: 0.65rem;
    z-index: 18;
    background: rgba(255, 255, 255, 0.94);
    border: 2px solid #ffffff;
    border-radius: 1.15rem;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18);
    backdrop-filter: blur(8px);
    padding: 0.5rem 0.65rem;
  }
  .ec-build-actions,
  .ec-camp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-bottom: 0.42rem;
  }
  .ec-auto-group {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }
  .ec-panel-label {
    font-size: 0.9rem;
    font-weight: 700;
    color: #475569;
  }
  .ec-build-right {
    display: flex;
    gap: 0.4rem;
  }
  .ec-build-palette {
    display: flex;
    gap: 0.4rem;
    overflow-x: auto;
    padding-bottom: 0.25rem;
    scrollbar-width: thin;
    scrollbar-color: #cbd5e1 transparent;
  }
  .ec-build-palette::-webkit-scrollbar,
  .ec-camp-list::-webkit-scrollbar,
  .ec-deck-row::-webkit-scrollbar {
    height: 5px;
  }
  .ec-build-palette::-webkit-scrollbar-track,
  .ec-camp-list::-webkit-scrollbar-track,
  .ec-deck-row::-webkit-scrollbar-track {
    background: transparent;
  }
  .ec-build-palette::-webkit-scrollbar-thumb,
  .ec-camp-list::-webkit-scrollbar-thumb,
  .ec-deck-row::-webkit-scrollbar-thumb {
    background: #cbd5e1;
    border-radius: 999px;
  }
  .ec-build-card {
    position: relative;
    flex: 0 0 auto;
    width: 78px;
    display: grid;
    justify-items: center;
    gap: 0.08rem;
    padding: 0.38rem 0.25rem;
    border-radius: 0.8rem;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    font-family: inherit;
    cursor: pointer;
    transition: transform 0.1s ease, border-color 0.12s ease, background 0.12s ease;
  }
  .ec-build-card:hover {
    transform: translateY(-2px);
    border-color: #93c5fd;
  }
  .ec-build-card.selected {
    border-color: #16a34a;
    background: #dcfce7;
    box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.25);
  }
  .ec-build-card.delete.selected {
    border-color: #dc2626;
    background: #fee2e2;
  }
  .ec-b-emoji {
    font-size: 1.35rem;
    line-height: 1.1;
  }
  .ec-b-name {
    font-size: 0.74rem;
    font-weight: 700;
    color: #334155;
    text-align: center;
    line-height: 1.05;
  }
  .ec-b-count {
    position: absolute;
    top: 0.15rem;
    right: 0.25rem;
    font-size: 0.68rem;
    font-weight: 700;
    color: #0369a1;
    background: #e0f2fe;
    border-radius: 999px;
    padding: 0 0.3rem;
  }
  .ec-build-hint {
    margin-top: 0.3rem;
    font-family: system-ui, sans-serif;
    font-size: 0.78rem;
    font-weight: 600;
    color: #334155;
    text-align: center;
  }
  .ec-build-hint.subtle {
    color: #64748b;
  }
  .ec-link-btn {
    border: none;
    background: transparent;
    color: #2563eb;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    cursor: pointer;
    text-decoration: underline;
  }

  .ec-chip {
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-family: inherit;
    font-size: 0.82rem;
    font-weight: 700;
    padding: 0.25rem 0.6rem;
    border-radius: 999px;
    cursor: pointer;
    white-space: nowrap;
    transition: transform 0.1s ease, background 0.12s ease;
  }
  .ec-chip:hover {
    background: #f1f5f9;
    transform: translateY(-1px);
  }
  .ec-chip.active {
    border-color: #6366f1;
    background: #eef2ff;
    color: #3730a3;
  }
  .ec-chip.liked {
    border-color: #f9a8d4;
    background: #fdf2f8;
    color: #be185d;
  }
  .ec-chip.danger {
    border-color: #fecaca;
    color: #dc2626;
  }

  .ec-action-btn {
    border: 2px solid #ffffff;
    border-radius: 999px;
    padding: 0.38rem 0.9rem;
    font-family: inherit;
    font-size: 0.92rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 3px 8px rgba(15, 23, 42, 0.15);
    transition: transform 0.1s ease;
    white-space: nowrap;
  }
  .ec-action-btn:active {
    transform: scale(0.96);
  }
  .ec-action-btn:disabled {
    opacity: 0.55;
    cursor: wait;
  }
  .ec-action-btn.test {
    background: linear-gradient(135deg, #22c55e, #16a34a);
    color: #ffffff;
  }
  .ec-action-btn.publish {
    background: linear-gradient(135deg, #8b5cf6, #6366f1);
    color: #ffffff;
  }
  .ec-action-btn.delete-btn {
    background: #ffffff;
    color: #dc2626;
    border-color: #fca5a5;
  }
  .ec-action-btn.delete-btn.armed {
    background: linear-gradient(135deg, #ef4444, #dc2626);
    color: #ffffff;
    border-color: #fecaca;
    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.25);
  }
  .ec-action-btn.wide {
    width: 100%;
    margin-top: 0.45rem;
  }

  /* ---------- Campaign ---------- */
  .ec-camp-head h3 {
    margin: 0;
    font-size: 1.15rem;
    color: #1e1b4b;
  }
  .ec-camp-head p {
    margin: 0;
    font-family: system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 600;
    color: #64748b;
  }
  .ec-camp-list {
    display: flex;
    gap: 0.45rem;
    overflow-x: auto;
    padding-bottom: 0.15rem;
    scrollbar-width: thin;
  }
  .ec-camp-card {
    flex: 0 0 auto;
    width: 122px;
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 0.1rem 0.3rem;
    padding: 0.4rem 0.5rem;
    border-radius: 0.8rem;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }
  .ec-camp-card.active {
    border-color: #f59e0b;
    background: #fffbeb;
    box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.25);
  }
  .ec-camp-num {
    font-size: 0.8rem;
    font-weight: 700;
    color: #64748b;
  }
  .ec-camp-theme {
    justify-self: end;
  }
  .ec-camp-name {
    grid-column: 1 / -1;
    font-size: 0.86rem;
    font-weight: 700;
    color: #1e293b;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ec-camp-stars {
    grid-column: 1 / -1;
    color: #cbd5e1;
    font-size: 0.95rem;
    letter-spacing: 0.08em;
  }
  .ec-camp-stars span.lit {
    color: #f59e0b;
  }

  /* ---------- Troop Deck ---------- */
  .ec-deck {
    display: grid;
    gap: 0.25rem;
  }
  .ec-deck-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  .ec-deck-divider {
    width: 2px;
    height: 42px;
    background: #cbd5e1;
    flex-shrink: 0;
    margin: 0 0.15rem;
  }
  .ec-troop-card {
    position: relative;
    flex: 0 0 auto;
    width: 74px;
    display: grid;
    justify-items: center;
    padding: 0.3rem 0.25rem;
    border-radius: 0.8rem;
    border: 2px solid #cbd5e1;
    background: linear-gradient(180deg, #ffffff, #f1f5f9);
    font-family: inherit;
    cursor: pointer;
    transition: transform 0.1s ease, border-color 0.12s ease;
  }
  .ec-troop-card:hover:not(:disabled) {
    transform: translateY(-3px);
  }
  .ec-troop-card.selected {
    border-color: #22c55e;
    background: linear-gradient(180deg, #ecfdf5, #bbf7d0);
    box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.28);
    transform: translateY(-4px);
  }
  .ec-troop-card.spell.selected {
    border-color: #eab308;
    background: linear-gradient(180deg, #fefce8, #fef08a);
    box-shadow: 0 0 0 3px rgba(234, 179, 8, 0.28);
  }
  .ec-troop-card.empty {
    opacity: 0.42;
    filter: grayscale(0.8);
    cursor: not-allowed;
  }
  .ec-t-emoji {
    font-size: 1.4rem;
    line-height: 1.1;
  }
  .ec-t-name {
    font-size: 0.76rem;
    font-weight: 700;
    color: #334155;
  }
  .ec-t-count {
    position: absolute;
    top: -0.35rem;
    right: -0.3rem;
    min-width: 1.35rem;
    height: 1.35rem;
    display: grid;
    place-items: center;
    border-radius: 999px;
    background: #1e293b;
    color: #ffffff;
    font-size: 0.78rem;
    font-weight: 700;
    border: 2px solid #ffffff;
  }
  .ec-deck-hint {
    text-align: center;
    font-family: system-ui, sans-serif;
    font-size: 0.78rem;
    font-weight: 700;
    color: #475569;
  }

  /* ---------- Studio Panel ---------- */
  .ec-studio-panel {
    position: absolute;
    top: 4.4rem;
    right: 0.75rem;
    bottom: 0.75rem;
    z-index: 18;
    width: min(320px, calc(100% - 1.5rem));
    overflow-y: auto;
    background: rgba(255, 255, 255, 0.95);
    border: 3px solid #ffffff;
    border-radius: 1.25rem;
    box-shadow: 0 12px 30px rgba(15, 23, 42, 0.2);
    backdrop-filter: blur(8px);
    padding: 0.9rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .ec-studio-panel::-webkit-scrollbar,
  .ec-modal::-webkit-scrollbar,
  .ec-overlay::-webkit-scrollbar {
    width: 6px;
  }
  .ec-studio-panel::-webkit-scrollbar-track,
  .ec-modal::-webkit-scrollbar-track,
  .ec-overlay::-webkit-scrollbar-track {
    background: transparent;
  }
  .ec-studio-panel::-webkit-scrollbar-thumb,
  .ec-modal::-webkit-scrollbar-thumb,
  .ec-overlay::-webkit-scrollbar-thumb {
    background: #cbd5e1;
    border-radius: 999px;
  }
  .ec-studio-panel h3 {
    margin: 0;
    font-size: 1.25rem;
    color: #312e81;
  }
  .ec-studio-section {
    display: grid;
    gap: 0.35rem;
  }
  .ec-studio-label {
    font-size: 0.9rem;
    font-weight: 700;
    color: #475569;
  }
  .ec-theme-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.35rem;
  }
  .ec-theme-card {
    border: 2px solid #cbd5e1;
    background: #f8fafc;
    border-radius: 0.75rem;
    padding: 0.42rem 0.35rem;
    font-family: inherit;
    font-size: 0.84rem;
    font-weight: 700;
    color: #334155;
    cursor: pointer;
  }
  .ec-theme-card.active {
    border-color: #8b5cf6;
    background: #f5f3ff;
    color: #5b21b6;
    box-shadow: 0 0 0 2px rgba(139, 92, 246, 0.2);
  }
  .ec-swatches {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 0.32rem;
  }
  .ec-swatch {
    width: 100%;
    aspect-ratio: 1;
    min-height: 1.7rem;
    border-radius: 0.5rem;
    border: 2px solid #ffffff;
    box-shadow: 0 0 0 1.5px #cbd5e1;
    cursor: pointer;
    transition: transform 0.1s ease;
  }
  .ec-swatch:hover {
    transform: scale(1.1);
  }
  .ec-swatch.active {
    box-shadow: 0 0 0 3px #1e293b;
    transform: scale(1.08);
  }
  .ec-tex-row {
    display: grid;
    gap: 0.35rem;
  }
  .ec-tex-btn {
    border: 2px solid #cbd5e1;
    background: #ffffff;
    border-radius: 0.7rem;
    padding: 0.42rem 0.6rem;
    font-family: inherit;
    font-size: 0.86rem;
    font-weight: 700;
    color: #334155;
    text-align: left;
    cursor: pointer;
  }
  .ec-ai-launch {
    border: 2px solid #ffffff;
    border-radius: 0.9rem;
    padding: 0.65rem;
    background: linear-gradient(135deg, #7c3aed, #ec4899);
    color: #ffffff;
    font-family: inherit;
    font-size: 1.02rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 6px 14px rgba(124, 58, 237, 0.35);
  }

  /* ---------- Overlays & Modals ---------- */
  .ec-overlay {
    position: absolute;
    inset: 0;
    z-index: 50;
    display: grid;
    place-items: center;
    padding: 1rem;
    background: rgba(15, 23, 42, 0.48);
    backdrop-filter: blur(3px);
    overflow-y: auto;
    touch-action: pan-y;
  }
  .ec-result-card,
  .ec-login-card,
  .ec-modal {
    width: min(100%, 440px);
    max-height: calc(100% - 0.5rem);
    overflow-y: auto;
    background: linear-gradient(160deg, #ffffff 0%, #fffbeb 100%);
    border: 4px solid #fbbf24;
    border-radius: 1.5rem;
    box-shadow: 0 24px 60px rgba(15, 23, 42, 0.4);
    padding: 1.25rem;
    text-align: center;
    animation: ecPop 0.28s cubic-bezier(0.22, 1.2, 0.36, 1);
    touch-action: pan-y;
  }
  .ec-modal {
    border-color: #c7d2fe;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }
  .ec-modal.wide-modal {
    width: min(100%, 760px);
  }
  @keyframes ecPop {
    from { opacity: 0; transform: translateY(14px) scale(0.94); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .ec-result-burst {
    font-size: 2.6rem;
    line-height: 1;
  }
  .ec-result-card h2 {
    margin: 0.35rem 0;
    font-size: 1.9rem;
    color: #1e1b4b;
  }
  .ec-result-stars {
    display: flex;
    justify-content: center;
    gap: 0.35rem;
    font-size: 2.8rem;
    line-height: 1.1;
  }
  .ec-result-stars span {
    color: #cbd5e1;
    animation: ecStarPop 0.4s cubic-bezier(0.22, 1.4, 0.36, 1) both;
  }
  .ec-result-stars span.lit {
    color: #fbbf24;
    text-shadow: 0 3px 0 #b45309, 0 6px 14px rgba(251, 191, 36, 0.45);
  }
  @keyframes ecStarPop {
    from { transform: scale(0) rotate(-30deg); }
    to { transform: scale(1) rotate(0deg); }
  }
  .ec-result-stats {
    font-family: system-ui, sans-serif;
    font-size: 0.92rem;
    font-weight: 600;
    color: #475569;
    margin: 0.35rem 0;
  }
  .ec-result-reward {
    display: inline-block;
    padding: 0.3rem 0.8rem;
    border-radius: 999px;
    background: #fef3c7;
    border: 2px solid #fcd34d;
    color: #92400e;
    font-weight: 700;
    font-size: 0.95rem;
    margin-bottom: 0.5rem;
  }
  .ec-result-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
    margin-top: 0.65rem;
  }
  .ec-result-actions button {
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #1e293b;
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: 700;
    padding: 0.6rem 0.5rem;
    border-radius: 0.9rem;
    cursor: pointer;
    transition: transform 0.1s ease;
  }
  .ec-result-actions button:hover {
    transform: translateY(-2px);
  }
  .ec-result-actions button.primary {
    background: linear-gradient(135deg, #22c55e, #16a34a);
    border-color: #bbf7d0;
    color: #ffffff;
  }
  .ec-result-actions button.next {
    background: linear-gradient(135deg, #8b5cf6, #6366f1);
    border-color: #ddd6fe;
    color: #ffffff;
  }

  /* ---------- Login Modal ---------- */
  .login-overlay {
    background: linear-gradient(160deg, rgba(30, 27, 75, 0.72), rgba(15, 23, 42, 0.62));
  }
  .ec-login-card {
    border-color: #93c5fd;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0.45rem;
    width: min(100%, 400px);
  }
  .ec-login-mascot {
    font-size: 2.3rem;
    line-height: 1;
  }
  .ec-login-card h2 {
    margin: 0;
    font-size: 1.65rem;
    color: #1e1b4b;
    text-align: center;
  }
  .ec-login-sub {
    margin: 0 0 0.25rem;
    font-family: system-ui, sans-serif;
    font-size: 0.85rem;
    font-weight: 600;
    color: #64748b;
    text-align: center;
  }
  .ec-login-label {
    font-size: 0.88rem;
    font-weight: 700;
    color: #475569;
    text-align: left;
  }
  .ec-saved-players {
    display: grid;
    gap: 0.25rem;
  }
  .ec-saved-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .ec-text-input,
  .ec-select,
  .ec-ai-prompt,
  .ec-share-code {
    width: 100%;
    box-sizing: border-box;
    border: 2px solid #cbd5e1;
    border-radius: 0.75rem;
    padding: 0.55rem 0.75rem;
    font-family: inherit;
    font-size: 1rem;
    font-weight: 700;
    color: #0f172a;
    background: #ffffff;
    outline: none;
  }
  .ec-text-input:focus,
  .ec-select:focus,
  .ec-ai-prompt:focus,
  .ec-share-code:focus {
    border-color: #3b82f6;
    box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.18);
  }
  .ec-pin-wrap {
    position: relative;
    display: grid;
    place-items: center;
  }
  .ec-pin-dots {
    display: flex;
    gap: 0.55rem;
    padding: 0.25rem 0;
  }
  .ec-pin-dot {
    width: 2.5rem;
    height: 2.5rem;
    display: grid;
    place-items: center;
    border-radius: 0.8rem;
    border: 2px solid #cbd5e1;
    background: #f8fafc;
    color: #e2e8f0;
    font-size: 1.3rem;
  }
  .ec-pin-dot.filled {
    border-color: #3b82f6;
    background: #dbeafe;
    color: #1d4ed8;
  }
  .ec-pin-hidden {
    position: absolute;
    inset: 0;
    opacity: 0;
    width: 100%;
    height: 100%;
    cursor: pointer;
  }
  .ec-keypad {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.38rem;
  }
  .ec-key {
    border: 2px solid #cbd5e1;
    border-bottom-width: 4px;
    background: #ffffff;
    border-radius: 0.75rem;
    padding: 0.42rem;
    font-family: inherit;
    font-size: 1.25rem;
    font-weight: 700;
    color: #1e293b;
    cursor: pointer;
    transition: transform 0.08s ease;
  }
  .ec-key:active {
    transform: translateY(2px);
    border-bottom-width: 2px;
  }
  .ec-key.util {
    font-size: 0.95rem;
    background: #f1f5f9;
    color: #475569;
  }
  .ec-login-error {
    margin: 0;
    font-family: system-ui, sans-serif;
    font-size: 0.84rem;
    font-weight: 700;
    color: #dc2626;
    text-align: center;
  }
  .ec-login-actions {
    display: grid;
    gap: 0.4rem;
    margin-top: 0.25rem;
  }
  .ec-login-play {
    border: 2px solid #bbf7d0;
    border-radius: 0.9rem;
    padding: 0.68rem;
    background: linear-gradient(135deg, #22c55e, #16a34a);
    color: #ffffff;
    font-family: inherit;
    font-size: 1.1rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 5px 12px rgba(34, 197, 94, 0.35);
  }
  .ec-login-guest {
    border: 2px solid #cbd5e1;
    border-radius: 0.9rem;
    padding: 0.5rem;
    background: #ffffff;
    color: #475569;
    font-family: inherit;
    font-size: 0.98rem;
    font-weight: 700;
    cursor: pointer;
  }

  /* ---------- Modal Contents ---------- */
  .ec-modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .ec-modal-head h2 {
    margin: 0;
    font-size: 1.4rem;
    color: #1e1b4b;
  }
  .ec-close {
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    border: 2px solid #cbd5e1;
    background: #f8fafc;
    font-size: 1rem;
    cursor: pointer;
  }
  .ec-modal-tabs {
    display: flex;
    gap: 0.3rem;
    border-bottom: 2px solid #e2e8f0;
    padding-bottom: 0.35rem;
    flex-wrap: wrap;
  }
  .ec-modal-tabs button {
    border: none;
    background: transparent;
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: 700;
    color: #64748b;
    padding: 0.35rem 0.65rem;
    border-radius: 0.6rem;
    cursor: pointer;
  }
  .ec-modal-tabs button.active {
    background: #eef2ff;
    color: #4338ca;
  }
  .ec-filter-bar,
  .ec-defense-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .ec-filter-group {
    display: flex;
    gap: 0.3rem;
  }
  .ec-filter-bar .ec-select {
    width: auto;
    min-width: 140px;
    padding: 0.35rem 0.6rem;
    font-size: 0.88rem;
  }
  .ec-select.full {
    width: 100%;
  }
  .ec-offline-banner {
    margin: 0;
    padding: 0.45rem 0.65rem;
    border-radius: 0.7rem;
    background: #fef3c7;
    color: #92400e;
    font-family: system-ui, sans-serif;
    font-size: 0.8rem;
    font-weight: 700;
  }
  .ec-world-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 0.6rem;
  }
  .ec-world-card {
    border: 2px solid #e2e8f0;
    border-radius: 1rem;
    background: #f8fafc;
    padding: 0.65rem;
    display: grid;
    gap: 0.45rem;
  }
  .ec-world-top {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }
  .ec-world-theme {
    font-size: 1.7rem;
  }
  .ec-world-card h4 {
    margin: 0;
    font-size: 1rem;
    color: #1e293b;
  }
  .ec-world-author {
    font-family: system-ui, sans-serif;
    font-size: 0.74rem;
    font-weight: 600;
    color: #64748b;
  }
  .ec-world-meta {
    display: flex;
    gap: 0.6rem;
    font-family: system-ui, sans-serif;
    font-size: 0.78rem;
    font-weight: 700;
    color: #475569;
  }
  .ec-world-actions {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
  }
  .ec-replay-box {
    border: 2px solid #c7d2fe;
    background: #eef2ff;
    border-radius: 1rem;
    padding: 0.75rem;
  }
  .ec-replay-box-head,
  .ec-replay-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.3rem 0;
  }
  .ec-defense-list {
    display: grid;
    gap: 0.4rem;
  }
  .ec-defense-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.5rem 0.65rem;
    border-radius: 0.75rem;
    background: #f8fafc;
    border: 2px solid #e2e8f0;
    font-size: 0.92rem;
  }
  .ec-empty {
    font-family: system-ui, sans-serif;
    color: #64748b;
    font-weight: 600;
    font-size: 0.9rem;
  }
  .ec-share-section {
    display: grid;
    gap: 0.5rem;
  }
  .ec-share-section h4 {
    margin: 0;
    font-size: 1.05rem;
  }
  .ec-share-section p {
    font-family: system-ui, sans-serif;
    font-size: 0.82rem;
    color: #64748b;
  }
  .ec-share-code {
    font-family: ui-monospace, monospace;
    font-size: 0.76rem;
    resize: vertical;
    user-select: text;
    -webkit-user-select: text;
  }
  .ec-ai-prompt {
    font-family: system-ui, sans-serif;
    font-weight: 600;
    resize: vertical;
    user-select: text;
    -webkit-user-select: text;
  }
  .ec-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
  }
  .ec-modal-actions {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
  }
  .ec-ai-preview-info {
    padding: 0.5rem 0.65rem;
    border-radius: 0.75rem;
    background: #ecfdf5;
    border: 2px solid #86efac;
    font-size: 0.92rem;
  }
  .ec-source-pill {
    display: inline-block;
    margin-left: 0.4rem;
    font-size: 0.75rem;
    color: #047857;
  }
  .ec-tex-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 0.45rem;
  }
  .ec-tex-swatch {
    display: grid;
    justify-items: center;
    gap: 0.25rem;
    padding: 0.45rem;
    border: 2px solid #cbd5e1;
    border-radius: 0.75rem;
    background: #ffffff;
    font-family: inherit;
    font-size: 0.76rem;
    font-weight: 700;
    color: #334155;
    cursor: pointer;
  }
  .ec-tex-swatch:hover {
    border-color: #6366f1;
    transform: translateY(-2px);
  }
  .ec-tex-swatch img,
  .ec-tex-solid {
    width: 44px;
    height: 44px;
    border-radius: 0.45rem;
    image-rendering: pixelated;
    border: 2px solid #e2e8f0;
  }
  .ec-tex-solid {
    background: #94a3b8;
  }
  .ec-muted {
    font-family: system-ui, sans-serif;
    font-size: 0.8rem;
    color: #64748b;
  }
  .ec-help-list {
    margin: 0;
    padding-left: 1.1rem;
    display: grid;
    gap: 0.5rem;
    font-family: system-ui, sans-serif;
    font-size: 0.88rem;
    font-weight: 600;
    color: #334155;
  }
  .ec-help-list kbd {
    background: #e2e8f0;
    border-radius: 0.3rem;
    padding: 0 0.3rem;
  }

  .ec-toast {
    position: absolute;
    top: 4.4rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 90;
    max-width: calc(100% - 2rem);
    padding: 0.5rem 1rem;
    border-radius: 999px;
    background: #1e1b4b;
    color: #ffffff;
    border: 2px solid #a5b4fc;
    font-size: 0.95rem;
    font-weight: 700;
    box-shadow: 0 10px 24px rgba(15, 23, 42, 0.35);
    pointer-events: none;
    text-align: center;
    animation: ecPop 0.22s ease;
  }
  .ec-toast.success {
    background: #065f46;
    border-color: #6ee7b7;
  }
  .ec-toast.error {
    background: #991b1b;
    border-color: #fca5a5;
  }

  @media (max-width: 820px) {
    .ec-host {
      min-height: 520px;
      height: 86vh;
    }
    .ec-host.standalone {
      min-height: 0;
      height: 100%;
      border-radius: 0;
    }
    .ec-topbar {
      gap: 0.35rem;
      padding: 0.35rem 0.45rem;
    }
    .ec-subtitle {
      display: none;
    }
    .ec-mode-tabs button span {
      display: none;
    }
    .ec-mode-tabs button {
      padding: 0.38rem 0.55rem;
      font-size: 1.05rem;
    }
    .ec-studio-panel {
      top: auto;
      max-height: 52%;
      width: calc(100% - 1.5rem);
    }
    .ec-battle-banner {
      top: 4.1rem;
      gap: 0.35rem;
      padding: 0.3rem 0.45rem;
      flex-wrap: wrap;
      white-space: normal;
      border-radius: 0.9rem;
      justify-content: center;
    }
    .ec-meter-track {
      width: 70px;
    }
  }
  @media (max-width: 520px) {
    .ec-brand-text {
      display: none;
    }
    .ec-stars {
      padding: 0.25rem 0.45rem;
      font-size: 0.85rem;
    }
    .ec-player-badge {
      padding: 0.3rem 0.5rem;
      font-size: 0.82rem;
    }
    .ec-build-card {
      width: 66px;
    }
    .ec-troop-card {
      width: 62px;
    }
    .ec-result-actions {
      grid-template-columns: 1fr;
    }
  }
</style>
