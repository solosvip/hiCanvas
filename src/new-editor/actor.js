// One editing identity per board in this window, kept across reloads of the tab, so undo
// still reaches this window's own last change (ADR 0007).
export function editorActor(boardId, storage = null, newId = () => crypto.randomUUID()) {
  const key = `hicanvas:actor:${boardId}`
  try {
    const kept = storage?.getItem(key)
    if (kept) return kept
    const actor = `ui:${newId()}`
    storage?.setItem(key, actor)
    return actor
  } catch { return `ui:${newId()}` }
}
