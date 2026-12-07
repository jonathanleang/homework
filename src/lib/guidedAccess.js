import { writable, derived, get } from 'svelte/store'

export const GUIDED_ACCESS_STORAGE_KEY = 'kids_homework_guided_access_v1'

export const HOMEWORK_SUBJECT_GROUPS = ['Year 2', 'Numbers', 'Letters']

export const HOMEWORK_SUBJECTS = [
  { view: 'stats', group: 'Year 2', title: 'Statistics', emoji: '📊', unitLabel: 'correct answers' },
  { view: 'math', group: 'Numbers', title: 'Adding', emoji: '➕', unitLabel: 'correct answers' },
  { view: 'minus', group: 'Numbers', title: 'Minus', emoji: '➖', unitLabel: 'correct answers' },
  { view: 'multiply', group: 'Numbers', title: 'Multiply', emoji: '✖️', unitLabel: 'correct answers' },
  { view: 'divide', group: 'Numbers', title: 'Divide', emoji: '➗', unitLabel: 'correct answers' },
  { view: 'clock', group: 'Numbers', title: 'Tell the Time', emoji: '⏰', unitLabel: 'correct answers' },
  { view: 'word-missing', group: 'Letters', title: 'Missing Letter', emoji: '🧩', unitLabel: 'correct words' },
  { view: 'abc-order', group: 'Letters', title: 'ABC Order', emoji: '🔡', unitLabel: 'completed rounds' },
  { view: 'copybook', group: 'Letters', title: 'Copybook Letters', emoji: '✍️', unitLabel: 'letters traced' },
  { view: 'copybook-print', group: 'Letters', title: 'Print Copybook', emoji: '🖍️', unitLabel: 'letters traced' },
  { view: 'spell', group: 'Letters', title: 'Hear & Spell', emoji: '🎤', unitLabel: 'correct spellings' },
]

export const HOMEWORK_SUBJECT_MAP = Object.fromEntries(
  HOMEWORK_SUBJECTS.map((subj) => [subj.view, subj])
)

const ALWAYS_ALLOWED_VIEWS = new Set([
  'menu',
  'homework',
  'year2',
  'stickers',
  ...HOMEWORK_SUBJECTS.map((s) => s.view),
])

const DEFAULT_PIN = '1234'

const DEFAULT_STATE = {
  active: false,
  status: 'off',
  tasks: [],
  unlockGames: true,
  unlockVideos: true,
  pin: DEFAULT_PIN,
  startedAt: null,
  unlockedAt: null,
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

export function sanitizePin(raw, fallback = DEFAULT_PIN) {
  const s = String(raw ?? '').trim()
  if (/^\d{4}$/.test(s)) return s
  const fb = String(fallback ?? '').trim()
  return /^\d{4}$/.test(fb) ? fb : DEFAULT_PIN
}

function sanitizeTasks(rawTasks) {
  if (!Array.isArray(rawTasks)) return []
  const seen = new Set()
  const clean = []
  for (const item of rawTasks) {
    if (!item || typeof item !== 'object') continue
    const view = String(item.view || '').trim().toLowerCase()
    const subj = HOMEWORK_SUBJECT_MAP[view]
    if (!subj || seen.has(view)) continue
    seen.add(view)
    const target = clamp(Math.floor(Number(item.target) || 5), 1, 50)
    const completed = clamp(Math.floor(Number(item.completed) || 0), 0, target)
    clean.push({
      view: subj.view,
      title: subj.title,
      emoji: subj.emoji,
      target,
      completed,
    })
  }
  return clean
}

function sanitizeState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const tasks = sanitizeTasks(src.tasks)
  const hasTasks = tasks.length > 0
  const active = Boolean(src.active) && hasTasks

  let unlockGames = typeof src.unlockGames === 'boolean' ? src.unlockGames : true
  let unlockVideos = typeof src.unlockVideos === 'boolean' ? src.unlockVideos : true
  if (!unlockGames && !unlockVideos) {
    unlockGames = true
    unlockVideos = true
  }

  let status = 'off'
  if (active) {
    const allCompleted = tasks.every((t) => t.completed >= t.target)
    if (src.status === 'unlocked' || allCompleted) {
      status = 'unlocked'
    } else {
      status = 'locked'
    }
  }

  const startedAt =
    Number.isFinite(src.startedAt) && src.startedAt > 0 ? Math.floor(src.startedAt) : null
  const unlockedAt =
    status === 'unlocked' && Number.isFinite(src.unlockedAt) && src.unlockedAt > 0
      ? Math.floor(src.unlockedAt)
      : null

  return {
    active,
    status,
    tasks,
    unlockGames,
    unlockVideos,
    pin: sanitizePin(src.pin, DEFAULT_PIN),
    startedAt: active ? startedAt || Date.now() : null,
    unlockedAt,
  }
}

function loadState() {
  if (typeof window === 'undefined') return { ...DEFAULT_STATE }
  try {
    const raw = window.localStorage.getItem(GUIDED_ACCESS_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STATE }
    return sanitizeState(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_STATE }
  }
}

