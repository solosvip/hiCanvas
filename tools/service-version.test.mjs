import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { workspaceIdentity } from '../mcp/connection.mjs'
import { ensureService } from '../mcp/startup.mjs'
import { shouldReplace } from '../mcp/service-version.mjs'
import { createHiCanvasService, retireService } from '../server/local-service.mjs'

// 换了版本的应用不沿用还在跑的另一版后台（#601）。旧后台是本进程里的真服务，「停掉它」由假的进程工具代办，
// 不会真的给测试进程发信号；新起的后台是临时应用目录里一个只会答健康检查的小服务。
async function setup(t, { version = '0.0.1', oldStyle = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'hicanvas-version-'))
  const canvasDir = join(dir, 'canvas'), settingsDir = join(dir, 'settings')
  const health = {
    name: 'hiCanvas', protocol: 2, canvasMode: 'single', workspace: workspaceIdentity(canvasDir), settingsWorkspace: workspaceIdentity(settingsDir),
  }
  const old = oldStyle
    ? createServer((req, res) => {
      const body = req.url === '/api/health' ? JSON.stringify(health) : ''
      res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' })
      res.end(body)
    })
    : createHiCanvasService({ distDir: dir, canvasDir, settingsDir, version })
  await new Promise(resolve => old.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${old.address().port}`
  let closed = false
  const close = async () => { if (closed) return; closed = true; old.closeAllConnections(); await new Promise(resolve => old.close(resolve)) }
  const appRoot = join(dir, 'app')
  await mkdir(join(appRoot, 'dist'), { recursive: true })
  await mkdir(join(appRoot, 'runtime'), { recursive: true })
  await writeFile(join(appRoot, 'dist', 'index.html'), '')
  await writeFile(join(appRoot, 'runtime', 'service.mjs'), `import { createServer } from 'node:http'
const health = ${JSON.stringify(health)}
createServer((req, res) => {
  const body = req.url === '/api/health' ? health : req.url === '/api/service' ? { name: 'hiCanvas', version: '0.0.2', pid: process.pid } : null
  res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' })
  res.end(body ? JSON.stringify(body) : '')
}).listen(Number(new URL(process.env.HICANVAS_URL).port), '127.0.0.1')
process.on('SIGTERM', () => process.exit(0))
`)
  const signals = []
  const processes = {
    listening: async () => 4242,
    command: async () => '/Applications/hiCanvas.app/Contents/MacOS/hiCanvas /Applications/hiCanvas.app/Contents/Resources/app.asar/runtime/service.mjs',
    signal: (pid, signal) => { signals.push([pid, signal]); close() },
    alive: () => !closed,
  }
  t.after(async () => {
    const started = await fetch(base + '/api/service').then(response => response.json()).catch(() => null)
    if (started?.version === '0.0.2' && started.pid !== process.pid) process.kill(started.pid, 'SIGTERM')
    await close()
    await rm(dir, { recursive: true, force: true })
  })
  return { base, options: { canvasDir, settingsDir, appRoot, processes }, signals }
}
const answer = async base => (await fetch(base + '/api/service')).json()

test('后台报出自己的版本和进程号', async t => {
  const { base } = await setup(t, { version: '0.0.1' })
  assert.deepEqual(await answer(base), { name: 'hiCanvas', version: '0.0.1', pid: process.pid })
})

test('桌面应用遇到另一版的后台：请它退出、等它退干净，再起自己的版本', async t => {
  const { base, options, signals } = await setup(t, { version: '0.0.1' })
  await ensureService(base, { ...options, version: '0.0.2', replace: 'different' })
  assert.deepEqual(signals, [[process.pid, 'SIGTERM']], '用后台自己报的进程号')
  assert.equal((await answer(base)).version, '0.0.2')
})

test('同一版本照旧沿用，不停也不重起', async t => {
  const { base, options, signals } = await setup(t, { version: '0.0.2' })
  await ensureService(base, { ...options, version: '0.0.2', replace: 'different' })
  assert.deepEqual(signals, [])
  assert.equal((await answer(base)).pid, process.pid)
})

test('不报版本的旧后台：按端口找到进程、认出是 hiCanvas 后台才停', async t => {
  const { base, options, signals } = await setup(t, { oldStyle: true })
  await ensureService(base, { ...options, version: '0.0.2', replace: 'different' })
  assert.deepEqual(signals, [[4242, 'SIGTERM']])
  assert.equal((await answer(base)).version, '0.0.2')
})

test('端口上的进程认不出是 hiCanvas 后台时（比如开发时的 Vite 服务）不停它，照旧沿用', async t => {
  const { base, options, signals } = await setup(t, { oldStyle: true })
  const processes = { ...options.processes, command: async () => 'node /somewhere/node_modules/.bin/vite' }
  await ensureService(base, { ...options, processes, version: '0.0.2', replace: 'different' })
  assert.deepEqual(signals, [])
  assert.equal((await fetch(base + '/api/service')).status, 404, '还是原来那个不报版本的服务')
})

test('没指定版本的后台报的是程序旁边 package.json 的版本，MCP 不会把同一份代码的后台当成旧的', async t => {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const dir = await mkdtemp(join(tmpdir(), 'hicanvas-version-'))
  const server = createHiCanvasService({ distDir: dir, canvasDir: join(dir, 'canvas'), settingsDir: join(dir, 'settings') })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }) })
  assert.equal((await answer(`http://127.0.0.1:${server.address().port}`)).version, version)
})

