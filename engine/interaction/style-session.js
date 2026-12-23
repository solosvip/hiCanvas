import { creationStyles, freezeStyles, initialStyles, toolStyleKeys } from './style-definitions.js'
import { checkedStyles, planStyles } from './style-actions.js'
import { queryStyles, styleShapes } from './style-query.js'
import { findCanvasShortcut } from './shortcuts.js'
import { textOwnsFocus } from './keyboard-input.js'
import { editError } from '../words.js'

export function createStyleSession({ read, change, targets, session, report, textEditing, creation }) {
  let disposed = false
  change({ styles: freezeStyles({ next: { ...initialStyles } }) })
  const adopt = values => {
    if (disposed) return
    const changedGeo = Object.hasOwn(values, 'geo') && values.geo !== read().styles.next.geo
    change({ styles: freezeStyles({ next: { ...read().styles.next, ...values } }), lastError: null })
    if (changedGeo && read().toolId === 'geo') creation.toolChanged('geo')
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
      const saved = session.commitGesture(), before = read().styles.next
      adopt(plan.adopted)
      const adopted = read().styles.next
      // Refused: the next shape's styles are as they were, unless chosen again since.
      saved.catch(() => {
        const mine = Object.keys(plan.adopted).filter(key => read().styles.next[key] === adopted[key])
        adopt(Object.fromEntries(mine.map(key => [key, before[key]])))
      })
      const reply = await saved
      return { status: 'applied', reply }
    } catch (error) {
      if (ownsGesture && session.state.get().isGestureActive) session.cancelGesture()
      if (!disposed) { change({ selectedIds }); report(error) }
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
    adopt,
    dispose() { disposed = true },
  }
}
