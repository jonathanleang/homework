<script>
  import EditCraftGame from './lib/EditCraftGame.svelte'
  import { starToast } from './lib/starBank.js'
</script>

<div class="standalone-host">
  <EditCraftGame standalone={true} />

  <a class="homework-home-link" href="../" aria-label="Back to Kids Homework">
    <span aria-hidden="true">🏠</span> Homework
  </a>

  {#if $starToast}
    <div class="star-toast" role="status" aria-live="polite">
      <span class="star-toast-burst" aria-hidden="true">✨</span>
      <span class="star-toast-amount">+{$starToast.amount} ⭐</span>
      <span class="star-toast-reason">{$starToast.reason}</span>
    </div>
  {/if}
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    padding: 0;
    background: #0f172a;
    overflow: hidden;
  }

  .standalone-host {
    position: relative;
    width: 100vw;
    max-width: 100%;
    height: 100vh;
    height: 100dvh;
    margin: 0;
    padding: 0;
    background: #0f172a;
    overflow: hidden;
  }

  .homework-home-link {
    position: fixed;
    left: 0.7rem;
    bottom: 8.6rem;
    z-index: 15;
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    padding: 0.28rem 0.68rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.78);
    color: #f8fafc;
    border: 2px solid rgba(255, 255, 255, 0.38);
    backdrop-filter: blur(6px);
    font-family: 'Pixelify Sans', system-ui, -apple-system, sans-serif;
    font-size: 0.82rem;
    font-weight: 700;
    line-height: 1.15;
    text-decoration: none;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.35);
    transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease;
  }

  .homework-home-link:hover {
    background: rgba(30, 41, 59, 0.94);
    border-color: #38bdf8;
    color: #ffffff;
    transform: translateY(-1px);
  }

  @media (max-width: 760px) {
    .homework-home-link {
      left: 0.6rem;
      bottom: 10.5rem;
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
</style>
