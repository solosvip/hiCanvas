import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { canvasDeepLink, workspaceIdentity } from '../mcp/connection.mjs'
import { createHelperProtocol, helperLine } from '../desktop/helper-protocol.mjs'
import { createShellActions } from '../desktop/helper-actions.mjs'
import { menuTemplate } from '../desktop/menu.mjs'
import { desktopFault, desktopWords } from '../desktop/words.mjs'

// The Swift shell's Node helper (ADR 0025, #617): what crosses between them, and what the helper
// answers, run as the shell runs it (its own Node process, JSON on its standard input and output).
const root = fileURLToPath(new URL('../', import.meta.url))
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

test('一行一条消息：分几次到的行拼起来答，各答各的编号，读不懂的行和没有的方法都有回音', async () => {
  const written = []
  const actions = { slow: () => new Promise(resolve => setTimeout(() => resolve('slow'), 30)), fast: ({ n }) => n + 1, empty: () => undefined }
  const protocol = createHelperProtocol({ actions, write: message => written.push(message), describe: error => error.message })
  await protocol.receive('{"id":1,"method":"slow"}\n{"id":2,"me')
  assert.deepEqual(written, [{ id: 1, result: 'slow' }])
  written.length = 0
  await Promise.all([protocol.receive('thod":"fast","params":{"n":4}}\n'), protocol.receive('{"id":3,"method":"empty"}\n\n')])
  assert.deepEqual(written, [{ id: 2, result: 5 }, { id: 3, result: null }])
  written.length = 0
  await protocol.receive('not json\n{"id":"7","method":"fast"}\n{"id":8,"method":"nothing"}\n{"id":9,"method":"constructor"}\n')
  assert.deepEqual(written.map(message => message.id), [null, null, 8, 9])
  assert.ok(written.every(message => message.error.message === '这一步没做成（helper）。'), JSON.stringify(written))
  written.length = 0
  protocol.event('language', { language: 'en' })
  assert.deepEqual(written, [{ language: 'en', event: 'language' }])
  assert.equal(helperLine({ id: 1, result: '一\n二' }), '{"id":1,"result":"一\\n二"}\n')
})

test('助手也能问外壳：一行一条请求，外壳的回答按编号找回，出错带外壳的原话，别的编号的回答不会认错', async () => {
  const written = []
  const protocol = createHelperProtocol({ actions: {}, write: message => written.push(message), describe: error => error.message })
  const folder = protocol.ask('dialog.folder', { title: '选' })
  const copy = protocol.ask('clipboard', { text: 'x' })
  assert.deepEqual(written, [{ id: 1, method: 'dialog.folder', params: { title: '选' } }, { id: 2, method: 'clipboard', params: { text: 'x' } }])
  written.length = 0
  await protocol.receive('{"id":2,"error":{"message":"剪贴板不可用"}}\n{"id":1,"result":{"canceled":true,"filePaths":[]}}\n')
  assert.deepEqual(await folder, { canceled: true, filePaths: [] })
  await assert.rejects(copy, /剪贴板不可用/)
  // An answer to nothing the helper asked is a fault in the shell's lines.
  await protocol.receive('{"id":1,"result":null}\n')
  assert.deepEqual(written.map(message => message.id), [null])
})

