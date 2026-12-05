import { writable, get } from 'svelte/store'

export const STAR_STORAGE_KEY = 'kids_homework_stars_v1'

export const STICKER_CATEGORIES = ['Animals', 'Space', 'Treats & Fun', 'Super Heroes']

export const STICKER_CATALOG = [
  // Animals (6)
  { id: 'chick', name: 'Sunny Chick', emoji: '🐥', category: 'Animals', cost: 0, bg: '#fef3c7', border: '#f59e0b' },
  { id: 'puppy', name: 'Happy Pup', emoji: '🐶', category: 'Animals', cost: 2, bg: '#ffedd5', border: '#fb923c' },
  { id: 'kitty', name: 'Cosy Cat', emoji: '🐱', category: 'Animals', cost: 3, bg: '#fce7f3', border: '#f472b6' },
  { id: 'panda', name: 'Bamboo Panda', emoji: '🐼', category: 'Animals', cost: 4, bg: '#f3f4f6', border: '#6b7280' },
  { id: 'dino', name: 'Friendly Dino', emoji: '🦖', category: 'Animals', cost: 6, bg: '#dcfce7', border: '#22c55e' },
  { id: 'unicorn', name: 'Magic Unicorn', emoji: '🦄', category: 'Animals', cost: 10, bg: '#f3e8ff', border: '#a855f7' },

  // Space (6)
  { id: 'star_pal', name: 'Glow Star', emoji: '🌟', category: 'Space', cost: 2, bg: '#fef9c3', border: '#eab308' },
  { id: 'moon', name: 'Sleepy Moon', emoji: '🌙', category: 'Space', cost: 3, bg: '#e0e7ff', border: '#6366f1' },
  { id: 'rocket', name: 'Zoom Rocket', emoji: '🚀', category: 'Space', cost: 5, bg: '#fee2e2', border: '#ef4444' },
  { id: 'planet', name: 'Ringed Planet', emoji: '🪐', category: 'Space', cost: 6, bg: '#ffedd5', border: '#ea580c' },
  { id: 'ufo', name: 'Friendly UFO', emoji: '🛸', category: 'Space', cost: 8, bg: '#ccfbf1', border: '#14b8a6' },
  { id: 'astronaut', name: 'Space Explorer', emoji: '👩‍🚀', category: 'Space', cost: 11, bg: '#dbeafe', border: '#2563eb' },

  // Treats & Fun (6)
  { id: 'rainbow', name: 'Bright Rainbow', emoji: '🌈', category: 'Treats & Fun', cost: 2, bg: '#e0f2fe', border: '#0ea5e9' },
  { id: 'cupcake', name: 'Party Cupcake', emoji: '🧁', category: 'Treats & Fun', cost: 3, bg: '#fce7f3', border: '#ec4899' },
  { id: 'icecream', name: 'Swirl Cone', emoji: '🍦', category: 'Treats & Fun', cost: 4, bg: '#fef3c7', border: '#d97706' },
  { id: 'pizza', name: 'Cheesy Slice', emoji: '🍕', category: 'Treats & Fun', cost: 5, bg: '#ffedd5', border: '#f97316' },
  { id: 'balloon', name: 'Float Balloon', emoji: '🎈', category: 'Treats & Fun', cost: 6, bg: '#fee2e2', border: '#dc2626' },
  { id: 'trophy', name: 'Gold Trophy', emoji: '🏆', category: 'Treats & Fun', cost: 9, bg: '#fef9c3', border: '#ca8a04' },

  // Super Heroes (6)
  { id: 'bolt', name: 'Speed Bolt', emoji: '⚡', category: 'Super Heroes', cost: 3, bg: '#fef9c3', border: '#eab308' },
  { id: 'shield', name: 'Brave Shield', emoji: '🛡️', category: 'Super Heroes', cost: 5, bg: '#dbeafe', border: '#3b82f6' },
  { id: 'superkid', name: 'Super Kid', emoji: '🦸', category: 'Super Heroes', cost: 7, bg: '#fee2e2', border: '#ef4444' },
  { id: 'wizard', name: 'Star Wizard', emoji: '🧙', category: 'Super Heroes', cost: 8, bg: '#ede9fe', border: '#7c3aed' },
  { id: 'robot', name: 'Turbo Bot', emoji: '🤖', category: 'Super Heroes', cost: 10, bg: '#cffafe', border: '#0891b2' },
  { id: 'dragon', name: 'Hero Dragon', emoji: '🐉', category: 'Super Heroes', cost: 12, bg: '#dcfce7', border: '#16a34a' },
]

