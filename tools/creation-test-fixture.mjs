import { createCanvasSnapshot } from '../model/index.js'
import {
  assertRecordBasis, getRecordDependencies, createCanvasInteraction, canvasToolRegistry, createEditorSession, executeCanvasCommands, recordCanvasTransaction,
  undoCanvasTransaction, redoCanvasTransaction, canvasHistoryLeft,
} from '../engine/index.js'

// An in-memory host boundary, using the same public command/history contracts
// as HTTP. Tests drive the public interaction API and inspect saved records.
export async function creationFixture({ commands = [], beforeCommit, beforeStep, ...options } = {}) {
  const initial = commands.length ? executeCanvasCommands(createCanvasSnapshot(), commands).snapshot : createCanvasSnapshot()
  let current = initial, revision = 0, history, time = 0
  const commits = []
  const accept = result => { current = result.snapshot; return { ...result, revision: String(++revision) } }
  // As the service answers the editor: what it has left to undo and redo (#439).
  const left = actor => canvasHistoryLeft(history, actor)
  const session = await createEditorSession({ actor: 'creator', transport: {
    read: async ({ actor } = {}) => ({ snapshot: current, revision: String(revision), ...(actor && { history: left(actor) }) }), subscribe: () => () => {},
    commit: async request => {
      commits.push(structuredClone(request))
      await beforeCommit?.(request)
      // Same order as the host: a record basis replaces the whole-board check.
      if (request.recordBasis) assertRecordBasis(current, request.recordBasis, getRecordDependencies(current, request.commands))
      else if (request.expectedRevision !== String(revision)) throw Object.assign(new Error('Synthetic revision conflict'), { code: 'conflict' })
      const result = executeCanvasCommands(current, request.commands)
      history = recordCanvasTransaction(history, request.actor, result.changes)
      return { ...accept(result), history: left(request.actor) }
    },
    undo: async ({ actor }) => {
      await beforeStep?.()
      const result = undoCanvasTransaction(current, history, actor)
      history = result.history
      return { ...accept(result), history: left(actor) }
    },
    redo: async ({ actor }) => {
      await beforeStep?.()
      const result = redoCanvasTransaction(current, history, actor)
      history = result.history
      return { ...accept(result), history: left(actor) }
    },
  } })
  const interaction = createCanvasInteraction({ session, toolIds: Object.keys(canvasToolRegistry), viewport: { w: 1280, h: 800 }, edgeScrolling: false, ...options })
  const pointer = (type, x, y, extra = {}) => interaction.dispatch({ type: `pointer_${type}`, time: ++time, point: { x, y }, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'up' ? 0 : 1, pressure: .5, ...extra })
  const key = (key, extra = {}, type = 'key_down') => interaction.dispatch({ type, time: ++time, key, ...extra })
  return {
    initial, session, interaction, commits, pointer, key,
    menu: (x, y) => interaction.dispatch({ type: 'context_menu', time: ++time, point: { x, y } }),
    click: async (x, y, extra) => { pointer('down', x, y, extra); return pointer('up', x, y, extra) },
    // Clicks this far apart are not the two of a double click.
    wait: (ms = 1000) => { time += ms },
    // A frame from the host, ms after the last input.
    frame: (ms = 0) => { time += ms; return interaction.dispatch({ type: 'frame', time }) },
    current: () => current,
    shapes: () => Object.values(current.store).filter(record => record.typeName === 'shape').sort((a,b) => a.index < b.index ? -1 : a.index > b.index ? 1 : 0),
    previewShapes: () => session.store.allRecords().filter(record => record.typeName === 'shape'),
    remote: async (commands, refresh = true) => { current = executeCanvasCommands(current, commands).snapshot; revision++; if (refresh) await session.refresh() },
    close: () => { interaction.dispose(); session.dispose() },
  }
}
