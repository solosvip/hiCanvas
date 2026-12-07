import { CanvasEditError } from '../errors.js'
import { flattenPlan, flattenRenderSnapshot, validateFlattenImage } from '../flatten-plan.js'
import { createSnapshotOutput } from './snapshot-output.js'
import { withCleanupFailed } from './cleanup-notice.js'
import { canvasOwnsFocus } from './keyboard-input.js'
import { assertRecordBasis, captureRecordBasis } from '../record-basis.js'
import { getRecordDependencies } from '../record-dependencies.js'
import { matchesCanvasShortcut } from './shortcuts.js'
import { editError, editFault, editReason, editSaid, saidOf } from '../words.js'

const changed = () => { throw editError('flatten.changed', [], { code: 'conflict' }) }
const validBox = bounds => bounds && ['x', 'y', 'w', 'h'].every(key => Number.isSafeInteger(bounds[key])) && bounds.w > 0 && bounds.h > 0

// #245: the targets, what they are drawn from and what replacing them changes are
// fixed at start. Remote edits to anything else may land meanwhile. A selection
// too large for a record basis keeps comparing the whole-board revision.
function captureBasis(snapshot, intent) {
  try { return captureRecordBasis(snapshot, getRecordDependencies(snapshot, [intent])) }
  catch (error) { if (error.code === 'limit') return null; throw error }
}
function holds(session, token) {
  if (!token.basis) return session.state.get().revision === token.revision
  const snapshot = session.store.getStoreSnapshot('document')
  try { assertRecordBasis(snapshot, token.basis, getRecordDependencies(snapshot, [token.intent])); return true }
  catch { return false }
}
// Every asynchronous stage uses the SAME fixed basis and selection. Never replay
// against a newer document.
function checkFlattenBasis({ session, read }, token) {
  token.controller.signal.throwIfAborted()
  const state = read(), runtime = session.state.get()
  if (runtime.isGestureActive || runtime.isSubmitting || state.mode !== 'idle' || state.textEditing || state.croppingId || state.inputContext.isComposing || state.toolId !== token.tool || JSON.stringify(state.selectedIds) !== token.selected || !canvasOwnsFocus(state.inputContext) && !(token.origin === 'toolbar' && state.inputContext.owner === 'form') || !holds(session, token)) changed()
}

