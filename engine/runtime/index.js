import { assertRecordBasis } from '../record-basis.js'
import { getRecordDependencies } from '../record-dependencies.js'
import { atom } from '@tldraw/state'
import { createCanvasStore } from '../../model/index.js'
import { executeCanvasTransaction, MAX_TRANSACTION_COMMANDS } from '../execute.js'
import { editError, editFault, saidError, saidOf } from '../words.js'
import { loadValidatedCanvasSnapshot } from '../load-snapshot.js'
import { validateRelationships } from '../relationships.js'
import { restoreCanvasRecords } from './restore.js'
import { executeLiveCommands } from './live-commands.js'
import { MAX_REPLAYS, emptyChanges, changedIds, changesToCommands, netChanges, alreadySaved, replayOnto, errorData } from './changes.js'
export { MAX_REPLAYS } from './changes.js'

/**
 * transport: read({actor}) → {snapshot, revision, history?}; commit({expectedRevision,commands,actor,recordBasis?})
 * → {revision, changes, results, snapshot?, history?}; subscribe(onChange) → unsubscribe。
 * history 是这位操作者还有没有可撤销、可重做的 {undo, redo}（#439），宿主给了就记进 state.history。
 * 可选 undo / redo({expectedRevision,actor}) 与 commit 返回相同格式；调用时才检查支持。
 * 会话应使用随机生成的标识。撤销历史由宿主保管，不在窗口中另存。
 * 保存还没回来时的撤销、重做排在它后面做（#804）；它若被放弃或拒绝，排着的撤销、重做什么也不做，
 * 返回空改动和 skipped，不往前多退一步。
 * 广播只需通知有变化，运行时再读服务端；冲突抛 code='conflict'；撤销重做到头抛 code='history-empty'，
 * 这时画面本来就是最新的，运行时不读回、不记错误（#415）。
 * store 供渲染层只读挂载。手势走 preview + commitGesture；离散语义命令走 commitCommands。
 * 没保存上的手势（#394，ADR 0018）：通道报告服务端没给答复（错误 code 'unreachable'）时，
 * 手势留在画面上，state.pending = {reason:'unsaved', records, error}，commitGesture 照常完成并带 unsaved；
 * 之后的手势、命令、撤销重做都先把它一起存上。retry() 重新提交，discardPending() 放弃并回到
 * 服务端版本，whenIdle() 等排队的提交都结束。服务端答复拒绝时照 ADR 0009 放弃这一次手势；
 * 之前没保存的改动若放不回去或被拒，画面停在本地版本，reason 是 'conflict' 或 'rejected'，
 * 宿主先备份 store 的内容，再 discardPending() 加载最新版；在那之前命令和撤销重做先拒绝（code 'pending'）。
 */
