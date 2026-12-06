import { canvasToScreen } from '../../renderer/geometry.js'
import { framePoint } from './selection-frame.js'
import { mediaFile } from './media-toolbar.js'
import { matchesCanvasShortcut } from './shortcuts.js'

// What turns over as a whole, alone: the old menu offers 排列 for one of these, as for two or
// more objects (2026-12-05).
const turnedWhole = new Set(['arrow', 'line', 'draw', 'image', 'group'])

// The right-click menu (#440): where it opens, or null while it is shut, as the old one's on
// 2026-12-05. The editing layer keeps it so that the board's right press and its key open the
// same menu. The host tells of a right press on the board (`context_menu`, after the press has
// chosen what it is on), which opens it there while the select tool is in hand (with another,
// nothing); ⌘⇧Enter opens it in the middle of what is chosen, with nothing chosen not at all, and
// says so (`keys`), as the menu then starts on its first row. While it is open a press on the
// board only shuts it, but a right press does what it always does, and the host's request opens
// the menu again where it was. The interface shuts it (`close`); so does Esc while the board has
// the keys, what is chosen kept, as the old menu's Esc (the interface's own, where the focus is in
// it, comes to the same, #440). `arrange` says whether it offers
// arranging: for two objects or more that can be lined up, or one that turns over as a whole;
// `files`, the own files of the pictures and videos chosen, in the order chosen, each once, for its
// 下载原图 (#506: the old menu offers it while any is chosen, locked too, and saves each).
export function createContextMenu({ read, change, selection, store, canRun }) {
  const kindOf = id => store.get(id)?.type
  change({ contextMenu: null, menuChoice: false })
  const open = (point, keys) => change({ contextMenu: Object.freeze({ point: Object.freeze({ x: point.x, y: point.y }), keys }) })
  // Shut to run one of its rows (`running`), what is locked stays chosen for it; the interface shuts
  // it again once that has run (#482).
  const close = ({ running = false } = {}) => {
    if (read().contextMenu || !running && read().menuChoice) change({ contextMenu: null, ...(!running && { menuChoice: false }) })
  }
  return {
    get() {
      const { contextMenu, selectedIds } = read()
      if (!contextMenu) return null
      const alone = selectedIds.length === 1 && turnedWhole.has(kindOf(selectedIds[0])) && canRun('flip-x')
      const files = [...new Map(selectedIds.map(id => mediaFile(store, store.get(id))).filter(Boolean).map(file => [file.src, file])).values()]
      return Object.freeze({ ...contextMenu, arrange: canRun('align-left') || alone, files: Object.freeze(files) })
    },
    close,
    handle(input) {
      const state = read()
      if (input.type === 'context_menu') {
        if (state.toolId === 'select' && state.mode === 'idle' && !state.textEditing) open(input.point, false)
        return true
      }
      if (input.type === 'pointer_down' && state.contextMenu && input.button !== 2) { close(); return true }
      if (input.type === 'key_down' && state.contextMenu && matchesCanvasShortcut('escape', input)) { close(); return true }
      if (!matchesCanvasShortcut('context-menu', input) || state.toolId !== 'select' || !state.selectedIds.length) return false
      const frame = selection.get(state.selectedIds, state.selectionRotation)
      open(canvasToScreen(framePoint(frame, { x: frame.w / 2, y: frame.h / 2 }), state.camera), true)
      return true
    },
  }
}
