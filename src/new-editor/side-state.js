import { checkedCamera } from '../../renderer/geometry.js'
import { describeSelection } from './selection-description.js'

// The selection and the view, saved beside the board (/api/selection, /api/view-state): never
// in the board, never in undo (ADR 0010, ADR 0019). Timed as the old app does (src/editor/App.jsx):
// the selection is checked every 250 ms and at once on opening, the view every 500 ms and first
// 100 ms after opening; each is sent when it differs from what was last saved, one request at a
// time, a change meanwhile going right after it. A failed save is tried again at the next check.
const SELECTION_EVERY_MS = 250, VIEW_EVERY_MS = 500, FIRST_VIEW_MS = 100
// Where a board opens that has no saved view it can use: the old editor opens such a board at
// x 0, y 0, zoom 1 (tools/renderer-preview/host-check.mjs reads the view it saves).
const START_CAMERA = Object.freeze({ x: 0, y: 0, z: 1 })
const LABELS = { selection: '选择状态', view: '视角' }

// `saved` is the text of what is known to be saved already.
function sideSaver(kind, read, send, { onStatus, closed }, saved = '') {
  let busy = false, again = false, flushing = false, failure = ''
  // Heard only when it changes: a service that stays down fails every check the same way. Back
  // at what was last saved, nothing is left unsaved, whether or not this save went through.
  function settle(error) {
    const message = error ? `${LABELS[kind]}尚未保存：${error.message}` : ''
    if (closed() || message === failure) return
    failure = message
    onStatus(kind, error ? new Error(message, { cause: error }) : null)
  }
  async function check() {
    if (closed() && !flushing) return
    const { value, text } = read()
    if (text === saved) return settle(null)
    if (busy) { again = true; return }
    busy = true
    try {
      await send({ ...value, updatedAt: new Date().toISOString() })
      saved = text
      settle(null)
    } catch (error) { settle(error) } finally {
      busy = false
      if (again) { again = false; void check() }
    }
  }
  // Once more after stopping, as the old app saves the view when its editor is taken down.
  check.flush = () => { flushing = true; return check() }
  return check
}

// Records are never changed in place: the same objects mean the same selection, so idle checks
// skip describing (and serialising) large selected images or pages.
const sameRecords = (a, b) => Boolean(a && b && a.length === b.length && a.every((row, i) => row.every((item, j) => item === b[i][j])))

// `interaction` gives the selection and camera, `store` the board's records, `channel` the two
// saves. `onStatus(kind, error)` hears when saving a kind ('selection', 'view') starts failing,
// with an error to show, and null once nothing of it is left unsaved. With `keepView` (the
// saved view could not be read) the view is not written over until it moves. Returns
// { saveNow, stop }: `saveNow` checks both at once (the 「重试保存」 button), `stop` stops it,
// saving the view once more.
export function keepSideState({ interaction, store, channel, pageId, keepView = false, onStatus = () => {} }) {
  let stopped = false, records = null, selection = { value: null, text: '' }
  const life = { onStatus, closed: () => stopped }
  function currentSelection() {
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
  function currentView() {
    const { x, y, z } = interaction.state.get().camera, value = { version: 1, currentPageId: pageId, camera: { x, y, z } }
    return { value, text: JSON.stringify(value) }
  }
  const checkSelection = sideSaver('selection', currentSelection, value => channel.saveSelection(value), life)
  const checkView = sideSaver('view', currentView, value => channel.saveView(value), life, keepView ? currentView().text : '')
  void checkSelection()
  const beats = [setInterval(checkSelection, SELECTION_EVERY_MS), setInterval(checkView, VIEW_EVERY_MS)]
  const first = setTimeout(checkView, FIRST_VIEW_MS)
  return {
    saveNow() {
      void checkSelection()
      void checkView()
    },
    stop() {
      if (stopped) return
      stopped = true
      for (const beat of beats) clearInterval(beat)
      clearTimeout(first)
      void checkView.flush()
    },
  }
}

// The saved view, read while the board itself loads: `unread` when it could not be read.
export async function readSavedView(channel) {
  try { return { view: await channel.readView(), unread: false } } catch { return { view: null, unread: true } }
}

// The camera a board opens at: the saved view's when it is this board's page with a finite
// camera and a zoom above zero (the old app's isRestorableViewState in src/editor/selection.jsx,
// plus the zoom the new editor requires), else the start view. Unlike the old app, a saved view
// that cannot be read does not stop the board opening.
export function openingCamera(saved, pageId) {
  const view = saved?.view
  if (view?.currentPageId !== pageId || !view.camera) return START_CAMERA
  try { return checkedCamera(view.camera) } catch { return START_CAMERA }
}
