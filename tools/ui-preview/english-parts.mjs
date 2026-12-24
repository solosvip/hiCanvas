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
// (#906); a new one counts as 15 until it is, as the narrow windows' pieces do.
const seconds = {
  'slides-show': 18, 'toolbar-moved': 17, 'preferences-remembered': 16, 'quick-actions': 16, 'narrow-620-2': 14, 'screen-reader': 14,
  'narrow-1000-2': 13, 'narrow-1000-3': 13, 'narrow-560-1': 13, 'narrow-820-1': 13, 'narrow-820-3': 13, 'preferences-switches': 13,
  'slides-toolbar-notes': 13, 'main-menu-rows': 12, 'narrow-1000-1': 12, 'narrow-620-1': 12, 'style-panel-chosen': 12, 'film-bar': 11,
  'host-dialogs': 11, 'image-toolbar-crop': 11, 'narrow-560-2': 11, 'narrow-560-3': 11, 'style-panel-note': 11, 'generation-panel': 10,
  'narrow-560-5': 10, 'narrow-620-3': 10, 'narrow-820-5': 10, 'toolbar-bar': 10, 'context-menu-menus': 9, 'embed-dialog': 9, 'film-panel': 9,
  'main-menu-emptied': 9, 'main-menu-several': 9, 'main-menu-texts': 9, 'narrow-1000-6': 9, 'narrow-620-5': 9, 'narrow-820-4': 9, 'narrow-820-6': 9,
  'page-toolbar-editing': 9, 'page-toolbar-web': 9, 'preferences-choices': 9, 'narrow-1000-4': 8, 'narrow-1000-5': 8, 'narrow-560-4': 8,
  'narrow-620-6': 8, 'navigation-zoom': 8, 'slides-panel': 8, 'slides-toolbar-exports': 8, 'style-panel-tools': 8, 'context-menu-rows': 7,
  'host-menu': 7, 'image-toolbar-handed': 7, 'image-toolbar-words': 7, 'narrow-560-6': 7, 'narrow-620-4': 7, 'navigation-away': 7,
  'page-toolbar-film': 7, 'video-toolbar': 7, 'context-menu-locked': 6, 'draft-panel': 6, 'preferences-focus': 6, 'shortcuts-dialog': 6,
  'navigation-menu': 5, 'navigation-pen': 5,
}
const pieces = () => Object.keys(englishParts).map(id => ({ id, seconds: seconds[id] ?? 15 }))

// The pieces of one share of the check, and its seconds with about 2 to start.
export function englishShare(part, parts) {
  const { ids, seconds } = shareOut(pieces(), part, parts)
  return { ids, seconds: seconds + 2 }
}
