import { still } from '../ui-preview/steps.mjs'

// The page of the Swift shell's window come to rest (#884), as the readings wait for theirs. What a press opened is then
// as it stays, however busy the Mac; a fixed wait would be long on an idle one and short on a busy one.
export const atRest = shell => still({ run: expression => shell.evaluate(`return ${expression}`) })

// Presses the middle of the button `id`, and waits until `opened`, what it opens, is there and at rest.
export async function openBy(it, id, opened) {
  const button = await it.shell.evaluate(`const { x, y, width, height } = document.querySelector(button).getBoundingClientRect()
    return [x + width / 2, y + height / 2]`, { button: `[data-testid="${id}"]` })
  await it.shell.click(...button)
  await it.until(() => it.shell.evaluate('return !!document.querySelector(opened)', { opened }), Boolean, `按 ${id} 打开面板`)
  await atRest(it.shell)
}

// Esc until `left` says nothing is: one layer goes at a time, each seen gone before the next Esc.
export async function putAway(it, left, what) {
  for (let tries = 8; tries; tries -= 1) {
    const was = await it.shell.evaluate(left)
    if (!was) return
    await it.shell.press('\u001B', 53)
    await it.until(() => it.shell.evaluate(left), now => now !== was, `按 Esc 收起一层：${what}`)
    await atRest(it.shell)
  }
  throw new Error(`按了八次 Esc 还没收完：${what}`)
}

// Where the first of the page's elements `selector` that says `text` (`whole`: nothing else) is pressed: its middle, once it
// is what shows there, else null. A menu is in the page before it is given its place, and until then stands outside it:
// pressed where it was found, nothing was chosen, now and then on a busy Mac (#918). Nor is it pressed while it is still
// being put there: it stands where it stood a moment before (#948).
export const pressable = (shell, selector, text, { whole = false } = {}) => shell.evaluate(`
  const found = [...document.querySelectorAll(selector)].find(element => {
    const said = element.textContent.trim()
    return whole ? said === text : said.startsWith(text)
  })
  if (!found) return null
  const middle = () => { const r = found.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }
  const before = middle()
  await new Promise(done => { setTimeout(done, 50) })
  const at = middle()
  return at.every((value, i) => value === before[i]) && found.contains(document.elementFromPoint(...at)) ? at : null`, { selector, text, whole })
