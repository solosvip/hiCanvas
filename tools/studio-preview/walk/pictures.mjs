// A picture of every look of the interface, without motion so that two sets can be laid over each other; and in each,
// what look.mjs finds wrong. What it finds counts as wrong; allowed.mjs says what is meant to be so, and why.
import { allowed } from './allowed.mjs'
import { look } from './look.mjs'
import { given, start } from './stage.mjs'
import { clean, states } from './states.mjs'

const only = new RegExp(process.env.STUDIO_ONLY ?? '.'),
  [part, parts] = (process.env.STUDIO_PART ?? '0/1').split('/').map(Number)
const u = await start({ calm: true })
let left = false
for (const [i, [name, open, fresh]] of states.entries()) {
  if (i % parts !== part || !only.test(name)) continue
  await u.step(name, async () => {
    await clean(u, left || fresh)
    left = Boolean(fresh)
    await open(u)
    await u.shot(`${String(i).padStart(2, '0')}-${name}`)
    const found = (await u.run(look)).filter(one => !allowed.some(([where, what]) => where.test(name) && what.test(one)))
    u.is(`${given.engine} ${given.theme} ${given.width} ${name}`, found.join('\n     '), '')
  })
}
await u.end()
