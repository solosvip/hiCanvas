// The interface's words in English (spec #536), part for part as text.js, which has the
// 简体中文 original and says what each part is. Plain words, each thing named as the feature
// list names it and the same wherever it shows; names of commands, tools and menus in title
// case. Parts not written yet (#538) show in Chinese (language.js); the language check holds the
// two tables to the same names and the same values to fill in.
export const uiTextEn = Object.freeze({
  toolbar: Object.freeze({ name: 'Tools', more: 'More', moreTools: 'More Tools', handle: 'Move Toolbar', lock: 'Toggle Tool Lock' }),
  minimal: Object.freeze({ name: 'Tools', undo: 'Undo', redo: 'Redo' }),
  tools: Object.freeze({
    annotation: 'Annotate', select: 'Select', hand: 'Hand', 'ai-image': 'AI Image', 'ai-draft': 'AI Web Page', 'ai-film': 'AI Film',
    'ai-slides': 'AI Slides', asset: 'Media', draw: 'Draw', eraser: 'Eraser', text: 'Text', arrow: 'Arrow', note: 'Sticky Note', line: 'Line',
    highlight: 'Highlighter', laser: 'Laser Pointer', frame: 'Frame', rectangle: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle',
    diamond: 'Diamond', hexagon: 'Hexagon', oval: 'Capsule', rhombus: 'Parallelogram', star: 'Star', cloud: 'Cloud', heart: 'Heart',
    'x-box': 'X Box', 'check-box': 'Check Box', 'arrow-left': 'Left Block Arrow', 'arrow-up': 'Up Block Arrow',
    'arrow-down': 'Down Block Arrow', 'arrow-right': 'Right Block Arrow',
  }),
})
