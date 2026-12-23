// What each press of undo and redo means (#805, ADR 0026). It is fixed at the press: the newest
// edit on the board, or on its way there, once the presses before it are through. An edit never
// saved, or already taken back along with another, leaves the press with nothing to do; it never
// reaches an older one. The runtime says what became of each write; this module keeps account.
//
// A ticket is one edit sent to the service: `dead` when no undo step will ever hold it, `step`
// the step it was saved in. Edits saved together share one step.

// Kept further back than the service keeps steps.
const KEPT = 200

export function createHistorySteps() {
  // This window's edits, oldest first; the undo presses a redo can take back; the presses not over.
  let edits = [], undos = [], open = [], latest = null
  // Presses made so far, and how many of them a failed one has voided (#804).
  let made = 0, voided = 0
  const staying = ticket => {
    const own = open.findLast(press => press.ticket === ticket)
    if (own) return own.direction === 'redo'
    return !ticket.step?.undone || open.some(press => press.direction === 'redo' && press.ticket?.step === ticket.step)
  }
  return {
    edit() {
      latest = { dead: false, step: null }
      edits = [...edits.slice(1 - KEPT), latest]
      undos = []
      return latest
    },
    saved(tickets) {
      const step = { undone: false }
      for (const ticket of tickets) ticket.step = step
    },
    // Never saved, or nothing to save: off the board, so the next undo means the one before.
    dead(tickets) {
      for (const ticket of tickets) ticket.dead = true
      edits = edits.filter(ticket => !ticket.dead)
    },
    // `ticket` null: a step this window did not make, or made too long ago.
    press(direction) {
      const press = { direction, nth: ++made, done: false }
      if (direction === 'undo') {
        press.ticket = edits.findLast(staying) ?? null
        undos.push(press)
      } else {
        press.of = undos.pop()
        press.ticket = press.of?.ticket ?? null
        // With no undo ahead of it, an edit still on its way leaves nothing to redo.
        press.after = press.of ? null : latest
      }
      open.push(press)
      return press
    },
    // Whether what the press meant is gone: it then does nothing.
    moot(press) {
      if (press.nth <= voided) return true
      if (press.direction === 'redo') return press.of ? !press.of.done : Boolean(press.after?.dead)
      return Boolean(press.ticket && (press.ticket.dead || press.ticket.step?.undone))
    },
    done(press) {
      press.done = true
      if (press.ticket?.step) press.ticket.step.undone = press.direction === 'undo'
    },
    // Over, whatever came of it. An undo that took nothing back leaves nothing to redo; a redo
    // that brought nothing back leaves its undo to be redone.
    over(press) {
      open = open.filter(other => other !== press)
      if (press.done) return
      if (press.direction === 'undo') undos = undos.filter(other => other !== press)
      else if (press.of?.done) undos.push(press.of)
    },
    failed() { voided = made },
    // An undo that found nothing left to take back counts as never pressed (#804): a redo already
    // behind it then means the undo before.
    nothing(press) {
      undos = undos.filter(other => other !== press)
      for (const redo of open.filter(other => other.of === press)) {
        redo.of = undos.findLast(other => other.nth < redo.nth)
        redo.ticket = redo.of?.ticket ?? null
        undos = undos.filter(other => other !== redo.of)
      }
    },
    // Nothing is on its way any more: no edit is left that could turn out unsaved.
    idle() { latest = null },
  }
}
