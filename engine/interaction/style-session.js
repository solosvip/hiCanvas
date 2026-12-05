import { creationStyles, freezeStyles, initialStyles, toolStyleKeys } from './style-definitions.js'
import { checkedStyles, planStyles } from './style-actions.js'
import { queryStyles, styleShapes } from './style-query.js'
import { findCanvasShortcut, matchesCanvasShortcut } from './shortcuts.js'
import { textOwnsFocus } from './keyboard-input.js'
import { CanvasEditError } from '../errors.js'

export function createStyleSession({ read, change, targets, session, report, textEditing, creation, requestFocus }) {
  let disposed = false
  change({ styles: freezeStyles({ next: { ...initialStyles } }) })
  const adopt = values => {
    if (disposed) return
    const changedGeo = Object.hasOwn(values, 'geo') && values.geo !== read().styles.next.geo
    change({ styles: freezeStyles({ next: { ...read().styles.next, ...values } }), lastError: null })
    if (changedGeo && read().toolId === 'geo') creation.toolChanged('geo')
  }
  function blocked() {
    if (session.state.get().isSubmitting) return 'submitting'
    if (read().croppingId) return 'cropping'
    if (read().textEditing) return null
    if (textOwnsFocus(read().inputContext)) return 'text-editing'
    if (read().mode !== 'idle' || session.state.get().isGestureActive) return 'pointer-gesture'
    return null
  }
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
      const reply = await session.commitGesture()
      adopt(plan.adopted)
      return { status: 'applied', reply }
    } catch (error) {
      if (ownsGesture && session.state.get().isGestureActive && !session.state.get().isSubmitting) session.cancelGesture()
      if (!disposed) { change({ selectedIds }); report(error) }
      throw error
    }
  }
  const get = () => Object.freeze({
    ...queryStyles(read().styles.next, read().selectedIds, styleShapes(targets.records, read().selectedIds)),
    toolKeys: toolStyleKeys(read().toolId),
  })
  // ⌘Enter with something chosen that has styles asks the host for the focus in the style panel
  // (I05), whose first control the interface finds. A picture's or a video's keys are their
  // toolbar's (#443); the old app's panel is hidden with something chosen (#435), and there the
  // key starts editing the label.
  function toPanel() {
    const { selectedIds } = read()
    if (!requestFocus || !selectedIds.length || read().textEditing || blocked()) return false
    const only = selectedIds.length === 1 ? targets.records.getRecord(selectedIds[0])?.type : null
    if (['image', 'video'].includes(only) || !Object.values(get().styles).some(style => style.state !== 'unsupported')) return false
    requestFocus('style-panel')
    return true
  }
  return {
    creation: type => creationStyles(read().styles.next, type),
    setCreationGeo(geo) {
      const values = checkedStyles({ geo })
      if (geo === read().styles.next.geo) return
      if (blocked() || read().textEditing) throw new CanvasEditError('正在进行其他编辑，暂时不能改几何默认。', 'busy')
      adopt(values)
    },
    get,
    set,
    handle(input) {
      if (matchesCanvasShortcut('style-panel', input)) return toPanel() ? { handled: true, result: true } : { handled: false }
      const binding = findCanvasShortcut('style', input)
      return binding ? { handled: true, result: set(binding.patch) } : { handled: false }
    },
    adopt,
    dispose() { disposed = true },
  }
}