// A folder of the shell's own and board folders of the test's, none of the person's.
async function place(t) {
  const dir = await mkdtemp(join(tmpdir(), 'hicanvas-helper-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const project = join(dir, 'project')
  const env = { HICANVAS_DESKTOP_CONFIG_DIR: join(dir, 'config'), HICANVAS_PROJECT_DIR: project, HICANVAS_PORT: '1' }
  return { dir, env: { ...env, HICANVAS_CANVAS_DIR: join(project, 'canvas'), HICANVAS_SETTINGS_DIR: join(project, 'settings') } }
}

const actions = options => createShellActions({ appRoot: root, ...options })
const quit = words => words.menu[0].submenu.find(item => item.role === 'quit').label

test('开场：设置目录、本机服务地址和资料目录取自环境，界面语言按记下的、再按电脑的，许可在包里或仓库的构建里', async t => {
  const { dir, env } = await place(t)
  const english = actions({ env: { ...env } }).requests.start({ systemLanguages: ['en-GB', 'zh-Hans-CN'] })
  assert.equal(english.configDirectory, join(dir, 'config'))
  assert.equal(english.baseUrl, 'http://127.0.0.1:1')
  assert.equal(english.version, version)
  assert.deepEqual(english.licenses, { directory: join(root, 'build', 'third-party-licenses'), pages: { 'zh-cn': 'index.html', en: 'index-en.html' } })
  assert.deepEqual([english.words.language, quit(english.words), english.words.cannotOpen, english.words.licensesTitle, english.words.dialog.ok],
    ['en', 'Quit hiCanvas', 'hiCanvas Can’t Open', 'Third-Party Notices', 'OK'])
  assert.equal(english.words.notAllowed, 'This page isn’t allowed to manage the Skill.')
  // The menu is the Electron shell's own template, its items' commands named for the shell.
  assert.deepEqual(english.words.menu, menuTemplate(desktopWords('en').menu, { connection: 'connection', licenses: 'licenses' }))
  const shellEnv = { ...env }
  const chinese = actions({ env: shellEnv })
  const opened = chinese.requests.start({ systemLanguages: ['zh-Hans-CN'], resourcesPath: join(dir, 'Resources') })
  assert.deepEqual([opened.words.language, quit(opened.words), opened.words.dialog.ok, opened.licenses.directory],
    ['zh-cn', '退出 hiCanvas', '好', join(dir, 'Resources', 'third-party-licenses')])
  // What it starts works on the same folders.
  assert.equal(shellEnv.HICANVAS_CANVAS_DIR, join(dir, 'project', 'canvas'))
  assert.equal(chinese.describe(desktopFault('helper', 'test')), '这一步没做成（helper）。')
  assert.throws(() => chinese.requests.start({}), /helper/)
  assert.throws(() => actions({ env }).requests.words(), /helper/)
})

test('界面语言变了：外壳收到一条 words 消息换菜单和窗口的字，出错也按新语言说，下次开场从它开始', async t => {
  const { env } = await place(t)
  const told = []
  const { requests, describe } = actions({ env: { ...env }, tell: (event, values) => told.push({ event, values }) })
  requests.start({ systemLanguages: ['zh-CN'] })
  await requests.language({ value: 'en' })
  assert.deepEqual(told.map(({ event, values }) => [event, values.words.language, quit(values.words), values.words.dialog.ok]),
    [['words', 'en', 'Quit hiCanvas', 'OK']])
  assert.deepEqual(requests.words(), told[0].values.words)
  assert.equal(describe(desktopFault('helper', 'test')), 'This step didn’t work (helper).')
  // The same language again tells nothing; one it does not have is refused.
  await requests.language({ value: 'en' })
  await assert.rejects(requests.language({ value: 'fr' }), /language/)
  assert.equal(told.length, 1)
  assert.equal(actions({ env: { ...env } }).requests.start({ systemLanguages: ['zh-CN'] }).words.language, 'en')
})

test('去哪里的规矩：画板窗口只在画板的本机服务里走，许可窗口只看许可文件，网页地址交给浏览器', async t => {
  const { dir, env } = await place(t)
  const { requests } = actions({ env })
  assert.throws(() => requests.navigation({ url: 'http://127.0.0.1:1/' }), /helper/)
  requests.start({ resourcesPath: join(dir, 'Resources') })
  const page = 'http://127.0.0.1:1/?conversation=a'
  assert.deepEqual(requests.navigation({ url: 'http://127.0.0.1:1/?conversation=b', origin: page }), { canvas: true, notice: false, external: true })
  assert.deepEqual(requests.navigation({ url: 'http://127.0.0.1:1/api/canvas', origin: page }), { canvas: false, notice: false, external: true })
  assert.deepEqual(requests.navigation({ url: 'http://127.0.0.1:2/', origin: page }), { canvas: false, notice: false, external: true })
  assert.deepEqual(requests.navigation({ url: 'https://example.com/', origin: page }), { canvas: false, notice: false, external: true })
  // No page to go from (the notices' window): never the board's.
  assert.equal(requests.navigation({ url: 'http://127.0.0.1:1/' }).canvas, false)
  const notices = join(dir, 'Resources', 'third-party-licenses')
  assert.deepEqual(requests.navigation({ url: pathToFileURL(join(notices, 'index-en.html')).href }), { canvas: false, notice: true, external: false })
  assert.equal(requests.navigation({ url: pathToFileURL(join(dir, 'Resources', 'other.html')).href }).notice, false)
  assert.equal(requests.navigation({ url: `${pathToFileURL(join(notices, 'index.html')).href}?x` }).notice, false)
  assert.deepEqual(requests.navigation({ url: 'mailto:someone@example.com' }), { canvas: false, notice: false, external: false })
})

// A background service as far as the shell asks: its health for these board folders, its version.
async function service(t, { workspace, own = version }) {
  const server = createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname
    const body = path === '/api/health' ? { name: 'hiCanvas', protocol: 2, workspace, canvasMode: 'single' }
      : path === '/api/service' ? { name: 'hiCanvas', version: own, pid: 0 } : null
    response.writeHead(body ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(body ?? {}))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return server.address().port
}

// The helper as the shell runs it; `ask` sends a request and waits for its answer.
function helper(t, env) {
  const child = spawn(process.execPath, [join(root, 'desktop/helper.mjs')], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
  t.after(() => child.kill())
  const waiting = new Map()
  let buffer = '', next = 0
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    const lines = (buffer += chunk).split('\n')
    buffer = lines.pop()
    for (const line of lines) { const message = JSON.parse(line); waiting.get(message.id)?.(message); waiting.delete(message.id) }
  })
  return {
    ask: (method, params) => new Promise(resolve => { const id = ++next; waiting.set(id, resolve); child.stdin.write(helperLine({ id, method, params })) }),
    raw: line => new Promise(resolve => { waiting.set(null, resolve); child.stdin.write(line) }),
    end: () => new Promise(resolve => { child.once('exit', resolve); child.stdin.end() }),
  }
}

test('助手进程：画板地址来自已在跑的同一资料目录的本机服务；链接要对得上；出错按界面语言说；关了输入就退出', async t => {
  const { dir, env } = await place(t)
  const workspace = workspaceIdentity(join(dir, 'project', 'canvas'))
  const port = await service(t, { workspace })
  const base = `http://127.0.0.1:${port}`
  const run = helper(t, { ...env, HICANVAS_PORT: String(port) })
  assert.equal((await run.ask('start', { systemLanguages: ['zh-CN'] })).result.baseUrl, base)
  // Its own version is running there for these folders: the home of the board, nothing started.
  assert.deepEqual(await run.ask('canvas', {}), { id: 2, result: { url: `${base}/` } })
  const board = `${base}/?conversation=abc`
  assert.deepEqual((await run.ask('canvas', { link: canvasDeepLink(board, workspace) })).result, { url: board })
  assert.equal((await run.ask('canvas', { link: canvasDeepLink(board, '0'.repeat(64)) })).error.message, '画板链接与本机资料目录不匹配。')
  assert.equal((await run.ask('canvas', { link: 'hicanvas://open?url=http://example.com/' })).error.message, '仅支持本机 hiCanvas 服务地址。')
  assert.equal((await run.ask('nothing', {})).error.message, '这一步没做成（helper）。')
  assert.equal((await run.raw('{oops\n')).error.message, '这一步没做成（helper）。')
  assert.equal(await run.end(), 0)
  // The 界面语言 the page last told, kept in the shell's folder: its words and its failures in it.
  await mkdir(join(dir, 'config'), { recursive: true })
  await writeFile(join(dir, 'config', 'interface-language.json'), '{"language":"en"}\n')
  const english = helper(t, { ...env, HICANVAS_PORT: String(port) })
  assert.equal(quit((await english.ask('start', { systemLanguages: ['zh-CN'] })).result.words), 'Quit hiCanvas')
  assert.equal((await english.ask('canvas', { link: canvasDeepLink(board, '0'.repeat(64)) })).error.message,
    'The board link doesn’t match the data folder on this computer.')
  assert.equal((await english.ask('nothing', {})).error.message, 'This step didn’t work (helper).')
})

test('另一版的后台在跑时，开场请它让位（#601 的规矩），由助手用自己的 Node 起这一版', async t => {
  const { dir, env } = await place(t)
  const calls = []
  const { requests } = actions({ env, service: async (...args) => { calls.push(args) } })
  requests.start({})
  assert.deepEqual(await requests.canvas({}), { url: 'http://127.0.0.1:1/' })
  assert.equal(calls.length, 1)
  const [baseUrl, options] = calls[0]
  assert.equal(baseUrl, 'http://127.0.0.1:1')
  assert.deepEqual({ appRoot: options.appRoot, version: options.version, replace: options.replace, canvasDir: options.canvasDir },
    { appRoot: root, version, replace: 'different', canvasDir: join(dir, 'project', 'canvas') })
})

// The Skill as the page's AI 接入 and the menu use it (#619), in a home of the test's own: what the
// helper asks the shell is kept, and answered as `answers` says.
async function skillPlace(t, roots) {
  const { dir, env } = await place(t)
  const home = join(dir, 'home')
  for (const root of roots) await mkdir(join(home, root), { recursive: true })
  const asks = [], answers = {}
  const ask = async (method, params) => {
    asks.push({ method, params })
    const answer = answers[method]
    return typeof answer === 'function' ? answer(params) : answer ?? null
  }
  const { requests } = actions({ env: { ...env, HICANVAS_SKILL_HOME: home, CODEX_HOME: join(dir, 'codex') }, ask })
  requests.start({ systemLanguages: ['zh-CN'] })
  return { dir, home: await realpath(home), asks, answers, requests }
}

test('技能：开场找到唯一的技能目录就直接部署；页面查状态、复制接入指令都经外壳，复制写进剪贴板后才回答', async t => {
  const { home, asks, answers, requests } = await skillPlace(t, ['.claude/skills'])
  assert.equal(requests['skill.status']().status, 'checking')
  const state = await requests['skill.setup']()
  assert.equal(state.status, 'installed')
  assert.equal(state.destination, join(home, '.claude/skills/hicanvas'))
  assert.equal(state.command, join(root, 'bin', 'hicanvas-mcp.mjs'))
  assert.deepEqual(asks, [])
  assert.equal(requests['skill.status']().status, 'installed')
  let release, done = false
  answers.clipboard = () => new Promise(resolve => { release = resolve })
  const copy = requests['skill.copy']().then(said => { done = true; return said })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(asks.map(({ method }) => method), ['clipboard'])
  assert.ok(asks[0].params.text.includes(join(home, '.claude/skills/hicanvas/references/connect.md')))
  assert.equal(done, false)
  release(null)
  assert.equal(await copy, '接入指令已复制，粘贴给要接入的 AI 即可。')
})

test('技能：找到多个目录、或在 AI 接入里换目录时，经外壳弹选文件夹；取消就记下不再自动问；只认测试自己的目录', async t => {
  const { dir, home, asks, answers, requests } = await skillPlace(t, ['.claude/skills', '.codex/skills'])
  // CODEX_HOME is the person's own setting: with a home of the shell's, it is not looked at.
  await mkdir(join(dir, 'codex', 'skills'), { recursive: true })
  answers['dialog.folder'] = { canceled: true, filePaths: [] }
  assert.equal((await requests['skill.setup']()).status, 'deferred')
  assert.equal(asks.length, 1)
  assert.equal(asks[0].method, 'dialog.folder')
  assert.deepEqual(asks[0].params.properties, ['openDirectory', 'createDirectory'])
  assert.equal(asks[0].params.defaultPath, join(home, '.claude/skills'))
  assert.ok(asks[0].params.message.includes(join(home, '.codex/skills')))
  assert.ok(!asks[0].params.message.includes(join(dir, 'codex')))
  const chosen = join(dir, 'chosen')
  await mkdir(chosen)
  answers['dialog.folder'] = { canceled: false, filePaths: [chosen] }
  const state = await requests['skill.choose']()
  assert.equal(state.status, 'installed')
  assert.equal(state.destination, join(await realpath(chosen), 'hicanvas'))
})

test('技能：菜单的 AI 接入对话框经外壳弹出，按钮按界面语言；选「复制」时剪贴板写好才结束；没部署时复制被拒绝', async t => {
  const { asks, answers, requests } = await skillPlace(t, ['.claude/skills'])
  await assert.rejects(async () => requests['skill.copy'](), /先完成/)
  await requests['skill.setup']()
  answers['dialog.message'] = { response: 1 }
  await requests['skill.connection']()
  assert.deepEqual(asks.map(({ method }) => method), ['dialog.message', 'clipboard'])
  assert.deepEqual(asks[0].params.buttons, ['关闭', '复制接入指令', '更改部署目录'])
  await requests.language({ value: 'en' })
  answers['dialog.message'] = { response: 0 }
  await requests['skill.connection']()
  assert.deepEqual(asks[2].params.buttons.length, 3)
  assert.notDeepEqual(asks[2].params.buttons, asks[0].params.buttons)
  assert.equal(asks.length, 3)
})
