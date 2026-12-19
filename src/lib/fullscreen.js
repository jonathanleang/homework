/**
 * Shared Fullscreen helper for Homework Hub & standalone game pages.
 *
 * Uses the Native Fullscreen API (standard + webkit/moz/ms prefixes) targeting
 * the game's stage wrapper element, and automatically falls back to an in-page
 * CSS viewport fullscreen mode whenever native fullscreen is unsupported or
 * rejected (iOS/iPad Safari, Capacitor/WKWebView, embedded contexts).
 */

const SCROLL_LOCK_CLASS = 'hw-fs-scroll-lock'
const CSS_FS_CLASS = 'hw-css-fullscreen'

const activeControllers = new Set()

export function getNativeFullscreenElement() {
  if (typeof document === 'undefined') return null
  return (
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement ||
    null
  )
}

export function isNativeFullscreenSupported(el) {
  if (typeof document === 'undefined' || !el) return false
  const enabled =
    document.fullscreenEnabled ??
    document.webkitFullscreenEnabled ??
    document.mozFullScreenEnabled ??
    document.msFullscreenEnabled
  if (enabled === false) return false
  return Boolean(
    el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen
  )
}

function requestNativeFullscreen(el) {
  if (!el) return Promise.reject(new Error('No target element'))
  try {
    if (typeof el.requestFullscreen === 'function') {
      const res = el.requestFullscreen({ navigationUI: 'hide' })
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      const res = el.webkitRequestFullscreen()
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
    if (typeof el.mozRequestFullScreen === 'function') {
      const res = el.mozRequestFullScreen()
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
    if (typeof el.msRequestFullscreen === 'function') {
      const res = el.msRequestFullscreen()
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
    return Promise.reject(new Error('Fullscreen API unavailable'))
  } catch (err) {
    return Promise.reject(err)
  }
}

function exitNativeFullscreen() {
  if (typeof document === 'undefined') return Promise.resolve()
  if (!getNativeFullscreenElement()) return Promise.resolve()
  try {
    if (typeof document.exitFullscreen === 'function') {
      const res = document.exitFullscreen()
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
    if (typeof document.webkitExitFullscreen === 'function') {
      const res = document.webkitExitFullscreen()
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
    if (typeof document.mozCancelFullScreen === 'function') {
      const res = document.mozCancelFullScreen()
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
    if (typeof document.msExitFullscreen === 'function') {
      const res = document.msExitFullscreen()
      return res && typeof res.then === 'function' ? res : Promise.resolve()
    }
  } catch {
    // Ignore native exit errors
  }
  return Promise.resolve()
}

export async function exitAnyFullscreen() {
  const tasks = []
  for (const ctrl of [...activeControllers]) {
    if (ctrl.isActive()) {
      tasks.push(ctrl.exit())
    }
  }
  if (getNativeFullscreenElement()) {
    tasks.push(exitNativeFullscreen())
  }
  await Promise.allSettled(tasks)
}

/**
 * Create a fullscreen controller bound to a target element getter.
 * @param {() => HTMLElement | null} getTargetEl
 * @param {{ onChange?: (state: { active: boolean, mode: 'none' | 'native' | 'css' }) => void }} [opts]
 */
export function createFullscreenController(getTargetEl, opts = {}) {
  let mode = 'none' // 'none' | 'native' | 'css'
  let destroyed = false
  let savedScrollX = 0
  let savedScrollY = 0
  let resizeTimers = []
  let resizeRaf = 0

  function notify() {
    const el = getTargetEl()
    if (el) {
      if (mode === 'css') {
        el.classList.add(CSS_FS_CLASS)
        el.setAttribute('data-fullscreen', 'css')
      } else if (mode === 'native') {
        el.classList.remove(CSS_FS_CLASS)
        el.setAttribute('data-fullscreen', 'native')
      } else {
        el.classList.remove(CSS_FS_CLASS)
        el.removeAttribute('data-fullscreen')
      }
    }
    opts.onChange?.({ active: mode !== 'none', mode })
  }

  function clearResizeBurst() {
    if (resizeRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(resizeRaf)
      resizeRaf = 0
    }
    for (const id of resizeTimers) clearTimeout(id)
    resizeTimers = []
  }

  function triggerResizeBurst() {
    if (typeof window === 'undefined' || destroyed) return
    clearResizeBurst()
    const fire = () => {
      if (destroyed) return
      try {
        window.dispatchEvent(new Event('resize'))
      } catch {
        // Ignore
      }
    }
    fire()
    if (typeof requestAnimationFrame === 'function') {
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0
        fire()
      })
    }
    resizeTimers.push(setTimeout(fire, 80))
    resizeTimers.push(setTimeout(fire, 220))
  }

  function lockBodyScroll() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    savedScrollX = window.scrollX || 0
    savedScrollY = window.scrollY || 0
    document.documentElement.classList.add(SCROLL_LOCK_CLASS)
    document.body.classList.add(SCROLL_LOCK_CLASS)
  }

  function unlockBodyScroll() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return
    // Only unlock if no other controller is holding CSS fullscreen
    let anyOtherCss = false
    for (const c of activeControllers) {
      if (c !== api && c.getMode() === 'css') {
        anyOtherCss = true
        break
      }
    }
    if (!anyOtherCss) {
      document.documentElement.classList.remove(SCROLL_LOCK_CLASS)
      document.body.classList.remove(SCROLL_LOCK_CLASS)
      if (savedScrollX || savedScrollY) {
        try {
          window.scrollTo(savedScrollX, savedScrollY)
        } catch {
          // Ignore
        }
      }
    }
  }

  function enterCssFallback() {
    if (destroyed) return false
    const el = getTargetEl()
    if (!el) return false
    mode = 'css'
    lockBodyScroll()
    notify()
    triggerResizeBurst()
    return true
  }

  function exitCssFallback() {
    if (mode !== 'css') return
    mode = 'none'
    unlockBodyScroll()
    notify()
    triggerResizeBurst()
  }

  function handleFullscreenChange() {
    if (destroyed) return
    const el = getTargetEl()
    const fsEl = getNativeFullscreenElement()
    if (el && fsEl === el) {
      if (mode === 'css') unlockBodyScroll()
      mode = 'native'
      notify()
      triggerResizeBurst()
    } else if (mode === 'native') {
      mode = 'none'
      notify()
      triggerResizeBurst()
    }
  }

  function handleKeyDown(e) {
    if (destroyed || mode !== 'css') return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopImmediatePropagation()
      exitCssFallback()
    }
  }

  async function enter() {
    if (destroyed) return false
    const el = getTargetEl()
    if (!el) return false
    if (mode !== 'none') return true

    if (isNativeFullscreenSupported(el)) {
      try {
        await requestNativeFullscreen(el)
        // Give webkit prefix a microtask to populate webkitFullscreenElement
        await new Promise((r) => setTimeout(r, 16))
        if (destroyed) return false
        if (getNativeFullscreenElement() === el) {
          mode = 'native'
          notify()
          triggerResizeBurst()
          return true
        }
      } catch {
        // Fall through to CSS viewport fallback
      }
    }
    return enterCssFallback()
  }

  async function exit() {
    if (mode === 'none') {
      const el = getTargetEl()
      if (el && getNativeFullscreenElement() === el) {
        await exitNativeFullscreen()
      }
      return
    }
    if (mode === 'native') {
      const el = getTargetEl()
      if (el && getNativeFullscreenElement() === el) {
        await exitNativeFullscreen()
      }
      // Ensure state resets even if event did not fire
      if (mode === 'native' && getNativeFullscreenElement() !== el) {
        mode = 'none'
        notify()
        triggerResizeBurst()
      }
      return
    }
    if (mode === 'css') {
      exitCssFallback()
    }
  }

  async function toggle() {
    if (mode !== 'none') {
      await exit()
      return false
    }
    return enter()
  }

  function destroy() {
    if (destroyed) return
    destroyed = true
    clearResizeBurst()
    const el = getTargetEl()
    if (mode === 'css') {
      mode = 'none'
      if (el) {
        el.classList.remove(CSS_FS_CLASS)
        el.removeAttribute('data-fullscreen')
      }
      unlockBodyScroll()
    } else if (mode === 'native') {
      mode = 'none'
      if (el) {
        el.removeAttribute('data-fullscreen')
        if (getNativeFullscreenElement() === el) {
          exitNativeFullscreen()
        }
      }
    }
    activeControllers.delete(api)
    if (typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange)
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }

  const api = {
    enter,
    exit,
    toggle,
    destroy,
    isActive: () => mode !== 'none',
    getMode: () => mode,
  }

  activeControllers.add(api)

  if (typeof document !== 'undefined') {
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    document.addEventListener('mozfullscreenchange', handleFullscreenChange)
    document.addEventListener('MSFullscreenChange', handleFullscreenChange)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleKeyDown, true)
  }

  return api
}
