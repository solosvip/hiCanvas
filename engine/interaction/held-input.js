// What happens to input while a result is still to be seen, an undo, a command, a paste (#819,
// ADR 0026). Looking round the board never waits. Everything else meant for the board is kept in
// order and given to the editor once the result is there, or dropped altogether if that step failed.
//
// A press means what was under it when it was made. It is kept as a place on the board, moves as
// far as that object moved meanwhile, and goes, with everything after it, if the object is no
// longer there to be pressed.
import { react } from '@tldraw/state'
import { canvasToScreen, screenToCanvas } from '../../renderer/geometry.js'
import { normalizeInput } from './input.js'
import { canvasOwnsFocus } from './keyboard-input.js'
import { matchesCanvasShortcut, matchingCanvasShortcuts } from './shortcuts.js'
import { editFault } from '../words.js'

// More than this is not kept: some ten seconds of drawing.
export const MAX_HELD = 600
// From here on, moves that follow one another are kept as the last one alone.
const THINNED = 200
// How far outside an object a press still takes hold of it, on the screen: its handles.
const HANDLE = 12
const VIEW_KEYS = ['space', 'camera-zoom', 'camera-view', 'zoom-hold', 'zoom-release']
const OWN_KEYS = ['theme-toggle', 'grid-toggle', 'focus-toggle', 'shortcuts-dialog']
const NOTHING = Object.freeze({ x: 0, y: 0 })

// What the host is told at once of a kept key, so the browser does not act on it too. Its own,
// ⌘R or ⌘Q, stay its own.
export const acknowledgement = input => !(input.metaKey || input.ctrlKey) || matchingCanvasShortcuts(input).length > 0

