import { HEADING_SCALE } from './text-runs.js'
import { listIndent } from './text.js'
import { canvasCursorStyle } from './cursors.js'

const editor = '[data-canvas-text-editor]'
const headings = [1, 2, 3, 4, 5, 6]
const within = (...names) => names.map(name => `${editor} ${name}`).join(', ')

// Shared token-only editor stylesheet. Kept as data so Node can import the
// public renderer facade without a CSS loader or evaluating any DOM code.
// Sizes and indents come from the layout itself, so a format looks the same
// while it is edited, on the board and in exports.
export const textEditingStyle = `${editor} {
  position: absolute;
  transform-origin: top left;
  pointer-events: auto;
  cursor: text;
  user-select: text;
  color: inherit;
  caret-color: var(--color-text-caret);
  background: transparent;
  border: var(--spacing-none);
  outline: none;
  padding: var(--spacing-none);
  margin: var(--spacing-none);
  min-width: var(--spacing-text-editor-min-width);
  white-space: pre-wrap;
  overflow-wrap: break-word;
  text-spacing-trim: space-all;
  text-autospace: no-autospace;
  tab-size: 2;
  box-sizing: border-box;
}
${editor}::selection, ${editor} *::selection { color: var(--color-text-selection-ink); background: var(--color-text-selection); }
${editor} .tiptap { outline: none; min-width: inherit; }
${editor}[data-fit] { display: flex; pointer-events: none; }
${editor}[data-fit] .tiptap, ${editor} [data-text-room] { pointer-events: auto; }
${editor} [data-text-room] { position: absolute; z-index: -1; cursor: ${canvasCursorStyle({ kind: 'default' })}; user-select: none; }
${within('p', ...headings.map(level => `h${level}`), 'ul', 'ol')} {
  margin: var(--spacing-none);
  padding: var(--spacing-none);
}
${within(...headings.map(level => `h${level}`))} {
  margin-block: var(--spacing-text-heading-before) var(--spacing-text-heading-after);
  font-weight: 700;
  font-variation-settings: var(--canvas-text-bold-axes);
  line-height: 1.35;
}
${headings.map(level => `${editor} h${level} { font-size: ${HEADING_SCALE[level]}em; }`).join('\n')}
${within('ul', 'ol', 'li')} { direction: ltr; text-align: left; }
${editor} li::before { content: '\\a0'; display: block; height: var(--spacing-none); pointer-events: none; }
${within('ul', 'ol')} { padding-left: calc(var(--canvas-text-digit) * ${listIndent(1, 1)}); }
${[2, 3, 4].map(digits => `${editor} ol:has(> li:nth-child(${10 ** (digits - 1)})) { padding-left: calc(var(--canvas-text-digit) * ${listIndent(digits, 1)}); }`).join('\n')}
${editor} ul { list-style: disc outside; }
${editor} :is(ul, ol) ul { list-style-type: circle; }
${editor} :is(ul, ol) :is(ul, ol) ul { list-style-type: square; }
${editor} ol { list-style: decimal outside; }
${editor} strong { font-weight: 700; font-variation-settings: var(--canvas-text-bold-axes); }
${editor} em { font-variation-settings: var(--canvas-text-italic-axes); }
${editor} strong em, ${editor} em strong, ${headings.map(level => `${editor} h${level} em`).join(', ')} { font-variation-settings: var(--canvas-text-bold-italic-axes); }
${editor} code { font-family: var(--canvas-text-code-family); font-size: inherit; font-variation-settings: normal; line-height: 0; }
${editor} mark { color: inherit; text-shadow: none; background: var(--color-text-highlight) !important; border-radius: var(--radius-text-highlight); }
${editor} a { color: var(--color-text-link); text-decoration: underline; }
[data-shape-editing-text] > [data-shape-text],
[data-shape-editing-text] > [data-frame-title-root],
[data-shape-editing-text] [data-note-line],
[data-shape-editing-text] > svg > [data-connection-label] { visibility: hidden; }
`
