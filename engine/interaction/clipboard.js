import { createClipboardContent } from '../clipboard/content.js'
import { encodeClipboardContent, decodeClipboardContent } from '../clipboard/format.js'
import { planClipboardPaste } from '../clipboard/placement.js'
import { styleExternalText } from '../clipboard/external-text.js'
import { validateClipboardContent } from '../clipboard/validate.js'
import { screenToCanvas } from '../../renderer/geometry.js'
import { matchesCanvasShortcut } from './shortcuts.js'
import { canvasOwnsFocus } from './keyboard-input.js'
import { captureRecordBasis, assertRecordBasis } from '../record-basis.js'
import { getRecordDependencies } from '../record-dependencies.js'
import { editError, editFault, editSaid } from '../words.js'

const unavailable = reason => ({ status: 'unavailable', reason })

function noticeData(value) {
  if (value == null) return null
  if (value.source !== 'clipboard' || typeof value.message !== 'string' || value.message.length > 512 || !value.counts || typeof value.counts !== 'object'
    || Array.isArray(value.counts)) throw editFault('clipboard', 'Invalid external clipboard notice.')
  const entries = Object.entries(value.counts)
  const badCount = ([key, count]) => !/^[a-zA-Z]{1,32}$/.test(key) || ['constructor', 'prototype'].includes(key)
    || !Number.isSafeInteger(count) || count < 0 || count > 100000
  if (entries.length > 16 || entries.some(badCount)) throw editFault('clipboard', 'Invalid external clipboard notice counts.')
  const counts = Object.freeze(Object.fromEntries(entries))
  return Object.freeze({ source: 'clipboard', message: value.message, counts, ...wordingOf(value.wording) })
}

// A notice worded by the host keeps its wording (said where it is shown, ADR 0023): its sentence's
// name and up to four values, each plain (words, a number, yes or no) or a record of numbers.
function wordingOf(wording) {
  if (wording == null) return {}
  if (typeof wording.key !== 'string' || !/^[a-zA-Z.]{1,64}$/.test(wording.key) || !Array.isArray(wording.values) || wording.values.length > 4) invalidNotice()
  return { wording: Object.freeze({ key: wording.key, values: Object.freeze(wording.values.map(wordingValue)) }) }
}
function wordingValue(value) {
  if (typeof value === 'boolean' || Number.isFinite(value) || typeof value === 'string' && value.length <= 512) return value
  const entries = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : null
  if (!entries || entries.length > 16 || entries.some(([key, n]) => !/^[a-zA-Z]{1,32}$/.test(key) || !Number.isFinite(n))) invalidNotice()
  return Object.freeze(Object.fromEntries(entries))
}
const invalidNotice = () => { throw editFault('clipboard', 'Invalid external clipboard notice.') }

