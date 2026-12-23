// An in-memory service for saves that stack (#805): every write waits until the test lets it
// through, and can then be refused, left unanswered, or find that someone else wrote first.
import { createCanvasSnapshot } from '../../model/index.js'
import {
  executeCanvasCommands, recordCanvasTransaction, undoCanvasTransaction, redoCanvasTransaction,
  canvasHistoryLeft, assertRecordBasis, getRecordDependencies,
} from '../../engine/index.js'
import { shape, unreachable } from './editor-session-fixture.mjs'

export const ME = 'ui:stacking'
export const board = names => executeCanvasCommands(createCanvasSnapshot(), names.map((name, i) => shape(name, { x: i * 200, y: 0 }))).snapshot

// Waits until every queued microtask has had its turn.
export const settle = () => new Promise(resolve => setImmediate(resolve))

export function stackingHost(snapshot, { normalise } = {}) {
  let current = snapshot, sequence = 0, history
  const listeners = new Set(), accepted = [], waiting = []
  const state = () => ({ snapshot: current, revision: `v${sequence}`, history: canvasHistoryLeft(history, ME) })
  function apply(actor, result) {
    if (normalise) {
      for (const [id, record] of Object.entries(result.snapshot.store)) if (result.changes.added[id] || result.changes.updated[id]) normalise(record)
    }
    current = result.snapshot
    sequence++
    const { added, updated, removed } = result.changes
    const records = Object.values(current.store).filter(record => added[record.id] || updated[record.id])
    accepted.push({ actor, records, removed: Object.keys(removed) })
    // As the real service does, every save is announced, the editor's own included.
    for (const listener of [...listeners]) listener()
    // With what it changed, as the real service answers a write.
    return structuredClone({ ...state(), changes: result.changes })
  }
  function write({ expectedRevision, commands, actor, recordBasis }) {
    if (recordBasis !== undefined) assertRecordBasis(current, recordBasis, getRecordDependencies(current, commands))
    else if (expectedRevision !== `v${sequence}`) throw Object.assign(new Error('版本已变化。'), { code: 'conflict' })
    const result = executeCanvasCommands(current, commands)
    history = recordCanvasTransaction(history, actor, result.changes)
    return apply(actor, result)
  }
  function step(direction, { expectedRevision, actor }) {
    if (expectedRevision !== `v${sequence}`) throw Object.assign(new Error('版本已变化。'), { code: 'conflict' })
    const result = (direction === 'undo' ? undoCanvasTransaction : redoCanvasTransaction)(current, history, actor)
    history = result.history
    return apply(actor, result)
  }
  // Held until the test releases it; `fate` says what becomes of it then.
  const held = run => new Promise((resolve, reject) => waiting.push(fate => {
    try {
      if (fate === 'refused') throw Object.assign(new Error('服务端拒收'), { code: 'invalid-input' })
      if (fate === 'unanswered') throw unreachable()
      const reply = run()
      if (fate === 'lost') throw unreachable()
      resolve(reply)
    } catch (error) { reject(error) }
  }))
  return {
    accepted,
    current: () => current,
    depth: () => history?.actors.find(item => item.actor === ME)?.undo.length ?? 0,
    get held() { return waiting.length },
    // Lets the oldest held write through; false when none is held.
    async release(fate) {
      await settle()
      const next = waiting.shift()
      if (!next) return false
      next(fate)
      await settle()
      return true
    },
    async remote(commands) {
      write({ expectedRevision: `v${sequence}`, commands, actor: 'remote' })
      await settle()
    },
    transport: {
      async read() { return structuredClone(state()) },
      commit: request => held(() => write(request)),
      undo: request => held(() => step('undo', request)),
      redo: request => held(() => step('redo', request)),
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    },
  }
}
