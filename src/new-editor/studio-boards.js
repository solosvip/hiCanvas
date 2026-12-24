// The boards on this computer as the studio interface shows them (#947): the open one's name, the ones changed last,
// what each looks like, small (createBoards, src/conversations/boards.js). `get()` is what is known, the same object
// until it changes, { name, boards: [{ id, title, changedAt, look }], loading, error }, a look null until it is read;
// `subscribe(listener)` hears it change. `refresh({ looks })` reads the list again, then what the first `looks` of them
// look like, those that changed since. What is done with a board is passed on, and what goes wrong with it thrown.
// `name`: the open board's, as it was opened.
export function createStudioBoards(boards, { name = null } = {}) {
  let known = Object.freeze({ name, boards: [], loading: true, error: null }), turn = 0
  const listeners = new Set()
  function tell(next) {
    known = Object.freeze({ ...known, ...next })
    for (const listener of [...listeners]) listener()
  }
  const named = list => list.find(board => board.id === boards.currentId)?.title ?? known.name
  const show = (id, change) => tell({ boards: known.boards.map(board => board.id === id ? { ...board, ...change } : board) })
  async function refresh({ looks = 0 } = {}) {
    const mine = ++turn
    tell({ loading: true })
    let list
    try { list = await boards.recent() } catch (error) {
      if (mine === turn) tell({ loading: false, error })
      return
    }
    if (mine !== turn) return
    // What one looks like stays while it is read again: only the first time is there nothing to show.
    const before = new Map(known.boards.map(board => [board.id, board]))
    const next = list.map(board => ({ ...board, look: before.get(board.id)?.look ?? null, seen: before.get(board.id)?.seen ?? null }))
    tell({ boards: next, name: named(list), loading: false, error: null })
    for (const { id, changedAt, seen } of next.slice(0, looks)) {
      if (seen === changedAt) continue
      // One that cannot be read shows as an empty one: opening it says what is wrong.
      const look = await boards.look(id).catch(() => null)
      if (mine !== turn) return
      if (look) show(id, { look, seen: changedAt })
    }
  }
  return Object.freeze({
    currentId: boards.currentId,
    get: () => known,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh,
    open: boards.open,
    create: () => boards.create(),
    async rename(id, title) {
      const { title: kept } = await boards.rename(id, title)
      show(id, { title: kept })
      if (id === boards.currentId) tell({ name: kept })
    },
    revision: boards.revision,
    async remove(id, revision) {
      if (await boards.remove(id, revision)) return
      tell({ boards: known.boards.filter(board => board.id !== id) })
    },
  })
}
