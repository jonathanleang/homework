<script>
  import { onMount, onDestroy } from 'svelte'
  import { createFullscreenController } from './fullscreen.js'

  /** @type {string} */
  export let gameId = ''
  /** Whether the child game renders its own integrated Full Screen toggle in its top bar */
  export let hasOwnButton = false
  /** Whether to show the floating button even when not fullscreen (e.g. ?full=1 or standalone) */
  export let showFloatingWhenEmbedded = false
  /** Dark backdrop when in fullscreen */
  export let dark = false
  /** Whether the stage is a panel/DOM mini-game that should center & scroll cleanly if tiny screen */
  export let panel = false
  /** Whether the stage should fill its parent height even before fullscreen (standalone / ?full=1) */
  export let fillParent = false
  /** Callback fired whenever fullscreen state changes */
  export let onFullscreenChange = null

  let stageEl = null
  let controller = null
  let isFullscreen = false
  let fsMode = 'none'

  export function toggle() {
    return controller ? controller.toggle() : Promise.resolve(false)
  }

  export function enter() {
    return controller ? controller.enter() : Promise.resolve(false)
  }

  export function exit() {
    return controller ? controller.exit() : Promise.resolve()
  }

  export function getIsFullscreen() {
    return isFullscreen
  }

  onMount(() => {
    controller = createFullscreenController(() => stageEl, {
      onChange: (next) => {
        isFullscreen = next.active
        fsMode = next.mode
        onFullscreenChange?.(next)
      },
    })
  })

  onDestroy(() => {
    controller?.destroy()
    controller = null
  })

  function handleFloatingClick(e) {
    e.currentTarget?.blur?.()
    toggle()
  }
</script>

<div
  class="game-stage"
  class:is-fullscreen={isFullscreen}
  class:fill-parent={fillParent}
  class:dark
  class:panel
  data-game-stage={gameId || undefined}
  data-fullscreen-active={isFullscreen ? 'true' : 'false'}
  data-fullscreen-mode={fsMode}
  bind:this={stageEl}
>
  <slot {isFullscreen} toggleFullscreen={toggle} exitFullscreen={exit} />

  {#if !hasOwnButton && (isFullscreen || showFloatingWhenEmbedded)}
    <button
      type="button"
      class="stage-fs-btn"
      class:exit={isFullscreen}
      data-action="toggle-fullscreen"
      aria-pressed={isFullscreen}
      aria-label={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
      title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen'}
      on:pointerdown|stopPropagation
      on:click|stopPropagation={handleFloatingClick}
    >
      {#if isFullscreen}
        <svg class="fs-ico" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M7 3v4H3M13 3v4h4M7 17v-4H3M13 17v-4h4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>Exit Full Screen</span>
      {:else}
        <svg class="fs-ico" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>Full Screen</span>
      {/if}
    </button>
  {/if}
</div>

<style>
  :global(html.hw-fs-scroll-lock),
  :global(body.hw-fs-scroll-lock) {
    overflow: hidden !important;
    overscroll-behavior: none !important;
  }

  .game-stage {
    position: relative;
    width: 100%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    --text-h: #1e293b;
    --text: #475569;
    color: #1e293b;
  }

  .game-stage.dark {
    color: #f8fafc;
  }

  .game-stage.fill-parent {
    height: 100%;
    flex: 1;
    min-height: 0;
  }

  /* Native Fullscreen API */
  .game-stage:fullscreen,
  .game-stage:-webkit-full-screen,
  .game-stage:-moz-full-screen {
    position: relative;
    width: 100vw !important;
    height: 100vh !important;
    height: 100dvh !important;
    max-width: none !important;
    max-height: none !important;
    margin: 0 !important;
    padding: 0 !important;
    border-radius: 0 !important;
    overflow: hidden;
    background:
      radial-gradient(circle at 85% 10%, rgba(251, 207, 232, 0.45), transparent 45%),
      radial-gradient(circle at 10% 90%, rgba(186, 230, 253, 0.5), transparent 45%),
      linear-gradient(180deg, #f0f9ff 0%, #fdf4ff 100%);
  }

  /* In-page CSS Viewport Fullscreen Fallback (iOS/iPad Safari & embedded contexts) */
  .game-stage:global(.hw-css-fullscreen) {
    position: fixed !important;
    inset: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    height: 100dvh !important;
    max-width: none !important;
    max-height: none !important;
    z-index: 9999 !important;
    margin: 0 !important;
    padding: 0 !important;
    border-radius: 0 !important;
    overflow: hidden !important;
    background:
      radial-gradient(circle at 85% 10%, rgba(251, 207, 232, 0.45), transparent 45%),
      radial-gradient(circle at 10% 90%, rgba(186, 230, 253, 0.5), transparent 45%),
      linear-gradient(180deg, #f0f9ff 0%, #fdf4ff 100%);
  }

  .game-stage.dark:fullscreen,
  .game-stage.dark:-webkit-full-screen,
  .game-stage.dark:-moz-full-screen,
  .game-stage.dark:global(.hw-css-fullscreen) {
    background: #0f172a;
  }

  .game-stage.panel.is-fullscreen {
    align-items: center;
    justify-content: safe center;
    overflow-y: auto !important;
    overflow-x: hidden !important;
    padding: 0.65rem 1rem !important;
    --text-h: #1e293b;
    --text: #475569;
    color: #1e293b;
  }

  .stage-fs-btn {
    position: absolute;
    top: 0.6rem;
    right: 0.65rem;
    z-index: 95;
    display: inline-flex;
    align-items: center;
    gap: 0.36rem;
    padding: 0.38rem 0.82rem;
    border-radius: 999px;
    border: 2px solid rgba(255, 255, 255, 0.9);
    background: rgba(15, 23, 42, 0.84);
    color: #ffffff;
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    font-size: 0.84rem;
    font-weight: 800;
    line-height: 1.15;
    cursor: pointer;
    backdrop-filter: blur(8px);
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.32);
    transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
    white-space: nowrap;
    touch-action: manipulation;
  }

  .stage-fs-btn:hover {
    background: rgba(30, 41, 59, 0.96);
    border-color: #38bdf8;
    transform: translateY(-1px);
  }

  .stage-fs-btn:active {
    transform: scale(0.95);
  }

  .stage-fs-btn.exit {
    position: fixed;
    background: linear-gradient(135deg, rgba(79, 70, 229, 0.92), rgba(124, 58, 237, 0.92));
    border-color: #ffffff;
  }

  .stage-fs-btn.exit:hover {
    background: linear-gradient(135deg, #4338ca, #6d28d9);
    border-color: #fde047;
  }

  .fs-ico {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }

  @media (max-width: 560px) {
    .stage-fs-btn {
      padding: 0.34rem 0.66rem;
      font-size: 0.78rem;
    }
  }
</style>
