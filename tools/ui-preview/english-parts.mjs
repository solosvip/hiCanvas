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
  'link-dialog': 29, 'quick-actions': 26, 'slides-toolbar-notes': 24, 'slides-show': 22, 'page-toolbar-annotations': 21, 'toolbar-moved': 21,
  'style-panel-note': 20, 'embed-dialog': 19, 'preferences-choices': 19, 'film-bar': 18, 'style-panel-chosen': 18, 'page-toolbar-editing': 16,
  'image-toolbar-words': 14, 'main-menu-emptied': 14, 'page-toolbar-web': 14, 'preferences-remembered': 14, 'style-panel-tools': 14,
  'image-toolbar-handed': 13, 'main-menu-rows': 13, 'preferences-switches': 13, 'screen-reader': 13, 'shortcuts-dialog': 13, 'context-menu-rows': 12,
  'page-toolbar-film': 12, 'slides-panel': 12, 'film-panel': 11, 'video-toolbar': 11, 'context-menu-locked': 10, 'main-menu-several': 10,
  'preferences-focus': 10, 'slides-toolbar-exports': 10, 'navigation-zoom': 9, 'navigation-away': 9, 'draft-panel': 9, 'main-menu-texts': 9,
  'toolbar-bar': 9, 'navigation-menu': 8, 'host-menu': 8, 'navigation-pen': 7,
}
const pieces = () => Object.keys(englishParts).map(id => ({ id, seconds: seconds[id] ?? 15 }))

// The pieces of one share of the check, and its seconds with about 5 to start.
export function englishShare(part, parts) {
  const { ids, seconds } = shareOut(pieces(), part, parts)
  return { ids, seconds: seconds + 5 }
}