export const REWARD_CATALOG = [
  {
    id: 'rainbow_hero',
    name: 'Rainbow Star Hero',
    emoji: '🌟',
    badge: 'EditDash Hero',
    cost: 10,
    desc: 'Unlocks Bonus Rainbow Star Hero in EditDash!',
    accent: '#ec4899',
  },
  {
    id: 'galaxy_theme',
    name: 'Galaxy Stage Theme',
    emoji: '🌌',
    badge: 'EditDash Stage',
    cost: 12,
    desc: 'Unlocks Bonus Galaxy Stage Theme in EditDash!',
    accent: '#6366f1',
  },
  {
    id: 'golden_crown',
    name: 'Golden Crown Badge',
    emoji: '👑',
    badge: 'Super VIP',
    cost: 15,
    desc: 'Golden Crown Badge in Kid Profile & Sticker Book!',
    accent: '#eab308',
  },
]

export const ALBUM_SCENES = [
  { id: 'meadow', name: 'Sunny Meadow', emoji: '🌻' },
  { id: 'space', name: 'Outer Space', emoji: '🌌' },
  { id: 'reef', name: 'Coral Reef', emoji: '🐠' },
  { id: 'castle', name: 'Magic Castle', emoji: '🏰' },
]

const DEFAULT_STATE = {
  totalEarned: 0,
  balance: 0,
  streakDays: 1,
  lastActiveDate: '',
  sceneId: 'meadow',
  unlockedStickers: ['chick'],
  placedStickers: [],
  unlockedRewards: [],
}

function localDateKey(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function dayDiff(fromKey, toKey) {
  if (!fromKey || !toKey) return null
  const [fy, fm, fd] = fromKey.split('-').map(Number)
  const [ty, tm, td] = toKey.split('-').map(Number)
  if (!fy || !ty) return null
  const a = Date.UTC(fy, fm - 1, fd)
  const b = Date.UTC(ty, tm - 1, td)
  return Math.round((b - a) / 86400000)
}

function sanitizeState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const unlockedStickers = Array.isArray(src.unlockedStickers)
    ? [...new Set(['chick', ...src.unlockedStickers.filter((id) => typeof id === 'string')])]
    : ['chick']
  const placedStickers = Array.isArray(src.placedStickers)
    ? src.placedStickers
        .filter((item) => item && typeof item.uid === 'string' && typeof item.stickerId === 'string')
        .map((item) => ({
          uid: item.uid,
          stickerId: item.stickerId,
          x: clamp(Number(item.x) || 50, 4, 96),
          y: clamp(Number(item.y) || 50, 6, 94),
          scale: clamp(Number(item.scale) || 1, 0.55, 2.2),
        }))
    : []
  const unlockedRewards = Array.isArray(src.unlockedRewards)
    ? [...new Set(src.unlockedRewards.filter((id) => typeof id === 'string'))]
    : []
  const sceneId = ALBUM_SCENES.some((s) => s.id === src.sceneId) ? src.sceneId : 'meadow'

  return {
    totalEarned: Math.max(0, Math.floor(Number(src.totalEarned) || 0)),
    balance: Math.max(0, Math.floor(Number(src.balance) || 0)),
    streakDays: Math.max(1, Math.floor(Number(src.streakDays) || 1)),
    lastActiveDate: typeof src.lastActiveDate === 'string' ? src.lastActiveDate : '',
    sceneId,
    unlockedStickers,
    placedStickers,
    unlockedRewards,
  }
}

function loadState() {
  if (typeof window === 'undefined') return { ...DEFAULT_STATE }
  try {
    const raw = window.localStorage.getItem(STAR_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_STATE }
    return sanitizeState(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_STATE }
  }
}

function persistState(state) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STAR_STORAGE_KEY, JSON.stringify(state))
  } catch {}
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

export const starBank = writable(loadState())
export const starToast = writable(null)

let toastCounter = 0
let toastTimer = null

