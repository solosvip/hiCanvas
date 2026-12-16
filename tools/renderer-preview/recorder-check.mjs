import '../test-sandbox.mjs'
// The recording of what a native check runs (#322), on a real page (#370), now WebKit's (#622): it
// opens a page that loads a script and leaves by itself, for one that loads another of its own and
// one from the content host, and stays. WebKit cannot say which lines ran, so each script a page
// loaded counts as run as a whole, the first page's too, and the content host's makes the whole
// content side count. Only the browser is closed, as the suites close theirs: the page's record
// must still be written then. The checks are chosen by these records, so one that misses what
// ran would leave a change unchecked without a word.
import assert from 'node:assert/strict'
import { cp, readFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readCoverage, recordingEnv } from '../native-coverage.mjs'
import { launchWebKit, newWebKitPage } from '../webkit-page.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const here = 'tools/renderer-preview'
const output = join(root, '.scratch/recorder-check')
await mkdir(output, { recursive: true })
const run = await mkdtemp(join(output, 'run-'))
const record = join(run, 'record')

const server = createServer(async (request, response) => {
  const { port } = server.address()
  const path = new URL(request.url, 'http://host').pathname
  const pages = {
    '/first': `<script type="module">import { leave } from '/${here}/recorder-page.js'; leave()</script>`,
    '/second': `<script src="http://content.localhost:${port}/content.js"></script>
      <script type="module">import { stay } from '/${here}/recorder-stayed.js'; stay()</script>`,
  }
  const [type, body] = request.headers.host.startsWith('content.localhost:') ? ['text/javascript', 'globalThis.content = true']
    : pages[path] ? ['text/html', `<!doctype html>${pages[path]}`]
      : /^\/tools\/renderer-preview\/recorder-(page|stayed)\.js$/.test(path) ? ['text/javascript', await readFile(join(root, path))] : []
  response.writeHead(body ? 200 : 404, { 'content-type': type ?? 'text/plain' }).end(body)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
try {
  const url = `http://127.0.0.1:${server.address().port}/first`
  const pages = recordingEnv(record).HICANVAS_NATIVE_COVERAGE
  const browser = await launchWebKit()
  try {
    const { playwright: page } = await newWebKitPage(browser, { record: pages })
    await page.goto(url)
    await page.waitForFunction(() => document.title === 'ran', null, { timeout: 60000 })
  } finally { await browser.close() }
  // Reading it fails when a page left no record.
  const { unknown } = await readCoverage(root, record)
  assert.ok(unknown.has(`${here}/recorder-page.js`), '自己跳走的页面加载过的脚本，窗口换页之后仍要整份算执行过')
  assert.ok(unknown.has(`${here}/recorder-stayed.js`), '留下的页面加载过的脚本，要整份算执行过')
  assert.ok(unknown.has('content-channel/child.js'), '页面从内容那边加载过脚本，内容那边要整份算')
  // Recorded itself, it takes its page's record into its own: a change to the pages then runs
  // this check. What it ran in Node is recorded as it runs.
  const outer = process.env.HICANVAS_NATIVE_COVERAGE
  if (outer) await cp(pages, outer, { recursive: true })
  console.log('执行记录真机检查通过：只关浏览器也留下了页面的记录；先跳走的页面和留下的页面加载过的脚本都整份算，碰过内容那边整份算。')
} finally {
  server.close()
  await rm(run, { recursive: true, force: true })
}
