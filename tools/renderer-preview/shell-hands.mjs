// What ./shell-key-steps.mjs and ./shell-paste-steps.mjs both do to the board in the Swift shell and read of it.
export function handsOn(it) {
  const { shell } = it
  const press = (key, code, modifiers = []) => shell.press(key, code, modifiers)
  const shapesSaved = async () => Object.keys(await it.store()).filter(key => key.startsWith('shape:')).length
  // Two frames of the page's, by when it has done with the input before.
  const settle = () => shell.evaluate(`await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))`)
  // Somewhere on the board with nothing on it, clicked to put the keys back on the board.
  const onBoard = async () => { await shell.click(700, 500); await settle() }
  // What the board tells screen readers of the selection (ui/text.js screenReader).
  const told = () => shell.evaluate(`return [...document.querySelectorAll('[role=status]')].map(region => region.textContent).join(' ')`)
  return { press, shapesSaved, settle, onBoard, told }
}
