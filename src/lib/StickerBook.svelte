<script>
  import { confettiBurst, sfx } from './mathFeedback.js'
  import {
    ALBUM_SCENES,
    REWARD_CATALOG,
    STICKER_CATALOG,
    STICKER_CATEGORIES,
    clearAlbumBoard,
    movePlacedSticker,
    placeSticker,
    removePlacedSticker,
    scalePlacedSticker,
    setAlbumScene,
    starBank,
    unlockReward,
    unlockSticker,
  } from './starBank.js'

  const base = import.meta.env.BASE_URL
  const STICKERS_ART_URL = `${base}art/art-stickers.png`

  let tab = 'album' // 'album' | 'shop'
  let shopCategory = 'All'
  let selectedUid = null
  let artError = false
  let shopMsg = ''
  let shopMsgKind = ''

  let boardEl
  let draggingUid = null
  let dragPos = null // { x, y }
  let dragMoved = false
  let dragStartClient = null

  $: stickerMap = Object.fromEntries(STICKER_CATALOG.map((s) => [s.id, s]))
  $: unlockedSet = new Set($starBank.unlockedStickers || [])
  $: unlockedRewardSet = new Set($starBank.unlockedRewards || [])
  $: hasCrown = unlockedRewardSet.has('golden_crown')
  $: unlockedList = STICKER_CATALOG.filter((s) => unlockedSet.has(s.id))
  $: selectedPlaced = ($starBank.placedStickers || []).find((p) => p.uid === selectedUid) || null
  $: filteredShopStickers =
    shopCategory === 'All'
      ? STICKER_CATALOG
      : STICKER_CATALOG.filter((s) => s.category === shopCategory)
  $: sceneId = $starBank.sceneId || 'meadow'

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v))
  }

  function stampSticker(stickerId) {
    const x = Math.round(28 + Math.random() * 44)
    const y = Math.round(26 + Math.random() * 46)
    const placed = placeSticker({ stickerId, x, y, scale: 1 })
    if (placed) {
      selectedUid = placed.uid
      sfx.star()
    }
  }

  function pointerToBoardPct(e) {
    if (!boardEl) return { x: 50, y: 50 }
    const rect = boardEl.getBoundingClientRect()
    const x = clamp(((e.clientX - rect.left) / rect.width) * 100, 5, 95)
    const y = clamp(((e.clientY - rect.top) / rect.height) * 100, 7, 93)
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }
  }

  function onStickerPointerDown(e, item) {
    e.stopPropagation()
    e.preventDefault?.()
    selectedUid = item.uid
    draggingUid = item.uid
    dragMoved = false
    dragStartClient = { x: e.clientX, y: e.clientY }
    dragPos = { x: item.x, y: item.y }
    if (typeof e.pointerId === 'number') {
      e.currentTarget?.setPointerCapture?.(e.pointerId)
    }
  }

  function onStickerPointerMove(e) {
    if (!draggingUid) return
    e.preventDefault?.()
    if (dragStartClient) {
      const dist = Math.hypot(e.clientX - dragStartClient.x, e.clientY - dragStartClient.y)
      if (dist > 4) dragMoved = true
    }
    dragPos = pointerToBoardPct(e)
  }

  function onStickerPointerUp() {
    if (!draggingUid) return
    const uid = draggingUid
    const finalPos = dragPos
    draggingUid = null
    dragPos = null
    dragStartClient = null
    if (dragMoved && finalPos) {
      movePlacedSticker(uid, finalPos.x, finalPos.y)
      sfx.click()
    }
    dragMoved = false
  }

  function resizeSelected(delta) {
    if (!selectedPlaced) return
    const next = Math.round(clamp((selectedPlaced.scale || 1) + delta, 0.6, 2.0) * 100) / 100
    scalePlacedSticker(selectedPlaced.uid, next)
    sfx.click()
  }

  function deleteSelected() {
    if (!selectedPlaced) return
    const uid = selectedPlaced.uid
    selectedUid = null
    removePlacedSticker(uid)
    sfx.click()
  }

  function clearScene() {
    if (!$starBank.placedStickers.length) return
    selectedUid = null
    clearAlbumBoard()
    sfx.click()
  }

  function chooseScene(id) {
    setAlbumScene(id)
    sfx.click()
  }

  function buySticker(s) {
    if (unlockedSet.has(s.id)) {
      tab = 'album'
      stampSticker(s.id)
      return
    }
    if ($starBank.balance < s.cost) {
      sfx.wrong()
      shopMsg = `You need ${s.cost - $starBank.balance} more ⭐ to unlock ${s.name}!`
      shopMsgKind = 'warn'
      return
    }
    const ok = unlockSticker(s.id, s.cost)
    if (ok) {
      sfx.correct()
      sfx.star()
      confettiBurst(65)
      shopMsg = `🎉 Yay! You unlocked ${s.emoji} ${s.name}! Stamp it in your album!`
      shopMsgKind = 'ok'
    }
  }

  function buyReward(r) {
    if (unlockedRewardSet.has(r.id)) return
    if ($starBank.balance < r.cost) {
      sfx.wrong()
      shopMsg = `You need ${r.cost - $starBank.balance} more ⭐ for ${r.name}!`
      shopMsgKind = 'warn'
      return
    }
    const ok = unlockReward(r.id, r.cost)
    if (ok) {
      sfx.levelUp()
      confettiBurst(120)
      shopMsg = `👑 WOW! ${r.emoji} ${r.name} unlocked!`
      shopMsgKind = 'ok'
    }
  }