export async function createEditorSession({ transport, actor }) {
  if (typeof actor !== 'string' || !actor.trim() || !transport || ['read', 'commit', 'subscribe'].some(key => typeof transport[key] !== 'function')) {
    throw editFault('runtime', 'The runtime needs a non-empty actor and read, commit and subscribe ports.')
  }
  const store = createCanvasStore()
  const state = atom('hiCanvas editor session', Object.freeze({
    revision: null, isGestureActive: false, isSubmitting: false, lastError: null, pending: null, history: Object.freeze({ undo: false, redo: false }),
  }))
  const read = () => transport.read({ actor })
  // Whether this editor has anything left to undo and to redo, as the host last said (#439).
  const historyOf = value => value && typeof value.undo === 'boolean' && typeof value.redo === 'boolean'
    ? { history: Object.freeze({ undo: value.undo, redo: value.redo }) } : {}
  let confirmed
  let pageId
  let gesture = null
  // Gestures the server has not taken yet: { changes, reason: 'unsaved' | 'conflict' | 'rejected', error }.
  // `savedFrom`: the version the last successful save was sent on.
  let pending = null
  let savedFrom = null
  let closed = false
  let queue = Promise.resolve()
  // Writes not finished yet, and whether the latest of them took: what an undo or redo pressed
  // meanwhile waits to hear (#804).
  let writing = 0
  let lastWrite = null
  let unsubscribe = () => {}

  const pendingState = () => pending && Object.freeze({ reason: pending.reason, records: changedIds(pending.changes).length, error: pending.error })
  function status(patch) { state.set(Object.freeze({ ...state.get(), ...patch, pending: pendingState() })) }
  function open() { if (closed) throw editError('runtime.closed', [], { code: 'disposed' }) }
  function idle() {
    open()
    if (state.get().isSubmitting) throw editError('runtime.submitting', [], { code: 'busy' })
  }
  function schedule(fn) {
    const next = queue.then(() => { open(); return fn() })
    queue = next.catch(() => {})
    return next
  }
  function restore(snapshot) { restoreCanvasRecords(store, snapshot) }
  // Unsaved work that cannot simply be sent again: the host backs it up first.
  const stuck = () => pending !== null && pending.reason !== 'unsaved'
  function notStuck() {
    if (stuck()) throw editError('runtime.stuck', [], { code: 'pending' })
  }
  // Undoes one gesture on the shown records, back to what it found.
  function revert(changes) {
    const back = [...Object.values(changes.updated).map(([before]) => before), ...Object.values(changes.removed)].map(record => structuredClone(record))
    store.atomic(() => {
      if (Object.keys(changes.added).length) store.remove(Object.keys(changes.added))
      if (back.length) store.put(back)
    }, false)
  }
  const conflictOf = (cause, what) => editError(what, [saidOf(cause)], { code: 'conflict', cause })
  // The gesture ended before it was saved: why, as the runtime last said it.
  const gestureOver = last => last ? saidError(saidOf(last), 'conflict')
    : editError('runtime.gestureOver', [], { code: 'conflict' })
  // `retryStuck`: unsaved work stuck in a conflict is tried again on the server's latest.
  function receive(value, { retryStuck = false } = {}) {
    open()
    if (typeof value?.revision !== 'string' || !value.revision) throw editFault('runtime', 'The service answered without a valid revision.')
    const loaded = loadValidatedCanvasSnapshot(value.snapshot)
    let checked
    try {
      validateRelationships(loaded.store, loaded.pageId)
      checked = structuredClone(loaded.store.getStoreSnapshot())
    } finally { loaded.store.dispose() }
    let display = checked
    // `reported`: what the state says went wrong. Work stuck in a conflict carries the very same
    // object, so a host tells its own notice's error from any other by identity.
    let conflict = null, reported = null
    // Work the server already holds (its reply was lost) is saved, not in conflict.
    if (pending && alreadySaved(checked.store, pending.changes)) pending = null
    // Unsaved work first, then the gesture on top. Work stuck in a conflict keeps the
    // shown records as they are until it is tried again or given up.
    if (pending && (!stuck() || retryStuck)) {
      try {
        const replay = replayOnto(display, pending.changes)
        display = replay.snapshot
        pending = { ...pending, changes: replay.changes, reason: 'unsaved' }
      } catch (cause) {
        conflict = conflictOf(cause, 'runtime.unsavedConflict')
        reported = errorData(conflict)
        pending = { ...pending, reason: 'conflict', error: reported }
      }
    }
    if (gesture && changedIds(gesture).length && !stuck()) {
      try {
        const replay = replayOnto(display, gesture)
        display = replay.snapshot
        gesture = replay.changes
      } catch (cause) {
        conflict = conflictOf(cause, 'runtime.gestureConflict')
        reported = errorData(conflict)
        gesture = null
      }
    }
    confirmed = { snapshot: checked, revision: value.revision }
    pageId = Object.values(checked.store).find(record => record.typeName === 'page').id
    if (!stuck()) restore(display)
    status({ revision: value.revision, isGestureActive: gesture !== null, ...historyOf(value.history), ...(reported && { lastError: reported }) })
    return conflict
  }
  async function refreshNow() {
    const value = await read()
    open()
    return receive(value)
  }
  function refresh() {
    return schedule(refreshNow).catch(error => { if (!closed) status({ lastError: errorData(error) }); throw error })
  }
  function beginGesture() {
    idle()
    if (gesture) throw editError('runtime.gestureActive', [], { code: 'busy' })
    gesture = emptyChanges()
    status({ isGestureActive: true, lastError: null })
  }
  function preview(commands) {
    idle()
    if (!gesture) throw editFault('runtime', 'Begin a gesture first.')
    try {
      const result = executeLiveCommands(store, pageId, commands)
      gesture = netChanges([gesture, result.changes])
      return structuredClone(result)
    } catch (error) { status({ lastError: errorData(error) }); throw error }
  }
  function cancelGesture() {
    idle()
    if (!gesture) return
    if (pending) revert(gesture)
    else restore(confirmed.snapshot)
    gesture = null
    status({ isGestureActive: false })
  }
  // Sends the gesture together with any unsaved work before it, as one transaction.
  // `keptIsDone`: a gesture left unsaved still ends, as a gesture that took effect.
  const unsavedWork = () => netChanges([pending?.changes || emptyChanges(), gesture || emptyChanges()])
  async function save({ keptIsDone }) {
    const carried = pending !== null
    savedFrom = null
    try {
      if (stuck()) {
        const latest = await read()
        open()
        const conflict = receive(latest, { retryStuck: true })
        if (conflict) throw conflict
      }
      if (!gesture && !pending) throw gestureOver(state.get().lastError)
      const commands = changesToCommands(unsavedWork())
      if (!commands.length) {
        gesture = null
        pending = null
        status({ isGestureActive: false, lastError: null })
        return { revision: confirmed.revision, changes: emptyChanges(), results: [] }
      }
      if (commands.length > MAX_TRANSACTION_COMMANDS) throw editError('runtime.tooMuch', [], { code: 'limit' })
      for (let replay = 0; ; replay++) {
        try {
          const sentOn = confirmed.revision
          const reply = await transport.commit({ expectedRevision: sentOn, commands: structuredClone(changesToCommands(unsavedWork())), actor })
          open()
          const snapshot = reply.snapshot || executeCanvasTransaction(confirmed.snapshot, changesToCommands(reply.changes)).snapshot
          gesture = null
          pending = null
          savedFrom = sentOn
          receive({ snapshot, revision: reply.revision, history: reply.history })
          status({ lastError: null })
          return structuredClone(reply)
        } catch (error) {
          open()
          if (error.code !== 'conflict') throw error
          const conflict = await refreshNow()
          if (conflict) throw conflict
          if (replay >= MAX_REPLAYS) throw editError('runtime.replayLimit', [], { code: 'conflict' })
        }
      }
    } catch (error) {
      const outcome = closed ? 'dropped' : await settle(error, carried)
      if (outcome === 'dropped' || outcome === 'kept' && !keptIsDone) throw error
      return { revision: confirmed.revision, changes: emptyChanges(), results: [], ...(outcome === 'kept' && { unsaved: pending.error }) }
    }
  }
  // After a failed commit: 'saved', 'kept' (unsaved, still shown) or 'dropped'.
  // A conflict or a refusal gives up this one gesture (ADR 0009); earlier unsaved work that
  // no longer fits, or that the server refused along with it, stays as shown for the host
  // to back up. Any other failure may have come after the server saved: read again first.
  // Only a channel that reports no answer ('unreachable') keeps a lone gesture unsaved.
  async function settle(error, carried) {
    if (error.code === 'conflict' || error.code === 'limit') {
      const outcome = carried && pending && (stuck() || error.code !== 'conflict') ? 'kept' : 'dropped'
      const reported = errorData(error)
      if (outcome === 'kept') pending = { changes: unsavedWork(), reason: error.code === 'conflict' ? 'conflict' : 'rejected', error: reported }
      else if (gesture) revert(gesture)
      gesture = null
      status({ isGestureActive: false, lastError: reported })
      return outcome
    }
    const unsaved = unsavedWork(), stuckReason = stuck() && pending.reason, unanswered = error.code === 'unreachable'
    gesture = null
    let latest = null
    try { latest = await read() } catch { /* 读不到：留着没保存的改动，或退回最后确认的版本。 */ }
    if (closed) return 'dropped'
    let outcome = 'dropped'
    if (latest && !stuckReason && alreadySaved(latest.snapshot?.store || {}, unsaved)) outcome = 'saved'
    else if (unanswered || carried) outcome = 'kept'
    pending = outcome === 'kept' ? { changes: unsaved, reason: stuckReason || (unanswered ? 'unsaved' : 'rejected'), error: errorData(error) } : null
    try {
      // A lone gesture that no longer fits the server is given up, as any conflict is;
      // kept work that no longer fits reports the conflict, not the lost reply.
      const conflict = latest && receive(latest)
      if (conflict && outcome === 'kept' && !carried) outcome = 'dropped'
    } catch {
      // 读回的内容无效：没保存的照样留着；存上的按最后确认的版本显示，等广播再刷新。
      if (outcome === 'saved') outcome = 'dropped'
    }
    if (outcome === 'dropped') {
      pending = null
      restore(confirmed.snapshot)
    }
    status({ isGestureActive: false, lastError: outcome === 'saved' ? null : pending?.error || errorData(error) })
    return outcome
  }
  function submitting(fn) {
    writing += 1
    status({ isSubmitting: true })
    const write = schedule(async () => {
      try { return await fn() } finally { writing -= 1; if (!closed && !writing) status({ isSubmitting: false }) }
    })
    // Nothing left to undo is no failure: the board is as the person expects it.
    lastWrite = write.then(reply => !reply?.skipped, error => error.code === 'history-empty')
    return write
  }
  function commitGesture() {
    idle()
    if (!gesture) return Promise.reject(editFault('runtime', 'No gesture is in progress.'))
    return submitting(() => save({ keptIsDone: true }))
  }
  // Unsaved work, sent again on the server's latest version; fails while it stays unsaved.
  function retry() {
    idle()
    if (gesture) throw editError('runtime.finishBeforeRetry', [], { code: 'busy' })
    if (!pending) return Promise.resolve(null)
    return submitting(() => save({ keptIsDone: false }))
  }
  // Gives up the unsaved work and shows the server's version.
  function discardPending() {
    idle()
    if (gesture) throw editError('runtime.finishBeforeDiscard', [], { code: 'busy' })
    if (!pending) return
    pending = null
    restore(confirmed.snapshot)
    status({ lastError: null })
  }
  // Waits until every commit, refresh and history step queued so far, and any queued
  // while waiting, has finished, whether it succeeded or not.
  async function whenIdle() {
    for (let current; current !== queue;) { current = queue; await current }
  }
  // Unsaved work goes first, so the server sees what the window shows. A version the
  // caller saw before that is still the one they meant, but only when that save went
  // straight onto it: anyone else's change in between still fails the caller's check.
  async function saveUnsavedFirst(revision) {
    if (!pending) return revision
    notStuck()
    const before = confirmed.revision
    await save({ keptIsDone: false })
    return revision === before && savedFrom === before ? confirmed.revision : revision
  }
  function commitCommands(commands, { expectedRevision = confirmed.revision, recordBasis } = {}) {
    idle()
    if (gesture) throw editError('runtime.finishBeforeSubmit', [], { code: 'busy' })
    notStuck()
    if (!Array.isArray(commands) || !commands.length || commands.length > MAX_TRANSACTION_COMMANDS) {
      throw editError('runtime.commandLimit', [], { code: 'limit' })
    }
    const input = structuredClone(commands), basis = recordBasis === undefined ? undefined : structuredClone(recordBasis)
    const check = expected => {
      if (basis !== undefined) assertRecordBasis(confirmed.snapshot, basis, getRecordDependencies(confirmed.snapshot, input))
      else if (expected !== confirmed.revision) throw editError('runtime.revisionChanged', [], { code: 'conflict' })
    }
    if (!pending) check(expectedRevision)
    status({ lastError: null })
    return submitting(async () => {
      let expected = expectedRevision
      try {
        expected = await saveUnsavedFirst(expectedRevision)
        check(expected)
        const reply = await transport.commit({ expectedRevision: basis === undefined ? expected : confirmed.revision, commands: input, actor,
          ...(basis !== undefined && { recordBasis: basis }) })
        if (basis !== undefined && !reply.snapshot) throw editError('runtime.basisUnconfirmed', [], { code: 'invalid-record-basis' })
        open()
        const snapshot = reply.snapshot || executeCanvasTransaction(confirmed.snapshot, changesToCommands(reply.changes)).snapshot
        receive({ snapshot, revision: reply.revision, history: reply.history })
        status({ lastError: null })
        return structuredClone(reply)
      } catch (error) {
        if (!closed) {
          // 离散命令可能已保存；只刷新并报告，不重发，也不绕过版本检查。
          try { await refreshNow() } catch { /* 保留最后确认副本，报告原错误。 */ }
          if (!closed) status({ lastError: errorData(error) })
        }
        throw error
      }
    })
  }
  async function moveHistory(direction) {
    open()
    // Pressed while a save is under way (the gesture still here is the one being saved): queued
    // behind it rather than refused, which lost the press (#804).
    const behind = state.get().isSubmitting ? lastWrite : null
    if (gesture && !behind) throw editError('runtime.finishBeforeHistory', [], { code: 'busy' })
    notStuck()
    if (typeof transport[direction] !== 'function') {
      const error = editFault('unsupported', `The host cannot ${direction}.`)
      status({ lastError: errorData(error) })
      throw error
    }
    return submitting(async () => {
      // What it would take back was never saved: going on would take back the step before.
      if (behind && !await behind) return { revision: confirmed.revision, changes: emptyChanges(), results: [], skipped: true }
      try {
        // Undo then takes back the gesture that was waiting to be saved, as the user expects.
        await saveUnsavedFirst(confirmed.revision)
        const reply = await transport[direction]({ expectedRevision: confirmed.revision, actor })
        open()
        const snapshot = reply.snapshot || executeCanvasTransaction(confirmed.snapshot, changesToCommands(reply.changes)).snapshot
        receive({ snapshot, revision: reply.revision, history: reply.history })
        status({ lastError: null })
        return structuredClone(reply)
      } catch (error) {
        // Nothing left to undo or redo changed nothing, and is no error to show (#415).
        if (!closed && error.code === 'history-empty') status({ history: Object.freeze({ ...state.get().history, [direction]: false }) })
        if (!closed && error.code !== 'history-empty') {
          // 回复可能丢在保存之后，版本冲突也须先刷新；均不自动重试，避免多撤一次。
          try { await refreshNow() } catch { /* 保留最后确认内容，报告原错误。 */ }
          if (!closed) status({ lastError: errorData(error) })
        }
        throw error
      }
    })
  }
  function dispose() {
    if (closed) return
    closed = true
    gesture = null
    pending = null
    unsubscribe()
    store.dispose()
  }
  try {
    unsubscribe = transport.subscribe(() => { void refresh().catch(() => {}) })
    await refresh()
  } catch (error) { dispose(); throw error }
  return { store, state, beginGesture, preview, cancelGesture, commitGesture, commitCommands, retry, discardPending, whenIdle,
    undo: () => moveHistory('undo'), redo: () => moveHistory('redo'), refresh, dispose }
}
