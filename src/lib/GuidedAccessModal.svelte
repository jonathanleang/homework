<script>
  import { onMount } from 'svelte'
  import {
    HOMEWORK_SUBJECTS,
    HOMEWORK_SUBJECT_GROUPS,
    HOMEWORK_SUBJECT_MAP,
    guidedAccess,
    guidedProgress,
    makeGrownUpMathChallenge,
    resetProgress,
    sanitizePin,
    showGuidedToast,
    startGuidedAccess,
    stopGuidedAccess,
    unlockEarly,
    updateGuidedConfig,
    verifyParentPin,
  } from './guidedAccess.js'

  export let open = false
  export let onClose = () => {}
  export let onNavigate = () => {}

  const QUICK_TARGETS = [3, 5, 10, 15]
  const BULK_TARGETS = [3, 5, 10]
  const STARTER_VIEWS = ['math', 'word-missing']

  let screen = 'setup' // 'setup' | 'pin' | 'controls'
  let editingActive = false

  // Setup state
  let selectedMap = {} // { [view]: boolean }
  let targetMap = {} // { [view]: number }
  let rewardMode = 'both' // 'both' | 'games' | 'videos'
  let pinInput = '1234'
  let setupError = ''

  // PIN / Math unlock state
  let verifyPinValue = ''
  let pinError = ''
  let mathMode = false
  let mathChallenge = makeGrownUpMathChallenge()
  let mathInput = ''
  let mathError = ''
  let controlNotice = ''

  let wasOpen = false

  $: if (open && !wasOpen) {
    wasOpen = true
    initModalState()
  } else if (!open && wasOpen) {
    wasOpen = false
  }

  $: selectedSubjects = HOMEWORK_SUBJECTS.filter((s) => selectedMap[s.view])
  $: selectedCount = selectedSubjects.length
  $: totalQuestions = selectedSubjects.reduce(
    (sum, s) => sum + clampTarget(targetMap[s.view] ?? 5),
    0
  )

  function clampTarget(v) {
    const n = Math.floor(Number(v) || 5)
    return Math.max(1, Math.min(50, n))
  }

  function rewardModeFromFlags(unlockGames, unlockVideos) {
    if (unlockGames && !unlockVideos) return 'games'
    if (!unlockGames && unlockVideos) return 'videos'
    return 'both'
  }

  function flagsFromRewardMode(mode) {
    if (mode === 'games') return { unlockGames: true, unlockVideos: false }
    if (mode === 'videos') return { unlockGames: false, unlockVideos: true }
    return { unlockGames: true, unlockVideos: true }
  }

  function populateSetupFromState(state) {
    const nextSelected = {}
    const nextTargets = {}
    for (const s of HOMEWORK_SUBJECTS) {
      nextSelected[s.view] = false
      nextTargets[s.view] = 5
    }

    const savedTasks = Array.isArray(state?.tasks) ? state.tasks : []
    if (savedTasks.length > 0) {
      for (const t of savedTasks) {
        if (HOMEWORK_SUBJECT_MAP[t.view]) {
          nextSelected[t.view] = true
          nextTargets[t.view] = clampTarget(t.target)
        }
      }
    } else {
      for (const v of STARTER_VIEWS) {
        nextSelected[v] = true
        nextTargets[v] = 5
      }
    }

    selectedMap = nextSelected
    targetMap = nextTargets
    rewardMode = rewardModeFromFlags(
      state?.unlockGames ?? true,
      state?.unlockVideos ?? true
    )
    pinInput = sanitizePin(state?.pin, '1234')
    setupError = ''
  }

  function initModalState() {
    const cur = $guidedAccess
    verifyPinValue = ''
    pinError = ''
    mathMode = false
    mathChallenge = makeGrownUpMathChallenge()
    mathInput = ''
    mathError = ''
    controlNotice = ''
    editingActive = false

    if (cur.active) {
      screen = 'pin'
    } else {
      populateSetupFromState(cur)
      screen = 'setup'
    }
  }

  function close() {
    onClose?.()
  }

  function toggleSubject(view) {
    const next = !selectedMap[view]
    selectedMap = { ...selectedMap, [view]: next }
    if (next && !targetMap[view]) {
      targetMap = { ...targetMap, [view]: 5 }
    }
    setupError = ''
  }

  function adjustTarget(view, delta) {
    const cur = clampTarget(targetMap[view] ?? 5)
    const next = clampTarget(cur + delta)
    targetMap = { ...targetMap, [view]: next }
  }

  function setSubjectTarget(view, value) {
    targetMap = { ...targetMap, [view]: clampTarget(value) }
  }

  function setAllSelectedTargets(value) {
    const clamped = clampTarget(value)
    const next = { ...targetMap }
    for (const s of HOMEWORK_SUBJECTS) {
      if (selectedMap[s.view]) {
        next[s.view] = clamped
      }
    }
    targetMap = next
  }

  function selectAllSubjects() {
    const next = {}
    for (const s of HOMEWORK_SUBJECTS) next[s.view] = true
    selectedMap = next
    setupError = ''
  }

  function clearAllSubjects() {
    const next = {}
    for (const s of HOMEWORK_SUBJECTS) next[s.view] = false
    selectedMap = next
    setupError = ''
  }

  function onPinDigitsInput(e, kind) {
    const digits = String(e.currentTarget.value || '').replace(/\D+/g, '').slice(0, 4)
    if (kind === 'setup') {
      pinInput = digits
      setupError = ''
    } else {
      verifyPinValue = digits
      pinError = ''
    }
  }

  function submitSetup() {
    const chosen = HOMEWORK_SUBJECTS.filter((s) => selectedMap[s.view])
    if (chosen.length === 0) {
      setupError = 'Please select at least 1 homework activity.'
      return
    }

    const trimmedPin = String(pinInput || '').trim()
    if (trimmedPin.length > 0 && !/^\d{4}$/.test(trimmedPin)) {
      setupError = 'Parent PIN must be 4 digits (for example 1234).'
      return
    }

    const finalPin = trimmedPin.length === 4 ? trimmedPin : '1234'
    const { unlockGames, unlockVideos } = flagsFromRewardMode(rewardMode)
    const tasks = chosen.map((s) => ({
      view: s.view,
      title: s.title,
      emoji: s.emoji,
      target: clampTarget(targetMap[s.view] ?? 5),
    }))

    let result
    if (editingActive && $guidedAccess.active) {
      result = updateGuidedConfig({
        tasks,
        unlockGames,
        unlockVideos,
        pin: finalPin,
      })
    } else {
      result = startGuidedAccess({
        tasks,
        unlockGames,
        unlockVideos,
        pin: finalPin,
      })
    }

    if (!result) {
      setupError = 'Could not start Guided Access. Choose at least 1 activity.'
      return
    }

    const firstTask =
      result.tasks.find((t) => t.completed < t.target) || result.tasks[0]
    close()
    if (firstTask?.view) {
      onNavigate?.(firstTask.view)
    }
  }

  function handlePinSubmit(e) {
    e?.preventDefault?.()
    if (verifyParentPin(verifyPinValue, $guidedAccess)) {
      pinError = ''
      screen = 'controls'
    } else {
      pinError = 'Incorrect PIN. Please check your 4-digit PIN and try again.'
    }
  }

  function openMathFallback() {
    mathMode = true
    mathChallenge = makeGrownUpMathChallenge()
    mathInput = ''
    mathError = ''
    pinError = ''
  }

  function refreshMathChallenge() {
    mathChallenge = makeGrownUpMathChallenge()
    mathInput = ''
    mathError = ''
  }

  function handleMathSubmit(e) {
    e?.preventDefault?.()
    const num = Number(String(mathInput || '').trim())
    if (Number.isFinite(num) && num === mathChallenge.answer) {
      mathError = ''
      screen = 'controls'
    } else {
      mathError = 'Not quite! Try again or tap New Question.'
    }
  }

  function openEditGoals() {
    populateSetupFromState($guidedAccess)
    editingActive = true
    screen = 'setup'
  }

  function handleUnlockNow() {
    unlockEarly()
    controlNotice = 'Rewards unlocked! Games and/or YouTube are now open.'
    showGuidedToast('🔓 Parent unlocked reward time!', { kind: 'progress' })
  }

  function handleResetProgress() {
    const next = resetProgress()
    controlNotice = 'Homework progress reset to 0 and rewards relocked.'
    const first = next?.tasks?.[0]?.view
    if (first) {
      onNavigate?.(first)
    }
  }

  function handleTurnOff() {
    stopGuidedAccess()
    close()
  }

  function onWindowKeydown(e) {
    if (!open) return
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  onMount(() => {
    window.addEventListener('keydown', onWindowKeydown)
    return () => window.removeEventListener('keydown', onWindowKeydown)
  })
</script>

{#if open}
  <div class="ga-overlay" role="presentation">
    <button
      type="button"
      class="ga-backdrop"
      aria-label="Close Guided Access dialog"
      on:click={close}
    ></button>

    <div
      class="ga-dialog"
      class:ga-dialog-compact={screen !== 'setup'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="guided-access-modal-title"
    >
      {#if screen === 'setup'}
        <header class="ga-header">
          <div class="ga-header-title-wrap">
            <span class="ga-badge-icon" aria-hidden="true">🔒</span>
            <div>
              <h2 id="guided-access-modal-title">
                {editingActive ? 'Edit Guided Access Goals' : 'Guided Access Setup'}
              </h2>
              <p class="ga-subtitle">
                Choose homework goals your child completes before reward time unlocks.
              </p>
            </div>
          </div>
          <button type="button" class="ga-close-btn" on:click={close} aria-label="Close">✕</button>
        </header>

        <div class="ga-body">
          <div class="ga-bulk-bar">
            <div class="ga-bulk-summary">
              <span class="ga-count-pill">
                {selectedCount} {selectedCount === 1 ? 'subject' : 'subjects'} · {totalQuestions} total
              </span>
              <button type="button" class="ga-link-chip" on:click={selectAllSubjects}>
                Select all
              </button>
              <button type="button" class="ga-link-chip" on:click={clearAllSubjects}>
                Clear all
              </button>
            </div>
            <div class="ga-bulk-targets">
              <span class="ga-bulk-label">Set all selected to:</span>
              {#each BULK_TARGETS as preset}
                <button
                  type="button"
                  class="ga-preset-chip"
                  disabled={selectedCount === 0}
                  on:click={() => setAllSelectedTargets(preset)}
                >
                  {preset}
                </button>
              {/each}
            </div>
          </div>

          {#each HOMEWORK_SUBJECT_GROUPS as groupName}
            {@const groupItems = HOMEWORK_SUBJECTS.filter((s) => s.group === groupName)}
            <section class="ga-group" aria-label={groupName}>
              <h3 class="ga-group-heading">
                {#if groupName === 'Year 2'}🧮{:else if groupName === 'Numbers'}🔢{:else}🔤{/if}
                {groupName}
              </h3>
              <div class="ga-subject-grid">
                {#each groupItems as subj (subj.view)}
                  {@const isSelected = Boolean(selectedMap[subj.view])}
                  {@const curTarget = clampTarget(targetMap[subj.view] ?? 5)}
                  <div
                    class="ga-subject-card"
                    class:selected={isSelected}
                    data-subject-view={subj.view}
                  >
                    <button
                      type="button"
                      class="ga-subject-toggle"
                      role="checkbox"
                      aria-checked={isSelected}
                      on:click={() => toggleSubject(subj.view)}
                    >
                      <span class="ga-check" class:checked={isSelected} aria-hidden="true">
                        {isSelected ? '✓' : ''}
                      </span>
                      <span class="ga-subj-emoji" aria-hidden="true">{subj.emoji}</span>
                      <span class="ga-subj-text">
                        <span class="ga-subj-title">{subj.title}</span>
                        <span class="ga-subj-unit">{subj.unitLabel}</span>
                      </span>
                    </button>

                    {#if isSelected}
                      <div class="ga-target-controls">
                        <div class="ga-stepper" aria-label="{subj.title} target">
                          <button
                            type="button"
                            class="ga-step-btn"
                            aria-label="Decrease {subj.title} target"
                            disabled={curTarget <= 1}
                            on:click={() => adjustTarget(subj.view, -1)}
                          >
                            −
                          </button>
                          <span class="ga-step-val" data-target-for={subj.view}>{curTarget}</span>
                          <button
                            type="button"
                            class="ga-step-btn"
                            aria-label="Increase {subj.title} target"
                            disabled={curTarget >= 50}
                            on:click={() => adjustTarget(subj.view, 1)}
                          >
                            +
                          </button>
                        </div>

                        <div class="ga-quick-chips">
                          {#each QUICK_TARGETS as q}
                            <button
                              type="button"
                              class="ga-qchip"
                              class:active={curTarget === q}
                              on:click={() => setSubjectTarget(subj.view, q)}
                            >
                              {q}
                            </button>
                          {/each}
                        </div>
                      </div>
                    {/if}
                  </div>
                {/each}
              </div>
            </section>
          {/each}

          <div class="ga-config-row">
            <div class="ga-unlock-box">
              <div class="ga-field-label">What unlocks after homework?</div>
              <div class="ga-reward-pills" role="radiogroup" aria-label="What unlocks after homework">
                <button
                  type="button"
                  class="ga-reward-pill"
                  class:active={rewardMode === 'both'}
                  role="radio"
                  aria-checked={rewardMode === 'both'}
                  on:click={() => (rewardMode = 'both')}
                >
                  🎮 Games &amp; 📺 YouTube
                </button>
                <button
                  type="button"
                  class="ga-reward-pill"
                  class:active={rewardMode === 'games'}
                  role="radio"
                  aria-checked={rewardMode === 'games'}
                  on:click={() => (rewardMode = 'games')}
                >
                  🎮 Games only
                </button>
                <button
                  type="button"
                  class="ga-reward-pill"
                  class:active={rewardMode === 'videos'}
                  role="radio"
                  aria-checked={rewardMode === 'videos'}
                  on:click={() => (rewardMode = 'videos')}
                >
                  📺 YouTube only
                </button>
              </div>
            </div>

            <div class="ga-pin-box">
              <label class="ga-field-label" for="ga-setup-pin">Parent PIN (4 digits)</label>
              <input
                id="ga-setup-pin"
                class="ga-pin-input"
                type="password"
                inputmode="numeric"
                maxlength="4"
                placeholder="1234"
                value={pinInput}
                on:input={(e) => onPinDigitsInput(e, 'setup')}
              />
              <span class="ga-pin-hint">Default PIN: 1234</span>
            </div>
          </div>

          {#if setupError}
            <div class="ga-error" role="alert">⚠️ {setupError}</div>
          {/if}
        </div>

        <footer class="ga-footer">
          {#if editingActive}
            <button
              type="button"
              class="ga-secondary-btn"
              on:click={() => {
                editingActive = false
                screen = 'controls'
              }}
            >
              ← Back
            </button>
          {:else}
            <button type="button" class="ga-secondary-btn" on:click={close}>
              Cancel
            </button>
          {/if}
          <button
            type="button"
            class="ga-primary-btn"
            data-action="start-guided-access"
            on:click={submitSetup}
          >
            {#if editingActive}
              💾 Save Goals &amp; Relock
            {:else}
              🚀 Start Guided Access
            {/if}
          </button>
        </footer>
      {:else if screen === 'pin'}
        <header class="ga-header">
          <div class="ga-header-title-wrap">
            <span class="ga-badge-icon" aria-hidden="true">⚙️</span>
            <div>
              <h2 id="guided-access-modal-title">Parent Controls</h2>
              <p class="ga-subtitle">
                {#if mathMode}
                  Solve this grown-up multiplication challenge to unlock parent settings.
                {:else}
                  Enter your 4-digit Parent PIN to adjust or turn off Guided Access.
                {/if}
              </p>
            </div>
          </div>
          <button type="button" class="ga-close-btn" on:click={close} aria-label="Close">✕</button>
        </header>

        <div class="ga-body ga-pin-gate-body">
          {#if !mathMode}
            <form class="ga-gate-form" on:submit={handlePinSubmit}>
              <label class="ga-gate-label" for="ga-verify-pin">4-Digit Parent PIN</label>
              <div class="ga-gate-input-row">
                <input
                  id="ga-verify-pin"
                  class="ga-gate-pin-input"
                  type="password"
                  inputmode="numeric"
                  maxlength="4"
                  placeholder="••••"
                  autocomplete="off"
                  value={verifyPinValue}
                  on:input={(e) => onPinDigitsInput(e, 'verify')}
                />
                <button type="submit" class="ga-primary-btn" data-action="verify-pin">
                  🔓 Unlock
                </button>
              </div>
              <span class="ga-pin-hint">Default PIN: 1234</span>

              {#if pinError}
                <div class="ga-error" role="alert">❌ {pinError}</div>
              {/if}

              <button
                type="button"
                class="ga-forgot-link"
                on:click={openMathFallback}
              >
                Forgot PIN? Solve grown-up math
              </button>
            </form>
          {:else}
            <form class="ga-gate-form" on:submit={handleMathSubmit}>
              <div class="ga-math-prompt">
                <span class="ga-math-tag">Grown-Up Math Check</span>
                <div class="ga-math-question">{mathChallenge.question} = ?</div>
              </div>
              <div class="ga-gate-input-row">
                <input
                  id="ga-math-answer"
                  class="ga-gate-pin-input"
                  type="text"
                  inputmode="numeric"
                  placeholder="Answer"
                  autocomplete="off"
                  bind:value={mathInput}
                  on:input={() => (mathError = '')}
                />
                <button type="submit" class="ga-primary-btn">
                  Check Answer
                </button>
              </div>

              {#if mathError}
                <div class="ga-error" role="alert">❌ {mathError}</div>
              {/if}

              <div class="ga-math-actions">
                <button type="button" class="ga-link-chip" on:click={refreshMathChallenge}>
                  🔄 New Question
                </button>
                <button
                  type="button"
                  class="ga-link-chip"
                  on:click={() => {
                    mathMode = false
                    mathError = ''
                  }}
                >
                  ← Use 4-Digit PIN
                </button>
              </div>
            </form>
          {/if}
        </div>
      {:else}
        <header class="ga-header">
          <div class="ga-header-title-wrap">
            <span class="ga-badge-icon" aria-hidden="true">
              {$guidedAccess.status === 'unlocked' ? '🎉' : '🔒'}
            </span>
            <div>
              <h2 id="guided-access-modal-title">Guided Access Controls</h2>
              <p class="ga-subtitle">Parent verified — manage homework goals and rewards.</p>
            </div>
          </div>
          <button type="button" class="ga-close-btn" on:click={close} aria-label="Close">✕</button>
        </header>

        <div class="ga-body">
          <div
            class="ga-status-summary"
            class:unlocked={$guidedAccess.status === 'unlocked'}
          >
            <div class="ga-status-top">
              <span class="ga-status-pill" class:unlocked={$guidedAccess.status === 'unlocked'}>
                {#if $guidedAccess.status === 'unlocked'}
                  🎉 Unlocked — Rewards Ready
                {:else}
                  🔒 Locked — Homework in Progress
                {/if}
              </span>
              <span class="ga-status-count">
                {$guidedProgress.totalCompleted} / {$guidedProgress.totalTarget} done ({$guidedProgress.pct}%)
              </span>
            </div>

            <div class="ga-progress-track" aria-hidden="true">
              <div class="ga-progress-fill" style="width: {$guidedProgress.pct}%"></div>
            </div>

            <div class="ga-reward-summary-line">
              Unlocks:
              {#if $guidedAccess.unlockGames && $guidedAccess.unlockVideos}
                <strong>🎮 Games &amp; 📺 YouTube</strong>
              {:else if $guidedAccess.unlockGames}
                <strong>🎮 Games only</strong> (YouTube stays locked)
              {:else}
                <strong>📺 YouTube only</strong> (Games stay locked)
              {/if}
            </div>

            <div class="ga-task-summary-list">
              {#each $guidedAccess.tasks as t (t.view)}
                {@const done = t.completed >= t.target}
                <div class="ga-task-summary-item" class:done>
                  <span>{t.emoji} {t.title}</span>
                  <span class="ga-task-summary-score">
                    {t.completed}/{t.target} {done ? '✅' : ''}
                  </span>
                </div>
              {/each}
            </div>
          </div>

          {#if controlNotice}
            <div class="ga-notice" role="status">✨ {controlNotice}</div>
          {/if}

          <div class="ga-control-actions">
            <button
              type="button"
              class="ga-action-card edit"
              data-action="edit-goals"
              on:click={openEditGoals}
            >
              <span class="ga-action-icon" aria-hidden="true">✏️</span>
              <span class="ga-action-copy">
                <span class="ga-action-title">Edit Goals</span>
                <span class="ga-action-desc">Change subjects, targets, rewards, or PIN</span>
              </span>
            </button>

            {#if $guidedAccess.status === 'locked'}
              <button
                type="button"
                class="ga-action-card unlock"
                data-action="unlock-now"
                on:click={handleUnlockNow}
              >
                <span class="ga-action-icon" aria-hidden="true">🔓</span>
                <span class="ga-action-copy">
                  <span class="ga-action-title">Unlock Rewards Now</span>
                  <span class="ga-action-desc">Grant reward access early right away</span>
                </span>
              </button>
            {/if}

            <button
              type="button"
              class="ga-action-card reset"
              data-action="reset-progress"
              on:click={handleResetProgress}
            >
              <span class="ga-action-icon" aria-hidden="true">🔄</span>
              <span class="ga-action-copy">
                <span class="ga-action-title">Reset Homework Progress</span>
                <span class="ga-action-desc">Set completed counts back to 0 and relock</span>
              </span>
            </button>

            <button
              type="button"
              class="ga-action-card stop"
              data-action="turn-off"
              on:click={handleTurnOff}
            >
              <span class="ga-action-icon" aria-hidden="true">🛑</span>
              <span class="ga-action-copy">
                <span class="ga-action-title">Turn Off Guided Access</span>
                <span class="ga-action-desc">Disable Guided Access and open everything</span>
              </span>
            </button>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .ga-overlay {
    position: fixed;
    inset: 0;
    z-index: 120;
    display: grid;
    place-items: center;
    padding: 0.85rem;
    box-sizing: border-box;
  }

  .ga-backdrop {
    position: fixed;
    inset: 0;
    border: none;
    background: rgba(15, 23, 42, 0.62);
    backdrop-filter: blur(4px);
    cursor: pointer;
  }

  .ga-dialog {
    position: relative;
    z-index: 1;
    width: min(100%, 840px);
    max-height: min(94vh, 880px);
    display: flex;
    flex-direction: column;
    background: #ffffff;
    color: #1e293b;
    border-radius: 1.5rem;
    border: 3px solid #c7d2fe;
    box-shadow: 0 24px 56px rgba(15, 23, 42, 0.35);
    overflow: hidden;
    text-align: left;
  }

  .ga-dialog.ga-dialog-compact {
    width: min(100%, 540px);
  }

  .ga-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.72rem 1.1rem;
    background: linear-gradient(125deg, #eef2ff 0%, #ede9fe 55%, #fce7f3 100%);
    border-bottom: 2px solid #e0e7ff;
    flex-shrink: 0;
  }

  .ga-header-title-wrap {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    min-width: 0;
  }

  .ga-badge-icon {
    width: 2.6rem;
    height: 2.6rem;
    border-radius: 0.85rem;
    background: #ffffff;
    border: 2px solid #c7d2fe;
    display: grid;
    place-items: center;
    font-size: 1.35rem;
    flex-shrink: 0;
    box-shadow: 0 4px 10px rgba(79, 70, 229, 0.14);
  }

  .ga-header h2 {
    margin: 0;
    font-size: clamp(1.15rem, 2.2vw, 1.4rem);
    font-weight: 900;
    color: #1e1b4b;
    line-height: 1.2;
  }

  .ga-subtitle {
    margin: 0.12rem 0 0;
    font-size: 0.86rem;
    font-weight: 600;
    color: #475569;
  }

  .ga-close-btn {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 50%;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-size: 1rem;
    font-weight: 800;
    cursor: pointer;
    flex-shrink: 0;
    display: grid;
    place-items: center;
  }

  .ga-close-btn:hover {
    background: #f1f5f9;
    color: #0f172a;
  }

  .ga-body {
    padding: 0.72rem 1.1rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .ga-bulk-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.55rem;
    padding: 0.55rem 0.75rem;
    border-radius: 0.95rem;
    background: #f8fafc;
    border: 2px solid #e2e8f0;
  }

  .ga-bulk-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }

  .ga-count-pill {
    padding: 0.22rem 0.65rem;
    border-radius: 999px;
    background: #e0e7ff;
    color: #312e81;
    font-weight: 800;
    font-size: 0.82rem;
  }

  .ga-link-chip {
    padding: 0.22rem 0.6rem;
    border-radius: 999px;
    border: 1.5px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-family: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
  }

  .ga-link-chip:hover {
    border-color: #6366f1;
    color: #312e81;
    background: #eef2ff;
  }

  .ga-bulk-targets {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .ga-bulk-label {
    font-size: 0.8rem;
    font-weight: 700;
    color: #475569;
  }

  .ga-preset-chip {
    min-width: 2rem;
    padding: 0.22rem 0.55rem;
    border-radius: 999px;
    border: 1.5px solid #a5b4fc;
    background: #eef2ff;
    color: #3730a3;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
  }

  .ga-preset-chip:hover:not(:disabled) {
    background: #6366f1;
    color: #ffffff;
  }

  .ga-preset-chip:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .ga-group {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .ga-group-heading {
    margin: 0;
    font-size: 0.82rem;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #4338ca;
  }

  .ga-subject-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 0.45rem;
  }

  .ga-subject-card {
    display: flex;
    flex-direction: column;
    gap: 0.36rem;
    padding: 0.42rem 0.58rem;
    border-radius: 0.85rem;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    box-sizing: border-box;
    min-width: 0;
    transition: border-color 0.14s ease, background 0.14s ease;
  }

  .ga-subject-card.selected {
    border-color: #6366f1;
    background: #eef2ff;
    box-shadow: 0 3px 10px rgba(99, 102, 241, 0.12);
  }

  .ga-subject-toggle {
    display: flex;
    align-items: center;
    gap: 0.48rem;
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    color: #1e293b;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
  }

  .ga-check {
    width: 1.35rem;
    height: 1.35rem;
    border-radius: 0.4rem;
    border: 2px solid #94a3b8;
    background: #ffffff;
    color: #ffffff;
    font-size: 0.85rem;
    font-weight: 900;
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }

  .ga-check.checked {
    background: #4f46e5;
    border-color: #4f46e5;
  }

  .ga-subj-emoji {
    font-size: 1.2rem;
    flex-shrink: 0;
  }

  .ga-subj-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.15;
  }

  .ga-subj-title {
    font-size: 0.9rem;
    font-weight: 800;
    color: #0f172a;
  }

  .ga-subj-unit {
    font-size: 0.72rem;
    font-weight: 600;
    color: #64748b;
  }

  .ga-target-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.32rem;
    padding-top: 0.28rem;
    border-top: 1px dashed #c7d2fe;
  }

  .ga-stepper {
    display: inline-flex;
    align-items: center;
    gap: 0.18rem;
    background: #ffffff;
    border: 1.5px solid #a5b4fc;
    border-radius: 999px;
    padding: 0.1rem;
  }

  .ga-step-btn {
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 50%;
    border: none;
    background: #e0e7ff;
    color: #312e81;
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: 900;
    line-height: 1;
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .ga-step-btn:hover:not(:disabled) {
    background: #4f46e5;
    color: #ffffff;
  }

  .ga-step-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .ga-step-val {
    min-width: 1.4rem;
    text-align: center;
    font-size: 0.86rem;
    font-weight: 900;
    color: #1e1b4b;
  }

  .ga-quick-chips {
    display: flex;
    gap: 0.18rem;
  }

  .ga-qchip {
    padding: 0.14rem 0.36rem;
    border-radius: 0.42rem;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #475569;
    font-family: inherit;
    font-size: 0.7rem;
    font-weight: 800;
    cursor: pointer;
  }

  .ga-qchip.active {
    background: #4f46e5;
    border-color: #4f46e5;
    color: #ffffff;
  }

  .ga-config-row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.75rem;
    align-items: start;
    padding: 0.58rem 0.75rem;
    border-radius: 0.95rem;
    background: #f8fafc;
    border: 2px solid #e2e8f0;
  }

  @media (max-width: 640px) {
    .ga-config-row {
      grid-template-columns: 1fr;
    }
  }

  .ga-field-label {
    display: block;
    font-size: 0.82rem;
    font-weight: 800;
    color: #334155;
    margin-bottom: 0.4rem;
  }

  .ga-reward-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .ga-reward-pill {
    padding: 0.38rem 0.65rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-family: inherit;
    font-size: 0.8rem;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
  }

  .ga-reward-pill.active {
    border-color: #4f46e5;
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    color: #ffffff;
    box-shadow: 0 4px 10px rgba(79, 70, 229, 0.25);
  }

  .ga-pin-box {
    display: flex;
    flex-direction: column;
    width: 150px;
  }

  .ga-pin-input {
    width: 100%;
    box-sizing: border-box;
    padding: 0.42rem 0.65rem;
    border-radius: 0.65rem;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #0f172a;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 1rem;
    font-weight: 800;
    letter-spacing: 0.22em;
    text-align: center;
  }

  .ga-pin-hint {
    font-size: 0.72rem;
    font-weight: 600;
    color: #64748b;
    margin-top: 0.22rem;
  }

  .ga-error {
    padding: 0.55rem 0.8rem;
    border-radius: 0.75rem;
    background: #fef2f2;
    border: 2px solid #fecaca;
    color: #b91c1c;
    font-size: 0.86rem;
    font-weight: 800;
  }

  .ga-notice {
    padding: 0.55rem 0.8rem;
    border-radius: 0.75rem;
    background: #ecfdf5;
    border: 2px solid #a7f3d0;
    color: #065f46;
    font-size: 0.86rem;
    font-weight: 800;
  }

  .ga-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.65rem;
    padding: 0.65rem 1.1rem;
    background: #f8fafc;
    border-top: 2px solid #e2e8f0;
    flex-shrink: 0;
  }

  .ga-secondary-btn {
    padding: 0.6rem 1.05rem;
    border-radius: 999px;
    border: 2px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-family: inherit;
    font-size: 0.9rem;
    font-weight: 800;
    cursor: pointer;
  }

  .ga-secondary-btn:hover {
    background: #f1f5f9;
  }

  .ga-primary-btn {
    padding: 0.65rem 1.3rem;
    border-radius: 999px;
    border: none;
    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 55%, #ec4899 100%);
    color: #ffffff;
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: 900;
    cursor: pointer;
    box-shadow: 0 8px 20px rgba(99, 102, 241, 0.35);
    transition: transform 0.12s ease;
  }

  .ga-primary-btn:hover {
    transform: translateY(-1px);
  }

  /* ---------- PIN / Math Gate ---------- */
  .ga-pin-gate-body {
    padding: 1.15rem 1.25rem 1.35rem;
  }

  .ga-gate-form {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  .ga-gate-label {
    font-size: 0.9rem;
    font-weight: 800;
    color: #1e293b;
  }

  .ga-gate-input-row {
    display: flex;
    gap: 0.6rem;
    align-items: center;
  }

  .ga-gate-pin-input {
    flex: 1;
    min-width: 0;
    padding: 0.65rem 0.85rem;
    border-radius: 0.85rem;
    border: 2px solid #a5b4fc;
    background: #f8fafc;
    color: #0f172a;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 1.25rem;
    font-weight: 900;
    letter-spacing: 0.25em;
    text-align: center;
  }

  .ga-forgot-link {
    align-self: flex-start;
    margin-top: 0.2rem;
    padding: 0.25rem 0;
    border: none;
    background: transparent;
    color: #4f46e5;
    font-family: inherit;
    font-size: 0.84rem;
    font-weight: 800;
    text-decoration: underline;
    cursor: pointer;
  }

  .ga-math-prompt {
    padding: 0.8rem 1rem;
    border-radius: 1rem;
    background: #eef2ff;
    border: 2px solid #c7d2fe;
    text-align: center;
  }

  .ga-math-tag {
    display: inline-block;
    font-size: 0.74rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #4338ca;
  }

  .ga-math-question {
    font-size: 1.65rem;
    font-weight: 900;
    color: #1e1b4b;
    margin-top: 0.2rem;
  }

  .ga-math-actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-top: 0.2rem;
  }

  /* ---------- Parent Controls Summary ---------- */
  .ga-status-summary {
    padding: 0.85rem 1rem;
    border-radius: 1.1rem;
    background: #fffbeb;
    border: 2px solid #fde68a;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .ga-status-summary.unlocked {
    background: #ecfdf5;
    border-color: #a7f3d0;
  }

  .ga-status-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .ga-status-pill {
    padding: 0.25rem 0.7rem;
    border-radius: 999px;
    background: #fef3c7;
    color: #92400e;
    font-size: 0.82rem;
    font-weight: 900;
  }

  .ga-status-pill.unlocked {
    background: #d1fae5;
    color: #065f46;
  }

  .ga-status-count {
    font-size: 0.85rem;
    font-weight: 800;
    color: #334155;
  }

  .ga-progress-track {
    height: 0.6rem;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.1);
    overflow: hidden;
  }

  .ga-progress-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #6366f1, #10b981);
    transition: width 0.25s ease;
  }

  .ga-reward-summary-line {
    font-size: 0.82rem;
    color: #475569;
  }

  .ga-reward-summary-line strong {
    color: #1e293b;
  }

  .ga-task-summary-list {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .ga-task-summary-item {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.28rem 0.65rem;
    border-radius: 999px;
    background: #ffffff;
    border: 1.5px solid #cbd5e1;
    font-size: 0.82rem;
    font-weight: 700;
    color: #1e293b;
  }

  .ga-task-summary-item.done {
    border-color: #34d399;
    background: #ecfdf5;
    color: #065f46;
  }

  .ga-task-summary-score {
    font-weight: 900;
  }

  .ga-control-actions {
    display: grid;
    gap: 0.55rem;
  }

  .ga-action-card {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.7rem 0.9rem;
    border-radius: 1rem;
    border: 2px solid #e2e8f0;
    background: #f8fafc;
    color: #0f172a;
    font-family: inherit;
    text-align: left;
    cursor: pointer;
    transition: transform 0.12s ease, border-color 0.14s ease, background 0.14s ease;
  }

  .ga-action-card:hover {
    transform: translateY(-1px);
  }

  .ga-action-card.edit:hover {
    border-color: #6366f1;
    background: #eef2ff;
  }

  .ga-action-card.unlock {
    border-color: #6ee7b7;
    background: #ecfdf5;
  }

  .ga-action-card.unlock:hover {
    border-color: #10b981;
    background: #d1fae5;
  }

  .ga-action-card.reset:hover {
    border-color: #f59e0b;
    background: #fffbeb;
  }

  .ga-action-card.stop {
    border-color: #fecaca;
    background: #fef2f2;
  }

  .ga-action-card.stop:hover {
    border-color: #ef4444;
    background: #fee2e2;
  }

  .ga-action-icon {
    font-size: 1.35rem;
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 0.7rem;
    background: #ffffff;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
  }

  .ga-action-copy {
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
  }

  .ga-action-title {
    font-size: 0.94rem;
    font-weight: 900;
    color: #0f172a;
  }

  .ga-action-desc {
    font-size: 0.78rem;
    font-weight: 600;
    color: #475569;
  }
</style>