export function createFlatten(context, port) {
  const { session, read, change, report } = context
  const output = createSnapshotOutput({ session, interaction: { state: { get: read } } })
  let active = null, disposed = false
  const phase = value => change({ flattenStatus: Object.freeze({ phase: value }) })
  function cancel() {
    if (!active || active.committing) return false
    active.controller.abort(editReason('flatten.cancelled'))
    return true
  }
  function get() {
    if (disposed || !port) return Object.freeze({ status: 'unavailable', reason: disposed ? 'disposed' : 'unsupported' })
    if (active) return Object.freeze({ status: 'unavailable', reason: 'busy', phase: active.committing ? 'committing' : 'preparing' })
    try { const plan = flattenPlan(session.store.getStoreSnapshot('document'), read().selectedIds); return Object.freeze({ status: plan.status, ...(plan.reason && { reason: plan.reason }) }) }
    catch (error) { return Object.freeze({ status: 'unavailable', reason: error.code, message: error.message }) }
  }
  async function start({ origin = 'canvas', signal } = {}) {
    const available = get()
    if (available.status !== 'ready') return available
    const token = { controller: new AbortController(), committing: false, origin, tool: read().toolId, selected: JSON.stringify(read().selectedIds), revision: session.state.get().revision }
    const abort = () => { if (!token.committing) token.controller.abort(signal.reason) }
    const timeout = AbortSignal.timeout(60000)
    const expire = () => { if (!token.committing) token.controller.abort(editReason('flatten.timedOut')) }
    timeout.addEventListener('abort', expire, { once: true })
    signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort()
    active = token
    try {
      const result = await output.run({ origin, signal: token.controller.signal }, async ({ snapshot, selected, signal: renderSignal, check }) => {
        const plan = flattenPlan(snapshot, selected)
        token.intent = { type: 'flatten_target', ids: plan.ids }; token.basis = captureBasis(snapshot, token.intent)
        const format = port.format, scale = format === 'svg' ? 1 : format === 'png' ? 2 : 0
        if (!scale) throw editFault('No flatten format is configured.', 'interaction')
        const { theme } = read(), options = ids => ({ scope: 'selection', ids, format, scale, padding: 0, theme, background: null, signal: renderSignal })
        // Every part passes preflight before the first render or upload, so an
        // empty or invalid part never leaves files behind for the other parts.
        const boxes = []
        for (const part of plan.parts) {
          const preflight = port.preflight(flattenRenderSnapshot(snapshot, part), options(part.ids))
          if (preflight.status === 'empty') return preflight
          if (!validBox(preflight.bounds)) throw editFault('Invalid flatten bounds receipt.', 'interaction')
          boxes.push(preflight.bounds)
        }
        let attempt, complete = false
        try {
          const parts = [], warnings = []
          // One upload attempt for all parts; parts render and upload one at a
          // time, so at most one bitmap is held. Nothing is committed until all
          // receipts are in, and any failure aborts the attempt's files.
          // The same basis guards the upload token: once a target changes, the
          // host stops writing files for this flatten.
          attempt = port.begin({ signal: renderSignal, fileCount: plan.parts.length, ...(token.basis && { guard: { expectedRevision: token.revision, recordBasis: token.basis, intent: token.intent } }) })
          for (const [n, part] of plan.parts.entries()) {
            phase('rendering')
            const result = await port.render(flattenRenderSnapshot(snapshot, part), options(part.ids))
            check(); checkFlattenBasis(context, token)
            if (result.status !== 'complete' || result.mime !== (format === 'svg' ? 'image/svg+xml' : 'image/png') || !(result.bytes instanceof Uint8Array)
              || !result.bytes.length || result.width !== boxes[n].w * scale || result.height !== boxes[n].h * scale
              || JSON.stringify(result.bounds) !== JSON.stringify(boxes[n])) throw editFault('Invalid flatten render receipt.', 'interaction')
            phase('uploading')
            const image = await attempt.upload(result)
            check(); checkFlattenBasis(context, token)
            validateFlattenImage(image, result.bounds)
            if (image.mimeType !== result.mime || image.w !== result.width || image.h !== result.height) {
              throw editFault('Invalid flatten upload receipt.', 'interaction')
            }
            const { warnings: imageWarnings = [], ...saved } = image
            warnings.push(...(result.warnings || []), ...imageWarnings)
            parts.push({ ids: part.ids, bounds: result.bounds, image: saved, id: `shape:${globalThis.crypto.randomUUID()}`, assetId: `asset:${globalThis.crypto.randomUUID()}` })
          }
          // Cancellation stops at this boundary. Runtime commits once and
          // refreshes an uncertain reply; it never retries this transaction.
          check(); checkFlattenBasis(context, token); token.committing = true; phase('committing')
          try { await session.commitCommands([{ type: 'flatten_shapes', ids: plan.ids, parts }], token.basis ? { recordBasis: token.basis } : { expectedRevision: token.revision }) }
          catch (error) {
            const code = error.code || 'flatten-uncertain'
            throw error.code === 'conflict' ? editError('flatten.targetChanged', [], { code }) : editError('flatten.uncertain', [saidOf(error)], { code })
          }
          complete = true
          const shapeIds = parts.map(part => part.id), assetIds = parts.map(part => part.assetId)
          if (!disposed) change({ selectedIds: [...shapeIds, ...plan.kept], lastError: null })
          return { status: 'complete', shapeIds, assetIds, warnings: [...new Set(warnings)] }
        } finally {
          // Even a lost save receipt can be cleaned safely: the shared save
          // path protects files referenced by the document and undo history.
          if (attempt && !complete) {
            try { if ((await attempt.abort())?.remaining) throw new Error('remaining') }
            catch { token.cleanupFailed = true }
          }
        }
      })
      if (token.cleanupFailed) {
        const said = withCleanupFailed(result.message ? saidOf(result) : editSaid('flatten.cancelled'))
        if (!disposed) change({ lastNotice: { ...said } })
        return { ...result, ...said }
      }
      return result
    } catch (error) {
      const said = token.cleanupFailed && withCleanupFailed(saidOf(error))
      const failure = said ? new CanvasEditError(said.message, error.code || 'flatten-cleanup', { wording: said.wording }) : error
      if (!disposed) report(failure)
      throw failure
    }
    finally { signal?.removeEventListener('abort', abort); timeout.removeEventListener('abort', expire); if (active === token) active = null; if (disposed) output.dispose(); else phase('idle') }
  }
  return {
    get, cancel,
    action(action = {}) {
      if (action.type === 'cancel') return cancel()
      if (action.type !== 'start') throw editFault('Unknown flatten action.', 'interaction')
      return start(action)
    },
    sync(state) {
      if (!active || active.committing) return
      if (state.toolId !== active.tool) cancel()
      // A refresh may filter a newly locked/deleted target out of selection.
      // Keep that as a basis conflict, rather than mislabel it user cancellation.
      else if (JSON.stringify(state.selectedIds) !== active.selected && (!active.intent || holds(session, active))) cancel()
    },
    handle(input) {
      if (matchesCanvasShortcut('escape', input) && cancel()) return { handled: true, result: true }
      if (read().shortcutsEnabled && matchesCanvasShortcut('flatten', input)) return { handled: true, result: start() }
      return { handled: false }
    },
    dispose() { disposed = true; if (!active?.committing) { cancel(); output.dispose() } },
  }
}
