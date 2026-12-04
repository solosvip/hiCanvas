import { executeCanvasCommands, assertRecordBasis, getRecordDependencies, recordCanvasTransaction, undoCanvasTransaction, redoCanvasTransaction } from '../../engine/index.js'

// Used only by the original fixture/gallery preview. Persistent editing uses the product's
// channel (src/new-editor/channel.js) on the isolated HTTP host (#405).
export function memoryTransport(snapshot) {
  let saved = snapshot, revision = 0, history, commitCalls = 0
  const read = async () => ({ snapshot: saved, revision: String(revision) })
  const accept = result => { saved = result.snapshot; revision++; return { ...result, revision: String(revision) } }
  const check = expected => { if (expected !== String(revision)) throw Object.assign(new Error('合成画板版本已改变。'), { code: 'conflict' }) }
  const moveHistory = (move, { expectedRevision, actor }) => {
    check(expectedRevision)
    const result = move(saved, history, actor)
    history = result.history
    return accept(result)
  }
  return {
    read, subscribe: () => () => {}, getCommitCount: () => commitCalls,
    async commit({ expectedRevision, commands, actor, recordBasis }) {
      commitCalls++
      if (typeof expectedRevision !== 'string' || !expectedRevision) throw new Error('写入需要版本。')
      if (recordBasis === undefined) check(expectedRevision)
      else assertRecordBasis(saved, recordBasis, getRecordDependencies(saved, commands))
      const result = executeCanvasCommands(saved, commands)
      history = recordCanvasTransaction(history, actor, result.changes)
      return accept(result)
    },
    undo: request => moveHistory(undoCanvasTransaction, request),
    redo: request => moveHistory(redoCanvasTransaction, request),
  }
}
