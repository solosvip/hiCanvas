import '../test-sandbox.mjs'
// The recording of what a native check runs (#322), on a real window (#370): it opens a page
// that runs a script and leaves by itself, for one that runs the same script, one of its
// own and one from the content host, and stays. What the first ran went with it: the
// script both ran counts as run as a whole, though the second's run of it was taken; the
// second's own counts by the lines that ran; the content host's makes the whole content
// side count. The checks are chosen by these records, so one that misses what ran would
// leave a change unchecked without a word.
import assert from 'node:assert/strict'
import { cp, readFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnElectron } from '../electron-launch.mjs'
import { readCoverage, recordingEnv } from '../native-coverage.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const here = 'tools/renderer-preview'
const executable = process.env.HICANVAS_TEST_ELECTRON
if (!executable) throw new Error('先设置 HICANVAS_TEST_ELECTRON，复用已有 Electron。')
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
      <script type="module">import { stay } from '/${here}/recorder-page.js'; import { ran } from '/${here}/recorder-stayed.js'; if (ran()) stay()</script>`,
  }
  const [type, body] = request.headers.host.startsWith('content.localhost:') ? ['text/javascript', 'globalThis.content = true']
    : pages[path] ? ['text/html', `<!doctype html>${pages[path]}`]
      : /^\/tools\/renderer-preview\/recorder-(page|stayed)\.js$/.test(path) ? ['text/javascript', await readFile(join(root, path))] : []
  response.writeHead(body ? 200 : 404, { 'content-type': type ?? 'text/plain' }).end(body)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
try {
  const url = `http://127.0.0.1:${server.address().port}/first`
  const env = { ...process.env, ...recordingEnv(record) }
  const child = spawnElectron(executable, [join(root, 'tools/renderer-preview/recorder-electron.mjs'), url, join(run, 'profile')], { cwd: root, env })
  const timer = setTimeout(() => child.kill('SIGKILL'), 60000)
  const code = await new Promise((yes, no) => child.once('error', no).once('exit', yes)).finally(() => clearTimeout(timer))
  assert.equal(code, 0, '窗口没有在一分钟内正常关掉')
  const { files, unknown } = await readCoverage(root, record)
  const stayed = files.get(`${here}/recorder-stayed.js`)
  assert.ok(unknown.has(`${here}/recorder-page.js`), '自己跳走的页面跑过的脚本，留下的页面也跑过，仍要整份算执行过')
  assert.ok(stayed && !unknown.has(`${here}/recorder-stayed.js`), '留下的页面的脚本，要按执行过的行记')
  assert.deepEqual([3, 4, 5].map(line => stayed.has(line)), [true, true, false], '没调用的函数只算声明那一行')
  assert.ok(unknown.has('content-channel/child.js'), '页面从内容那边加载过脚本，内容那边要整份算')
  // Recorded itself, it takes its window's record into its own: a change to the window or
  // its pages then runs this check.
  const outer = { node: process.env.NODE_V8_COVERAGE, page: process.env.HICANVAS_NATIVE_COVERAGE }
  for (const part of ['node', 'page']) if (outer[part]) await cp(join(record, part), outer[part], { recursive: true })
  console.log('执行记录真机检查通过：两个页面都跑过、其中一个自己跳走的脚本整份算，只在留下的页面跑的按行记，碰过内容那边整份算。')
} finally {
  server.close()
  await rm(run, { recursive: true, force: true })
}
