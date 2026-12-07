import { reverseRecordsDiff } from '@tldraw/store'
import { MAX_TRANSACTION_COMMANDS } from '../execute.js'
import { CanvasEditError } from '../errors.js'
import { editFault } from '../words.js'
import { commandHandlers } from '../commands/index.js'
import { validateRelationships } from '../relationships.js'
import { netChanges } from './changes.js'
import { reconcileGroups, previousRecords } from '../group-consistency.js'
import { reconcileArrows } from '../arrow-layers.js'

/**
 * Store.atomic 只负责批处理；这里在同一批次内明确倒放失败帧。
 * bulk put 拆成单条 Store.put：每个已写值都有差异日志，后条校验失败也能完整回滚。
 * 不复制文档；日志、命令和返回值只包含本帧碰过的数据。
 */
export function executeLiveCommands(store, pageId, commands) {
  if (!Array.isArray(commands) || !commands.length || commands.length > MAX_TRANSACTION_COMMANDS) {
    throw editFault('runtime', `A batch needs 1 to ${MAX_TRANSACTION_COMMANDS} operations.`)
  }
  const input = structuredClone(commands)
  const bound = new Map()
  const commandStore = new Proxy(store, {
    get(target, key) {
      if (key === 'put') return records => { for (const record of records) target.put([record]) }
      const value = Reflect.get(target, key, target)
      if (typeof value !== 'function') return value
      // Bound once: what runs over many records reads through here each time.
      if (!bound.has(key)) bound.set(key, value.bind(target))
      return bound.get(key)
    },
  })
  const results = []
  let failure
  const changes = store.extractingChanges(() => store.atomic(() => {
    const journal = []
    const stop = store.addHistoryInterceptor(entry => journal.push(entry.changes))
    try {
      for (const command of input) {
        const handler = command && Object.hasOwn(commandHandlers, command.type) && commandHandlers[command.type]
        if (!handler) throw editFault('runtime', 'Unknown board operation.')
        results.push(handler(commandStore, command) ?? null)
      }
      // As the host finalizes a commit: a bound arrow is shown in its layer at once (#295).
      reconcileArrows(commandStore, journal)
      const grouped = journal.length
      reconcileGroups(commandStore, journal.flatMap(previousRecords))
      reconcileArrows(commandStore, journal.slice(grouped))
      validateRelationships(store, pageId)
    } catch (error) {
      stop()
      store.applyDiff(reverseRecordsDiff(netChanges(journal)), { runCallbacks: false })
      failure = error
    } finally { stop() }
  }, false))
  if (failure) {
    if (failure instanceof CanvasEditError) throw failure
    throw new CanvasEditError(String(failure.message || failure).split('\n')[0], 'invalid-input', { cause: failure })
  }
  return { changes: structuredClone(netChanges([changes])), results: structuredClone(results) }
}