function persistState(state) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(GUIDED_ACCESS_STORAGE_KEY, JSON.stringify(state))
  } catch {}
}

export const guidedAccess = writable(loadState())
export const guidedToast = writable(null)
export const guidedCelebration = writable(false)

export const guidedProgress = derived(guidedAccess, ($ga) => {
  const tasks = Array.isArray($ga.tasks) ? $ga.tasks : []
  const totalCompleted = tasks.reduce((sum, t) => sum + Math.min(t.completed, t.target), 0)
  const totalTarget = tasks.reduce((sum, t) => sum + t.target, 0)
  const remainingCount = Math.max(0, totalTarget - totalCompleted)
  const nextIncompleteTask = tasks.find((t) => t.completed < t.target) || null
  const allDone = tasks.length > 0 && tasks.every((t) => t.completed >= t.target)
  const pct = totalTarget > 0 ? Math.min(100, Math.round((totalCompleted / totalTarget) * 100)) : 0

  return {
    totalCompleted,
    totalTarget,
    allDone,
    nextIncompleteTask,
    remainingCount,
    pct,
  }
})

let toastSeq = 0
let toastTimer = null

export function clearGuidedToast() {
  if (toastTimer) {
    clearTimeout(toastTimer)
    toastTimer = null
  }
  guidedToast.set(null)
}

export function showGuidedToast(input, opts = {}) {
  if (!input) return
  const payload =
    typeof input === 'object'
      ? input
      : {
          message: String(input),
          kind: opts.kind || 'info',
          actionView: opts.actionView || null,
          actionLabel: opts.actionLabel || null,
        }
  const message = String(payload.message || '').trim()
  if (!message) return

  toastSeq += 1
  const id = toastSeq
  guidedToast.set({
    id,
    message,
    kind: payload.kind || opts.kind || 'info',
    actionView: payload.actionView || opts.actionView || null,
    actionLabel: payload.actionLabel || opts.actionLabel || null,
  })

  if (toastTimer) clearTimeout(toastTimer)
  const duration = Number(payload.durationMs || opts.durationMs) || 3200
  toastTimer = setTimeout(() => {
    guidedToast.update((cur) => (cur && cur.id === id ? null : cur))
    toastTimer = null
  }, duration)
}

export function dismissCelebration() {
  guidedCelebration.set(false)
}

function updateGuidedState(updater) {
  let result
  guidedAccess.update((current) => {
    const next = updater(current)
    if (!next || next === current) {
      result = current
      return current
    }
    const clean = sanitizeState(next)
    persistState(clean)
    result = clean
    return clean
  })
  return result
}

export function startGuidedAccess({ tasks, unlockGames = true, unlockVideos = true, pin } = {}) {
  const cleanTasks = sanitizeTasks(tasks).map((t) => ({
    ...t,
    completed: 0,
  }))
  if (cleanTasks.length === 0) return null

  const current = get(guidedAccess)
  const nextPin = sanitizePin(pin, current.pin || DEFAULT_PIN)

  let nextGames = Boolean(unlockGames)
  let nextVideos = Boolean(unlockVideos)
  if (!nextGames && !nextVideos) {
    nextGames = true
    nextVideos = true
  }

  guidedCelebration.set(false)
  clearGuidedToast()

  return updateGuidedState(() => ({
    active: true,
    status: 'locked',
    tasks: cleanTasks,
    unlockGames: nextGames,
    unlockVideos: nextVideos,
    pin: nextPin,
    startedAt: Date.now(),
    unlockedAt: null,
  }))
}

export function updateGuidedConfig({
  tasks,
  unlockGames,
  unlockVideos,
  pin,
  resetCompleted = false,
} = {}) {
  const current = get(guidedAccess)
  if (!current.active) {
    return startGuidedAccess({ tasks, unlockGames, unlockVideos, pin })
  }

  const prevByView = new Map((current.tasks || []).map((t) => [t.view, t]))
  const incoming = Array.isArray(tasks) ? sanitizeTasks(tasks) : current.tasks
  if (!incoming || incoming.length === 0) return null

  const mergedTasks = incoming.map((t) => {
    const prev = prevByView.get(t.view)
    const completed =
      resetCompleted || !prev ? 0 : clamp(prev.completed, 0, t.target)
    return {
      ...t,
      completed,
    }
  })

  const allCompleted = mergedTasks.every((t) => t.completed >= t.target)
  let nextGames = typeof unlockGames === 'boolean' ? unlockGames : current.unlockGames
  let nextVideos = typeof unlockVideos === 'boolean' ? unlockVideos : current.unlockVideos
  if (!nextGames && !nextVideos) {
    nextGames = true
    nextVideos = true
  }

  const nextStatus = allCompleted ? 'unlocked' : 'locked'
  if (nextStatus === 'locked') {
    guidedCelebration.set(false)
  }

  return updateGuidedState((s) => ({
    ...s,
    active: true,
    status: nextStatus,
    tasks: mergedTasks,
    unlockGames: nextGames,
    unlockVideos: nextVideos,
    pin: sanitizePin(pin, s.pin),
    startedAt: s.startedAt || Date.now(),
    unlockedAt: nextStatus === 'unlocked' ? s.unlockedAt || Date.now() : null,
  }))
}

