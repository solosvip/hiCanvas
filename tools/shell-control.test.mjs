import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { controlMarker, controlPort, holdControlPort, lineReader, makeApp, opaqueMethod, shellRecord } from './shell-control.mjs'

// The Swift shell's control port for the checks (#621): in the development build only, never in what
// packing ships, and its lines read whole however they arrive.
const sources = new URL('../desktop/mac/Sources/hiCanvas/', import.meta.url)

test('控制口只在开发版里：它的四个文件整份包在 #if DEBUG 里，开关的名字只在控制口里出现', () => {
  const own = ['ControlPort.swift', 'ControlInput.swift', 'ControlTarget.swift', 'ControlSystem.swift']
  for (const name of own) {
    const text = readFileSync(new URL(name, sources), 'utf8')
    assert.match(text, /^#if DEBUG\n/, `${name} 开头不是 #if DEBUG`)
    assert.match(text, /\n#endif\n$/, `${name} 结尾不是 #endif`)
  }
  // The switch the packed app is searched for: named once, in the port, so the search means something.
  const named = readdirSync(sources).filter(name => readFileSync(new URL(name, sources), 'utf8').includes(controlMarker))
  assert.deepEqual(named, ['ControlPort.swift'])
})

test('控制口的标记：有就认出、没有就不认；要它有却没有、要它没有却有，都报出来', t => {
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-shell-control-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  assert.equal(controlPort(Buffer.from(`abc\0${controlMarker}\0def`)), true)
  assert.equal(controlPort(Buffer.from('abc\0HICANVAS_SHELL\0def')), false)
  const debug = join(folder, 'debug'), release = join(folder, 'release')
  writeFileSync(debug, `\0${controlMarker}\0${opaqueMethod}\0`)
  writeFileSync(release, '\0nothing here\0')
  holdControlPort(debug, true)
  holdControlPort(release, false)
  assert.throws(() => holdControlPort(debug, false), /有检查用的控制口.*正式版只能是 release 构建/)
  assert.throws(() => holdControlPort(release, true), /没有控制口.*空过/)
  // The method that shows a clear window, alone in a release build, is reported too.
  writeFileSync(release, `\0${opaqueMethod}\0`)
  assert.throws(() => holdControlPort(release, false), /有检查用的控制口/)
})

test('控制口的行：一块里几行、一行拆在几块里，都按整行各读一次；空行跳过', () => {
  const read = [], take = lineReader(message => read.push(message))
  take('{"id":1,"result":2}\n{"event":"rea')
  assert.deepEqual(read, [{ id: 1, result: 2 }])
  take('dy"}\n\n{"id":2,')
  take('"error":"x"}\n')
  assert.deepEqual(read, [{ id: 1, result: 2 }, { event: 'ready' }, { id: 2, error: 'x' }])
  assert.throws(() => take('not json\n'))
})

test('外壳跑过什么：页面加载的项目脚本没法分行，整份算；外壳的 Swift 文件全部整份算；没在记录时什么也不写', t => {
  assert.equal(shellRecord(''), null)
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-shell-record-')), page = join(folder, 'page')
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const record = shellRecord(page)
  const started = readdirSync(page).filter(name => name.startsWith('started-'))
  assert.equal(started.length, 1)
  const page1 = 'http://127.0.0.1:1/src/main.jsx'
  record.write([page1, 'http://127.0.0.1:1/node_modules/.vite/deps/react.js?v=1', 'http://127.0.0.1:1/@vite/client', page1, 'http://a1.localhost:2/child.js'])
  const written = readdirSync(page).filter(name => name.startsWith(`page-${started[0].slice(8)}-`))
  assert.equal(written.length, 1, '页面记录的名字要对得上开始的记号，读记录的才认')
  const { scripts, lost, failures, content, whole } = JSON.parse(readFileSync(join(page, written[0]), 'utf8'))
  // The project's own, once each; Vite's and its packages' are no files of the project; a content page's counted.
  assert.deepEqual({ scripts, lost, failures, content }, { scripts: [], lost: [page1], failures: [], content: 1 })
  assert.equal(whole[0], 'desktop/mac/Package.swift')
  for (const name of ['ShellCore/HelperProcess.swift', 'hiCanvas/Shell.swift', 'hiCanvas/ControlPort.swift']) {
    assert.ok(whole.includes(`desktop/mac/Sources/${name}`), name)
  }
  assert.ok(whole.every(path => existsSync(new URL(`../${path}`, import.meta.url))))
})

test('外壳跑过什么：等外壳的 Node 助手写下它的执行记录，等不到就报', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-shell-settle-')), nodes = join(folder, 'node')
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const record = shellRecord(join(folder, 'page'))
  await record.settled(50)
  mkdirSync(nodes)
  writeFileSync(join(nodes, 'started-123'), '')
  await assert.rejects(record.settled(50), /Node 助手 50 毫秒内没写下执行记录/)
  writeFileSync(join(nodes, 'coverage-123-1-0.json'), '{}')
  await record.settled(50)
})

test('外壳趁服务还在起先打包：没打成的话照原话报出来，不会当成打好了', { skip: process.platform === 'darwin' && '在 Mac 上会真去编译外壳' }, async () => {
  const app = join(tmpdir(), 'hicanvas-no-shell.app')
  await assert.rejects(makeApp({ app, environment: {} }), /Swift 外壳只在 Mac 上构建/)
})
