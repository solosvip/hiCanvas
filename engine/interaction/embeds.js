import { captureRecordBasis, assertRecordBasis } from '../record-basis.js'
import { getRecordDependencies } from '../record-dependencies.js'
import { EMBED_SERVICES, resolveEmbedUrl } from '../../model/index.js'
import { screenToCanvas } from '../../renderer/geometry.js'
import { planUrlInsertion, planUrlConversion } from '../embeds.js'
import { isGeneratedHtmlEmbed } from '../generated-html.js'
import { matchesCanvasShortcut } from './shortcuts.js'
import { canvasOwnsFocus } from './keyboard-input.js'
import { editError, editFault } from '../words.js'

// Dialog drafts are session state. Only submit crosses the command boundary;
// opening, choosing a provider, typing, back and cancellation never write Store.
export function createEmbedEditing({ session, pageId, index, targets, read, change, report, prepare, bookmarks }) {
  let basis = null, pending = null, disposed = false, interactionBasis = null
  // What a double-click hands the pointer and keys to: an outside service's page, or a web page or
  // film hiCanvas made, whose words are then edited in place (#443, as the old app's 编辑文本).
  const interactive = id => {
    const shape = session.store.get(id)
    if (!targets.isSelectable(id)) return false
    if (isGeneratedHtmlEmbed(shape)) return true
    return shape?.type === 'embed' && !shape.meta?.cowartHtmlDraft && !shape.meta?.cowartHtmlDraftAssetUrl && Boolean(resolveEmbedUrl(shape.props.url))
  }
  function finish() { interactionBasis = null; if (read().interactingEmbedId) change({ interactingEmbedId: null }) }
  function interact(id) {
    const state = read(), runtime = session.state.get()
    if (disposed || pending || runtime.isBlocked || runtime.isGestureActive || state.toolId !== 'select' || state.mode !== 'idle' || state.temporaryTool
      || state.clipboardBusy || state.textEditing || state.imageAltEditing || state.croppingId || state.embedEditing || state.inputContext.isComposing
      || state.inputContext.owner === 'text-editing' || !interactive(id) || targets.target(id, state.focusedGroupId) !== id) return false
    // Validate before releasing another owner. Preparation cancels only the
    // pointing gesture, not video playback or the frame's own document state.
    prepare()
    interactionBasis = new Set(targets.lineage(id).map(record => record.id))
    change({ interactingEmbedId: id, interactingVideoId: null, selectedIds: [id], mode: 'idle' })
    return true
  }
  function blocked() {
    const state = read(), runtime = session.state.get()
    return disposed || runtime.isBlocked || runtime.isGestureActive || state.mode !== 'idle' || state.temporaryTool || state.clipboardBusy
      || state.textEditing || state.imageAltEditing || state.croppingId || state.bookmarkEditing
      || state.inputContext.isComposing || state.inputContext.owner === 'text-editing'
  }
  function cancel() { basis = null; if (!disposed) change({ embedEditing: null }) }
  function draft(serviceId, url) {
    let valid = false
    try { planUrlInsertion(url, { source: 'dialog', serviceId }); valid = true } catch { /* A partial URL is a normal draft. */ }
    change({ embedEditing: Object.freeze({ serviceId, url, valid }) })
  }
  async function submit() {
    if (pending) return pending
    const value = read().embedEditing, expected = basis
    if (!value || !expected || blocked()) throw editError('embed.openFirst')
    if (JSON.stringify(read().selectedIds) !== expected.selection) throw editError('embed.changedWhileTyping', [], { code: 'conflict' })
    planUrlInsertion(value.url, { source: 'dialog', serviceId: value.serviceId })
    const commands = [{ type: 'insert_url', url: value.url, source: 'dialog', serviceId: value.serviceId, pageId, point: expected.point }], snapshot = session.store.getStoreSnapshot()
    assertRecordBasis(snapshot, expected.recordBasis, getRecordDependencies(snapshot, commands))
    pending = session.commitCommands(commands, { recordBasis: expected.recordBasis })
    try {
      const reply = await pending
      if (!disposed && basis === expected) { cancel(); change({ selectedIds: [reply.results[0].shapeId], selectionRotation: null, lastError: null }) }
      return reply
    } catch (error) { if (!disposed) report(error); throw error }
    finally { pending = null }
  }
  function conversionIntent(to) {
    const state = read(), id = state.selectedIds[0]
    if (blocked() || state.embedEditing || state.selectedIds.length !== 1 || !targets.isSelectable(id)) return null
    try { planUrlConversion(session.store.get(id), to) } catch { return null }
    const snapshot = session.store.getStoreSnapshot()
    return Object.freeze({ type: 'convert', id, to, recordBasis: captureRecordBasis(snapshot, getRecordDependencies(snapshot, [{ type: 'convert_url_shape', id, to }])), selection: JSON.stringify(state.selectedIds) })
  }
  async function convert(value) {
    if (pending || blocked() || read().embedEditing) throw editError('embed.finishBeforeConvert')
    if (value.selection !== JSON.stringify(read().selectedIds) || read().selectedIds.length !== 1 || read().selectedIds[0] !== value.id) {
      throw editError('embed.changedBeforeConvert', [], { code: 'conflict' })
    }
    const intent = conversionIntent(value.to)
    if (!intent) throw editError('embed.cannotConvert')
    prepare()
    const commands = [{ type: 'convert_url_shape', id: intent.id, to: intent.to }], snapshot = session.store.getStoreSnapshot()
    assertRecordBasis(snapshot, value.recordBasis, getRecordDependencies(snapshot, commands))
    pending = session.commitCommands(commands, { recordBasis: value.recordBasis })
    try {
      const reply = await pending
      if (!disposed) change({ lastError: null })
      if (!disposed && intent.to === 'bookmark') bookmarks?.auto(intent.id)
      return reply
    } catch (error) { if (!disposed) report(error); throw error }
    finally { pending = null }
  }
  // A film's sound, from its play bar (#510): kept with the film (the old one's cowartFilmMuted), one
  // step to undo, the selection left as it is. A film that is gone, locked or already so is left be;
  // what the service will not take is said, not thrown, the bar having nothing to do with it.
  function muteFilm({ id, muted }) {
    const shape = session.store.get(id)
    if (disposed || !isGeneratedHtmlEmbed(shape) || shape.meta?.cowartFilm !== true || shape.isLocked || typeof muted !== 'boolean') return false
    if ((shape.meta.cowartFilmMuted === true) === muted) return false
    return session.commitCommands([{ type: 'update', id, changes: { meta: { cowartFilmMuted: muted } } }])
      .then(() => true, error => { if (!disposed) report(error); return false })
  }
  const api = {
    cancel,
    finish,
    interact,
    sync(next, patch) {
      const id = next.interactingEmbedId
      if (!id) return null
      const ended = patch.interactingVideoId || next.toolId !== 'select' || next.selectedIds.length !== 1 || next.selectedIds[0] !== id
        || targets.target(id, next.focusedGroupId) !== id || !interactive(id) || next.textEditing || next.imageAltEditing || next.croppingId
        || next.embedEditing || next.inputContext.owner === 'text-editing'
      return ended ? null : id
    },
    applyChanges(changes) {
      if (interactionBasis && [...Object.keys(changes.updated), ...Object.keys(changes.removed)].some(id => interactionBasis.has(id))) finish()
    },
    available() { return !blocked() && !read().embedEditing },
    action(value) {
      if (value.type === 'interact') return interact(value.id)
      if (value.type === 'finish-interaction') { finish(); return true }
      if (value.type === 'film-mute') return muteFilm(value)
      // Reports come from the current parent-owned iframe element. A stale
      // source or an already detached node cannot end a newer interaction.
      if (['frame-load', 'frame-error'].includes(value.type)) {
        if (read().interactingEmbedId === value.id && session.store.get(value.id)?.props.url === value.url) finish()
        return true
      }
      if (value.type === 'conversion-intent') return conversionIntent(value.to)
      if (value.type === 'convert') return convert(value)
      if (value.type === 'cancel') { if (!pending) cancel(); return true }
      if (value.type === 'submit') return submit()
      if (value.type === 'open') {
        if (pending || blocked() || read().embedEditing) throw editError('embed.finishBeforeCreate')
        prepare()
        const state = read()
        const snapshot = session.store.getStoreSnapshot()
        basis = { recordBasis: captureRecordBasis(snapshot, getRecordDependencies(snapshot, [{ type: 'insert_url', pageId }])), selection: JSON.stringify(state.selectedIds), point: screenToCanvas({ x: state.viewport.w / 2, y: state.viewport.h / 2 }, state.camera) }
        change({ lastError: null }); draft(null, ''); return true
      }
      if (!read().embedEditing || pending) return false
      if (value.type === 'back') { draft(null, ''); return true }
      if (value.type === 'service') {
        if (!EMBED_SERVICES.some(service => service.id === value.serviceId && service.available)) throw editError('embed.unavailable')
        draft(value.serviceId, ''); return true
      }
      if (value.type === 'update') {
        if (typeof value.url !== 'string' || value.url.length > 8192) throw editError('urlTooLong')
        draft(read().embedEditing.serviceId, value.url); return true
      }
      throw editFault('embed', 'Unknown embed action.')
    },
    beforeKeyboard(input) {
      const state = read()
      if (state.interactingEmbedId) {
        if (input.type === 'pointer_down' && input.button === 0 && !state.temporaryTool) finish()
        if (input.type === 'key_down' && input.key === 'Escape' && canvasOwnsFocus(state.inputContext) && !state.inputContext.isComposing && !input.isComposing && input.keyCode !== 229) { finish(); return { handled: true } }
      }
      if (!read().embedEditing || input.type !== 'key_down' || input.isComposing || input.keyCode === 229 || read().inputContext.isComposing) return { handled: false }
      if (input.key === 'Escape') { if (!pending) cancel(); return { handled: true } }
      // The host's native form owns Enter: it may activate Back or Cancel,
      // rather than the submit button. Both clicks and implicit submission
      // reach action('submit') and the same revision/selection checks.
      return { handled: false }
    },
    handle(input) {
      if (!matchesCanvasShortcut('embed-open', input) || blocked() || read().embedEditing) return false
      api.action({ type: 'open' }); return true
    },
    dispose() { finish(); cancel(); disposed = true },
  }
  return api
}
