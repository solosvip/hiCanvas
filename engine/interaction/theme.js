import { matchesCanvasShortcut } from './shortcuts.js'
import { editFault } from '../words.js'

const themes = ['light', 'dark'], preferences = ['system', ...themes]
function checked(value, allowed, what) {
  if (!allowed.includes(value)) throw editFault(`${what} must be one of ${allowed.join(', ')}.`, 'interaction')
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
  checked(system, themes, 'The computer’s theme')
  const set = value => { change({ themePreference: value, theme: value === 'system' ? system : value }) }
  set(checked(preference, preferences, 'The theme preference'))
  return {
    set(patch) {
      if (!patch || typeof patch !== 'object' || Object.keys(patch).some(key => !['preference', 'system'].includes(key))) {
        throw editFault('A theme has only a preference and the computer’s theme.', 'interaction')
      }
      const { preference = read().themePreference, system: next = system } = patch
      checked(preference, preferences, 'The theme preference')
      system = checked(next, themes, 'The computer’s theme')
      set(preference)
    },
    handle(input) {
      if (!matchesCanvasShortcut('theme-toggle', input)) return false
      set(read().theme === 'dark' ? 'light' : 'dark')
      return true
    },
  }
}