export function createHeldInput({ session, read, pick, boundsOf, navigation, minimap, clipboard }) {
  let queue = [], press = null, said = null, replaying = false, disposed = false, timer = null
  // Behind kept input a copy is waited for too: a paste asked while it runs would be refused.
  const busy = () => session.state.get().isBlocked || read().clipboardBusy && (queue.length > 0 || clipboard.unsettled())
  const keyed = input => input.type.startsWith('key_')
  const pointed = input => input.type.startsWith('pointer_')
  // Whether the input only looks round the board.
  const looks = input => input.type === 'wheel' || input.target === 'minimap'
    // The laser draws nothing on the board: it never waits either.
    || pointed(input) && (input.button === 1 || Boolean(input.buttons & 4) || Boolean(read().temporaryTool) || ['hand', 'laser'].includes(read().toolId))
    || keyed(input) && VIEW_KEYS.some(id => matchesCanvasShortcut(id, input))
  // Whether a key is the board's to act on: not typed into a field, nor a focused button's own.
  function boardKey(input) {
    const context = read().inputContext
    if (input.isComposing || input.keyCode === 229 || !canvasOwnsFocus(context)) return false
    return context.owner === 'canvas' || !['Enter', ' ', 'Tab'].includes(input.key) && !input.key.startsWith('Arrow')
  }
  // Whether the input goes to the editor now all the same.
  const passes = input => looks(input) || input.type === 'frame' || input.type === 'pointer_leave'
    || input.type === 'pointer_move' && !input.buttons && !press
    || keyed(input) && (!boardKey(input) || OWN_KEYS.some(id => matchesCanvasShortcut(id, input))
      // The runtime keeps undo and redo in their turn itself; behind kept input they wait with it.
      || matchesCanvasShortcut('history', input) && !queue.length && !(read().clipboardBusy && clipboard.unsettled())
      // Escape gives up a paste or a cut that has not reached the board.
      || matchesCanvasShortcut('escape', input) && !session.state.get().isBlocked)

  const toBoard = point => screenToCanvas(point, read().camera)
  const under = point => pick.at(toBoard(point), read())?.object ?? null
  // What a press is on: the object there, else the chosen one whose handles it is by.
  function aim(point) {
    const id = under(point)
    if (id) return { id, sure: true, at: boundsOf(id) }
    const { x, y } = toBoard(point), reach = HANDLE / read().camera.z
    const near = read().selectedIds.find(chosen => {
      const box = boundsOf(chosen)
      return box && x >= box.x - reach && y >= box.y - reach && x <= box.x + box.w + reach && y <= box.y + box.h + reach
    })
    return near ? { id: near, sure: false, at: boundsOf(near) } : { id: null, sure: true }
  }
  // The kept input as it is to be given now; null when what it was made on is gone.
  function moved({ input, board, camera, on }) {
    if (!board) return input
    if (on && input.type === 'pointer_down') {
      const now = on.id && boundsOf(on.id)
      if (on.id && !now) return null
      on.by = now ? { x: now.x - on.at.x, y: now.y - on.at.y } : NOTHING
    }
    const by = on?.by || NOTHING
    // Untouched where nothing moved: a round trip through the camera may be off by a hair.
    const still = camera === read().camera && !by.x && !by.y
    const point = still ? input.point : canvasToScreen({ x: board.x + by.x, y: board.y + by.y }, read().camera)
    if (on?.sure && input.type === 'pointer_down' && under(point) !== on.id) return null
    return { ...input, point }
  }

  function drop() {
    for (const item of queue) item.settle?.(null)
    queue = []
    press = null
  }
  // What was wrong before anything was kept: anything said from then on means the step failed.
  function keep(item) {
    if (!queue.length) said = [session.state.get().lastError, read().lastError]
    queue.push(item)
    wake()
  }
  function failed() {
    const runtime = session.state.get(), now = runtime.lastError, own = read().lastError
    // Unsaved for lack of an answer is still on the board: nothing went from under the person.
    const unsaved = runtime.pending?.reason === 'unsaved' && now === runtime.pending.error
    return Boolean(now && now !== said[0] && !unsaved || own && own !== said[1])
  }
  // In a task of its own: whatever follows from the result (what undo chose again, an error to
  // say) is done first.
  function wake() {
    if (timer === null && !disposed && queue.length && !busy()) timer = setTimeout(drain, 0)
  }
  let run = null
  function drain() {
    timer = null
    while (!disposed && queue.length && !busy()) {
      if (failed()) return drop()
      const item = queue.shift()
      replaying = true
      try {
        if (item.act) item.settle(item.act())
        else {
          const input = moved(item)
          if (!input) return drop()
          run(input)
        }
      // The editor has said what went wrong.
      } catch { return drop() } finally { replaying = false }
      // A text editor opened by what was replayed: keys pressed at the board are not its words,
      // nor may they act on what it edits.
      if (read().textEditing) queue = queue.filter(other => !other.input || !keyed(other.input))
    }
  }
  const stop = react('held input', () => { if (!busy()) wake() })

  function later(act) {
    return new Promise(resolve => keep({ act, settle: resolve }))
  }
  // Keeps one input. The host's acknowledgement of a key is given now: it cannot wait.
  function take(input) {
    const ack = keyed(input) ? acknowledgement(input) : undefined
    if (queue.length >= MAX_HELD) {
      drop()
      return ack
    }
    const item = { input }
    if (input.point) {
      if (input.type === 'pointer_down') press = { ...aim(input.point), pointerId: input.pointerId }
      // A right press's menu goes where the press does.
      Object.assign(item, { board: toBoard(input.point), camera: read().camera, on: input.type === 'wheel' ? null : press })
    }
    const last = queue.at(-1)?.input
    const thin = queue.length > THINNED && input.type === 'pointer_move' && last?.type === 'pointer_move' && last.pointerId === input.pointerId
    if (thin) queue[queue.length - 1] = item
    else keep(item)
    if (input.type === 'pointer_up' || input.type === 'pointer_cancel') press = null
    return ack
  }

  const holding = () => !disposed && !replaying && (queue.length > 0 || busy())
  // A press given late keeps to where its object went until it is let go.
  function followed(value, input) {
    if (input.type === 'pointer_down' && !queue.length) press = null
    if (!press || queue.length || !pointed(input) || input.pointerId !== press.pointerId) return value
    const { by } = press, { z } = read().camera
    if (input.type === 'pointer_up' || input.type === 'pointer_cancel') press = null
    return by && input.point ? { ...value, point: { x: input.point.x + by.x * z, y: input.point.y + by.y * z } } : value
  }

  return {
    // For input the editor put by itself, the rest of an end of text editing: in its turn behind
    // what is kept, else straight to `go`.
    through: (input, go) => holding() ? take(input) : go(input),
    // What the editor does with an input it is given while a result is still to be seen.
    blocked(input, tool, laserTool) {
      // Laser owns no document gesture: a pending undo must not swallow its input, leaving a
      // permanently held session overlay.
      if (tool === laserTool && (pointed(input) || input.type === 'key_down' && matchesCanvasShortcut('escape', input))) return tool.dispatch(input)
      if (minimap.handle(input)) {
        navigation.finishFrame()
        return keyed(input) ? true : undefined
      }
      if (input.type !== 'frame' && !looks(input)) return
      const routed = navigation.handle(input)
      if (!routed.handled && pointed(input) && read().toolId === 'hand') tool.dispatch(input)
      navigation.finishFrame()
      return keyed(input) ? routed.handled : undefined
    },
    // The editor's public face with the keeping in front of it.
    wrap(api) {
      let latest = 0
      run = input => Promise.resolve(api.dispatch({ ...input, time: latest, eventTime: input.eventTime ?? input.time })).catch(() => {})
      // Asked for by a button: in its turn behind what is kept.
      const inTurn = act => (...args) => queue.length ? later(() => act(...args)) : act(...args)
      return Object.freeze({
        ...api,
        dispatch(value) {
          if (disposed) return api.dispatch(value)
          const input = normalizeInput(value)
          if (input.time < latest) throw editFault('input', 'Input time must never go back.')
          latest = input.time
          if (!holding() || passes(input)) return api.dispatch(followed(value, input))
          // Which keys are held is followed also for what is kept.
          clipboard.observeKeys(input)
          return take(input)
        },
        navigate(action, point, time) {
          if (time > latest) latest = time
          return api.navigate(action, point, time)
        },
        undo: inTurn(api.undo),
        redo: inTurn(api.redo),
        beginToolDrag: inTurn(api.beginToolDrag),
        setTool(id) {
          if (!queue.length) return api.setTool(id)
          later(() => api.setTool(id))
          return true
        },
        // For what the host was handed and cannot be asked for again, a paste.
        isHolding: holding,
        later,
        dispose() {
          disposed = true
          stop()
          clearTimeout(timer)
          drop()
          api.dispose()
        },
      })
    },
  }
}
