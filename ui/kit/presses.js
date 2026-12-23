// Which the page had last, a press or a key, kept on the document for every window of it, those
// outside the root too (#763): after a press the page draws no ring at all (kit.css). WebKit rings
// what a window focuses as it opens, though the mouse opened it; Chromium, as the old app, does not.
// ⌘, ⌃ and ⌥ with a key leave it, as Chromium does, but ⌘Enter, which rings (root.js).

// Keys that move nothing by themselves: held with a press, or the start of a shortcut.
const modifiers = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])

// Returns what stops watching.
export function watchPresses(document) {
  const press = () => document.documentElement.setAttribute('data-hc-pressed', '')
  const key = event => {
    if (modifiers.has(event.key) || (event.metaKey || event.ctrlKey || event.altKey) && event.key !== 'Enter') return
    document.documentElement.removeAttribute('data-hc-pressed')
  }
  const first = { capture: true }
  document.addEventListener('pointerdown', press, first); document.addEventListener('keydown', key, first)
  return () => { document.removeEventListener('pointerdown', press, first); document.removeEventListener('keydown', key, first) }
}

// Whether no press came after the last key: the keys are moving the focus, where :focus-visible
// need not say so (#776).
export const keysLast = document => !document.documentElement.hasAttribute('data-hc-pressed')
