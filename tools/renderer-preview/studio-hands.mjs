// What the parts of the studio interface's check (./studio-check.mjs) press, key, draw and read with, on a board in a
// window of its own (`it`, ./host-window.mjs).
export const tool = id => `[data-testid="tools.${id}"]`
const more = id => `[data-testid="tools.more.${id}"]`
export const groupButton = name => `[data-group="${name}"] > button`

export function hands(it) {
  const attribute = (selector, name) => it.run(`document.querySelector(${JSON.stringify(selector)})?.getAttribute(${JSON.stringify(name)}) ?? null`)
  const key = (keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) it.page.sendInputEvent({ type, keyCode, modifiers }) }
  const there = (selector, n = 1) => it.until(() => it.count(selector), count => count === n, `${selector} ${n} 个`)
  // Pressed once it stands still: the bar over what is chosen follows an undo a moment later, and a press at where it was
  // lands on the bare board (#976).
  const click = async selector => {
    await there(selector)
    it.press(await it.steady(() => it.centre(selector), `${selector} 停稳`))
    await it.settle()
  }
  const move = ([x, y]) => it.page.sendInputEvent({ type: 'mouseMove', x, y })
  const taken = id => it.until(() => attribute(tool(id), 'aria-pressed'), value => value === 'true', `拿起 ${id}`)
  // What more a group has comes up while it is pointed at: the pointer goes elsewhere first, so that it arrives.
  const fromGroup = async (name, id) => {
    move([600, 620])
    await there('.st-flyout', 0)
    move(await it.centre(groupButton(name)))
    await click(more(id))
    await there('.st-flyout', 0)
  }
  const shapes = async () => Object.values((await it.api('/api/canvas')).snapshot.store).filter(record => record.typeName === 'shape')
  // The one shape an act adds, once the local service has it.
  const added = async (act, what) => {
    const before = new Set((await shapes()).map(shape => shape.id))
    await act()
    const list = await it.until(async () => (await shapes()).filter(shape => !before.has(shape.id)), found => found.length === 1, `${what}存进画板`)
    return list[0]
  }
  const drag = async ([x, y], by = 56) => { it.press([x, y], [[x + by / 2, y + by / 2], [x + by, y + by]]); await it.settle() }
  return { attribute, key, there, click, move, taken, fromGroup, shapes, added, drag }
}
