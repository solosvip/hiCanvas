import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'
import { filmSmoke } from '../content-host/film-smoke.mjs'
import { compareFilms } from '../content-host/film-compare.mjs'
import { overWithoutEncoder } from '../content-host/encoder-retry.mjs'

// #728: a film's MP4 export, the product's own code (src/filmExport.js) in WebKit as the app ships
// (ADR 0025): a synthetic film with sound is exported twice, each time in a page of its own, its
// frames and sound read back from the MP4 and set against each other; the failures that must leave
// no half a file are gone through too (content-host/film-probe.js). The page is served as
// `npm run dev` serves the app, so that the export's code is recorded as run (#322). On the Mac:
// only there has WebKit H.264 and AAC encoders, as the app's own.
const root = fileURLToPath(new URL('../../', import.meta.url)), base = join(root, '.scratch/film-export-check')
const port = Number(process.env.HICANVAS_FILM_PORT || 43466)
await mkdir(base, { recursive: true })
const output = await mkdtemp(join(base, 'run-'))
const captureFont = (await readFile(join(root, 'renderer/fonts/files/ibm-plex-sans/IBMPlexSans-Bold.woff2'))).toString('base64')
const server = await createServer({
  root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, 'film'), logLevel: 'warn',
  // The film page's dependencies are found before it opens, not while it runs (which reloads it).
  optimizeDeps: { entries: ['tools/content-host/film.html'] }, server: { port, strictPort: true, hmr: false, watch: null },
})
let browser
try {
  await server.listen()
  const url = `http://127.0.0.1:${port}`
  const { contentHost } = await (await fetch(`${url}/api/health`)).json()
  browser = await launchWebKit()
  // One sample: exported in a page of its own.
  async function exportOnce(sample) {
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
      const run = await filmSmoke({ webContents: opened.page, loadURL: address => opened.page.loadURL(address) }, { url, output, sample, captureFont })
      await writeFile(join(output, `${sample}.json`), JSON.stringify(run, null, 2))
    } catch (error) {
      console.error(JSON.stringify({ errors, blocked }))
      throw error
    } finally { await opened.close() }
    assert.deepEqual(blocked, [], '影片导出不该请求外面的地址')
    assert.deepEqual(errors, [], '影片导出页面报了错')
  }
  for (const sample of ['first', 'repeat']) await overWithoutEncoder(() => exportOnce(sample))
  const { file, decoded, colours, elapsed } = await compareFilms(output)
  console.log(JSON.stringify({ output, file, decoded, worstColour: Math.max(...colours.map(colour => colour.off)), elapsed }))
} finally {
  await browser?.close()
  await server.close()
}