function updateBank(updater) {
  let result
  starBank.update((current) => {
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

export function awardStars(amount = 1, reason = 'Homework') {
  const n = Math.max(0, Math.floor(Number(amount) || 0))
  if (n <= 0) return 0

  const today = localDateKey()
  updateBank((s) => {
    let streakDays = s.streakDays || 1
    if (!s.lastActiveDate) {
      streakDays = Math.max(1, streakDays)
    } else if (s.lastActiveDate !== today) {
      const diff = dayDiff(s.lastActiveDate, today)
      streakDays = diff === 1 ? streakDays + 1 : 1
    }
    return {
      ...s,
      totalEarned: s.totalEarned + n,
      balance: s.balance + n,
      streakDays,
      lastActiveDate: today,
    }
  })

  toastCounter += 1
  const id = toastCounter
  starToast.set({ amount: n, reason: String(reason || 'Star Earned'), id })
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    starToast.update((cur) => (cur && cur.id === id ? null : cur))
    toastTimer = null
  }, 2800)

  return n
}

export function unlockSticker(id, cost) {
  const entry = STICKER_CATALOG.find((s) => s.id === id)
  const price = Math.max(0, Math.floor(Number(cost ?? entry?.cost ?? 0)))
  let unlocked = false
  updateBank((s) => {
    if (s.unlockedStickers.includes(id)) return s
    if (s.balance < price) return s
    unlocked = true
    return {
      ...s,
      balance: s.balance - price,
      unlockedStickers: [...s.unlockedStickers, id],
    }
  })
  return unlocked
}

export function unlockReward(id, cost) {
  const entry = REWARD_CATALOG.find((r) => r.id === id)
  const price = Math.max(0, Math.floor(Number(cost ?? entry?.cost ?? 0)))
  let unlocked = false
  updateBank((s) => {
    if (s.unlockedRewards.includes(id)) return s
    if (s.balance < price) return s
    unlocked = true
    return {
      ...s,
      balance: s.balance - price,
      unlockedRewards: [...s.unlockedRewards, id],
    }
  })
  return unlocked
}

export function placeSticker({ stickerId, x = 50, y = 50, scale = 1 } = {}) {
  if (!stickerId) return null
  const current = get(starBank)
  if (!current.unlockedStickers.includes(stickerId)) return null
  const uid = `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`
  const placed = {
    uid,
    stickerId,
    x: clamp(Number(x) || 50, 4, 96),
    y: clamp(Number(y) || 50, 6, 94),
    scale: clamp(Number(scale) || 1, 0.55, 2.2),
  }
  updateBank((s) => ({
    ...s,
    placedStickers: [...s.placedStickers, placed],
  }))
  return placed
}

export function movePlacedSticker(uid, x, y) {
  if (!uid) return
  updateBank((s) => ({
    ...s,
    placedStickers: s.placedStickers.map((item) =>
      item.uid === uid
        ? { ...item, x: clamp(Number(x) || item.x, 4, 96), y: clamp(Number(y) || item.y, 6, 94) }
        : item
    ),
  }))
}

export function scalePlacedSticker(uid, scale) {
  if (!uid) return
  updateBank((s) => ({
    ...s,
    placedStickers: s.placedStickers.map((item) =>
      item.uid === uid ? { ...item, scale: clamp(Number(scale) || item.scale, 0.55, 2.2) } : item
    ),
  }))
}

export function removePlacedSticker(uid) {
  if (!uid) return
  updateBank((s) => ({
    ...s,
    placedStickers: s.placedStickers.filter((item) => item.uid !== uid),
  }))
}

export function setAlbumScene(sceneId) {
  if (!ALBUM_SCENES.some((sc) => sc.id === sceneId)) return
  updateBank((s) => ({
    ...s,
    sceneId,
  }))
}

export function clearAlbumBoard() {
  updateBank((s) => ({
    ...s,
    placedStickers: [],
  }))
}

// Global event listener so EditDash / EditTrack / EditClimb can award stars without tight coupling
if (typeof window !== 'undefined' && !window.__homeworkStarBankListening) {
  window.__homeworkStarBankListening = true
  window.addEventListener('homework:earn-stars', (e) => {
    const detail = e?.detail && typeof e.detail === 'object' ? e.detail : {}
    awardStars(detail.amount || 1, detail.reason || 'Game Clear')
  })
  window.addEventListener('storage', (e) => {
    if (e.key === STAR_STORAGE_KEY && e.newValue) {
      try {
        starBank.set(sanitizeState(JSON.parse(e.newValue)))
      } catch {}
    }
  })
}
