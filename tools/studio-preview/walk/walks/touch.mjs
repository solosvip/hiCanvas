// Every button there is answers the pointer over it and the press: it looks different each time. The states are forced
// on it, so nothing is set off; Chromium only, the style sheets are the same for both engines.
import { start } from '../stage.mjs'
import { clean, states } from '../states.mjs'

const u = await start({ calm: true })
if (u.engine !== 'chromium') {
  console.log('只在 Chromium 里查，样式是同一份')
  await u.end()
  process.exit()
}
const wire = await u.context.newCDPSession(u.page)
await wire.send('DOM.enable')
await wire.send('CSS.enable')
const places = `board shapes pen image image-more image-tune image-expand crop text text-colour frame many many-align layers layers-history
  paper map zoom quick mark mark-chip-menu chat-mode chats reply reply-many reply-steps settings models model-new library-hover boards-all
  export logo boards title toasts away shut empty show`
  .split(/\s+/)
  .filter(Boolean)
const done = new Set()

for (const place of places)
  await u.step(place, async () => {
    const [, open, fresh] = states.find(([name]) => name === place)
    await clean(u, fresh || place === places[0])
    await open(u)
    // The pointer goes out of the way: what it rests on would look hovered from the start. A list that is open only while
    // the pointer is there keeps it, on its rim.
    const rim = await u.run(() => {
      const { left, top } = document.querySelector('.st-flyout')?.getBoundingClientRect() ?? {}
      return left === undefined ? null : [left + 3, top + 14]
    })
    await u.page.mouse.move(...(rim ?? [u.width / 2, 2]))
    await u.wait(60)
    const all = await u.run(() => {
      document.querySelectorAll('[data-walk]').forEach(one => one.removeAttribute('data-walk'))
      const sorts = 'button, [role^="menuitem"], [role="treeitem"], .st-chip[role="button"], [role="switch"], input[type="range"]'
      const list = [...document.querySelectorAll(sorts)].filter(one => {
        const box = one.getBoundingClientRect(),
          hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return box.width > 4 && !one.matches(':disabled, [data-disabled]') && hit && (one.contains(hit) || hit.contains(one))
      })
      return list.map((one, i) => {
        one.dataset.walk = i
        const { left, top, width, height } = one.getBoundingClientRect(),
          kind = [...one.classList].filter(c => !/focus/.test(c)).join('.'),
          chosen = '[aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], [data-on], [data-lit] *'
        return {
          i,
          name: `${kind}「${one.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 12)}」`,
          box: [left - 10, top - 10, width + 20, height + 20],
          on: one.matches(chosen) || Boolean(one.closest('.st-board-card[data-on], .st-chat-row[data-on], [data-highlighted]')),
        }
      })
    })
    // Each with what it lies in: a pointer over a button is over its row as well.
    const { root } = await wire.send('DOM.getDocument', { depth: -1 }),
      chains = new Map(),
      dull = []
    const visit = (node, above) => {
      const chain = [node.nodeId, ...above].slice(0, 5),
        at = node.attributes?.indexOf('data-walk') ?? -1
      if (at >= 0) chains.set(Number(node.attributes[at + 1]), chain)
      node.children?.forEach(one => visit(one, chain))
    }
    visit(root, [])
    for (const { i, name, box, on } of all) {
      const key = `${name}${on ? '（选着）' : ''}`
      if (done.has(key) || !chains.has(i)) continue
      done.add(key)
      const x = Math.max(0, box[0]),
        y = Math.max(0, box[1]),
        clip = { x, y, width: Math.min(box[2], u.width - x), height: Math.min(box[3], u.height - y) }
      const as = async forced => {
        for (const nodeId of chains.get(i)) await wire.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced })
        await u.wait(30)
        return u.page.screenshot({ clip })
      }
      const [rest, hover, press] = [await as([]), await as(['hover']), await as(['hover', 'active'])]
      await as([])
      // The one that is chosen already may stay as it is.
      if (on) continue
      if (rest.equals(hover)) dull.push(`${key} 停上去没变化`)
      if (hover.equals(press)) dull.push(`${key} 按下没变化`)
    }
    u.is(`${place}：每个钮都有反应`, dull.join('\n     '), '')
  })
u.say(`一共看了 ${done.size} 个`)
await u.end()
