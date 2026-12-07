import { canvasOwnsFocus } from './keyboard-input.js'
import { editError, editFault, editReason } from '../words.js'

// Shared read-only lifetime. Each action owns its controller; neither action
// can cancel another output, change selection, or open a document transaction.
export function createSnapshotOutput({ session, interaction }) {
  let disposed = false, active = null, lastError = null
  function unavailable(origin) {
    if (disposed) return 'disposed'
    if (active) return 'exporting'
    const state = interaction.state.get(), runtime = session.state.get()
    if (runtime.isSubmitting) return 'submitting'
    if (state.croppingId) return 'cropping'
    if (state.textEditing || state.inputContext?.owner === 'text-editing') return 'text-editing'
    if (runtime.isGestureActive || state.mode !== 'idle') return 'pointer-gesture'
    if (state.inputContext?.isComposing) return 'composing'
    if (state.inputContext?.owner && !canvasOwnsFocus(state.inputContext) && !(origin === 'toolbar' && state.inputContext.owner === 'form')) return 'input-owner'
    return null
  }
  function cancel() { active?.abort(editReason('output.cancelled')) }
  async function run({ origin = 'canvas', signal }, produce) {
    if (!['canvas', 'toolbar'].includes(origin)) throw editFault('Invalid output origin.', 'interaction')
    const reason = unavailable(origin)
    if (reason) return { status: 'unavailable', reason }
    const controller = new AbortController()
    const abort = () => controller.abort(signal.reason)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
    active = controller; lastError = null
    const check = () => {
      controller.signal.throwIfAborted()
      if (disposed) throw editError('output.closed', [], { code: 'interaction' })
    }
    try {
      check()
      const selected = [...interaction.state.get().selectedIds]
      const snapshot = structuredClone(session.store.getStoreSnapshot('document'))
      return await produce({ snapshot, selected, signal: controller.signal, check })
    } catch (error) {
      const { blockedResources = 0, failedResources = 0 } = error
      lastError = Object.freeze({ message: error.message, ...error.wording && { wording: error.wording }, blockedResources, failedResources })
      if (controller.signal.aborted) return { status: 'cancelled', ...lastError }
      throw error
    } finally {
      signal?.removeEventListener('abort', abort)
      if (active === controller) active = null
    }
  }
  return { run, cancel, availability: (origin = 'canvas') => unavailable(origin), read: () => Object.freeze({ busy: !!active, lastError }),
    assertActive() {
      if (disposed) throw editError('output.closed', [], { code: 'interaction' })
    },
    dispose() { if (!disposed) { disposed = true; cancel() } },
  }
}
