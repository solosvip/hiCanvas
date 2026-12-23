import { textOwnsFocus } from './keyboard-input.js'

// Shared frame input and completion policy. No native event, view or DOM is
// accepted here. The adapter supplies focus/composition through #122.
export function createTextInput(context, editing) {
  const { read, finishText } = context
  // What is done while the words are being saved comes after them (held-input.js).
  const finishThen = (first = null) => finishText(editing.finish(), first)
  function beforeKeyboard(input) {
    const composing = input.isComposing || input.keyCode === 229
    const state = read()
    if (!state.textEditing) return { handled: false }
    // A left or right press ends the editing first, then counts (a right press opens the menu on
    // what is under it); a middle press pans and leaves the editing on (old app, #400).
    if (input.type === 'pointer_down' && (input.button === 0 || input.button === 2)) return { handled: true, result: finishThen(input) }
    if (!input.type.startsWith('key_') || state.inputContext.owner !== 'text-editing') return { handled: false }
    if (state.inputContext.isComposing || composing) return { handled: false }
    // 2026-11-26 native Mod+Enter on notes finishes the source and continues
    // below (handled by note editing). Ordinary text still had no legacy
    // completion positive; retain E21's explicit Mod+Enter finish contract.
    const complete = input.key === 'Escape' || input.key === 'Enter' && (state.textEditing.kind === 'frame' || input.metaKey || input.ctrlKey)
    if (!complete) return { handled: false }
    return { handled: true, result: input.type === 'key_down' && !input.repeat ? finishThen() : true }
  }
  function handle(input) {
    const state = read()
    if (state.textEditing || state.toolId !== 'select') return { handled: false }
    // Selected + Enter starts editing only from idle: during an active move or
    // resize, Enter must neither finish the gesture nor open an editor (TL-B27).
    // ⌘Enter (or Ctrl) does the same, as in the old app, whose style panel is hidden under the
    // select tool (#435, 2026-12-07); ⌘⇧Enter is the right-click menu's.
    const enter = input.type === 'key_down' && input.key === 'Enter' && !input.repeat && !input.altKey && !input.shiftKey
    if (enter && state.mode === 'idle' && state.selectedIds.length === 1 && editing.canBegin(state.selectedIds[0])) {
      return { handled: true, result: editing.begin(state.selectedIds[0]) }
    }
    return { handled: false }
  }
  return { beforeKeyboard, handle,
    contextChanged() {
      const input = read().inputContext
      // Failed saves retain the existing draft/conflict and reported error.
      // Focus adapters need not own an asynchronous save's rejection.
      // The format bar belongs to the text it edits; its own keys stay with it.
      if (!textOwnsFocus(input) && !input.isComposing) return Promise.resolve(editing.blur(input.owner)).catch(() => false)
    },
    // Holds nothing of its own: what is kept meanwhile is held-input's.
    dispose() {} }
}
