import { isEqual } from '@tldraw/utils'
import { CanvasEditError } from './errors.js'
import { executeCanvasTransaction } from './execute.js'
import { editError, editFault, saidOf } from './words.js'

const HISTORY_LIMIT = 100

// A history the host keeps wrong: only a fault in the program makes one.
function invalid(detail) {
  throw editFault('history', detail)
}
// Why undoing or redoing cannot go back exactly: what another edit did since (said within cannotUndo, cannotRedo).
function cannotGoBack(key, values) {
  throw editError(`history.${key}`, values)
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function copyJson(value) {
  try {
    const copy = JSON.parse(JSON.stringify(value))
    if (!isEqual(value, copy)) invalid('Undo history can hold only JSON that saves in full.')
    return copy
  } catch (cause) {
    if (cause instanceof CanvasEditError) throw cause
    throw Object.assign(editFault('history', 'Undo history can hold only JSON that saves in full.'), { cause })
  }
}

function validateActor(actor) {
  if (typeof actor !== 'string') invalid('The actor must be a string.')
}

function validateChanges(changes) {
  const seen = new Set()
  for (const kind of ['added', 'updated', 'removed']) {
    if (!object(changes) || !object(changes[kind])) invalid('A transaction needs added, updated and removed changes.')
    for (const [id, value] of Object.entries(changes[kind])) {
      if (seen.has(id)) invalid('A record can be in only one group of changes.')
      seen.add(id)
      const records = kind === 'updated' ? value : [value]
      if (!Array.isArray(records) || records.length !== (kind === 'updated' ? 2 : 1)) invalid('An updated record needs its value before and after.')
      if (records.some(record => !object(record) || record.id !== id || typeof record.typeName !== 'string')) invalid('A changed record must match its id.')
      if (kind === 'updated' && isEqual(records[0], records[1])) invalid('An update must change something.')
    }
  }
}

function copyHistory(history) {
  const next = copyJson(history ?? { actors: [] })
  if (!object(next) || !Array.isArray(next.actors)) invalid('Undo history needs a list of actors.')
  const actors = new Set()
  for (const entry of next.actors) {
    if (!object(entry)) invalid('An actor’s undo history is invalid.')
    validateActor(entry.actor)
    if (actors.has(entry.actor)) invalid('An actor’s undo history appears twice.')
    actors.add(entry.actor)
    if (!Array.isArray(entry.undo) || !Array.isArray(entry.redo) || entry.undo.length + entry.redo.length > HISTORY_LIMIT) {
      invalid('An actor’s undo history has an invalid length.')
    }
    for (const changes of [...entry.undo, ...entry.redo]) {
      validateChanges(changes)
      if (!changedIds(changes).length) invalid('Undo history cannot hold an empty transaction.')
    }
  }
  return next
}

function changedIds(changes) {
  return [...Object.keys(changes.added), ...Object.keys(changes.updated), ...Object.keys(changes.removed)]
}

/**
 * 只记调用方实际保存的变化；不读取或重算画板。首次传入 undefined 历史即可。
 * 历史格式为 { actors: [{ actor, undo: [changes], redo: [changes] }] }，栈尾为最近事务。
 * redo 存的是撤销实际产生的 changes，重做时将它倒放。空变化不算新编辑。
 */
export function recordCanvasTransaction(history, actor, changes) {
  validateActor(actor)
  const next = copyHistory(history)
  const transaction = copyJson(changes)
  validateChanges(transaction)
  if (!changedIds(transaction).length) return next
  let entry = next.actors.find(item => item.actor === actor)
  if (!entry) {
    entry = { actor, undo: [], redo: [] }
    next.actors.push(entry)
  }
  entry.undo.push(transaction)
  entry.undo = entry.undo.slice(-HISTORY_LIMIT)
  entry.redo = []
  return next
}

function assertCurrent(store, changes) {
  if (!object(store)) invalid('The board’s current snapshot is invalid.')
  for (const [id, record] of Object.entries(changes.added)) {
    if (!Object.hasOwn(store, id) || !isEqual(store[id], record)) cannotGoBack('recordChanged', [id])
  }
  for (const [id, [, record]] of Object.entries(changes.updated)) {
    if (!Object.hasOwn(store, id) || !isEqual(store[id], record)) cannotGoBack('recordChanged', [id])
  }
  for (const id of Object.keys(changes.removed)) {
    if (Object.hasOwn(store, id)) cannotGoBack('recordRecreated', [id])
  }
}

function assertRestoredIndices(store, changes, allowed) {
  const outside = new Map()
  for (const record of Object.values(store)) {
    if (record.typeName !== 'shape' || allowed.has(record.id)) continue
    if (!outside.has(record.parentId)) outside.set(record.parentId, new Map())
    outside.get(record.parentId).set(record.index, record.id)
  }
  const restored = [...Object.values(changes.removed), ...Object.values(changes.updated).map(([before]) => before)]
  for (const record of restored) {
    if (record.typeName !== 'shape') continue
    const otherId = outside.get(record.parentId)?.get(record.index)
    if (otherId) cannotGoBack('indexTaken', [record.id, otherId])
  }
}

function invert(snapshot, changes) {
  assertCurrent(snapshot?.store, changes)
  // Remove explicit bindings before replaying exact arrow records. Otherwise
  // deleting their targets would re-freeze terminals and alter replayed values.
  const ids = Object.keys(changes.added), bindings = ids.filter(id => snapshot.store[id]?.typeName === 'binding')
  // Restore shapes before deleting containers, so surviving children escape
  // cascade deletion. Relations are validated only after the whole batch.
  const commands = [
    ...(bindings.length ? [{ type: 'delete', ids: bindings }] : []),
    ...Object.values(changes.removed).map(record => ({ type: 'put', record })),
    ...Object.values(changes.updated).map(([record]) => ({ type: 'put', record })),
  ]
  const remaining = ids.filter(id => !bindings.includes(id))
  if (remaining.length) commands.push({ type: 'delete', ids: remaining })
  const result = executeCanvasTransaction(snapshot, commands)
  const allowed = new Set(changedIds(changes))
  if (changedIds(result.changes).some(id => !allowed.has(id))) cannotGoBack('reachesOthers', [])
  // 同时确认原事务的每条记录都准确回到旧值，防止级联删除波及应恢复的记录。
  assertCurrent(result.snapshot.store, {
    added: changes.removed,
    updated: Object.fromEntries(Object.entries(changes.updated).map(([id, [before, after]]) => [id, [after, before]])),
    removed: changes.added,
  })
  assertRestoredIndices(result.snapshot.store, changes, allowed)
  return result
}

function moveHistory(snapshot, history, actor, direction) {
  // What is said for each way, and where the step moves to.
  const [nothing, cannot, other] = direction === 'undo'
    ? ['history.nothingToUndo', 'history.cannotUndo', 'redo']
    : ['history.nothingToRedo', 'history.cannotRedo', 'undo']
  try {
    validateActor(actor)
    const next = copyHistory(history)
    const entry = next.actors.find(item => item.actor === actor)
    const transaction = entry?.[direction].at(-1)
    // Nothing left is not a conflict: a window shows nothing for it, as the old app does (#415).
    if (!transaction) throw editError(nothing, [], { code: 'history-empty' })
    const result = invert(snapshot, transaction)
    entry[direction].pop()
    entry[other].push(copyJson(result.changes))
    return { snapshot: result.snapshot, changes: result.changes, history: next }
  } catch (cause) {
    const code = cause.code === 'history-empty' ? cause.code : 'conflict'
    throw editError(cannot, [saidOf(cause)], { code, cause })
  }
}

/** 返回 { snapshot, changes, history }；没有可撤销的抛 history-empty，撤不了的抛 conflict（#415），所有输入保持不变。 */
export function undoCanvasTransaction(snapshot, history, actor) {
  return moveHistory(snapshot, history, actor, 'undo')
}

export function redoCanvasTransaction(snapshot, history, actor) {
  return moveHistory(snapshot, history, actor, 'redo')
}

/** 这位操作者还有没有可撤销、可重做的：{ undo, redo }，给它的撤销、重做按钮变灰用（#439）。 */
export function canvasHistoryLeft(history, actor) {
  const entry = history?.actors.find(item => item.actor === actor)
  return { undo: Boolean(entry?.undo.length), redo: Boolean(entry?.redo.length) }
}
