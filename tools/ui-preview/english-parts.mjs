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
// Seconds each takes on the Mac with the other local checks beside it, measured 2026-12-07; a new
// one counts as 40 until it is.
const seconds = {
  'narrow-620': 97, 'narrow-560': 92, 'narrow-820': 92, 'narrow-1000': 91, 'page-toolbar': 74, toolbar: 62, preferences: 56, 'context-menu': 55,
  'main-menu': 53, 'style-panel': 50, 'image-toolbar': 50, 'link-dialog': 45, navigation: 44, 'quick-actions': 43, 'film-panel': 40,
  'slides-toolbar': 36, 'slides-show': 36, 'screen-reader': 36, 'embed-dialog': 29, 'draft-panel': 28, 'generation-panel': 27, 'film-bar': 27,
  'slides-panel': 22, 'host-menu': 19, 'video-toolbar': 18, 'host-dialogs': 16, 'shortcuts-dialog': 11,
}
const pieces = () => Object.keys(englishParts).map(id => ({ id, seconds: seconds[id] ?? 40 }))

// The pieces of one share of the check, and its seconds with about 10 to start its window.
export function englishShare(part, parts) {
  const { ids, seconds } = shareOut(pieces(), part, parts)
  return { ids, seconds: seconds + 10 }
}