test('自己这一版起不来（还没构建）时不停旧后台', async t => {
  const { base, options, signals } = await setup(t, { version: '0.0.1' })
  await assert.rejects(ensureService(base, { ...options, appRoot: join(options.appRoot, 'missing'), version: '0.0.2', replace: 'different' }), /尚未构建/)
  assert.deepEqual(signals, [])
  assert.equal((await answer(base)).version, '0.0.1')
})

test('旧后台迟迟不退出时报错，不另起一个', async t => {
  const { base, options } = await setup(t, { version: '0.0.1' })
  const processes = { ...options.processes, signal: () => {}, alive: () => true }
  await assert.rejects(ensureService(base, { ...options, processes, retireWait: 300, version: '0.0.2', replace: 'different' }), /还在做完手上的生图/)
  assert.equal((await answer(base)).version, '0.0.1')
})

test('MCP 只换掉比自己旧的后台；没给自己版本的照旧沿用', () => {
  assert.equal(shouldReplace({ version: '0.0.9' }, '0.0.10', 'older'), true, '按数字比，不按字面')
  assert.equal(shouldReplace({ version: '0.0.320' }, '0.0.319', 'older'), false)
  assert.equal(shouldReplace({ version: '0.0.319' }, '0.0.319', 'older'), false)
  assert.equal(shouldReplace({}, '0.0.319', 'older'), true, '不报版本的是 0.0.318 及更早')
  assert.equal(shouldReplace({ version: '0.0.320' }, '0.0.319', 'different'), true, '桌面应用退回旧版时也换')
  assert.equal(shouldReplace({ version: '0.0.1' }, undefined, 'different'), false)
  assert.equal(shouldReplace({ version: '0.0.1' }, '0.0.2', undefined), false)
})

test('后台收到停止信号：先不再接新请求，等手上的生图做完才算停下', async () => {
  const steps = []
  let finish
  const server = {
    close: done => { steps.push('close'); done() },
    closeAllConnections: () => steps.push('connections'),
    waitForIdle: () => new Promise(resolve => { finish = () => { steps.push('idle'); resolve() } }),
  }
  const stopped = retireService(server).then(() => steps.push('stopped'))
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(steps, ['close', 'connections'], '生图没做完不算停下')
  finish()
  await stopped
  assert.deepEqual(steps, ['close', 'connections', 'idle', 'stopped'])
})
