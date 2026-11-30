import { matchesCanvasShortcut } from './shortcuts.js'

const themes = ['light', 'dark'], preferences = ['system', ...themes]
function checked(value, allowed, what) {
  if (!allowed.includes(value)) throw new Error(`${what}需要 ${allowed.join('、')} 之一。`)
  return value
}

// The preference, and the theme it comes to: 'system' follows what the host says
// the computer uses, an explicit choice ignores it. Both stay in the session; the
// board and its undo never see them. The host keeps the preference, reports the
// computer's theme and paints state.theme.
// Legacy readings, 2026-11-30 (synthetic board, offscreen, native keys): Mod+/
// turns the theme that is showing into the other one and stores that as an
// explicit choice, also when the preference was 'system'. A later change of the
// computer's theme then no longer matters.
export function createThemeSession({ read, change }, { preference = 'system', system = 'light' } = {}) {
  checked(system, themes, '系统主题')
  const set = value => { change({ themePreference: value, theme: value === 'system' ? system : value }) }
  set(checked(preference, preferences, '主题偏好'))
  return {
    set(patch) {
      if (!patch || typeof patch !== 'object' || Object.keys(patch).some(key => !['preference', 'system'].includes(key))) throw new Error('主题只有偏好和系统主题两项。')
      const { preference = read().themePreference, system: next = system } = patch
      checked(preference, preferences, '主题偏好'); system = checked(next, themes, '系统主题')
      set(preference)
    },
    handle(input) {
      if (!matchesCanvasShortcut('theme-toggle', input)) return false
      set(read().theme === 'dark' ? 'light' : 'dark')
      return true
    },
  }
}
