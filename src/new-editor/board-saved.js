// What is sent is what the board says (the annotation buttons, #443; the AI frame panel, #447): work
// still being saved goes first; anything left unsaved, or a gesture still open, refuses with `refused`.
export async function boardSaved(session, refused) {
  await session.whenIdle()
  const { pending, isGestureActive } = session.state.get()
  if (pending || isGestureActive) throw new Error(refused)
}
