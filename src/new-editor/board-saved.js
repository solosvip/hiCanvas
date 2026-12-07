import { appError } from '../app-language.js'

// What is sent is what the board says (the annotation buttons, #443; the AI frame panel, #447): work
// still being saved goes first; anything left unsaved, or a gesture still open, refuses with the app's
// error named `refused` (app-language.js).
export async function boardSaved(session, refused) {
  await session.whenIdle()
  const { pending, isGestureActive } = session.state.get()
  if (pending || isGestureActive) throw appError(refused)
}
