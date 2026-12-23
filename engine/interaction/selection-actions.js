import { canvasActions, planCanvasAction } from '../actions/index.js'
import { findCanvasShortcut, matchesCanvasShortcut } from './shortcuts.js'
import { textOwnsFocus } from './keyboard-input.js'
import { editError, editFault, editWords } from '../words.js'

const changed = diff => Object.values(diff).some(records => Object.keys(records).length)
const unavailable = reason => ({ status: 'unavailable', reason })

// The only action-to-runtime adapter. Menus and keyboard use the same planner
// and preview/commit path; held arrow keys merely extend this same transaction.
export function createSelectionActions({ session, targets, selection, duplicates, snapping, clipboard, output, read, change, report, pageId }) {
  if (output && (typeof output.run !== 'function' || typeof output.availability !== 'function')) {
    throw editFault('selection', 'The canvas output port needs run and availability.')
  }
  let held = null, disposed = false
  function context() {
    const state = read()
    return { records: targets.records, pageId, selectedIds: state.selectedIds, duplicateOffset: duplicates.offset(state.selectedIds), frame: selection.get(state.selectedIds, state.selectionRotation), canRotate: selection.canRotate(state.selectedIds), canScale: selection.capability(state.selectedIds, { mode: 'scale_shape' }).canScale }
  }
  function reason(allowHeld = false) {
    if (disposed) return 'disposed'
    if (session.state.get().isBlocked) return 'submitting'
    if (textOwnsFocus(read().inputContext)) return 'text-editing'
    if (read().croppingId) return 'cropping'
    if (read().mode !== 'idle' || session.state.get().isGestureActive && !(allowHeld && held)) return 'pointer-gesture'
    return null
  }
  function cancel() {
    if (!held) return
    const previous = held.selectedIds; held = null
    if (session.state.get().isGestureActive) session.cancelGesture()
    change({ selectedIds: previous })
  }
  function finish(plan, preview, previous) {
    if (!changed(preview.changes)) { session.cancelGesture(); return { status: 'unchanged' } }
    const saved = session.commitGesture()
    const ids = plan.selectDuplicateResult ? duplicates.remember(plan.selectedIds, preview.results[0].idMap, plan.duplicateOffset)
      : plan.selectGroupResult ? [preview.results[0]?.groupId].filter(Boolean) : plan.selectedIds
    if (!disposed) change({ selectedIds: ids, ...(plan.resetRotation && { selectionRotation: null }), lastError: null })
    const left = read().selectedIds
    return saved.then(reply => ({ status: 'applied', reply }), error => {
      // Given up: chosen as before, unless something else has been chosen since.
      if (!disposed) { if (read().selectedIds.every(id => left.includes(id))) change({ selectedIds: previous }); report(error) }
      throw error
    })
  }
  function run(id, options) {
    const blocked = reason()
    if (blocked) return unavailable(blocked)
    const plan = planAction(id, options)
    if (!plan.available) return unavailable(plan.reason)
    if (plan.output) {
      const targetId = options?.targetId
      if (targetId != null && targets.lineage(targetId).at(-1)?.parentId !== pageId) return unavailable('output-target-unavailable')
      return output?.run({ ...options, ...plan.output }) ?? unavailable('output-unavailable')
    }
    if (plan.clipboard) return clipboard.run(plan.clipboard, plan.selectedIds)
    const previous = [...read().selectedIds]
    try {
      session.beginGesture()
      return finish(plan, session.preview(plan.commands), previous)
    } catch (error) {
      if (session.state.get().isGestureActive) session.cancelGesture()
      change({ selectedIds: previous }); report(error); throw error
    }
  }
  function availability(id, blocked, value) {
    const plan = blocked ? { available: false, reason: blocked } : planCanvasAction(id, value)
    const outputReason = plan.output && (output?.availability(plan.output) ?? (output ? null : 'output-unavailable'))
    const why = plan.reason || (plan.clipboard && clipboard.availability(plan.clipboard)) || outputReason || null
    return { available: plan.available && !why, reason: why }
  }
  function planAction(id, options) {
    const plan = planCanvasAction(id, context(), options)
    // Session grid policy changes the interaction's step, never the command
    // planner's public defaults. Programmatic and held-key actions share it.
    return plan.available && id.startsWith('nudge-') ? { ...plan, commands: plan.commands.map(command => ({ ...command, delta: snapping.nudge(command.delta, options?.largeStep === true) })) } : plan
  }
  function nudge(binding, input) {
    const blocked = reason(true)
    if (blocked) return unavailable(blocked)
    if (!held && input.repeat) return unavailable('orphan-repeat')
    const plan = planAction(binding.action, { largeStep: input.shiftKey })
    if (!plan.available) return unavailable(plan.reason)
    try {
      if (!held) {
        session.beginGesture()
        held = { keys: new Set(), selectedIds: [...read().selectedIds], ids: plan.selectedIds, expected: selection.expected(plan.selectedIds) }
      }
      checkHeldBasis()
      held.keys.add(input.key.toLowerCase())
      const preview = session.preview(plan.commands)
      held.expected = selection.expected(held.ids)
      return { status: changed(preview.changes) ? 'preview' : 'unchanged' }
    } catch (error) { cancel(); report(error); throw error }
  }
  function checkHeldBasis() {
    const actual = selection.expected(held.ids)
    if (!session.state.get().isGestureActive || actual.size !== held.expected.size || [...actual].some(([id, value]) => held.expected.get(id) !== value)) {
      throw editError('changed.nudge', [], { code: 'conflict' })
    }
  }
  function release(input) {
    if (!held?.keys.delete(input.key.toLowerCase())) return null
    if (held.keys.size) return { status: 'preview' }
    // A parent can change after the last repeated down but before keyup.
    // Validate its coordinate basis here too; another preview is not required.
    try { checkHeldBasis() } catch (error) { cancel(); report(error); throw error }
    const previous = held.selectedIds, left = [...read().selectedIds]; held = null
    if (!session.state.get().isGestureActive) return unavailable('conflict')
    change({ lastError: null })
    return session.commitGesture().then(reply => ({ status: 'applied', reply }))
      // Given up: chosen as before, unless something else has been chosen since.
      .catch(error => {
        if (!disposed) { if (read().selectedIds.every(id => left.includes(id))) change({ selectedIds: previous }); report(error) }
        throw error
      })
  }
  return {
    run, cancel,
    // Each action, named in the 界面语言, and whether it can run now.
    describe() {
      const blocked = reason(), value = context(), names = editWords(read().language).actions
      return canvasActions.map(({ id }) => ({ id, label: names[id], ...availability(id, blocked, value) }))
    },
    // Whether an action fits what is chosen, for a button to grey by (#439): as describe() says, but
    // not greyed for a moment while a save or a drag is under way, which would take the focus off
    // the button just pressed; pressed then, it does nothing.
    available(id) {
      if (!canvasActions.some(action => action.id === id)) throw editFault('selection', `Unknown action: ${id}.`)
      const blocked = reason()
      return availability(id, ['submitting', 'pointer-gesture'].includes(blocked) ? null : blocked, context()).available
    },
    // Whether ⌘G would group what is chosen or, a single group chosen, take it apart (#439).
    grouping: () => planCanvasAction('group', context()).grouping ?? 'group',
    handle(input) {
      clipboard.observe(input)
      if (input.type === 'pointer_down' || input.type === 'pointer_cancel') { cancel(); return { handled: false } }
      if (input.type === 'key_up' && held?.keys.has(input.key.toLowerCase())) return { handled: true, result: release(input) }
      if (held && input.type === 'key_down' && matchesCanvasShortcut('escape', input)) { cancel(); return { handled: true } }
      if (held && input.type === 'key_down' && matchesCanvasShortcut('space', input)) cancel()
      const binding = findCanvasShortcut('action', input, read())
      if (!binding) return { handled: false }
      if (binding.action.startsWith('nudge-')) return { handled: true, result: input.type === 'key_down' ? nudge(binding, input) : unavailable('unowned-release') }
      return { handled: true, result: run(binding.action) }
    },
    dispose() { cancel(); disposed = true },
  }
}
