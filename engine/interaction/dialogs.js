import { matchesCanvasShortcut } from './shortcuts.js'
import { editFault } from '../words.js'

// Which of the interface's own dialogs is open (#459), by name, or null: 'shortcuts', 键盘快捷方式.
// The editing layer keeps it so that its key, ⌘⌥/, opens it as the main menu's row does. A key
// reaches the board only while no dialog holds the focus (the host's input), so the key opens the
// dialog and never closes it, as the old one's on 2026-12-05.
const names = Object.freeze(['shortcuts'])

export function createDialogs({ read, change }) {
  change({ dialog: null })
  function set(name) {
    if (name !== null && !names.includes(name)) throw editFault(`There is no dialog "${name}".`, 'interaction')
    if (read().dialog !== name) change({ dialog: name })
  }
  return {
    get: () => read().dialog, set,
    handle(input) {
      if (!matchesCanvasShortcut('shortcuts-dialog', input)) return false
      set('shortcuts'); return true
    },
  }
}
