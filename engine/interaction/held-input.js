// What happens to input while a result is still to be seen, an undo, a command, a paste, the words
// of a text edit being saved (#819, ADR 0026). Looking round the board never waits. Everything else meant for the board is kept in
// order and given to the editor once the result is there, or dropped altogether if that step failed.
// Where a press that was kept lands is held-press.js's.
import { react } from '@tldraw/state'
import { createHeldPresses } from './held-press.js'
import { normalizeInput } from './input.js'
import { canvasOwnsFocus, checkedInputContext } from './keyboard-input.js'
import { matchesCanvasShortcut, matchingCanvasShortcuts } from './shortcuts.js'
import { editError, editFault } from '../words.js'

// More than this is not kept: half a minute of drawing with a 120 Hz pointer. Nothing kept is
// thinned: a stroke or the eraser's way with moves left out would be another.
const MAX_HELD = 4000
// The longest the page is held up at a stretch while what was kept is given, in milliseconds.
const SLICE = 50
const VIEW_KEYS = ['space', 'camera-zoom', 'camera-view', 'zoom-hold', 'zoom-release']
const OWN_KEYS = ['theme-toggle', 'grid-toggle', 'focus-toggle', 'shortcuts-dialog']
const CLIPBOARD_KEYS = ['action-copy', 'action-cut', 'action-paste']

// What the host is told at once of a kept key, so the browser does not act on it too. Its own,
// ⌘R or ⌘Q, stay its own.
const acknowledgement = input => !(input.metaKey || input.ctrlKey) || matchingCanvasShortcuts(input).length > 0

