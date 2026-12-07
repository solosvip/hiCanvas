import { atom } from '@tldraw/state'
import { createSnapshotOutput } from './snapshot-output.js'
import { printRange } from './print-range.js'
import { editFault, editReason } from '../words.js'

// Read-only output owns no document transaction. Browser and desktop adapters
// receive a complete result only after the fixed snapshot has finished rendering.
// The picture shows the theme on screen, and its background is that theme's board.
export function createCanvasExport({ session, interaction, render, download, copy, print }) {
  if (!session?.store || !interaction?.state || typeof render !== 'function' || typeof download !== 'function') {
    throw editFault('Canvas output needs a session, an interaction, a renderer and a download.', 'interaction')
  }
  const output = createSnapshotOutput({ session, interaction })
  // Whether the picture keeps the board's colour behind it (the menus' 透明 is its opposite), one
  // switch for copying, downloading and both scopes; it lives as long as this output (#463).
  const background = atom('canvas export background', true)
  if (copy !== undefined && typeof copy !== 'function') throw editFault('The image clipboard needs a write port.', 'interaction')
  if (print !== undefined && typeof print !== 'function') throw editFault('Printing needs a host port.', 'interaction')
  const availability = ({ origin = 'canvas', destination = 'download' } = {}) => output.availability(origin) || (destination === 'clipboard' && !copy ? 'clipboard-unavailable' : destination === 'print' && !print ? 'print-unavailable' : null)
  async function run({ format = 'png', scope = 'selection', destination = 'download', targetId, origin = 'canvas', signal, ...options } = {}) {
    if (!['svg', 'png'].includes(format) || !['selection', 'all'].includes(scope) || !['download', 'clipboard', 'print'].includes(destination)
      || destination === 'print' && format !== 'svg' || !['canvas', 'toolbar'].includes(origin)) {
      throw editFault('Invalid output format, scope, destination or origin.', 'interaction')
    }
    const timeout = options.timeout ?? 30000
    if (destination === 'clipboard' && (!Number.isSafeInteger(timeout) || timeout <= 0 || timeout > 2147483647)) {
      throw editFault('The clipboard write time limit is invalid.', 'interaction')
    }
    const reason = availability({ origin, destination })
    if (reason) return { status: 'unavailable', reason }
    return output.run({ origin, signal }, async ({ snapshot, selected, signal, check }) => {
      if (targetId != null && (destination !== 'clipboard' || scope !== 'selection' || snapshot.store[targetId]?.typeName !== 'shape')) return { status: 'unavailable', reason: 'output-target-unavailable' }
      const ids = targetId != null ? [targetId] : scope === 'selection' && selected.length ? selected : undefined
      // #212 legacy: print is always the light transparent picture; the download
      // background switch, dark theme and grid do not reach the paper.
      const range = destination === 'print' ? printRange(snapshot, ids) : null
      const result = await render(snapshot, {
        ...options, ...range, format, ids, signal,
        theme: range ? 'light' : interaction.state.get().theme, background: background.get() && !range ? 'board' : null,
      })
      check()
      if (result.status === 'empty') return result
      if (result.status !== 'complete' || !(result.bytes instanceof Uint8Array) || !result.bytes.length) {
        throw editFault('The output is incomplete.', 'interaction')
      }
      if (destination === 'clipboard') {
        const delivered = await writeCopy(result, { format, signal, timeout })
        if (delivered) return delivered
      } else if (destination === 'print') await print(result, { signal })
      else await download(result, { filename: `hiCanvas.${format}`, signal })
      return result
    })
  }
  // Clipboard APIs cannot undo an in-flight write. Release our lifetime on
  // cancellation/timeout, but never label that unknown external result success
  // or read the previous clipboard to try to roll it back. Late results are
  // consumed by Promise.race and cannot change the returned outcome.
  async function writeCopy(result, { format, signal, timeout }) {
    let timer, abort, interruption, started = false
    const writingController = new AbortController()
    const interrupted = new Promise((_, reject) => {
      const stop = key => {
        interruption = editReason(key)
        writingController.abort(interruption)
        reject(interruption)
      }
      abort = () => stop('output.copyInterrupted')
      signal.addEventListener('abort', abort, { once: true })
      timer = setTimeout(() => stop('output.copyTimedOut'), timeout)
    })
    try {
      const writing = Promise.resolve().then(() => { signal.throwIfAborted(); started = true; return copy(result, { format, signal: writingController.signal }) })
      await Promise.race([writing, interrupted])
      if (interruption) return { status: 'unknown', message: interruption.message, wording: interruption.wording }
    } catch (error) {
      if (started && interruption) return { status: 'unknown', message: interruption.message, wording: interruption.wording }
      throw error
    } finally { clearTimeout(timer); signal.removeEventListener('abort', abort) }
  }
  return Object.freeze({
    state: Object.freeze({ get: () => Object.freeze({ ...output.read(), background: background.get() }) }), run, availability, cancel: output.cancel,
    setBackground(value) {
      output.assertActive()
      if (typeof value !== 'boolean') throw editFault('The background switch must be true or false.', 'interaction')
      background.set(value)
    },
    dispose: output.dispose,
  })
}
