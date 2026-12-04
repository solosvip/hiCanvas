import { describeSelection } from './selection-description.js'

// The selection and the view, saved beside the board (/api/selection, /api/view-state): never
// in the board, never in undo (ADR 0010). Timed as the old app does (src/editor/App.jsx): the
// selection is checked every 250 ms and at once on opening, the view every 500 ms and first
// 100 ms after opening; each is sent when it differs from what was last saved, one request at a
// time, a change meanwhile going right after it. A failed save is tried again at the next check.
const SELECTION_EVERY_MS = 250, VIEW_EVERY_MS = 500, FIRST_VIEW_MS = 100

function sideSaver(kind, read, send, { onError, onSaved, closed }) {
  let saved = '', busy = false, again = false
  async function check() {
    if (closed()) return
    const { value, text } = read()
    if (text === saved) return
    if (busy) { again = true; return }
    busy = true
    try {
      await send({ ...value, updatedAt: new Date().toISOString() })
      saved = text
      if (!closed()) onSaved(kind)
    } catch (error) { if (!closed()) onError(kind, error) } finally {
      busy = false
      if (again) { again = false; void check() }
    }
  }
  return check
}

// Records are never changed in place: the same objects mean the same selection, so idle checks
// skip describing (and serialising) large selected images or pages.
const sameRecords = (a, b) => Boolean(a && b && a.length === b.length && a.every((row, i) => row.every((item, j) => item === b[i][j])))

// `interaction` gives the selection and camera, `store` the board's records, `channel` the
// two saves. `onSaved(kind)` and `onError(kind, error)` hear how each save went ('selection',
// 'view'). Returns the function that stops it.
export function keepSideState({ interaction, store, channel, pageId, onSaved = () => {}, onError = () => {} }) {
  let stopped = false, records = null, selection = { value: null, text: '' }
  const hooks = { onSaved, onError, closed: () => stopped }
  function readSelection() {
    const ids = interaction.state.get().selectedIds
    const current = ids.map(id => {
      const shape = store.get(id)
      return [id, shape, shape?.props?.assetId ? store.get(shape.props.assetId) : null]
    })
    if (!sameRecords(current, records)) {
      records = current
      const value = describeSelection(ids, id => store.get(id))
      selection = { value, text: JSON.stringify(value) }
    }
    return selection
  }
  function readView() {
    const { x, y, z } = interaction.state.get().camera, value = { version: 1, currentPageId: pageId, camera: { x, y, z } }
    return { value, text: JSON.stringify(value) }
  }
  const checkSelection = sideSaver('selection', readSelection, value => channel.saveSelection(value), hooks)
  const checkView = sideSaver('view', readView, value => channel.saveView(value), hooks)
  void checkSelection()
  const timers = [setInterval(checkSelection, SELECTION_EVERY_MS), setInterval(checkView, VIEW_EVERY_MS), setTimeout(checkView, FIRST_VIEW_MS)]
  return () => {
    stopped = true
    for (const timer of timers) clearTimeout(timer)
  }
}

// The saved view a board opens at, or null when there is none it can use: the old app restores
// only a view with a page and a finite camera (src/editor/selection.jsx, isRestorableViewState);
// here it must also be this board's page and a zoom above zero, which the new editor requires.
export function savedCamera(view, pageId) {
  const camera = view?.camera
  if (view?.currentPageId !== pageId || ![camera?.x, camera?.y, camera?.z].every(Number.isFinite) || camera.z <= 0) return null
  return { x: camera.x, y: camera.y, z: camera.z }
}
