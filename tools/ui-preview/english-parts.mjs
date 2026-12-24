import { readingParts } from './readings-parts.mjs'
import { readToolbar } from './toolbar-scenario.mjs'
import { stagesOf } from './stages.mjs'
import { narrowBoard, narrowPieces, narrowWidths, walkNarrow } from './english-narrow.mjs'
import { hostBoard, walkHost } from './english-host.mjs'
import { shareOut } from '../renderer-preview/native-part.mjs'

// What the English layout check walks (#539): every part held to the old interface's readings
// (readings-parts.mjs) and the toolbar, each by its own steps at the window's usual size; the host's
// dialogs in each of their states (english-host.mjs); and the narrow windows, each piece of each `width`
// walked on a board of its own (english-narrow.mjs), all of a width's in the same theme. A part read in
// stages (stages.mjs) is walked in the same, each named for its part.
const narrow = Object.fromEntries(narrowWidths.flatMap((width, at) => Array.from({ length: narrowPieces }, (_, i) => [`narrow-${width}-${i + 1}`, {
  name: `窄窗口 ${width}（${i + 1}）`, width, board: narrowBoard, content: true, walk: walkNarrow(i + 1), ready: '[data-testid="toolbar.handle"]',
  theme: at % 2 ? 'light' : 'dark',
}])))
// Light and dark in turn, in the order below, but where a part says which: a part's place and size are the same
// in both (its readings check holds the two equal), so each is walked in one, and both are walked.
const whole = Object.entries({
  ...readingParts,
  // In the light: its steps in the dark stop early, its readings there being fewer (toolbar-scenario.mjs).
  toolbar: { name: '工具栏', read: readToolbar, ready: '[data-testid="toolbar.handle"]', theme: 'light' },
  'host-dialogs': { name: '宿主对话框', board: hostBoard, walk: walkHost, ready: '.hc-conversation-trigger' },
}).map(([id, part], at) => [id, { theme: at % 2 ? 'dark' : 'light', ...part }])
export const englishParts = Object.freeze({
  ...Object.fromEntries(whole.flatMap(([id, part]) => Object.keys(stagesOf(id) ?? { '': {} }).map(stage => stage
    ? [`${id}-${stage}`, { ...part, name: `${part.name}（${stage}）`, stage }] : [id, part]))),
  ...narrow,
})
export const englishTheme = id => englishParts[id]?.theme
// Seconds each takes on GitHub's Linux with four other checks beside it, its page's opening with them, measured 2026-12-23
// (#906); a new one counts as 15 until it is.
const seconds = {
  'navigation-menu': 8, 'navigation-zoom': 9, 'navigation-away': 9, 'navigation-pen': 7,
  'link-dialog': 29, 'narrow-1000-1': 26, 'narrow-820-2': 26, 'quick-actions': 26, 'narrow-820-1': 25, 'narrow-820-4': 25,
  'slides-toolbar-notes': 24, 'narrow-820-3': 22, 'slides-show': 22, 'narrow-560-3': 21, 'narrow-620-4': 21, 'page-toolbar-annotations': 21,
  'toolbar-moved': 21, 'narrow-1000-3': 20, 'narrow-1000-4': 20, 'narrow-560-4': 20, 'narrow-620-2': 20, 'style-panel-note': 20, 'embed-dialog': 19,
  'narrow-620-3': 19, 'preferences-choices': 19, 'film-bar': 18, 'narrow-1000-2': 18, 'narrow-620-1': 18, 'style-panel-chosen': 18,
  'narrow-560-1': 17, 'narrow-560-2': 16, 'page-toolbar-editing': 16, 'image-toolbar-words': 14, 'main-menu-emptied': 14, 'page-toolbar-web': 14,
  'preferences-remembered': 14, 'style-panel-tools': 14, 'image-toolbar-handed': 13, 'main-menu-rows': 13, 'preferences-switches': 13,
  'screen-reader': 13, 'shortcuts-dialog': 13, 'context-menu-rows': 12, 'page-toolbar-film': 12, 'slides-panel': 12, 'film-panel': 11,
  'video-toolbar': 11, 'context-menu-locked': 10, 'main-menu-several': 10, 'preferences-focus': 10, 'slides-toolbar-exports': 10, 'draft-panel': 9,
  'main-menu-texts': 9, 'toolbar-bar': 9, 'host-menu': 8,
}
const pieces = () => Object.keys(englishParts).map(id => ({ id, seconds: seconds[id] ?? 15 }))

// The pieces of one share of the check, and its seconds with about 5 to start.
export function englishShare(part, parts) {
  const { ids, seconds } = shareOut(pieces(), part, parts)
  return { ids, seconds: seconds + 5 }
}
