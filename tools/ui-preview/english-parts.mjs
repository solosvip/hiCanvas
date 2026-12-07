import { readingParts } from './readings-parts.mjs'
import { readToolbar } from './toolbar-scenario.mjs'
import { shareOut } from '../renderer-preview/native-part.mjs'

// What the English layout check walks (#539): every part held to the old interface's readings
// (readings-parts.mjs) and the toolbar, each by its own steps in the light at the window's usual
// size, and `narrow`, the dark board in narrow windows (english-narrow.mjs).
export const englishParts = Object.freeze({
  ...readingParts,
  toolbar: { name: '工具栏', read: readToolbar, ready: '[data-testid="toolbar.handle"]' },
})
// Seconds each takes on the Mac with the other local checks beside it, measured 2026-12-07; a new
// one counts as 40 until it is.
const seconds = {
  'page-toolbar': 71, toolbar: 62, narrow: 58, preferences: 53, 'context-menu': 53, 'main-menu': 50, 'image-toolbar': 48, 'style-panel': 47,
  'quick-actions': 42, 'link-dialog': 40, navigation: 38, 'slides-toolbar': 36, 'slides-show': 36, 'screen-reader': 35, 'film-panel': 33,
  'embed-dialog': 31, 'film-bar': 29, 'generation-panel': 28, 'draft-panel': 25, 'slides-panel': 21, 'video-toolbar': 18, 'host-menu': 18,
  'shortcuts-dialog': 12,
}
const pieces = () => [...Object.keys(englishParts), 'narrow'].map(id => ({ id, seconds: seconds[id] ?? 40 }))

// The pieces of one share of the check, and its seconds with about 10 to start its window.
export function englishShare(part, parts) {
  const { ids, seconds } = shareOut(pieces(), part, parts)
  return { ids, seconds: seconds + 10 }
}