</script>

<section class="wrap">
  <header class="hero" class:crowned={hasCrown}>
    {#if !artError}
      <img
        class="hero-art"
        src={STICKERS_ART_URL}
        alt="Sticker Book mascot"
        on:error={() => (artError = true)}
      />
    {:else}
      <div class="hero-emoji" aria-hidden="true">🌟🎨👑</div>
    {/if}
    <div class="hero-text">
      <div class="title-row">
        <h1>Sticker Book &amp; Star Shop</h1>
        {#if hasCrown}
          <span class="crown-badge" title="Golden Crown VIP unlocked!">👑 Golden Crown</span>
        {/if}
      </div>
      <p>Earn stars across homework &amp; games, unlock cute stickers, and decorate your scenes!</p>
    </div>
  </header>

  <div class="stats-bar">
    <div class="stat-pill balance">
      <span class="s-icon">⭐</span>
      <span class="s-val">{$starBank.balance}</span>
      <span class="s-lbl">Stars to Spend</span>
    </div>
    <div class="stat-pill">
      <span class="s-icon">🏆</span>
      <span class="s-val">{$starBank.totalEarned}</span>
      <span class="s-lbl">Total Earned</span>
    </div>
    <div class="stat-pill streak">
      <span class="s-icon">🔥</span>
      <span class="s-val">{$starBank.streakDays}d</span>
      <span class="s-lbl">Streak</span>
    </div>
    <div class="stat-pill">
      <span class="s-icon">🎨</span>
      <span class="s-val">{$starBank.unlockedStickers.length}/{STICKER_CATALOG.length}</span>
      <span class="s-lbl">Stickers</span>
    </div>
  </div>

  <div class="tabs" role="tablist" aria-label="Sticker book sections">
    <button
      class="tab-btn"
      class:active={tab === 'album'}
      role="tab"
      aria-selected={tab === 'album'}
      on:click={() => { tab = 'album'; sfx.click() }}
    >
      🖼️ My Sticker Album
    </button>
    <button
      class="tab-btn"
      class:active={tab === 'shop'}
      role="tab"
      aria-selected={tab === 'shop'}
      on:click={() => { tab = 'shop'; shopMsg = ''; sfx.click() }}
    >
      🛍️ Star Shop
    </button>
  </div>

  {#if tab === 'album'}
    <div class="card album-card">
      <div class="scene-bar" role="tablist" aria-label="Scene backdrops">
        {#each ALBUM_SCENES as sc (sc.id)}
          <button
            class="scene-pill"
            class:active={sceneId === sc.id}
            role="tab"
            aria-selected={sceneId === sc.id}
            on:click={() => chooseScene(sc.id)}
          >
            <span>{sc.emoji}</span>
            <span>{sc.name}</span>
          </button>
        {/each}
      </div>

      <!-- Interactive Sticker Stage -->
      <div
        bind:this={boardEl}
        class="board scene-{sceneId}"
        role="application"
        aria-label="Sticker album scene"
        on:pointerdown={() => (selectedUid = null)}
        style="touch-action: none;"
      >
        <!-- Scene SVG Backdrop -->
        {#if sceneId === 'meadow'}
          <svg class="scene-svg" viewBox="0 0 600 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
              <linearGradient id="meadowSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#38bdf8" />
                <stop offset="65%" stop-color="#bae6fd" />
                <stop offset="100%" stop-color="#fef9c3" />
              </linearGradient>
            </defs>
            <rect width="600" height="360" fill="url(#meadowSky)" />
            <circle cx="510" cy="70" r="38" fill="#fde047" />
            <circle cx="510" cy="70" r="48" fill="#fde047" opacity="0.28" />
            <g fill="#ffffff" opacity="0.9">
              <ellipse cx="120" cy="75" rx="44" ry="18" />
              <ellipse cx="148" cy="68" rx="30" ry="16" />
              <ellipse cx="320" cy="56" rx="38" ry="14" />
              <ellipse cx="348" cy="52" rx="24" ry="12" />
            </g>
            <path d="M 0 250 Q 150 185 330 240 T 600 225 L 600 360 L 0 360 Z" fill="#4ade80" />
            <path d="M 0 280 Q 190 235 400 278 T 600 265 L 600 360 L 0 360 Z" fill="#22c55e" />
            <circle cx="88" cy="308" r="6" fill="#fef08a" />
            <circle cx="210" cy="322" r="5" fill="#f9a8d4" />
            <circle cx="430" cy="312" r="6" fill="#ffffff" />
            <circle cx="520" cy="296" r="5" fill="#fde047" />
          </svg>
        {:else if sceneId === 'space'}
          <svg class="scene-svg" viewBox="0 0 600 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
              <linearGradient id="spaceSky" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#0f172a" />
                <stop offset="55%" stop-color="#312e81" />
                <stop offset="100%" stop-color="#581c87" />
              </linearGradient>
            </defs>
            <rect width="600" height="360" fill="url(#spaceSky)" />
            <circle cx="140" cy="110" r="85" fill="#a855f7" opacity="0.16" />
            <circle cx="470" cy="240" r="105" fill="#38bdf8" opacity="0.14" />
            <g fill="#fef9c3">
              <circle cx="55" cy="45" r="2.5" /><circle cx="130" cy="70" r="2" />
              <circle cx="220" cy="42" r="3" /><circle cx="315" cy="85" r="2" />
              <circle cx="410" cy="40" r="2.5" /><circle cx="545" cy="75" r="3" />
              <circle cx="85" cy="185" r="2" /><circle cx="260" cy="165" r="2.5" />
              <circle cx="515" cy="175" r="2" /><circle cx="170" cy="275" r="2.5" />
              <circle cx="385" cy="235" r="2" /><circle cx="550" cy="300" r="2.5" />
            </g>
            <!-- Ringed planet -->
            <ellipse cx="485" cy="95" rx="56" ry="14" fill="none" stroke="#fde68a" stroke-width="5" transform="rotate(-18 485 95)" opacity="0.85" />
            <circle cx="485" cy="95" r="28" fill="#fb923c" />
            <!-- Moon surface -->
            <path d="M 0 305 Q 170 265 360 300 T 600 285 L 600 360 L 0 360 Z" fill="#475569" />
            <ellipse cx="140" cy="325" rx="28" ry="9" fill="#334155" />
            <ellipse cx="420" cy="328" rx="36" ry="11" fill="#334155" />
          </svg>
        {:else if sceneId === 'reef'}
          <svg class="scene-svg" viewBox="0 0 600 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
              <linearGradient id="reefSea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#22d3ee" />
                <stop offset="55%" stop-color="#0284c7" />
                <stop offset="100%" stop-color="#1e3a8a" />
              </linearGradient>
            </defs>
            <rect width="600" height="360" fill="url(#reefSea)" />
            <polygon points="110,0 180,0 245,360 60,360" fill="#ffffff" opacity="0.08" />
            <polygon points="340,0 420,0 510,360 280,360" fill="#ffffff" opacity="0.07" />
            <g fill="none" stroke="#bae6fd" stroke-width="2" opacity="0.7">
              <circle cx="95" cy="90" r="8" /><circle cx="115" cy="140" r="5" />
              <circle cx="480" cy="70" r="10" /><circle cx="505" cy="120" r="6" />
              <circle cx="300" cy="65" r="6" />
            </g>
            <!-- Seaweed & coral -->
            <path d="M 55 320 Q 40 270 60 230 Q 75 200 55 170" stroke="#10b981" stroke-width="12" stroke-linecap="round" fill="none" />
            <path d="M 85 325 Q 100 280 82 245" stroke="#34d399" stroke-width="10" stroke-linecap="round" fill="none" />
            <path d="M 520 320 Q 505 270 530 235 Q 545 205 520 180" stroke="#fb7185" stroke-width="14" stroke-linecap="round" fill="none" />
            <path d="M 490 325 Q 475 280 495 255" stroke="#f472b6" stroke-width="11" stroke-linecap="round" fill="none" />
            <path d="M 0 300 Q 180 278 380 302 T 600 292 L 600 360 L 0 360 Z" fill="#fde68a" />
          </svg>
        {:else}
          <svg class="scene-svg" viewBox="0 0 600 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
              <linearGradient id="castleSky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#818cf8" />
                <stop offset="55%" stop-color="#f9a8d4" />
                <stop offset="100%" stop-color="#fef3c7" />
              </linearGradient>
            </defs>
            <rect width="600" height="360" fill="url(#castleSky)" />
            <!-- Pastel rainbow arc -->
            <path d="M 60 270 A 240 200 0 0 1 540 270" fill="none" stroke="#f472b6" stroke-width="12" opacity="0.45" />
            <path d="M 76 270 A 224 186 0 0 1 524 270" fill="none" stroke="#fbbf24" stroke-width="12" opacity="0.45" />
            <path d="M 92 270 A 208 172 0 0 1 508 270" fill="none" stroke="#38bdf8" stroke-width="12" opacity="0.45" />
            <!-- Fairytale castle silhouette -->
            <rect x="210" y="180" width="180" height="115" fill="#ede9fe" stroke="#c4b5fd" stroke-width="3" />
            <rect x="180" y="140" width="44" height="155" fill="#ddd6fe" stroke="#c4b5fd" stroke-width="3" />
            <rect x="376" y="140" width="44" height="155" fill="#ddd6fe" stroke="#c4b5fd" stroke-width="3" />
            <rect x="276" y="110" width="48" height="185" fill="#f5f3ff" stroke="#c4b5fd" stroke-width="3" />
            <polygon points="174,142 202,96 230,142" fill="#ec4899" />
            <polygon points="370,142 398,96 426,142" fill="#ec4899" />
            <polygon points="268,112 300,56 332,112" fill="#8b5cf6" />
            <path d="M 278 295 L 278 245 A 22 22 0 0 1 322 245 L 322 295 Z" fill="#a78bfa" />
            <!-- Meadow base -->
            <path d="M 0 285 Q 200 265 400 288 T 600 280 L 600 360 L 0 360 Z" fill="#86efac" />
          </svg>
        {/if}

        <!-- Placed Stickers -->
        {#each $starBank.placedStickers as item (item.uid)}
          {@const meta = stickerMap[item.stickerId]}
          {@const isDragging = draggingUid === item.uid}
          {@const px = isDragging && dragPos ? dragPos.x : item.x}
          {@const py = isDragging && dragPos ? dragPos.y : item.y}
          {#if meta}
            <button
              class="placed-sticker"
              class:selected={selectedUid === item.uid}
              class:dragging={isDragging}
              style="left: {px}%; top: {py}%; --sc: {item.scale || 1};"
              on:pointerdown={(e) => onStickerPointerDown(e, item)}
              on:pointermove={onStickerPointerMove}
              on:pointerup={onStickerPointerUp}
              on:pointercancel={onStickerPointerUp}
              aria-label={`Placed sticker ${meta.name}. Drag to move.`}
            >
              <span class="placed-emoji">{meta.emoji}</span>
            </button>
          {/if}
        {/each}

        {#if $starBank.placedStickers.length === 0}
          <div class="board-empty">Tap a sticker below to stamp it onto your scene! ✨</div>
        {/if}
      </div>

      <!-- Selected sticker controls -->
      <div class="board-tools">
        {#if selectedPlaced && stickerMap[selectedPlaced.stickerId]}
          <span class="sel-tag">
            Selected: {stickerMap[selectedPlaced.stickerId].emoji} {stickerMap[selectedPlaced.stickerId].name}
          </span>
          <button class="tool-btn" on:click={() => resizeSelected(-0.2)}>➖ Smaller</button>
          <button class="tool-btn" on:click={() => resizeSelected(0.2)}>➕ Bigger</button>
          <button class="tool-btn danger" on:click={deleteSelected}>🗑️ Remove</button>
        {:else}
          <span class="sel-hint">Drag any sticker to move it · Tap a sticker to resize or remove</span>
        {/if}
        <button
          class="tool-btn"
          on:click={clearScene}
          disabled={$starBank.placedStickers.length === 0}
        >
          🧹 Clear Scene
        </button>
      </div>

      <!-- Unlocked Sticker Tray -->
      <div class="tray-head">
        <h2>My Unlocked Stickers ({unlockedList.length})</h2>
        <button class="shop-link" on:click={() => { tab = 'shop'; sfx.click() }}>
          Get more in Star Shop 🛍️
        </button>
      </div>
      <div class="tray">
        {#each unlockedList as s (s.id)}
          <button
            class="tray-item"
            style="--bg: {s.bg}; --bd: {s.border}"
            on:click={() => stampSticker(s.id)}
            title={`Stamp ${s.name}`}
          >
            <span class="t-emoji">{s.emoji}</span>
            <span class="t-name">{s.name}</span>
          </button>
        {/each}
      </div>
    </div>
  {:else}
    <!-- STAR SHOP TAB -->
    <div class="card shop-card">
      {#if shopMsg}
        <div class="shop-msg" class:ok={shopMsgKind === 'ok'} class:warn={shopMsgKind === 'warn'} aria-live="polite">
          {shopMsg}
        </div>
      {/if}

      <div class="shop-section-head">
        <h2>✨ Special Creator Rewards</h2>
        <p>Unlock super bonuses for EditDash and your Kid Profile!</p>
      </div>

      <div class="rewards-grid">
        {#each REWARD_CATALOG as r (r.id)}
          {@const owned = unlockedRewardSet.has(r.id)}
          {@const canAfford = $starBank.balance >= r.cost}
          <div class="reward-card" class:owned style="--ac: {r.accent}">
            <div class="reward-top">
              <span class="reward-emoji">{r.emoji}</span>
              <span class="reward-badge">{r.badge}</span>
            </div>
            <div class="reward-name">{r.name}</div>
            <div class="reward-desc">{r.desc}</div>
            {#if owned}
              <div class="owned-pill">✅ Unlocked!</div>
            {:else}
              <button
                class="buy-btn"
                class:affordable={canAfford}
                on:click={() => buyReward(r)}
              >
                {#if canAfford}
                  ⭐ Unlock ({r.cost} Stars)
                {:else}
                  🔒 {r.cost} ⭐ (Need {r.cost - $starBank.balance} more)
                {/if}
              </button>
            {/if}
          </div>
        {/each}
      </div>

      <div class="shop-section-head">
        <h2>🎨 Sticker Shop</h2>
        <p>Tap a sticker to unlock it for your Sticker Album!</p>
      </div>

      <div class="cat-bar" role="tablist" aria-label="Sticker categories">
        {#each ['All', ...STICKER_CATEGORIES] as cat}
          <button
            class="cat-pill"
            class:active={shopCategory === cat}
            role="tab"
            aria-selected={shopCategory === cat}
            on:click={() => { shopCategory = cat; sfx.click() }}
          >
            {cat}
          </button>
        {/each}
      </div>

      <div class="shop-grid">
        {#each filteredShopStickers as s (s.id)}
          {@const owned = unlockedSet.has(s.id)}
          {@const canAfford = $starBank.balance >= s.cost}
          <button
            class="shop-tile"
            class:owned
            class:affordable={!owned && canAfford}
            style="--bg: {s.bg}; --bd: {s.border}"
            on:click={() => buySticker(s)}
          >
            <span class="st-cat">{s.category}</span>
            <span class="st-emoji" class:locked={!owned}>{s.emoji}</span>
            <span class="st-name">{s.name}</span>
            {#if owned}
              <span class="st-status owned">✅ Owned · Stamp</span>
            {:else if canAfford}
              <span class="st-status buy">⭐ Buy {s.cost}</span>
            {:else}
              <span class="st-status locked">🔒 {s.cost} ⭐</span>
            {/if}
          </button>
        {/each}
      </div>
    </div>
  {/if}
</section>

<style>
  .wrap {
    display: grid;
    gap: .85rem;
    justify-items: center;
  }

  .hero {
    display: flex;
    align-items: center;
    gap: .9rem;
    width: min(94vw, 660px);
    padding: .85rem 1rem;
    border-radius: 18px;
    border: 2px solid #fde047;
    background: linear-gradient(120deg, #fef9c3, #fce7f3 55%, #dbeafe);
    box-shadow: 0 8px 18px rgba(0, 0, 0, .06);
  }
  .hero.crowned {
    border-color: #eab308;
    box-shadow: 0 8px 24px rgba(234, 179, 8, .28);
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
    border: 3px solid #facc15;
  }
  .title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .45rem;
  }
  .hero-text h1 {
    margin: 0;
    font-size: clamp(1.45rem, 3.2vw, 2rem);
    color: #1f2937;
  }
  .hero-text p {
    margin: .2rem 0 0;
    color: #4b5563;
    font-size: .92rem;
    font-weight: 600;
  }
  .crown-badge {
    display: inline-flex;
    align-items: center;
    gap: .25rem;
    padding: .22rem .65rem;
    border-radius: 999px;
    background: linear-gradient(135deg, #fef08a, #f59e0b);
    color: #78350f;
    font-weight: 900;
    font-size: .82rem;
    border: 2px solid #ca8a04;
    box-shadow: 0 2px 8px rgba(234, 179, 8, .35);
  }

  .stats-bar {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .5rem;
    width: min(94vw, 660px);
  }
  .stat-pill {
    display: grid;
    justify-items: center;
    padding: .55rem .4rem;
    border-radius: 16px;
    background: #ffffff;
    border: 2px solid #e2e8f0;
    box-shadow: 0 4px 10px rgba(0, 0, 0, .04);
  }
  .stat-pill.balance {
    background: linear-gradient(180deg, #fefce8, #fef08a);
    border-color: #eab308;
  }
  .stat-pill.streak {
    background: linear-gradient(180deg, #fff7ed, #ffedd5);
    border-color: #fb923c;
  }
  .s-icon {
    font-size: 1.2rem;
    line-height: 1;
  }
  .s-val {
    font-size: 1.35rem;
    font-weight: 900;
    color: #0f172a;
    line-height: 1.15;
  }
  .s-lbl {
    font-size: .74rem;
    font-weight: 800;
    color: #475569;
  }

  .tabs {
    display: flex;
    gap: .55rem;
    justify-content: center;
    flex-wrap: wrap;
    width: min(94vw, 660px);
  }
  .tab-btn {
    padding: .6rem 1.35rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-weight: 900;
    font-size: 1rem;
    cursor: pointer;
    transition: transform .12s ease, background .15s ease, border-color .15s ease;
  }
  .tab-btn:hover {
    transform: translateY(-2px);
    border-color: #a5b4fc;
  }
  .tab-btn.active {
    background: #6366f1;
    border-color: #4f46e5;
    color: #ffffff;
    box-shadow: 0 5px 14px rgba(99, 102, 241, .3);
  }

  .card {
    width: min(94vw, 660px);
    border: 1px solid #e5e7eb;
    border-radius: 20px;
    background: #ffffff;
    padding: 1rem;
    display: grid;
    gap: .85rem;
    box-shadow: 0 10px 24px rgba(0, 0, 0, .06);
  }

  .scene-bar {
    display: flex;
    flex-wrap: wrap;
    gap: .4rem;
    justify-content: center;
  }
  .scene-pill {
    display: inline-flex;
    align-items: center;
    gap: .35rem;
    padding: .4rem .8rem;
    border-radius: 999px;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    color: #334155;
    font-weight: 800;
    font-size: .88rem;
    cursor: pointer;
    transition: transform .12s ease;
  }
  .scene-pill:hover {
    transform: translateY(-2px);
  }
  .scene-pill.active {
    background: #eef2ff;
    border-color: #6366f1;
    color: #312e81;
  }

  .board {
    position: relative;
    width: 100%;
    aspect-ratio: 5 / 3;
    border-radius: 18px;
    overflow: hidden;
    border: 3px solid #cbd5e1;
    box-shadow: inset 0 0 0 2px rgba(255, 255, 255, .35), 0 8px 18px rgba(15, 23, 42, .1);
    user-select: none;
  }
  .scene-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  .board-empty {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    padding: .55rem 1rem;
    border-radius: 999px;
    background: rgba(255, 255, 255, .86);
    color: #1e293b;
    font-weight: 800;
    font-size: .92rem;
    text-align: center;
    pointer-events: none;
    box-shadow: 0 4px 12px rgba(0, 0, 0, .12);
  }
  .placed-sticker {
    position: absolute;
    transform: translate(-50%, -50%) scale(var(--sc, 1));
    background: transparent;
    border: 3px solid transparent;
    border-radius: 50%;
    padding: .15rem;
    cursor: grab;
    line-height: 1;
    transition: border-color .15s ease, box-shadow .15s ease;
    touch-action: none;
  }
  .placed-sticker:active,
  .placed-sticker.dragging {
    cursor: grabbing;
    z-index: 20;
  }
  .placed-sticker.selected {
    border: 3px dashed #facc15;
    background: rgba(255, 255, 255, .28);
    box-shadow: 0 0 0 4px rgba(250, 204, 21, .3);
    z-index: 15;
  }
  .placed-emoji {
    display: block;
    font-size: clamp(2.1rem, 5.5vw, 3.1rem);
    filter: drop-shadow(0 0 3px #ffffff) drop-shadow(0 4px 6px rgba(0, 0, 0, .28));
  }

  .board-tools {
    display: flex;
    flex-wrap: wrap;
    gap: .45rem;
    align-items: center;
    justify-content: center;
    padding: .45rem .65rem;
    border-radius: 14px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
  }
  .sel-tag {
    font-weight: 900;
    font-size: .88rem;
    color: #312e81;
  }
  .sel-hint {
    font-weight: 700;
    font-size: .84rem;
    color: #64748b;
  }
  .tool-btn {
    padding: .35rem .7rem;
    border-radius: 10px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #0f172a;
    font-weight: 800;
    font-size: .84rem;
    cursor: pointer;
  }
  .tool-btn.danger {
    background: #fef2f2;
    border-color: #fca5a5;
    color: #b91c1c;
  }
  .tool-btn:disabled {
    opacity: .45;
    cursor: default;
  }

  .tray-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: .5rem;
  }
  .tray-head h2 {
    margin: 0;
    font-size: 1.05rem;
    color: #1e293b;
  }
  .shop-link {
    padding: .35rem .8rem;
    border-radius: 999px;
    border: 2px solid #c7d2fe;
    background: #eef2ff;
    color: #3730a3;
    font-weight: 800;
    font-size: .85rem;
    cursor: pointer;
  }

  .tray {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: .5rem;
  }
  .tray-item {
    display: grid;
    justify-items: center;
    gap: .15rem;
    padding: .5rem .3rem;
    border-radius: 14px;
    border: 2px solid var(--bd, #cbd5e1);
    background: var(--bg, #f8fafc);
    cursor: pointer;
    transition: transform .12s ease;
  }
  .tray-item:hover {
    transform: translateY(-3px) scale(1.04);
  }
  .tray-item:active {
    transform: scale(.94);
  }
  .t-emoji {
    font-size: 2rem;
    line-height: 1.1;
  }
  .t-name {
    font-size: .74rem;
    font-weight: 800;
    color: #1e293b;
    text-align: center;
  }

  /* Star Shop */
  .shop-msg {
    padding: .6rem 1rem;
    border-radius: 12px;
    font-weight: 900;
    text-align: center;
  }
  .shop-msg.ok {
    background: #dcfce7;
    border: 2px solid #86efac;
    color: #166534;
  }
  .shop-msg.warn {
    background: #fef3c7;
    border: 2px solid #fcd34d;
    color: #92400e;
  }

  .shop-section-head h2 {
    margin: 0;
    font-size: 1.15rem;
    color: #0f172a;
  }
  .shop-section-head p {
    margin: .15rem 0 0;
    font-size: .86rem;
    font-weight: 600;
    color: #64748b;
  }

  .rewards-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: .65rem;
  }
  .reward-card {
    display: grid;
    gap: .4rem;
    align-content: space-between;
    padding: .8rem;
    border-radius: 16px;
    border: 2px solid var(--ac, #6366f1);
    background: linear-gradient(180deg, #ffffff, #f8fafc);
    box-shadow: 0 6px 14px rgba(0, 0, 0, .05);
  }
  .reward-card.owned {
    background: linear-gradient(180deg, #fefce8, #fef9c3);
    border-color: #eab308;
  }
  .reward-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .reward-emoji {
    font-size: 2.1rem;
    line-height: 1;
  }
  .reward-badge {
    padding: .18rem .5rem;
    border-radius: 999px;
    background: #eef2ff;
    color: #3730a3;
    font-size: .72rem;
    font-weight: 900;
  }
  .reward-name {
    font-weight: 900;
    font-size: .98rem;
    color: #0f172a;
  }
  .reward-desc {
    font-size: .8rem;
    font-weight: 600;
    color: #475569;
    line-height: 1.3;
  }
  .owned-pill {
    padding: .4rem .6rem;
    border-radius: 10px;
    background: #dcfce7;
    color: #166534;
    font-weight: 900;
    font-size: .84rem;
    text-align: center;
  }
  .buy-btn {
    padding: .48rem .6rem;
    border-radius: 12px;
    border: 2px solid #cbd5e1;
    background: #f1f5f9;
    color: #64748b;
    font-weight: 900;
    font-size: .8rem;
    cursor: pointer;
    transition: transform .1s ease;
  }
  .buy-btn.affordable {
    border-color: #eab308;
    background: linear-gradient(180deg, #fde047, #f59e0b);
    color: #78350f;
    box-shadow: 0 4px 10px rgba(245, 158, 11, .28);
  }
  .buy-btn.affordable:hover {
    transform: translateY(-2px);
  }

  .cat-bar {
    display: flex;
    flex-wrap: wrap;
    gap: .4rem;
  }
  .cat-pill {
    padding: .35rem .75rem;
    border-radius: 999px;
    border: 2px solid #e2e8f0;
    background: #ffffff;
    color: #334155;
    font-weight: 800;
    font-size: .85rem;
    cursor: pointer;
  }
  .cat-pill.active {
    background: #eef2ff;
    border-color: #6366f1;
    color: #312e81;
  }

  .shop-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(126px, 1fr));
    gap: .6rem;
  }
  .shop-tile {
    display: grid;
    justify-items: center;
    gap: .25rem;
    padding: .65rem .45rem;
    border-radius: 16px;
    border: 2px solid var(--bd, #cbd5e1);
    background: var(--bg, #f8fafc);
    cursor: pointer;
    transition: transform .12s ease, box-shadow .15s ease;
  }
  .shop-tile:hover {
    transform: translateY(-3px);
    box-shadow: 0 6px 14px rgba(0, 0, 0, .08);
  }
  .shop-tile.owned {
    background: #ffffff;
    border-color: #86efac;
  }
  .st-cat {
    font-size: .68rem;
    font-weight: 800;
    color: #64748b;
    text-transform: uppercase;
    letter-spacing: .03em;
  }
  .st-emoji {
    font-size: 2.3rem;
    line-height: 1.1;
  }
  .st-emoji.locked {
    filter: drop-shadow(0 3px 5px rgba(0, 0, 0, .14));
  }
  .st-name {
    font-weight: 900;
    font-size: .85rem;
    color: #0f172a;
    text-align: center;
  }
  .st-status {
    padding: .22rem .55rem;
    border-radius: 999px;
    font-weight: 900;
    font-size: .76rem;
  }
  .st-status.owned {
    background: #dcfce7;
    color: #166534;
  }
  .st-status.buy {
    background: #fef08a;
    color: #854d0e;
    border: 1px solid #eab308;
  }
  .st-status.locked {
    background: #e2e8f0;
    color: #475569;
  }

  @media (max-width: 600px) {
    .stats-bar {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .rewards-grid {
      grid-template-columns: 1fr;
    }
  }
</style>
