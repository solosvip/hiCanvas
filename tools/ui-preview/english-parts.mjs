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
// Seconds each takes on GitHub's Linux with three checks at once, its page's opening with them, measured 2026-12-23
// (#886); a new one counts as 15 until it is.
const seconds = {
  'narrow-620-2': 19, navigation: 19, 'narrow-820-4': 18, 'narrow-1000-2': 17, 'toolbar-moved': 17, 'link-dialog': 16, 'narrow-1000-1': 16,
  'narrow-1000-3': 16, 'narrow-1000-4': 16, 'narrow-560-2': 16, 'narrow-560-4': 16, 'narrow-820-2': 16, 'quick-actions': 16, 'film-bar': 15,
  'narrow-560-1': 15, 'narrow-560-3': 15, 'narrow-820-1': 15, 'page-toolbar-annotations': 15, 'slides-show': 15, 'slides-toolbar-notes': 15,
  'narrow-620-1': 14, 'narrow-620-3': 14, 'narrow-820-3': 14, 'image-toolbar-crop': 13, 'preferences-choices': 13, 'preferences-remembered': 13,
  'style-panel-note': 13, 'draft-panel': 12, 'film-panel': 12, 'narrow-620-4': 12, 'page-toolbar-web': 12, 'slides-panel': 12,
  'context-menu-menus': 11, 'context-menu-rows': 11, 'embed-dialog': 11, 'image-toolbar-handed': 11, 'main-menu-several': 11, 'main-menu-texts': 11,
  'slides-toolbar-exports': 11, 'style-panel-chosen': 11, 'generation-panel': 10, 'main-menu-emptied': 10, 'screen-reader': 10, 'video-toolbar': 10,
  'host-dialogs': 9, 'image-toolbar-words': 9, 'page-toolbar-editing': 9, 'preferences-switches': 9, 'context-menu-locked': 8, 'main-menu-rows': 8,
  'preferences-focus': 8, 'style-panel-tools': 8, 'host-menu': 7, 'page-toolbar-film': 7, 'shortcuts-dialog': 7, 'toolbar-bar': 7,
}
const pieces = () => Object.keys(englishParts).map(id => ({ id, seconds: seconds[id] ?? 15 }))

// The pieces of one share of the check, and its seconds with about 5 to start.
export function englishShare(part, parts) {
  const { ids, seconds } = shareOut(pieces(), part, parts)
  return { ids, seconds: seconds + 5 }
}
