<script>
  import EditCraftGame from './lib/EditCraftGame.svelte'
  import GameStage from './lib/GameStage.svelte'
  import { starToast } from './lib/starBank.js'
  import { guidedAccess, guidedProgress, guidedToast } from './lib/guidedAccess.js'

  $: isEditCraftLocked =
    $guidedAccess.active &&
    ($guidedAccess.status === 'locked' || !$guidedAccess.unlockGames)
</script>

<div class="standalone-host" class:locked-mode={isEditCraftLocked}>
  {#if isEditCraftLocked}
    <main class="lock-screen" aria-labelledby="standalone-lock-title">
      <div class="lock-card">
        <div class="lock-mascot" aria-hidden="true">🦉🔒</div>
        <h1 id="standalone-lock-title">🔒 Finish Your Homework First!</h1>
        {#if $guidedAccess.status === 'locked'}
          <p class="lock-lead">
            Complete your homework goals to unlock <strong>EditCraft 3D</strong> and reward time!
          </p>
          <div class="lock-remaining-pill">
            🎯 {$guidedProgress.remainingCount} more {$guidedProgress.remainingCount === 1 ? 'answer' : 'answers'} to unlock!
          </div>
        {:else}
          <p class="lock-lead">
            Homework is done, and your parent unlocked YouTube only for this session.
          </p>
        {/if}

        {#if $guidedAccess.tasks.length > 0}
          <div class="lock-progress-wrap">
            <div class="lock-progress-head">
              <span>Overall Progress</span>
              <span>{$guidedProgress.totalCompleted} / {$guidedProgress.totalTarget} ({$guidedProgress.pct}%)</span>
            </div>
            <div class="lock-progress-bar" aria-hidden="true">
              <div class="lock-progress-fill" style="width: {$guidedProgress.pct}%"></div>
            </div>
          </div>

          <ul class="lock-task-list" aria-label="Assigned homework tasks">
            {#each $guidedAccess.tasks as task (task.view)}
              {@const done = task.completed >= task.target}
              <li class="lock-task-item" class:done>
                <span class="lock-task-name">
                  <span aria-hidden="true">{task.emoji}</span>
                  <span>{task.title}</span>
                </span>
                <span class="lock-task-count">
                  {task.completed} / {task.target} {done ? '✅' : ''}
                </span>
              </li>
            {/each}
          </ul>
        {/if}

        <a class="go-homework-btn" href="../">
          📚 Go to Homework →
        </a>
      </div>
    </main>
  {:else}
    <GameStage gameId="editcraft" dark={true} hasOwnButton={true} fillParent={true} let:isFullscreen let:toggleFullscreen>
      <EditCraftGame standalone={true} {isFullscreen} onToggleFullscreen={toggleFullscreen} />

      <a class="homework-home-link" href="../" aria-label="Back to Kids Homework">
        <span aria-hidden="true">🏠</span> Homework
      </a>
    </GameStage>
  {/if}

  {#if $starToast}
    <div class="star-toast" role="status" aria-live="polite">
      <span class="star-toast-burst" aria-hidden="true">✨</span>
      <span class="star-toast-amount">+{$starToast.amount} ⭐</span>
      <span class="star-toast-reason">{$starToast.reason}</span>
    </div>
  {/if}

  {#if $guidedToast}
    <div class="guided-toast" role="status" aria-live="polite">
      <span>{$guidedToast.message}</span>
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

  .standalone-host.locked-mode {
    overflow-y: auto;
    background:
      radial-gradient(circle at 80% 15%, rgba(244, 114, 182, 0.25), transparent 45%),
      radial-gradient(circle at 15% 85%, rgba(56, 189, 248, 0.25), transparent 45%),
      linear-gradient(160deg, #1e1b4b 0%, #312e81 50%, #0f172a 100%);
  }

  .lock-screen {
    min-height: 100%;
    display: grid;
    place-items: center;
    padding: 1.5rem 1rem;
    box-sizing: border-box;
  }

  .lock-card {
    width: min(100%, 520px);
    padding: 1.85rem 1.5rem;
    border-radius: 1.75rem;
    background: #ffffff;
    color: #1e293b;
    border: 4px solid #c7d2fe;
    box-shadow: 0 24px 60px rgba(15, 23, 42, 0.5);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.95rem;
    box-sizing: border-box;
  }

  .lock-mascot {
    font-size: 3rem;
    line-height: 1;
    padding: 0.65rem 1rem;
    border-radius: 1.25rem;
    background: linear-gradient(135deg, #fef3c7, #e0e7ff);
    border: 3px solid #fde68a;
  }

  .lock-card h1 {
    margin: 0;
    font-size: clamp(1.45rem, 3.5vw, 1.9rem);
    font-weight: 900;
    color: #1e1b4b;
    line-height: 1.2;
  }

  .lock-lead {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: #475569;
  }

  .lock-lead strong {
    color: #312e81;
  }

  .lock-remaining-pill {
    padding: 0.42rem 1rem;
    border-radius: 999px;
    background: #fef3c7;
    border: 2px solid #fbbf24;
    color: #92400e;
    font-weight: 900;
    font-size: 0.95rem;
  }

  .lock-progress-wrap {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .lock-progress-head {
    display: flex;
    justify-content: space-between;
    font-size: 0.84rem;
    font-weight: 800;
    color: #475569;
  }

  .lock-progress-bar {
    width: 100%;
    height: 0.7rem;
    border-radius: 999px;
    background: #e2e8f0;
    overflow: hidden;
  }

  .lock-progress-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #6366f1, #10b981);
    transition: width 0.25s ease;
  }

  .lock-task-list {
    list-style: none;
    margin: 0;
    padding: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .lock-task-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.65rem 0.9rem;
    border-radius: 0.95rem;
    background: #f8fafc;
    border: 2px solid #e2e8f0;
    color: #0f172a;
    font-weight: 800;
    font-size: 0.95rem;
  }

  .lock-task-item.done {
    background: #ecfdf5;
    border-color: #6ee7b7;
    color: #065f46;
  }

  .lock-task-name {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .lock-task-count {
    padding: 0.18rem 0.55rem;
    border-radius: 999px;
    background: #ffffff;
    border: 1.5px solid #cbd5e1;
    font-size: 0.85rem;
    font-weight: 900;
    color: #1e293b;
  }

  .go-homework-btn {
    margin-top: 0.25rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    width: 100%;
    box-sizing: border-box;
    padding: 0.85rem 1.4rem;
    border-radius: 999px;
    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 55%, #ec4899 100%);
    color: #ffffff;
    font-size: 1.08rem;
    font-weight: 900;
    text-decoration: none;
    box-shadow: 0 10px 24px rgba(99, 102, 241, 0.4);
    transition: transform 0.14s ease, box-shadow 0.14s ease;
  }

  .go-homework-btn:hover {
    transform: translateY(-2px);
    box-shadow: 0 14px 30px rgba(99, 102, 241, 0.5);
    color: #ffffff;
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

  .guided-toast {
    position: fixed;
    bottom: 1.25rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 98;
    padding: 0.65rem 1.15rem;
    border-radius: 999px;
    background: #1e1b4b;
    color: #ffffff;
    border: 2px solid #a5b4fc;
    font-weight: 800;
    font-size: 0.92rem;
    box-shadow: 0 12px 28px rgba(15, 23, 42, 0.45);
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