export function createHeldInput({ session, read, change, report, pick, boundsOf, navigation, minimap, clipboard }) {
  let queue = [], press = null, said = null, replaying = false, disposed = false, timer = null
  // Whether a stretch is being given, whether there was too much to keep, and the pointer of a
  // kept press that has been given and not yet let go.
  let draining = false, full = false, given = null
  // The press that went straight to the view: the rest of it goes the same way, whatever was
  // kept meanwhile, or a laser's line would stay on the board.
  let looking = null
  const { aim, place, moved } = createHeldPresses({ read, pick, boundsOf })
  // While a text edit is being saved, and whether a key ended it. And who waits for the queue to empty.
  let finishing = null, waiting = []
  // Behind kept input a copy is waited for too: a paste asked while it runs would be refused.
  const busy = () => finishing !== null || session.state.get().isBlocked
    || read().clipboardBusy && (queue.length > 0 || clipboard.unsettled())
  const keyed = input => input.type.startsWith('key_')
  const pointed = input => input.type.startsWith('pointer_')
  // Whether the input only looks round the board.
  const looks = input => input.type === 'wheel' || input.target === 'minimap'
    || pointed(input) && (input.type !== 'pointer_down' && input.pointerId === looking
      // Nothing gets between the parts of a press that is being given.
      || given === null && (input.button === 1 || Boolean(input.buttons & 4) || Boolean(read().temporaryTool)
        // The hand and the laser change nothing on the board. Behind kept input they wait: it
        // may hold the change of tool that makes this press something else.
        || !queue.length && ['hand', 'laser'].includes(read().toolId)))
    || keyed(input) && (VIEW_KEYS.some(id => matchesCanvasShortcut(id, input)) || matchesCanvasShortcut('pan-key-gate', input, read()))
  // Whether a key is the board's to act on: not typed into a field, nor a focused button's own.
  function boardKey(input) {
    const context = read().inputContext
    if (input.isComposing || input.keyCode === 229) return false
    // After a key that ended a text edit every key is the board's; after a press, only once the
    // keys have left the words: typing that goes on there must not come back as shortcuts.
    if (finishing?.byKey) return true
    if (!canvasOwnsFocus(context)) return false
    return context.owner === 'canvas' || !['Enter', ' ', 'Tab'].includes(input.key) && !input.key.startsWith('Arrow')
  }
  // Whether the input goes to the editor now all the same.
  const passes = input => looks(input) || input.type === 'frame' || input.type === 'pointer_leave'
    || input.type === 'pointer_move' && !input.buttons && !press && given === null
    || keyed(input) && (!boardKey(input) || OWN_KEYS.some(id => matchesCanvasShortcut(id, input))
      // The runtime keeps undo and redo in their turn itself; behind kept input, or words being
      // saved, they wait with the rest.
      || !finishing && (matchesCanvasShortcut('history', input) && !queue.length && !(read().clipboardBusy && clipboard.unsettled())
        // Escape gives up a paste or a cut that has not reached the board.
        || matchesCanvasShortcut('escape', input) && !session.state.get().isBlocked && given === null))

  function emptied() {
    if (!queue.length) for (const done of waiting.splice(0)) done()
  }
  function drop() {
    for (const item of queue) item.settle?.(null)
    queue = []
    press = null
    // A press half given is given up, not left down.
    if (given !== null) {
      const pointerId = given
      given = null
      run({ type: 'pointer_cancel', time: 0, pointerId })
    }
    emptied()
  }
  // What was wrong before anything was kept: anything said from then on means the step failed.
  function keep(item, first = false) {
    if (!queue.length) said = [session.state.get().lastError, read().lastError]
    if (first) queue.unshift(item)
    else queue.push(item)
    wake()
  }
  function failed() {
    const runtime = session.state.get(), now = runtime.lastError, own = read().lastError
    // Unsaved for lack of an answer is still on the board: nothing went from under the person.
    const unsaved = runtime.pending?.reason === 'unsaved' && now === runtime.pending.error
    return Boolean(now && now !== said[0] && !unsaved || own && own !== said[1])
  }
  // Nothing is given while the view is being moved: a kept press would be taken for a pan.
  const paused = () => busy() || looking !== null || Boolean(read().temporaryTool)
  // In a task of its own: whatever follows from the result (what undo chose again, an error to
  // say) is done first.
  function wake() {
    if (!busy()) full = false
    if (timer === null && !draining && !disposed && queue.length && !paused()) timer = setTimeout(drain, 0)
  }
  // A kept key was the board's when it was pressed: where the focus has gone since says nothing
  // of it.
  function atTheBoard(act) {
    const context = read().inputContext
    if (canvasOwnsFocus(context)) return act()
    const board = checkedInputContext()
    change({ inputContext: board })
    try { return act() } finally { if (read().inputContext === board) change({ inputContext: context }) }
  }
  let run = null
  // Gives one kept input or does one kept act; false when the rest is to be dropped with it.
  function give(item) {
    replaying = true
    try {
      if (item.act) {
        item.settle(item.act())
        return true
      }
      const input = moved(item)
      if (!input) return false
      if (keyed(input)) atTheBoard(() => run(input))
      else run(input)
      if (input.type === 'pointer_down') given = input.pointerId
      else if (['pointer_up', 'pointer_cancel'].includes(input.type) && input.pointerId === given) given = null
      return true
    // The editor has said what went wrong.
    } catch { item.settle?.(null); return false } finally { replaying = false }
  }
  function drain() {
    timer = null
    const until = performance.now() + SLICE
    let dragging = false
    draining = true
    try {
      while (!disposed && queue.length && !paused()) {
        // A stretch ends between presses, or in the middle of a drag: a frame that came between a
        // press and its release would take a click for a long press.
        if (performance.now() >= until && (given === null || dragging && queue[0].input?.type === 'pointer_move')) break
        if (failed()) return drop()
        const item = queue.shift()
        // A key pressed at the board is neither the words of a text editor that what was given has
        // opened, nor may it act on what that edits.
        if (item.input && keyed(item.input) && read().textEditing) continue
        dragging = item.input?.type === 'pointer_move'
        if (!give(item)) return drop()
      }
    } finally { draining = false }
    // What is left, after the page has had its turn.
    wake()
    emptied()
  }
  // A reaction hears only what it has read, and paused() may answer from a plain value first.
  const stop = react('held input', () => {
    session.state.get()
    read()
    wake()
  })

  function later(act) {
    return new Promise(resolve => keep({ act, settle: resolve }))
  }
  // Keeps one input. The host's acknowledgement of a key is given now: it cannot wait.
  function take(input) {
    const ack = keyed(input) ? acknowledgement(input) : undefined
    // Once there was too much, nothing more is kept until the result is there: what comes after
    // what was dropped may have been meant for it.
    if (full) return ack
    if (queue.length >= MAX_HELD) {
      full = true
      drop()
      report(editError('held.overflow', [], { code: 'limit' }))
      return ack
    }
    if (input.type === 'pointer_down') press = { ...aim(input.point), pointerId: input.pointerId }
    // A right press's menu goes where the press does.
    keep(input.point ? place(input, input.type === 'wheel' ? null : press) : { input })
    if (input.type === 'pointer_up' || input.type === 'pointer_cancel') press = null
    return ack
  }

  // The words of a text edit are being saved: what is done meanwhile comes after that, `first`,
  // the press that ended the edit, before anything else. Resolves once that has all been given.
  function finishText(saving, first) {
    if (finishing || disposed) return saving
    finishing = { byKey: !first }
    // afterText: whatever there was to grab of the object was not there for this press.
    if (first) keep(place({ ...first, afterText: true }, null), true)
    const end = saved => {
      finishing = null
      if (saved) wake()
      else drop()
    }
    return saving.then(async saved => {
      end(saved)
      if (queue.length) await new Promise(done => waiting.push(done))
      return saved
    }, error => {
      end(false)
      throw error
    })
  }

  const holding = () => !disposed && !replaying && (queue.length > 0 || busy())
  // While something is still being copied the board goes on, but nothing else gets to the clipboard: it would be
  // refused, and what a second copy or a paste was meant to do lost (#835).
  const copying = () => !disposed && !replaying && Boolean(read().clipboardBusy)
  const waitsForCopy = input => keyed(input) && copying() && CLIPBOARD_KEYS.some(id => matchesCanvasShortcut(id, input))
  // A press given late keeps to where its object went until it is let go.
  function followed(value, input) {
    if (input.type === 'pointer_down' && !queue.length) press = null
    if (!press || queue.length || !pointed(input) || input.pointerId !== press.pointerId) return value
    const { by } = press, { z } = read().camera
    if (input.type === 'pointer_up' || input.type === 'pointer_cancel') press = null
    return by && input.point ? { ...value, point: { x: input.point.x + by.x * z, y: input.point.y + by.y * z } } : value
  }

  // Given to the editor at once; the press that only looks is remembered until it is let go.
  function direct(value, input, go) {
    if (input.type === 'pointer_down') looking = looks(input) ? input.pointerId : input.pointerId === looking ? null : looking
    const result = go(followed(value, input))
    if (pointed(input) && ['pointer_up', 'pointer_cancel'].includes(input.type)) {
      if (input.pointerId === given) given = null
      if (input.pointerId === looking) {
        looking = null
        wake()
      }
    }
    return result
  }

  return {
    finishText,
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
          // A new press of a pointer whose release was never heard: the old press is over.
          if (input.type === 'pointer_down') {
            if (input.pointerId === looking) looking = null
            if (input.pointerId === given && !queue.length) given = null
          }
          if (!holding() && !waitsForCopy(input) || passes(input)) return direct(value, input, api.dispatch)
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
        isHolding: holding,
        // For what the host was handed and cannot be asked for again, a paste or a menu's copy or cut: whether it
        // waits here. In a field of the page it is the field's (#835).
        holdsClipboard: () => (holding() || copying()) && boardKey({ key: 'v' }),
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
