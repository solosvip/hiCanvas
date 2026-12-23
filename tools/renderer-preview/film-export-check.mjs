import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { bundledPage } from '../page-bundle.mjs'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { filmSmoke } from '../content-host/film-smoke.mjs'
import { compareFilms } from '../content-host/film-compare.mjs'
import { overWithoutEncoder } from '../content-host/encoder-retry.mjs'

// #728: a film's MP4 export, the product's own code (src/filmExport.js) in WebKit as the app ships
// (ADR 0025), every film a synthetic one with sound (content-host/film-probe.js), gone through twice. In two parts, each
// alone by its flag and without one both:
// --export, for the Mac, whose WebKit has the H.264 and AAC encoders of the app's own: a film exported twice, each time
//   in a page of its own, its frames and sound read back from the MP4 and set against each other; the old way of giving
//   the sound; words in the system's font.
// --failures, for Linux, whose WebKit encodes too though it reads the sound back as silence: the failures that must
//   leave no half a file, and the films so slow that a limit runs out or must not. These mostly wait, so each kind has a
//   page of its own, all at the same time.
const asked = process.argv.slice(2), parts = asked.length ? asked : ['--export', '--failures']
const unknown = parts.filter(part => !['--export', '--failures'].includes(part))
if (unknown.length) throw new Error(`影片导出检查不认识：${unknown.join('、')}（只有 --export、--failures）。`)
// What --failures goes through, a page to each list.
const waiting = [['slow'], ['slowAudio'], ['audioLimit'], ['failures', 'phaseFailures'], ['customTimeout']]
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/film-export-check')
const port = Number(process.env.HICANVAS_FILM_PORT || 43466)
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-'))
const captureFont = (await readFile(join(root, 'renderer/fonts/files/ibm-plex-sans/IBMPlexSans-Bold.woff2'))).toString('base64')
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'film'), logLevel: 'warn',
  server: { port, strictPort: true, hmr: false, watch: null }, plugins: [bundledPage(root, 'tools/content-host/film.html')],
})
let browser
try {
  await server.listen()
  const url = `http://127.0.0.1:${port}`
  const { contentHost } = await (await fetch(`${url}/api/health`)).json()
  browser = await launchWebKit()
  // One page: `steps` gone through in it under the name of a sample.
  async function throughPage(sample, steps) {
    const opened = await newWebKitPage(browser), blocked = [], errors = []
    // Only the app and its isolated content; anything else is stopped and fails the check.
    await opened.context.route(() => true, route => {
      const { origin, hostname, port: at, href } = new URL(route.request().url())
      if (origin === url || /^[a-f0-9]{48}\.localhost$/.test(hostname) && Number(at) === contentHost.port) return route.continue()
      blocked.push(href)
      return route.abort()
    })
    opened.page.on('console-message', detail => { if (detail.level === 'error') errors.push(detail.message.slice(0, 500)) })
    opened.page.on('render-process-gone', (_event, detail) => errors.push(`renderer gone: ${detail.reason}`))
    try {
      const run = await filmSmoke({ webContents: opened.page, loadURL: address => opened.page.loadURL(address) }, { url, output, sample, captureFont, steps })
      await writeFile(join(output, `${sample}.json`), JSON.stringify(run, null, 2))
    } catch (error) {
      console.error(JSON.stringify({ errors, blocked }))
      throw error
    } finally { await opened.close() }
    assert.deepEqual(blocked, [], '影片导出不该请求外面的地址')
    assert.deepEqual(errors, [], '影片导出页面报了错')
  }
  const rounds = ['first', 'repeat']
  if (parts.includes('--failures')) {
    const pages = rounds.flatMap(round => waiting.map(steps => [`${round}-${steps[0]}`, steps]))
    const failed = (await Promise.allSettled(pages.map(page => overWithoutEncoder(() => throughPage(...page))))).filter(end => end.status === 'rejected')
    if (failed.length) throw new AggregateError(failed.map(end => end.reason), failed.map(end => end.reason.message).join('\n'))
  }
  if (parts.includes('--export')) {
    for (const round of rounds) await overWithoutEncoder(() => throughPage(round, ['render', 'legacy', 'systemFont']))
    const { file, decoded, colours, elapsed } = await compareFilms(output)
    console.log(JSON.stringify({ output, file, decoded, worstColour: Math.max(...colours.map(colour => colour.off)), elapsed }))
  }
} finally {
  await browser?.close()
  await server.close()
}