// The port carries ordinary formats/content only. No event, clipboard API or
// filesystem enters the editing layer: of files it says only that there are some
// (`{ kind: 'files' }`), and puts them in itself (`placeFiles(point)`). Pending IO
// never opens a preview gesture.
export function createClipboardActions({ session, read, change, report, boardId, bookmarks, creationStyles }, port) {
  let pending = null, disposed = false, point = null, shift = false
  function reason({ own = false, menu = false } = {}) {
    const state = read(), runtime = session.state.get()
    if (disposed) return 'disposed'
    if (pending && !own) return 'clipboard-busy'
    if (runtime.isBlocked) return 'submitting'
    if (!menu && !canvasOwnsFocus(state.inputContext) || state.inputContext.isComposing || state.textEditing || state.imageAltEditing || state.embedEditing || state.bookmarkEditing) return 'input-context'
    if (state.croppingId) return 'cropping'
    if (runtime.isGestureActive || state.mode !== 'idle' || state.temporaryTool) return 'pointer-gesture'
    return null
  }
  function cancel() { shift = false; if (pending) pending.cancelled = true }
  // Where a pasted file goes: the middle of the view, or under the pointer when that is chosen.
  const filePoint = state => Object.freeze({ ...(state.pasteAtCursor && point || { x: state.viewport.w / 2, y: state.viewport.h / 2 }) })
  function check(token) {
    const chosen = token.selection == null || JSON.stringify(read().selectedIds) === token.selection
    if (token.cancelled || reason({ own: true }) || !chosen) throw editError('clipboard.changed', [], { code: 'conflict' })
    if (token.recordBasis) {
      const current = session.store.getStoreSnapshot()
      assertRecordBasis(current, token.recordBasis, getRecordDependencies(current, token.commands))
    }
  }
  function run(action, ids) {
    const blocked = reason()
    if (blocked) return unavailable(blocked)
    change({ lastError: null, lastNotice: null })
    if (action === 'paste-at-cursor') { change({ pasteAtCursor: !read().pasteAtCursor }); return { status: 'preference' } }
    if (!port || typeof port[action === 'paste' ? 'read' : 'write'] !== 'function') return unavailable('unsupported')
    // What is copied is taken at once: choosing something else meanwhile leaves it as it is, so the
    // menu may drop what is locked once it has shut (#482). Cutting and pasting go by the selection.
    const writes = action !== 'copy', { revision } = session.state.get()
    const token = { writes, revision, selection: writes ? JSON.stringify(read().selectedIds) : null, cancelled: false }
    const snapshot = structuredClone(session.store.getStoreSnapshot())
    const state = { ...read(), selectedIds: [...read().selectedIds] }, screenPoint = point || { x: state.viewport.w / 2, y: state.viewport.h / 2 }
    const worldPoint = screenToCanvas(screenPoint, state.camera)
    const viewport = { x: -state.camera.x, y: -state.camera.y, w: state.viewport.w / state.camera.z, h: state.viewport.h / state.camera.z }
    const plainText = shift, filesAt = filePoint(state)
    pending = token; change({ clipboardBusy: true, lastError: null })
    return (async () => {
      try {
        if (action !== 'paste') {
          ids = structuredClone(ids)
          token.commands = [{ type: 'copy_content', ids }, ...(action === 'cut' ? [{ type: 'delete', ids }] : [])]
          token.recordBasis = captureRecordBasis(snapshot, getRecordDependencies(snapshot, token.commands))
          // The service copies from what it has: what this window drew a moment ago gets there first.
          if (port.copyContent) { await session.whenIdle(); check(token) }
          const content = port.copyContent ? await port.copyContent({ snapshot, ids, expectedRevision: token.revision, recordBasis: token.recordBasis, boardId }) : createClipboardContent(snapshot, ids, { boardId })
          check(token)
          await port.write(encodeClipboardContent(content))
          check(token)
          if (action === 'copy') return { status: 'copied' }
          const reply = await session.commitCommands([{ type: 'delete', ids }], { recordBasis: token.recordBasis })
          if (!disposed) change({ selectedIds: [] })
          return { status: 'applied', reply }
        }
        // Legacy reading, 2026-11-30: with Shift held only the plain text is pasted.
        const formats = await port.read({ plainText })
        check(token)
        // Files are the host's to put in, as those it gets by key: once this paste is over.
        if (formats?.kind === 'files') { token.files = true; return { status: 'files' } }
        const external = formats?.kind === 'external-content'
        const notice = external ? noticeData(formats.notice) : null
        if (external && !['text', 'viewport-page'].includes(formats.placement)) throw editFault('clipboard', 'Invalid external clipboard placement.')
        if (external && formats.content === null) {
          change({ lastNotice: notice || noticeData({ source: 'clipboard', ...editSaid('clipboard.nothing'), counts: {} }) })
          return { status: 'empty' }
        }
        let content = external ? validateClipboardContent(formats.content) : decodeClipboardContent(formats)
        if (!content) return unavailable('external-content')
        if (external && formats.placement === 'text') content = styleExternalText(content, { styles: creationStyles('text'), viewport })
        const plan = planClipboardPaste(snapshot, content, { strategy: external ? formats.placement : 'default', boardId, viewport, point: worldPoint, atCursor: state.pasteAtCursor, selectedIds: state.selectedIds, focusedGroupId: state.focusedGroupId === Object.values(snapshot.store).find(r => r.typeName === 'page')?.id ? null : state.focusedGroupId })
        token.commands = [{ type: 'paste_content', content, ...plan }]
        token.recordBasis = captureRecordBasis(snapshot, getRecordDependencies(snapshot, token.commands))
        check(token)
        const reply = await session.commitCommands(token.commands, { recordBasis: token.recordBasis })
        if (!disposed) change({ selectedIds: reply.results[0].rootIds, selectionRotation: null, lastNotice: notice })
        if (!disposed && external && content.shapes.length === 1 && content.shapes[0].type === 'bookmark') {
          bookmarks?.auto(reply.results[0].rootIds[0], { insteadOfEmbed: Boolean(notice?.counts.bookmarkFallbacks) })
        }
        return { status: 'applied', reply }
      } catch (error) { if (!disposed) report(error); throw error }
      finally {
        if (pending === token) { pending = null; if (!disposed) change({ clipboardBusy: false }) }
        if (token.files && !disposed) port.placeFiles(filesAt)
      }
    })()
  }
  return {
    run, reason, cancel,
    // Whether a cut or a paste is still to be seen on the board.
    unsettled: () => Boolean(pending?.writes),
    fileTarget() {
      const blocked = reason()
      if (blocked) return unavailable(blocked)
      return Object.freeze({ status: 'available', point: filePoint(read()) })
    },
    availability(action) {
      // Menu controls focus the canvas before invoking an action. Describing
      // them must not disable a button merely because it holds native focus.
      return reason({ menu: true }) || (action !== 'paste-at-cursor' && typeof port?.[action === 'paste' ? 'read' : 'write'] !== 'function' ? 'unsupported' : null)
    },
    // Every input says which keys are held, also one that another part takes or
    // that is refused while saving: a Shift let go there must not stay behind.
    observeKeys(input) { if (input.type !== 'frame') shift = input.shiftKey },
    observe(input) {
      if (input.type.startsWith('pointer_') && input.point) point = { ...input.point }
      if (input.type === 'key_down' && matchesCanvasShortcut('escape-folded', input)) cancel()
    },
    dispose() { cancel(); disposed = true },
  }
}
