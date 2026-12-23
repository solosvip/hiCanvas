import { assertRecordBasis } from '../record-basis.js'
import { getRecordDependencies } from '../record-dependencies.js'
import { atom } from '@tldraw/state'
import { createCanvasStore } from '../../model/index.js'
import { executeCanvasTransaction, MAX_TRANSACTION_COMMANDS } from '../execute.js'
import { editError, editFault, saidError, saidOf } from '../words.js'
import { loadValidatedCanvasSnapshot } from '../load-snapshot.js'
import { validateRelationships } from '../relationships.js'
import { restoreCanvasRecords } from './restore.js'
import { createHistorySteps } from './history-steps.js'
import { executeLiveCommands } from './live-commands.js'
import { MAX_REPLAYS, emptyChanges, changedIds, changesToCommands, netChanges, alreadySaved, replayOnto, errorData } from './changes.js'
import { MAX_WAITING, layOnto, serverDelta, rebased, revert } from './waiting.js'
export { MAX_REPLAYS } from './changes.js'
export { MAX_WAITING } from './waiting.js'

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
 * 上一笔没存完就能接着做下一笔（ADR 0026）：commitGesture 当场把手势记进队，画面照样带着它，按先后一笔一笔发；
 * 服务端整理过的结果只挪给后面排着的和手上的，不当成别人的改动。排着的被拒或和别人冲突时，建在它上面的
 * 一起放弃，只说一次。命令排在手势后面发。state.queued 是排着几笔；state.isBlocked 时不接新改动：
 * 命令、撤销重做、重试还没回来（结果画面上看不见），或排队到了 MAX_WAITING。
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
    revision: null, isGestureActive: false, isSubmitting: false, isBlocked: false, queued: 0, lastError: null, pending: null,
    history: Object.freeze({ undo: false, redo: false }),
  }))
  const read = () => transport.read({ actor })
  // Whether this editor has anything left to undo and to redo, as the host last said (#439).
  const historyOf = value => value && typeof value.undo === 'boolean' && typeof value.redo === 'boolean'
    ? { history: Object.freeze({ undo: value.undo, redo: value.redo }) } : {}
  let confirmed
  let pageId
  let gesture = null
  // Finished gestures the server has not answered yet, oldest first: { changes, lost? }.
  let waiting = []
  // Writes whose result is not shown until the answer (commands, undo, redo, retry).
  let unseen = 0
  // This window's saves while more was queued: the version each was sent on → the one it made.
  const ours = new Map()
  // Gestures the server has not taken yet: { changes, reason: 'unsaved' | 'conflict' | 'rejected', error }.
  // `savedFrom`: the version the last successful save was sent on.
  let pending = null
  let savedFrom = null
  let closed = false
  let queue = Promise.resolve()
  // Writes not finished yet, and which step each undo and redo means.
  let writing = 0
  const steps = createHistorySteps()
  let unsubscribe = () => {}

  const pendingState = () => pending && Object.freeze({ reason: pending.reason, records: changedIds(pending.changes).length, error: pending.error })
  function status(patch) {
    const isBlocked = unseen > 0 || waiting.length >= MAX_WAITING
    state.set(Object.freeze({ ...state.get(), ...patch, isBlocked, queued: waiting.length, pending: pendingState() }))
  }
  const unsay = said => { if (said && state.get().lastError === said) status({ lastError: null }) } // never a later failure (#805)
  function open() { if (closed) throw editError('runtime.closed', [], { code: 'disposed' }) }
  const busy = () => editError('runtime.submitting', [], { code: 'busy' })
  function idle() {
    open()
    if (state.get().isBlocked) throw busy()
  }
  // Nothing on its way at all: what trying again or giving up unsaved work needs.
  function still() {
    open()
    if (state.get().isSubmitting) throw busy()
  }
  const forget = entry => { waiting = waiting.filter(other => other !== entry) }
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
  const conflictOf = (cause, what) => editError(what, [saidOf(cause)], { code: 'conflict', cause })
  // The gesture ended before it was saved: why, as the runtime last said it.
  const gestureOver = last => last ? saidError(saidOf(last), 'conflict')
    : editError('runtime.gestureOver', [], { code: 'conflict' })
  // Gestures that cannot be saved any more, what was built on them included: one message for all.
  function giveUp(entries, cause) {
    const shapes = new Set(entries.flatMap(entry => changedIds(entry.changes)).filter(id => id.startsWith('shape:')))
    const error = entries.length > 1
      ? editError('runtime.lostSteps', [entries.length, shapes.size, saidOf(cause)], { code: cause.code || 'conflict', cause }) : cause
    for (const entry of entries) { entry.lost = error; forget(entry); steps.dead(ticketsOf(entry, null)) }
    return error
  }
  // What the window shows on the server's copy: unsaved work, then what waits its turn, then the
  // gesture under way. `own`: that copy is what this window just saved, so what waits sits on the
  // very records it was made on and needs no second check. `failed` and `cause`: gestures already
  // known to be lost. `retryStuck`: unsaved work stuck in a conflict is tried again.
  function compose(base, { own = false, retryStuck = false, failed = [], cause = null } = {}) {
    // `reported`: what the state says went wrong. Work stuck in a conflict carries the very same
    // object, so a host tells its own notice's error from any other by identity.
    let display = base, conflict = null, reported = null
    // Work stuck in a conflict keeps the shown records as they are until it is tried again or given up.
    if (pending && (!stuck() || retryStuck)) {
      try {
        const replay = replayOnto(display, pending.changes)
        display = replay.snapshot
        pending = { ...pending, changes: replay.changes, reason: 'unsaved' }
      } catch (error) {
        conflict = conflictOf(error, 'runtime.unsavedConflict')
        reported = errorData(conflict)
        pending = { ...pending, reason: 'conflict', error: reported }
      }
    }
    const lost = [...failed]
    let why = cause, store = null
    // Saved by this window: written into one copy of the records, made when first needed.
    const lay = own ? (snapshot, changes) => {
      store ||= { ...snapshot.store }
      layOnto(store, changes)
      return { snapshot: { ...snapshot, store }, changes }
    } : replayOnto
    if (!stuck()) {
      for (const entry of waiting.filter(other => !lost.includes(other))) {
        try {
          const replay = lay(display, entry.changes)
          display = replay.snapshot
          entry.changes = replay.changes
        } catch (error) {
          why ||= conflictOf(error, 'runtime.gestureConflict')
          lost.push(entry)
        }
      }
      if (gesture && changedIds(gesture).length) {
        try {
          const replay = lay(display, gesture)
          display = replay.snapshot
          gesture = replay.changes
        } catch (error) {
          why ||= conflictOf(error, 'runtime.gestureConflict')
          gesture = null
        }
      }
    }
    if (why) {
      conflict = lost.length ? giveUp(lost, why) : why
      reported = errorData(conflict)
    }
    return { display, conflict, reported }
  }
  // `sent`: the changes this window's save carried, when `value` is the answer to it.
  function receive(value, { retryStuck = false, sent = null } = {}) {
    open()
    if (typeof value?.revision !== 'string' || !value.revision) throw editFault('runtime', 'The service answered without a valid revision.')
    const loaded = loadValidatedCanvasSnapshot(value.snapshot)
    let checked
    try {
      validateRelationships(loaded.store, loaded.pageId)
      checked = structuredClone(loaded.store.getStoreSnapshot())
    } finally { loaded.store.dispose() }
    // Work the server already holds (its reply was lost) is saved, not in conflict.
    if (pending && alreadySaved(checked.store, pending.changes)) { steps.saved(pending.tickets); pending = null }
    // What the server tidied in this window's own save is not somebody else's change.
    if (sent && (waiting.length || gesture)) {
      const touched = new Set([...waiting.map(entry => entry.changes), ...(gesture ? [gesture] : [])].flatMap(changedIds))
      const delta = serverDelta(confirmed.snapshot, sent, checked, touched)
      for (const entry of waiting) entry.changes = rebased(entry.changes, delta)
      if (gesture) gesture = rebased(gesture, delta)
    }
    // The answer to this window's save, or a read that found nothing new (the service announces
    // every save): the records are the ones what waits was made on.
    const own = Boolean(sent) || value.revision === confirmed?.revision
    const { display, conflict, reported } = compose(checked, { own, retryStuck })
    confirmed = { snapshot: checked, revision: value.revision }
    pageId = Object.values(checked.store).find(record => record.typeName === 'page').id
    if (!stuck()) restore(display)
    status({ revision: value.revision, isGestureActive: gesture !== null, ...historyOf(value.history), ...(reported && { lastError: reported }) })
    return conflict
  }
  // The shown copy again from the confirmed one, after what was on it changed.
  function show(options) {
    const shown = compose(confirmed.snapshot, options)
    if (!stuck()) restore(shown.display)
    return shown
  }
  // Gives `entry` up: what was built on it goes too, in the one message returned.
  function drop(entry, cause) {
    forget(entry)
    const { conflict, reported } = show({ failed: entry ? [entry] : [], cause })
    status({ isGestureActive: gesture !== null, lastError: reported })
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
    if (pending || waiting.length) revert(store, gesture)
    else restore(confirmed.snapshot)
    gesture = null
    status({ isGestureActive: false })
  }
  // Sends a waiting gesture, or with none the unsaved work alone, together with any unsaved work
  // before it, as one transaction. `keptIsDone`: a gesture left unsaved still ends, as one that took effect.
  const unsavedWork = entry => netChanges([pending?.changes || emptyChanges(), entry?.changes || emptyChanges()])
  const nothingDone = () => ({ revision: confirmed.revision, changes: emptyChanges(), results: [] })
  // The edits a save of `entry` carries, unsaved work before it included, and what became of them.
  const ticketsOf = (entry, before = pending) => [...(before?.tickets || []), ...(entry?.ticket ? [entry.ticket] : [])]
  const recorded = (reply, tickets) => steps[reply.changes && !changedIds(reply.changes).length ? 'dead' : 'saved'](tickets)
  async function save({ entry = null, keptIsDone }) {
    // Given up with what it was built on while it waited its turn.
    if (entry?.lost) throw entry.lost
    const carried = pending !== null, said = pending?.error
    savedFrom = null
    try {
      if (stuck()) {
        const latest = await read()
        open()
        const conflict = receive(latest, { retryStuck: true })
        if (conflict) throw conflict
      }
      if (!entry && !pending) throw gestureOver(state.get().lastError)
      const commands = changesToCommands(unsavedWork(entry))
      if (!commands.length) {
        steps.dead(ticketsOf(entry))
        forget(entry)
        pending = null
        unsay(said)
        return nothingDone()
      }
      if (commands.length > MAX_TRANSACTION_COMMANDS) throw editError('runtime.tooMuch', [], { code: 'limit' })
      for (let replay = 0; ; replay++) {
        try {
          const sentOn = confirmed.revision, sent = unsavedWork(entry)
          const reply = await transport.commit({ expectedRevision: sentOn, commands: structuredClone(changesToCommands(sent)), actor })
          open()
          const snapshot = reply.snapshot || executeCanvasTransaction(confirmed.snapshot, changesToCommands(reply.changes)).snapshot
          recorded(reply, ticketsOf(entry))
          forget(entry)
          pending = null
          savedFrom = sentOn
          ours.set(sentOn, reply.revision)
          receive({ snapshot, revision: reply.revision, history: reply.history }, { sent })
          unsay(said)
          return structuredClone(reply)
        } catch (error) {
          open()
          if (error.code !== 'conflict') throw error
          const conflict = await refreshNow()
          if (entry?.lost) throw entry.lost
          if (conflict && (!entry || stuck())) throw conflict
          if (replay >= MAX_REPLAYS) throw editError('runtime.replayLimit', [], { code: 'conflict' })
        }
      }
    } catch (error) {
      // Already given up: said, and the shown copy rebuilt without it.
      if (!closed && entry?.lost) throw entry.lost
      const settled = closed ? { outcome: 'dropped', error } : await settle(error, carried, entry, said)
      if (settled.outcome === 'dropped' || settled.outcome === 'kept' && !keptIsDone) throw settled.error
      return { ...nothingDone(), ...(settled.outcome === 'kept' && { unsaved: pending.error }) }
    }
  }
  // After a failed commit: 'saved', 'kept' (unsaved, still shown) or 'dropped', and the error to say.
  // A conflict or a refusal gives up this gesture and what was built on it (ADR 0009, 0026); earlier
  // unsaved work that no longer fits, or that the server refused along with it, stays as shown for
  // the host to back up. Any other failure may have come after the server saved: read again first.
  // Only a channel that reports no answer ('unreachable') keeps a lone gesture unsaved.
  async function settle(error, carried, entry, heard) {
    if (error.code === 'conflict' || error.code === 'limit') {
      const outcome = carried && pending && (stuck() || error.code !== 'conflict') ? 'kept' : 'dropped'
      if (outcome === 'dropped') return { outcome, error: drop(entry, error) }
      pending = { changes: unsavedWork(entry), tickets: ticketsOf(entry), reason: error.code === 'conflict' ? 'conflict' : 'rejected', error: errorData(error) }
      forget(entry)
      status({ lastError: pending.error })
      return { outcome, error }
    }
    const unsaved = unsavedWork(entry), tickets = ticketsOf(entry), stuckReason = stuck() && pending.reason, unanswered = error.code === 'unreachable'
    let latest = null
    try { latest = await read() } catch { /* 读不到：留着没保存的改动，或退回最后确认的版本。 */ }
    if (closed) return { outcome: 'dropped', error }
    let outcome = 'dropped'
    if (latest && !stuckReason && alreadySaved(latest.snapshot?.store || {}, unsaved)) outcome = 'saved'
    else if (unanswered || carried) outcome = 'kept'
    let said = null
    if (outcome === 'dropped') said = drop(entry, error)
    forget(entry)
    if (outcome === 'saved') { steps.saved(tickets); unsay(heard) }
    pending = outcome === 'kept' ? { changes: unsaved, tickets, reason: stuckReason || (unanswered ? 'unsaved' : 'rejected'), error: errorData(error) } : null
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
      said ||= drop(entry, error)
      steps.dead(tickets)
      show()
    }
    status({ isGestureActive: gesture !== null, ...(outcome !== 'saved' && { lastError: pending?.error || errorData(said || error) }) })
    return { outcome, error: said || error }
  }
  function submitting(fn, hidden = true) {
    writing += 1
    if (hidden) unseen += 1
    status({ isSubmitting: true })
    const write = schedule(async () => {
      try { return await fn() } finally {
        writing -= 1
        if (hidden) unseen -= 1
        if (!writing) { ours.clear(); steps.idle() }
        if (!closed) status({ isSubmitting: writing > 0 })
      }
    })
    return write
  }
  function commitGesture() {
    idle()
    if (!gesture) return Promise.reject(editFault('runtime', 'No gesture is in progress.'))
    const entry = { changes: gesture, ticket: changedIds(gesture).length ? steps.edit() : null }
    gesture = null
    waiting.push(entry)
    status({ isGestureActive: false })
    return submitting(() => save({ entry, keptIsDone: true }), false)
  }
  // Unsaved work, sent again on the server's latest version; fails while it stays unsaved.
  function retry() {
    still()
    if (gesture) throw editError('runtime.finishBeforeRetry', [], { code: 'busy' })
    if (!pending) return Promise.resolve(null)
    return submitting(() => save({ keptIsDone: false }))
  }
  // Gives up the unsaved work and shows the server's version.
  function discardPending() {
    still()
    if (gesture) throw editError('runtime.finishBeforeDiscard', [], { code: 'busy' })
    if (!pending) return
    steps.dead(pending.tickets)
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
    // Queued behind this window's gestures, read on the latest version: it follows what they make.
    const behind = waiting.length ? [...waiting] : null, latest = expectedRevision === confirmed.revision
    const followed = revision => {
      while (revision !== confirmed.revision && ours.has(revision)) revision = ours.get(revision)
      return revision
    }
    const check = expected => {
      if (basis !== undefined) assertRecordBasis(confirmed.snapshot, basis, getRecordDependencies(confirmed.snapshot, input))
      else if (expected !== confirmed.revision) throw editError('runtime.revisionChanged', [], { code: 'conflict' })
    }
    if (!pending && !behind) check(expectedRevision)
    status({ lastError: null })
    const ticket = steps.edit()
    return submitting(async () => {
      let expected = expectedRevision
      try {
        // Written while a gesture that was then given up was on screen: it would bring that back.
        if (behind?.some(entry => entry.lost)) throw editError('runtime.builtOnLost', [], { code: 'conflict' })
        expected = await saveUnsavedFirst(behind && latest ? followed(expectedRevision) : expectedRevision)
        check(expected)
        const reply = await transport.commit({ expectedRevision: basis === undefined ? expected : confirmed.revision, commands: input, actor,
          ...(basis !== undefined && { recordBasis: basis }) })
        if (basis !== undefined && !reply.snapshot) throw editError('runtime.basisUnconfirmed', [], { code: 'invalid-record-basis' })
        open()
        const snapshot = reply.snapshot || executeCanvasTransaction(confirmed.snapshot, changesToCommands(reply.changes)).snapshot
        recorded(reply, [ticket])
        receive({ snapshot, revision: reply.revision, history: reply.history })
        return structuredClone(reply)
      } catch (error) {
        steps.dead([ticket])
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
    if (gesture) throw editError('runtime.finishBeforeHistory', [], { code: 'busy' })
    notStuck()
    if (typeof transport[direction] !== 'function') {
      const error = editFault('unsupported', `The host cannot ${direction}.`)
      status({ lastError: errorData(error) })
      throw error
    }
    // Pressed while a save is under way it queues behind it (#804); what it means is settled now.
    const press = steps.press(direction), said = state.get().lastError, skipped = () => ({ ...nothingDone(), skipped: true })
    return submitting(async () => {
      if (steps.moot(press)) return skipped()
      try {
        // Undo then takes back the gesture that was waiting to be saved, as the user expects.
        await saveUnsavedFirst(confirmed.revision)
        if (steps.moot(press)) return skipped()
        const reply = await transport[direction]({ expectedRevision: confirmed.revision, actor })
        open()
        const snapshot = reply.snapshot || executeCanvasTransaction(confirmed.snapshot, changesToCommands(reply.changes)).snapshot
        steps.done(press)
        receive({ snapshot, revision: reply.revision, history: reply.history })
        unsay(said)
        return structuredClone(reply)
      } catch (error) {
        steps[error.code === 'history-empty' ? 'nothing' : 'failed'](press)
        // Nothing left to undo or redo changed nothing, and is no error to show (#415).
        if (!closed && error.code === 'history-empty') status({ history: Object.freeze({ ...state.get().history, [direction]: false }) })
        if (!closed && error.code !== 'history-empty') {
          // 回复可能丢在保存之后，版本冲突也须先刷新；均不自动重试，避免多撤一次。
          try { await refreshNow() } catch { /* 保留最后确认内容，报告原错误。 */ }
          if (!closed) status({ lastError: errorData(error) })
        }
        throw error
      }
    }).finally(() => steps.over(press))
  }
  function dispose() {
    if (closed) return
    closed = true
    gesture = null
    waiting = []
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
