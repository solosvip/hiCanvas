// Draws on a board as something outside its window does, through its service: `api` gives the service's answer,
// `board` is the board's place in an address. What the window saves may come in between, and the board is read
// again then. Every answer names the board's version and how it is stored: only `ok` says it was drawn.
export async function drawOnBoard(api, board, operations) {
  for (let go = 1; ; go++) {
    const { revision } = await api(`/api/canvas${board}`)
    const drawn = await api(`/api/canvas/operations${board}`, 'POST', { expectedRevision: revision, operations })
    if (drawn.ok) return drawn
    if (drawn.storage !== 'revision-conflict' || go === 5) throw new Error(`合成画板没画上：${JSON.stringify(drawn)}`)
  }
}
