import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppPage } from '../page-server.mjs'
import { launchWebKit } from '../webkit-page.mjs'
import { hostWindow } from './host-window.mjs'
import { studioBarParts } from './studio-bar-steps.mjs'
import { studioCornerParts } from './studio-corner-steps.mjs'
import { studioMenuParts } from './studio-menus-steps.mjs'
import { studioOverParts } from './studio-over-steps.mjs'
import { studioMakeParts } from './studio-make-steps.mjs'
import { studioParts } from './studio-steps.mjs'

// #946: the studio interface (`?ui=studio`) in the product app as `npm run dev` serves it, on the test
// sandbox's data, in WebKit. In parts, each on a synthetic board and a page of its own (host-window.mjs),
// at the same time in one browser: `node studio-check.mjs shapes pens` runs those two, no names all.
const parts = { ...studioParts, ...studioCornerParts, ...studioMenuParts, ...studioOverParts, ...studioBarParts, ...studioMakeParts }
const names = Object.keys(parts), asked = process.argv.slice(2), unknown = asked.filter(name => !names.includes(name))
if (unknown.length) throw new Error(`工作室界面检查没有这几段：${unknown.join('、')}（有 ${names.join('、')}）。`)
const chosen = asked.length ? asked : names, LONGEST = 120000
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/studio-check')
const port = Number(process.env.HICANVAS_STUDIO_PORT || 43472), url = `http://127.0.0.1:${port}`
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-'))

async function onBoard(browser, name) {
  const { steps, query = '&ui=studio' } = parts[name]
  const it = await hostWindow({ browser, url, output, query }), report = {}, started = performance.now()
  try {
    await steps(it, report, output)
    assert.deepEqual(it.failedLoads, [])
    assert.deepEqual(it.errors, [])
  } catch (error) {
    await it.picture(`${name}-failed`).catch(() => {})
    error.message = `工作室界面检查「${name}」：${error.message}`
    throw error
  } finally {
    const { errors, failedLoads, answers } = it, seconds = Math.round((performance.now() - started) / 100) / 10
    await writeFile(join(output, `${name}.json`), JSON.stringify({ seconds, ...report, errors, failedLoads, answers }, null, 2))
    console.log(`NATIVE-CASE studio ${name} ${seconds} 秒`)
    await it.close()
  }
}

console.log(`工作室界面检查的记录在 ${output}`)
const server = await startAppPage({ root, port })
let browser, timer
try {
  browser = await launchWebKit()
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`工作室界面检查 ${LONGEST / 1000} 秒还没走完。`)), LONGEST) })
  const ends = Promise.allSettled(chosen.map(name => onBoard(browser, name)))
  const failed = (await Promise.race([ends, late])).filter(end => end.status === 'rejected').map(end => end.reason)
  if (failed.length) throw failed.length === 1 ? failed[0] : new AggregateError(failed, failed.map(error => error.message).join('\n'))
} finally {
  clearTimeout(timer)
  await browser?.close()
  await server.close()
}
console.log(`工作室界面检查通过：${chosen.join('、')}`)
