/**
 * EditSurf 3D — Local Persistence (runner, board, train, course, saved packs, stats).
 * Works cleanly in browser localStorage and pure Node (in-memory fallback).
 */
import { PRESET_RUNNERS, PRESET_BOARDS, normalizeStudioBlocks, normalizeTrainConfig, RUNNER_GRID, BOARD_GRID } from './presets.js'
import { normalizeCourse, PRESET_COURSES } from './course.js'
import { clampTheme } from './constants.js'
import { getCachedCustomTextures, cacheCustomTexture } from '../editcraft/storage.js'

export const SURF_STORAGE_KEY = 'editsurf_v1'

function cloneBlocks(blocks) {
  return blocks.map((b) => ({ ...b }))
}

export function createDefaultSurfState() {
  const starterRunner = PRESET_RUNNERS[0]
  const starterBoard = PRESET_BOARDS[0]
  return {
    activeRunner: {
      id: starterRunner.id,
      name: starterRunner.name,
      blocks: cloneBlocks(starterRunner.blocks),
    },
    activeBoard: {
      id: starterBoard.id,
      name: starterBoard.name,
      blocks: cloneBlocks(starterBoard.blocks),
    },
    trainConfig: normalizeTrainConfig({ styleId: 'metro' }),
    course: cloneCourseForStorage(PRESET_COURSES[0]),
    theme: 'city',
    playMode: 'endless',
    savedPacks: [],
    customTextures: getCachedCustomTextures(),
    settings: {
      sound: true,
      music: true,
      author: 'Surfer',
    },
    stats: {
      totalRuns: 0,
      bestDistance: 0,
      bestScore: 0,
      totalCoins: 0,
      coursesFinished: 0,
      packsCreated: 0,
    },
  }
}

function cloneCourseForStorage(course) {
  const norm = normalizeCourse(course)
  return {
    ...norm,
    segments: norm.segments.map((s) => ({ ...s, lanes: [...s.lanes] })),
  }
}

function sanitizePack(raw) {
  if (!raw || typeof raw !== 'object') return null
  const kind = ['pack', 'runner', 'board', 'train', 'course'].includes(raw.kind) ? raw.kind : 'pack'
  const out = {
    id: String(raw.id || `pack-${Date.now().toString(36)}`),
    name: String(raw.name || 'Saved Pack').slice(0, 28),
    kind,
    theme: clampTheme(raw.theme),
    author: String(raw.author || 'Surfer').slice(0, 18),
    createdAt: Number(raw.createdAt) || Date.now(),
  }
  if (raw.runner) out.runner = normalizeStudioBlocks(raw.runner, RUNNER_GRID)
  if (raw.board) out.board = normalizeStudioBlocks(raw.board, BOARD_GRID)
  if (raw.train) out.train = normalizeTrainConfig(raw.train)
  if (raw.course) out.course = cloneCourseForStorage(raw.course)
  return out
}

export function loadSurfState() {
  const fallback = createDefaultSurfState()
  if (typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(SURF_STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return fallback

    const customTextures = { ...fallback.customTextures }
    if (parsed.customTextures && typeof parsed.customTextures === 'object') {
      for (const [k, v] of Object.entries(parsed.customTextures)) {
        cacheCustomTexture({ key: k, ...v }, customTextures)
      }
    }

    const runnerBlocks = normalizeStudioBlocks(parsed.activeRunner?.blocks, RUNNER_GRID)
    const boardBlocks = normalizeStudioBlocks(parsed.activeBoard?.blocks, BOARD_GRID)

    return {
      activeRunner: {
        id: String(parsed.activeRunner?.id || 'custom-runner'),
        name: String(parsed.activeRunner?.name || 'My Runner').slice(0, 28),
        blocks: runnerBlocks.length > 0 ? runnerBlocks : fallback.activeRunner.blocks,
      },
      activeBoard: {
        id: String(parsed.activeBoard?.id || 'custom-board'),
        name: String(parsed.activeBoard?.name || 'My Board').slice(0, 28),
        blocks: boardBlocks.length > 0 ? boardBlocks : fallback.activeBoard.blocks,
      },
      trainConfig: normalizeTrainConfig(parsed.trainConfig),
      course: parsed.course ? cloneCourseForStorage(parsed.course) : fallback.course,
      theme: clampTheme(parsed.theme),
      playMode: parsed.playMode === 'course' ? 'course' : 'endless',
      savedPacks: Array.isArray(parsed.savedPacks)
        ? parsed.savedPacks.map(sanitizePack).filter(Boolean).slice(0, 32)
        : [],
      customTextures,
      settings: {
        sound: parsed.settings?.sound !== false,
        music: parsed.settings?.music !== false,
        author: String(parsed.settings?.author || 'Surfer').slice(0, 18),
      },
      stats: {
        totalRuns: Math.max(0, Math.floor(Number(parsed.stats?.totalRuns) || 0)),
        bestDistance: Math.max(0, Number(parsed.stats?.bestDistance) || 0),
        bestScore: Math.max(0, Math.floor(Number(parsed.stats?.bestScore) || 0)),
        totalCoins: Math.max(0, Math.floor(Number(parsed.stats?.totalCoins) || 0)),
        coursesFinished: Math.max(0, Math.floor(Number(parsed.stats?.coursesFinished) || 0)),
        packsCreated: Math.max(0, Math.floor(Number(parsed.stats?.packsCreated) || 0)),
      },
    }
  } catch {
    return fallback
  }
}

export function saveSurfState(state) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(SURF_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore quota errors
  }
}
