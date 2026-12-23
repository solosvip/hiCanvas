// The keys of the interface itself, asked before the board is given a key: true for one taken here.
const writing = target => Boolean(target?.closest?.('input, textarea, [contenteditable]:not([contenteditable="false"])'))
const inside = target => Boolean(target?.closest?.('[role="menu"], [role="dialog"][aria-modal="true"], [role="listbox"], .ui-dialog'))
const ways = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const tools = new Set(['v', 'h', 'd', 'b', 'x', 'e', 'k', 'r', 'o', 'g', 'f', 't', 'n', 'l'])

export function createKeys(studio) {
  const { ui, marks } = studio
  const take = event => {
    event.preventDefault()
    event.stopPropagation()
    return true
  }
  // A seal that has the keys: moved, opened, taken away. The board, whose chosen picture they would go to, does not
  // hear of these.
  const sealed = (event, mark, board) => {
    const way = ways[event.key]
    ui.active.set(mark.id)
    if (way)
      marks.nudge(
        mark.id,
        way.map(n => n * (event.shiftKey ? 40 : 8)),
      )
    else if (event.key === 'Enter') studio.openQuick(mark.shapeId, mark.id)
    else if (event.key !== ' ') {
      void marks.remove([mark.id])
      board.focus()
    }
    return take(event)
  }
  return event => {
    const board = studio.here(),
      key = event.key.toLowerCase(),
      mod = event.metaKey || event.ctrlKey
    if (!board || event.isComposing || event.keyCode === 229) return false
    if ((inside(event.target) && !event.target.closest('.st-quick')) || ui.dialog.get() || ui.show.get()) return false
    const onBoard = !event.target?.closest?.('.st-root') || event.target.closest('.st-marks')
    if (mod && event.altKey && event.code === 'Slash') {
      ui.dialog.set({ name: 'shortcuts' })
      return take(event)
    }
    if (mod && !event.altKey) {
      if (key === 'j' && !event.shiftKey) {
        if (ui.agent.get()) {
          ui.agent.set(false)
          board.focus()
        } else studio.talk()
        return take(event)
      }
      if (key === 'f' && !event.shiftKey) {
        ui.layers.set(true)
        ui.tab.set('layers')
        ui.finding.set(Date.now())
        return take(event)
      }
      if (key === ',') {
        ui.dialog.set({ name: 'settings', tab: 'general' })
        return take(event)
      }
      if (key === 'e' && event.shiftKey) {
        if (board.interaction.state.get().hasContent) ui.dialog.set({ name: 'export' })
        return take(event)
      }
      if (key === 'c' && event.shiftKey && !event.repeat && onBoard) {
        void studio.act('copy-as-png')
        return take(event)
      }
      if (key === 'enter' && event.shiftKey) {
        const seal = event.target?.closest?.('[data-mark]')
        if (!seal) return false
        seal.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
        return take(event)
      }
      // There is no web page to put in here yet: its key does nothing rather than something unseen.
      if (key === 'i' && !event.shiftKey) return take(event)
      return false
    }
    // A mark being moved is put back wherever the keys are, in the message too.
    if (event.key === 'Escape' && marks.moving.get()) {
      marks.moving.set(null)
      ui.region.set(null)
      return take(event)
    }
    if (writing(event.target)) return false
    if (event.altKey && event.code === 'KeyL') {
      ui.tab.set('layers')
      ui.layers.turn()
      // Opened by its key the list has the keys; shut, the board has them again.
      if (ui.layers.get()) ui.entering.set(Date.now())
      else board.focus()
      return take(event)
    }
    if (event.altKey || mod) return false
    if (event.key === '?') {
      ui.dialog.set({ name: 'shortcuts' })
      return take(event)
    }
    if (event.key === 'Escape') {
      if (ui.quick.get()) {
        studio.closeQuick()
        return take(event)
      }
      if (ui.active.get() && onBoard) {
        ui.active.set(null)
        board.focus()
        return take(event)
      }
      if (ui.marking.get()) {
        studio.setMarking(false)
        return take(event)
      }
      return false
    }
    const { textEditing, croppingId, mode, selectedIds } = board.interaction.state.get()
    if (textEditing || croppingId) return false
    if (!event.shiftKey && key === 'c' && !event.repeat) {
      studio.setMarking(!ui.marking.get())
      return take(event)
    }
    const seal = !mod && !event.altKey && marks.get(event.target?.closest?.('.st-marks [data-mark]')?.dataset.mark)
    if (seal && (ways[event.key] || ['Enter', ' ', 'Backspace', 'Delete'].includes(event.key))) return sealed(event, seal, board)
    if (ui.marking.get() && onBoard && event.key === 'Enter') {
      if (!event.repeat) void marks.add(marks.middle(), { keyed: true })
      return take(event)
    }
    if (ui.marking.get() && tools.has(key)) {
      studio.setMarking(false)
      return false
    }
    if (!onBoard) return false
    if (key === 'a' && !event.shiftKey && !event.repeat && mode === 'idle') {
      studio.setMarking(false)
      studio.closeQuick({ stay: true })
      void board.makeAi('ai-image')
      return take(event)
    }
    const active = ui.active.get() && marks.get(ui.active.get())
    if (event.key === 'Tab' && !event.shiftKey && mode === 'idle') {
      if (active) {
        studio.openQuick(active.shapeId, active.id)
        return take(event)
      }
      if (selectedIds.length === 1 && board.picture(selectedIds[0])) {
        studio.openQuick(selectedIds[0])
        return take(event)
      }
    }
    if (active && ['Backspace', 'Delete'].includes(event.key)) {
      void marks.remove([active.id])
      return take(event)
    }
    return false
  }
}
