import { readingParts } from './readings-parts.mjs'
import { readToolbar } from './toolbar-scenario.mjs'
import { narrowBoard, narrowWidths, walkNarrow } from './english-narrow.mjs'
import { hostBoard, walkHost } from './english-host.mjs'
import { shareOut } from '../renderer-preview/native-part.mjs'

// What the English layout check walks (#539): every part held to the old interface's readings
// (readings-parts.mjs) and the toolbar, each by its own steps at the window's usual size; the host's
// dialogs in each of their states (english-host.mjs); and the narrow windows, each `width` walked on
// a board of its own (english-narrow.mjs).
const narrow = Object.fromEntries(narrowWidths.map(width => [`narrow-${width}`, {
  name: `窄窗口 ${width}`, width, board: narrowBoard, content: true, walk: walkNarrow, ready: '[data-testid="toolbar.handle"]',
}]))
export const englishParts = Object.freeze({
  ...readingParts,
  // In the light: its steps in the dark stop early, its readings there being fewer (toolbar-scenario.mjs).
  toolbar: { name: '工具栏', read: readToolbar, ready: '[data-testid="toolbar.handle"]', theme: 'light' },
  'host-dialogs': { name: '宿主对话框', board: hostBoard, walk: walkHost, ready: '.hc-conversation-trigger' },
  ...narrow,
})
// Light and dark in turn, in the order above, but where a part says which: a part's place and size
// are the same in both (its readings check holds the two equal), so each is walked in one, and both are walked.
export const englishTheme = id => englishParts[id]?.theme ?? (Object.keys(englishParts).indexOf(id) % 2 ? 'dark' : 'light')
// Seconds each takes on a cloud Mac with the other share beside it, measured 2026-12-22 (#733); a
// new one counts as 40 until it is.
const seconds = {
  'narrow-620': 92, 'narrow-1000': 87, 'narrow-820': 85, 'narrow-560': 80, 'page-toolbar': 61, preferences: 58, 'main-menu': 57, 'image-toolbar': 42,
  'style-panel': 41, toolbar: 41, 'slides-toolbar': 31, 'link-dialog': 30, 'context-menu': 28, 'quick-actions': 27, navigation: 27, 'slides-show': 23,
  'embed-dialog': 23, 'screen-reader': 21, 'film-panel': 21, 'film-bar': 18, 'generation-panel': 18, 'draft-panel': 17, 'video-toolbar': 17,
  'slides-panel': 15, 'host-dialogs': 13, 'host-menu': 12, 'shortcuts-dialog': 8,
}
const pieces = () => Object.keys(englishParts).map(id => ({ id, seconds: seconds[id] ?? 40 }))

// The pieces of one share of the check, and its seconds with about 10 to start its window.
export function englishShare(part, parts) {
  const { ids, seconds } = shareOut(pieces(), part, parts)
  return { ids, seconds: seconds + 10 }
}
