import { creationStyles, freezeStyles, initialStyles, toolStyleKeys } from './style-definitions.js'
import { checkedStyles, planStyles } from './style-actions.js'
import { queryStyles, styleShapes } from './style-query.js'
import { findCanvasShortcut } from './shortcuts.js'
import { textOwnsFocus } from './keyboard-input.js'
import { editError } from '../words.js'

export function createStyleSession({ read, change, targets, session, report, textEditing, creation }) {
  let disposed = false
  change({ styles: freezeStyles({ next: { ...initialStyles } }) })
  // How many choices have been made, and the latest one of each style. A style chosen along with a
  // save is shown as the next shape's at once; `out` keeps, while such saves are not answered, the
  // value it stands at should they all fail.
  let made = 0
  const touched = new Map(), out = new Map()
  const show = (values, also) => {
    if (disposed) return
    const changedGeo = Object.hasOwn(values, 'geo') && values.geo !== read().styles.next.geo
    change({ styles: freezeStyles({ next: { ...read().styles.next, ...values } }), ...also })
    if (changedGeo && read().toolId === 'geo') creation.toolChanged('geo')
  }
  // Chosen outright: nothing still out can take it back.
  const adopt = values => {
    if (disposed) return
    made += 1
    for (const key of Object.keys(values)) { touched.set(key, made); out.delete(key) }
    show(values, { lastError: null })
  }
  function adoptWith(values, saved) {
    const nth = ++made, keys = Object.keys(values)
    for (const key of keys) {
      touched.set(key, nth)
      if (!out.has(key)) out.set(key, { stands: read().styles.next[key], since: nth })
    }
    show(values, { lastError: null })
    saved.then(() => {
      for (const key of keys) {
        const held = out.get(key)
        if (held && held.since <= nth) held.stands = values[key]
        if (touched.get(key) === nth) out.delete(key)
      }
    }, () => {
      const back = keys.filter(key => touched.get(key) === nth && out.has(key))
      show(Object.fromEntries(back.map(key => [key, out.get(key).stands])))
      for (const key of back) out.delete(key)
    })
  }
  // Styles to take once a save lands, taken from now: whatever is chosen meanwhile wins.
  const adoptLater = values => {
    const from = made
    return () => {
      const still = Object.entries(values).filter(([key]) => !(touched.get(key) > from))
      for (const [key] of still) out.delete(key)
      show(Object.fromEntries(still))
    }
  }
  function blocked() {
    if (session.state.get().isBlocked) return 'submitting'
    if (read().croppingId) return 'cropping'
    if (read().textEditing) return null
    if (textOwnsFocus(read().inputContext)) return 'text-editing'
    if (read().mode !== 'idle' || session.state.get().isGestureActive) return 'pointer-gesture'
    return null
  }
  // The whole patch is checked; only editable leaves change, never a group's opacity; with nothing
  // chosen, the session's defaults. Active text joins its existing transaction; defaults adopt on
  // save, and document undo does not rewind them.
  async function set(patch, ids = null) {
    const values = checkedStyles(patch)
    const reason = blocked()
    if (reason) return { status: 'unavailable', reason }
    if (!Object.keys(values).length) return { status: 'unchanged' }
    if (read().textEditing) return textEditing.applyStyles(values, ids)
    const selectedIds = [...read().selectedIds], targetIds = ids || selectedIds
    if (!targetIds.length) { adopt(values); return { status: 'session' } }
    const plan = planStyles(styleShapes(targets.records, targetIds), values, targets.isSelectable)
    // Unsupported keys do not silently become defaults for an unrelated tool.
    if (!plan.commands.length) { adopt(plan.adopted); return { status: 'unchanged' } }
    let ownsGesture = false
    try {
      session.beginGesture(); ownsGesture = true
      session.preview(plan.commands)
      const saved = session.commitGesture()
      adoptWith(plan.adopted, saved)
      const reply = await saved
      return { status: 'applied', reply }
    } catch (error) {
      if (ownsGesture && session.state.get().isGestureActive) session.cancelGesture()
      // Chosen as before, unless something else has been chosen since.
      if (!disposed) { if (read().selectedIds.every(id => selectedIds.includes(id))) change({ selectedIds }); report(error) }
      throw error
    }
  }
  // The styles the next shape is made with, and only those, whatever is chosen: the style panel's
  // choices under a tool that makes shapes (#435, as the old app's: under the pen a colour pressed
  // leaves the chosen rectangle as it is).
  function setNext(patch) {
    const values = checkedStyles(patch)
    const reason = blocked()
    if (reason) return { status: 'unavailable', reason }
    if (!Object.keys(values).length) return { status: 'unchanged' }
    adopt(values)
    return { status: 'session' }
  }
  const get = () => Object.freeze({
    ...queryStyles(read().styles.next, read().selectedIds, styleShapes(targets.records, read().selectedIds)),
    toolKeys: toolStyleKeys(read().toolId),
  })
  return {
    creation: type => creationStyles(read().styles.next, type),
    setCreationGeo(geo) {
      const values = checkedStyles({ geo })
      if (geo === read().styles.next.geo) return
      if (blocked() || read().textEditing) throw editError('style.busy', [], { code: 'busy' })
      adopt(values)
    },
    get,
    set,
    setNext,
    handle(input) {
      const binding = findCanvasShortcut('style', input)
      return binding ? { handled: true, result: set(binding.patch) } : { handled: false }
    },
    adopt, adoptLater,
    dispose() { disposed = true },
  }
}
