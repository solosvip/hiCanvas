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
const places = ['board', 'shapes', 'pen', 'image', 'image-more', 'image-tune', 'text', 'text-colour', 'frame', 'many', 'layers', 'layers-history'],
  more = [
    'paper',
    'quick',
    'mark',
    'chat-mode',
    'reply',
    'reply-steps',
    'settings',
    'models',
    'model-new',
    'library-hover',
    'boards-all',
    'export',
    'logo',
    'empty',
    'show',
  ]
const done = new Set()

for (const place of [...places, ...more])
  await u.step(place, async () => {
    const [, open, fresh] = states.find(([name]) => name === place)
    await clean(u, fresh || place === places[0])
    await open(u)
    const all = await u.run(() => {
      const list = [
        ...document.querySelectorAll('button, [role^="menuitem"], [role="treeitem"], a[href], [role="switch"], input[type="range"]'),
      ].filter(one => {
        const box = one.getBoundingClientRect(),
          hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return box.width > 4 && !one.matches(':disabled, [data-disabled]') && hit && (one.contains(hit) || hit.contains(one))
      })
      return list.map((one, i) => {
        one.dataset.walk = i
        const { left, top, width, height } = one.getBoundingClientRect(),
          kind = [...one.classList].filter(c => !/focus/.test(c)).join('.')
        return {
          i,
          kind,
          name: one.getAttribute('aria-label') ?? one.textContent.trim().slice(0, 12),
          box: [left - 4, top - 4, width + 8, height + 8],
          on: one.matches('[aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], [data-on]'),
        }
      })
    })
    const { root } = await wire.send('DOM.getDocument', { depth: 0 }),
      dull = []
    for (const { i, kind, name, box, on } of all) {
      const key = `${kind} ${name} ${on}`
      if (done.has(key)) continue
      done.add(key)
      const { nodeId } = await wire.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-walk="${i}"]` })
      if (!nodeId) continue
      const clip = {
        x: Math.max(0, box[0]),
        y: Math.max(0, box[1]),
        width: Math.min(box[2], u.width - box[0]),
        height: Math.min(box[3], u.height - box[1]),
      }
      const as = async forced => {
        await wire.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced })
        await u.wait(30)
        return u.page.screenshot({ clip })
      }
      const [rest, hover, press] = [await as([]), await as(['hover']), await as(['hover', 'active'])]
      await as([])
      // The one that is chosen already may stay as it is.
      if (rest.equals(hover) && !on) dull.push(`${key}：停上去没变化`)
      if (hover.equals(press) && !on) dull.push(`${key}：按下没变化`)
    }
    u.is(`${place}：每个钮都有反应`, dull.join('\n     '), '')
  })
u.say(`一共看了 ${done.size} 个`)
await u.end()
