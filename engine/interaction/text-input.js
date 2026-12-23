import { acknowledgement, MAX_HELD } from './held-input.js'
import { canvasOwnsFocus, textOwnsFocus } from './keyboard-input.js'

// Shared frame input and completion policy. No native event, view or DOM is
// accepted here. The adapter supplies focus/composition through #122.
export function createTextInput(context, editing) {
  const { read, replay } = context
  let pending = null, byKey = false, disposed = false
  // What is done while the words are being saved comes after them: pointer input and keys (#819).
  function finishThen(first = null) {
    pending = first ? [first] : []
    byKey = !first
    return editing.finish().then(async saved => {
      const inputs = pending; pending = null
      // afterText: whatever there was to grab of the object was not there for this press.
      if (saved && !disposed && !read().textEditing) for (const event of inputs) {
        // A text editor opened by what came before: keys pressed at the board are not its words.
        if (!event.type.startsWith('key_') || !read().textEditing) await replay(event === first ? { ...event, afterText: true } : event)
      }
      return saved
    }).finally(() => { pending = null })
  }
  function keep(input) {
    const last = pending.at(-1)
    if (input.type === 'pointer_move' && last?.type === 'pointer_move') pending[pending.length - 1] = input
    else if (pending.length < MAX_HELD) pending.push(input)
    return { handled: true, ...(input.type.startsWith('key_') && { result: acknowledgement(input) }) }
  }
  function beforeKeyboard(input) {
    const composing = input.isComposing || input.keyCode === 229
    // After a key that ends the editing, every key is the board's; after a press, only once the
    // keys have left the words: typing that goes on there must not come back as shortcuts.
    if (pending && (input.type.startsWith('pointer_')
      || input.type.startsWith('key_') && !composing && (byKey || canvasOwnsFocus(read().inputContext)))) return keep(input)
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
    const finish = () => pending ? editing.finish() : finishThen()
    return { handled: true, result: input.type === 'key_down' && !input.repeat ? finish() : true }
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
    dispose() { disposed = true; pending = null } }
}
