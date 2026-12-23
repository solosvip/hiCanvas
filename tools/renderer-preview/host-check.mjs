import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { bundledPage } from '../page-bundle.mjs'
import { launchWebKit } from '../webkit-page.mjs'
import { hostWindow } from './host-window.mjs'
import { opening } from './host-opening-steps.mjs'
import { saving } from './host-saving-steps.mjs'
import { clipboard } from './host-clipboard-steps.mjs'
import { requests } from './host-request-steps.mjs'
import { hands } from './host-hand-steps.mjs'
import { built } from './host-built.mjs'

// #395: the product app as `npm run dev` serves it, on a port of its own and the test sandbox's data, in WebKit as the
// app ships (#618, tools/webkit-page.mjs). In parts, each on a synthetic board and a page of its own (./host-window.mjs),
// at the same time in one browser: `node host-check.mjs saving hands` runs those two, with no names all of them. The old
// editor once opened the same board to set beside it; since #587 its readings are kept instead (./host-old-looks.mjs).
const onBoards = { opening, saving, clipboard, requests, hands }, names = [...Object.keys(onBoards), 'built']
const asked = process.argv.slice(2), unknown = asked.filter(name => !names.includes(name))
if (unknown.length) throw new Error(`宿主检查没有这几段：${unknown.join('、')}（有 ${names.join('、')}）。`)
const chosen = asked.length ? asked : names, LONGEST = 120000
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/host-check')
const port = Number(process.env.HICANVAS_HOST_PORT || 43464), url = `http://127.0.0.1:${port}`
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-'))

async function onBoard(browser, name) {
  const it = await hostWindow({ browser, url, output }), report = {}, started = performance.now()
  try {
    const { refusedWith = [] } = await onBoards[name](it, report) ?? {}
    // The service's answers the part brings about, as WebKit notes them; no other answer fails.
    const answered = [...new Set(it.failedLoads.map(text => text.match(/status of (\d+)/)?.[1] ?? text))].sort()
    assert.deepEqual(answered, refusedWith, it.failedLoads.join('\n'))
    assert.deepEqual(it.errors, [])
  } catch (error) {
    await it.picture(`${name}-failed`).catch(() => {})
    error.message = `宿主检查「${name}」：${error.message}`
    throw error
  } finally {
    const { errors, failedLoads, answers } = it, seconds = Math.round((performance.now() - started) / 100) / 10
    await writeFile(join(output, `${name}.json`), JSON.stringify({ seconds, ...report, errors, failedLoads, answers }, null, 2))
    console.log(`NATIVE-CASE host ${name} ${seconds} 秒`)
    await it.close()
  }
}

async function pages(list) {
  const server = await createServer({
    root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'host'), logLevel: 'warn',
    server: { port, strictPort: true, hmr: false, watch: null }, plugins: [bundledPage(root)],
  })
  let browser, timer
  try {
    await server.listen()
    browser = await launchWebKit()
    console.log(`NATIVE-CASE host 服务和浏览器起来 ${Math.round(performance.now() / 100) / 10} 秒`)
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`宿主检查 ${LONGEST / 1000} 秒还没走完。`)), LONGEST) })
    const ends = Promise.allSettled(list.map(name => onBoard(browser, name)))
    const failed = (await Promise.race([ends, late])).filter(end => end.status === 'rejected').map(end => end.reason)
    if (failed.length) throw failed.length === 1 ? failed[0] : new AggregateError(failed, failed.map(error => error.message).join('\n'))
  } finally {
    clearTimeout(timer)
    await browser?.close()
    await server.close()
  }
}

const boards = chosen.filter(name => name !== 'built')
console.log(`宿主检查的记录在 ${output}`)
try { if (boards.length) await pages(boards) } finally { if (chosen.includes('built')) await built({ root, output }) }
console.log(`宿主检查通过：${chosen.join('、')}`)
