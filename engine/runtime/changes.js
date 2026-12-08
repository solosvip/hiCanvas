import { isEqual } from '@tldraw/utils'
import { squashRecordDiffs } from '@tldraw/store'
import { editError } from '../words.js'
import { executeCanvasTransaction } from '../execute.js'

export const MAX_REPLAYS = 2
export const emptyChanges = () => ({ added: {}, updated: {}, removed: {} })
export const changedIds = changes => [...Object.keys(changes.added), ...Object.keys(changes.updated), ...Object.keys(changes.removed)]

export function netChanges(diffs) {
  const changes = squashRecordDiffs(diffs)
  for (const [id, [before, after]] of Object.entries(changes.updated)) if (isEqual(before, after)) delete changes.updated[id]
  return changes
}

export function changesToCommands(changes) {
  const commands = [...Object.values(changes.added), ...Object.values(changes.updated).map(([, after]) => after)].map(record => ({ type: 'put', record }))
  const ids = Object.keys(changes.removed)
  if (ids.length) commands.push({ type: 'delete', ids })
  return commands
}

// 按整条记录判断重叠；本来不存在的 ID 被创建也属于冲突。
export function assertUnchanged(records, changes) {
  for (const id of Object.keys(changes.added)) if (Object.hasOwn(records, id)) throw editError('runtime.recordCreated', [id], { code: 'conflict' })
  for (const [id, before] of [...Object.entries(changes.removed), ...Object.entries(changes.updated).map(([id, [before]]) => [id, before])]) {
    if (!isEqual(records[id], before)) throw editError('runtime.recordChanged', [id], { code: 'conflict' })
  }
}

// The server already holds this work: what it added or changed is there as written,
// what it removed is gone. A reply lost after saving looks like this.
export function alreadySaved(records, changes) {
  const written = [...Object.values(changes.added), ...Object.values(changes.updated).map(([, after]) => after)]
  return changedIds(changes).length > 0 && Object.keys(changes.removed).every(id => !Object.hasOwn(records, id))
    && written.every(record => isEqual(records[record.id], record))
}

// Lays `changes` again onto `snapshot`: the records they touch must be as they found
// them, and they may not reach any other record.
export function replayOnto(snapshot, changes) {
  assertUnchanged(snapshot.store, changes)
  const replay = executeCanvasTransaction(snapshot, changesToCommands(changes)), allowed = new Set(changedIds(changes))
  if (changedIds(replay.changes).some(id => !allowed.has(id))) throw editError('runtime.replayReaches', [], { code: 'conflict' })
  return { snapshot: replay.snapshot, changes: netChanges([replay.changes]) }
}

export function errorData(error) {
  // An error worded by the host (its `wording`, said where it is shown, ADR 0023) keeps it.
  const message = String(error.message || error).split('\n')[0]
  return Object.freeze({ code: error.code || 'error', message, ...error.wording && { wording: error.wording } })
}