export function recordHomeworkCorrect(viewId, amount = 1) {
  const n = Math.floor(Number(amount) || 0)
  if (n <= 0) return false

  const key = String(viewId || '').trim().toLowerCase()
  if (!key) return false

  const current = get(guidedAccess)
  if (!current.active || current.status !== 'locked') return false

  const idx = current.tasks.findIndex((t) => t.view === key)
  if (idx === -1) return false

  const targetTask = current.tasks[idx]
  if (targetTask.completed >= targetTask.target) return false

  const nextCompleted = Math.min(targetTask.target, targetTask.completed + n)
  const justFinishedTask = targetTask.completed < targetTask.target && nextCompleted >= targetTask.target

  const updatedTasks = current.tasks.map((t, i) =>
    i === idx ? { ...t, completed: nextCompleted } : t
  )
  const allTasksDone = updatedTasks.every((t) => t.completed >= t.target)

  if (allTasksDone) {
    updateGuidedState((s) => ({
      ...s,
      status: 'unlocked',
      tasks: updatedTasks,
      unlockedAt: Date.now(),
    }))
    clearGuidedToast()
    guidedCelebration.set(true)
    return true
  }

  updateGuidedState((s) => ({
    ...s,
    tasks: updatedTasks,
  }))

  if (justFinishedTask) {
    const nextTask = updatedTasks.find((t) => t.completed < t.target)
    if (nextTask) {
      const rem = nextTask.target - nextTask.completed
      showGuidedToast(
        `✅ ${targetTask.emoji} ${targetTask.title} complete! Next: ${nextTask.emoji} ${nextTask.title} (${rem} left)`,
        {
          kind: 'progress',
          actionView: nextTask.view,
          actionLabel: `Start ${nextTask.title} →`,
          durationMs: 3600,
        }
      )
    }
  }

  return true
}

export function isViewBlocked(viewId, { videoViews = [], gameViews = [] } = {}, stateOverride) {
  const v = String(viewId || '').trim().toLowerCase()
  if (!v || ALWAYS_ALLOWED_VIEWS.has(v)) return false

  const s = stateOverride || get(guidedAccess)
  if (!s || !s.active || s.status === 'off') return false

  const videoSet = videoViews instanceof Set ? videoViews : new Set(videoViews)
  const gameSet = gameViews instanceof Set ? gameViews : new Set(gameViews)

  const isVideo = v === 'videos' || videoSet.has(v)
  const isGame = v === 'games' || v === 'editbird' || gameSet.has(v)

  if (!isVideo && !isGame) return false

  if (s.status === 'locked') {
    return true
  }

  if (s.status === 'unlocked') {
    if (isVideo && !s.unlockVideos) return true
    if (isGame && !s.unlockGames) return true
  }

  return false
}

export function unlockEarly() {
  const current = get(guidedAccess)
  if (!current.active) return current
  clearGuidedToast()
  return updateGuidedState((s) => ({
    ...s,
    status: 'unlocked',
    unlockedAt: Date.now(),
  }))
}

export function resetProgress() {
  const current = get(guidedAccess)
  if (!current.active) return current
  guidedCelebration.set(false)
  clearGuidedToast()
  return updateGuidedState((s) => ({
    ...s,
    status: 'locked',
    tasks: s.tasks.map((t) => ({ ...t, completed: 0 })),
    startedAt: Date.now(),
    unlockedAt: null,
  }))
}

export function stopGuidedAccess() {
  guidedCelebration.set(false)
  clearGuidedToast()
  return updateGuidedState((s) => ({
    ...s,
    active: false,
    status: 'off',
    tasks: s.tasks.map((t) => ({ ...t, completed: 0 })),
    startedAt: null,
    unlockedAt: null,
  }))
}

export function verifyParentPin(input, stateOverride) {
  const cleaned = String(input ?? '').trim()
  if (!/^\d{4}$/.test(cleaned)) return false
  const s = stateOverride || get(guidedAccess)
  const expected = sanitizePin(s?.pin, DEFAULT_PIN)
  return cleaned === expected
}

export function makeGrownUpMathChallenge() {
  const a = 14 + Math.floor(Math.random() * 6) // 14..19
  const b = 7 + Math.floor(Math.random() * 3) // 7..9
  return {
    a,
    b,
    answer: a * b,
    question: `${a} × ${b}`,
  }
}

if (typeof window !== 'undefined' && !window.__homeworkGuidedAccessListening) {
  window.__homeworkGuidedAccessListening = true
  window.addEventListener('storage', (e) => {
    if (e.key === GUIDED_ACCESS_STORAGE_KEY) {
      if (!e.newValue) {
        guidedAccess.set({ ...DEFAULT_STATE })
        guidedCelebration.set(false)
        return
      }
      try {
        const next = sanitizeState(JSON.parse(e.newValue))
        guidedAccess.set(next)
        if (!next.active || next.status !== 'unlocked') {
          guidedCelebration.set(false)
        }
      } catch {}
    }
  })
}
