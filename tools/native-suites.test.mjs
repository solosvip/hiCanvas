import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { selectNativeSuite } from './renderer-preview/native-suites.mjs'
import { runNativeSuite } from './renderer-preview/native-suite-runner.mjs'
import { quietPage } from './renderer-preview/frame-title-zoom.mjs'
import { appeared, middle, undone } from './ui-preview/steps.mjs'

// The priority and report contracts below come from the pre-refactor entry,
// not from iterating the new registry and accepting whatever it contains.
const priority = [
  'shapeLinksOnly', 'embedsOnly', 'focusOnly', 'slidesOnly', 'framesOnly', 'imagesOnly', 'videosOnly', 'videoBoardOnly', 'snappingOnly', 'notesOnly',
  'connectionsOnly', 'textEditingOnly', 'textFormatOnly', 'typingOnly', 'commandOnly', 'themeOnly', 'detailsOnly', 'outlinesOnly', 'actionsOnly',
  'lasersOnly', 'erasersOnly', 'drawOnly', 'creationOnly', 'selectionSemanticsOnly', 'keyboardOnly', 'handlesOnly',
  'galleryOnly', 'contentSecurityOnly', 'cameraOnly'
]
// Those without an address are made of stages, each of which opens a board of its own (#883).
const contracts = [
  ['resourceConflictsOnly', 'resource-conflicts', null, [['resourceConflicts']]],
  ['shapeLinksOnly', 'shape-links', null, [['shapeLinks']]],
  ['embedsOnly', 'embeds', null, [['embeds']]],
  ['focusOnly', 'focus-keys', null, [['focus']], ['runtime', 'sourceHash']],
  ['slidesOnly', 'slides', 'gallery=slides&edgeScrolling=0', [['slides', 'guards']], ['runtime', 'sourceHash']],
  ['framesOnly', 'frames', null, [['frames']]],
  ['imagesOnly', 'image-import', 'gallery=image-import&edgeScrolling=0', [['images'], ['svg', 'svgSecurity'], ['mediaCleanup'], ['pictures']]],
  ['videosOnly', 'videos', 'gallery=videos&edgeScrolling=0', [['videos'], ['copies']]],
  ['videoBoardOnly', 'video-board', 'gallery=videos&edgeScrolling=0', [['mediaCleanup'], ['bands']]],
  ['snappingOnly', 'snapping', null, [['snapping']]],
  ['notesOnly', 'note-editing', null, [['notes']]],
  ['connectionsOnly', 'connection-editing', null, [['connections'], ['targets'], ['places'], ['elbow']]],
  ['textEditingOnly', 'text-editing', null, [['textEditing'], ['richText']]],
  ['textFormatOnly', 'text-format', null, [['textFormat']]],
  ['typingOnly', 'typing', null, [['reclick'], ['typingPress']]],
  ['commandOnly', 'command', null, [['command']]],
  ['themeOnly', 'theme', null, [['theme']]],
  ['detailsOnly', 'details', null, [['details']]],
  ['outlinesOnly', 'outlines', null, [['outlines'], ['hints'], ['crop']]],
  ['actionsOnly', 'selection-actions', null, [['actions'], ['duplicates']]],
  ['lasersOnly', 'laser', null, [['laser']], ['runtime', 'sourceHash']],
  ['erasersOnly', 'eraser', 'gallery=eraser&edgeScrolling=0', [['eraser']]],
  ['drawOnly', 'draw-input', 'gallery=draw-input', [['draw']]],
  ['creationOnly', 'creation', 'gallery=creation&edgeScrolling=0', [['creation']]],
  ['selectionSemanticsOnly', 'selection-semantics', null, [['selectionSemantics'], ['inputContexts'], ['pick']]],
  ['keyboardOnly', 'keyboard', 'count=500', [['keyboard']]],
  ['handlesOnly', 'handles', 'count=500', [['handles']]],
  ['cameraOnly', 'camera', 'count=500', [['camera']], []],
  ['galleryOnly', 'gallery', 'gallery=shapes', [['gallery']]],
  ['contentSecurityOnly', 'content-security', '', [['content']]],
]

test('书签媒体独立入口登记，不替代既有embeds；纯Node选择不开浏览器', () => {
  const selected = selectNativeSuite({ bookmarkMediaOnly: true })
  assert.equal(selected?.key, 'bookmark-media')
  assert.equal(selected.query, 'gallery=bookmark-media&edgeScrolling=0')
  assert.deepEqual(selected.samples.map(sample => Object.keys(sample)), [['bookmarkMedia']])
  assert.deepEqual(selected.report, ['runtime', 'sourceHash'])
  assert.equal(selectNativeSuite({ bookmarkMediaOnly: true, embedsOnly: true }).flag, 'embedsOnly')
})

test('书签媒体登记的open将准备对象交给runner及守卫，不丢失prepared；剪贴板守卫先装进 WebKit 窗口（#622）', async t => {
  const f = await fixture(t), selected = selectNativeSuite({ bookmarkMediaOnly: true })
  // Interface-only fixture: these values do not prove real browser guards.
  const guards = []
  f.window.context = { async addInitScript(source) { guards.push(source) } }
  f.window.webContents.executeJavaScript = async code => code.includes('getState()')
    ? { ready: true } : { blocked: 2, violations: 2, childBlocked: 1, childViolations: 1 }
  const suite = { ...selected, samples: [{ bookmarkMedia: async context => {
    assert.equal(context.window, f.window)
    assert.equal(guards.length, 1)
    assert.equal(context.prepared.browserProof.childBlocked, 1)
    assert.deepEqual(selected.guardCalls(context), [])
    return { preparedDelivered: true }
  } }] }
  assert.equal(await runNativeSuite(suite, f.context), true)
  assert.deepEqual((await f.report()).samples, [{ bookmarkMedia: { preparedDelivered: true } }])
  assert.equal(f.events.filter(event => event[0] === 'create').length, 1)
})

test('每个入口标记都分派到它自己那一项', () => {
  for (const flag of priority) {
    const selected = selectNativeSuite({ [flag]: true })
    assert.equal(selected?.flag, flag, flag)
  }
})

test('任意两个入口同时启用仍按原优先级，语义选择优先于键盘', () => {
  for (let first = 0; first < priority.length; first++) for (let next = first + 1; next < priority.length; next++) {
    const flags = [priority[first], priority[next]]
    assert.equal(selectNativeSuite(Object.fromEntries(flags.map(flag => [flag, true])))?.flag, flags[0], flags.join(' + '))
  }
})

test('不改truthy语义，空配置、未知入口及单独eraserColorOnly仍不分派', () => {
  for (const value of [1, 'yes', [], {}]) assert.equal(selectNativeSuite({ framesOnly: value })?.flag, 'framesOnly')
  for (const value of [false, 0, '', null, undefined]) assert.equal(selectNativeSuite({ framesOnly: value }), undefined)
  for (const manifest of [{}, { futureOnly: true }, { eraserColorOnly: true }]) assert.equal(selectNativeSuite(manifest), undefined)
})

test('入表项保留原窗口、URL、sample分组和成功报告附加字段', () => {
  for (const [flag, key, query, fields, report = ['runtime']] of contracts) {
    const suite = selectNativeSuite({ [flag]: true })
    assert.equal(suite.key, key, flag)
    assert.equal(suite.query, query, flag)
    assert.deepEqual(suite.samples.map(sample => Object.keys(sample)), fields, flag)
    assert.deepEqual(suite.report, report, flag)
  }
})

async function fixture(t, options = {}) {
  const base = resolve(import.meta.dirname, '../.scratch')
  await mkdir(base, { recursive: true })
  const directory = await mkdtemp(join(base, 'native-suite-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const events = [], calls = [], samples = [], errors = [], blocked = []
  const manifest = { url: 'http://127.0.0.1:43397', output: directory, result: join(directory, 'result.json'), sourceHash: 'fixture-source', videoFiles: { file: 'synthetic.webm' } }
  const window = {
    async loadURL(url) { events.push(['load', url]); if (options.navigationError) throw options.navigationError },
    webContents: { async executeJavaScript() { events.push(['state']); return options.state || { ready: true } } },
    destroy() { events.push(['destroy']) },
  }
  let currentWindow
  const context = {
    manifest, samples, errors, blocked,
    createWindow(key) { events.push(['create', key]); currentWindow = window; return window },
  }
  const suite = { flag: 'fixtureOnly', key: 'fixture', query: 'gallery=fixture&edgeScrolling=0', samples: [{ sample: async () => ({ checks: 1 }) }], report: ['runtime'] }
  return { context, suite, window, events, calls, directory, current: () => currentWindow, report: async () => JSON.parse(await readFile(manifest.result, 'utf8')) }
}

test('没有登记的专项不创建窗口、不写结果', async t => {
  const f = await fixture(t)
  assert.equal(await runNativeSuite(selectNativeSuite({ unknownOnly: true }), f.context), false)
  assert.deepEqual(f.events, [])
  await assert.rejects(f.report, { code: 'ENOENT' })
})

test('先公布当前窗口、准备再导航；每个字段顺序await，每个完整sample立即保留', async t => {
  const f = await fixture(t), prepared = { negative: { main: 'blocked' } }
  f.suite.prepare = async context => {
    assert.equal(f.current(), f.window)
    assert.equal(context.window, f.window)
    f.events.push(['prepare'])
    return prepared
  }
  f.suite.samples = [
    { first: async context => {
      assert.equal(context.manifest, f.context.manifest)
      assert.equal(context.prepared, prepared)
      assert.equal(context.manifest.videoFiles, f.context.manifest.videoFiles)
      f.events.push(['first:start']); await Promise.resolve(); f.events.push(['first:end'])
      return { stage: 'first', checks: 2 }
    }, guards: async context => context.prepared.negative },
    { second: async () => {
      assert.deepEqual(f.context.samples, [{ first: { stage: 'first', checks: 2 }, guards: prepared.negative }])
      f.events.push(['second'])
      return { stage: 'second', checks: 3 }
    } },
  ]
  assert.equal(await runNativeSuite(f.suite, f.context), true)
  assert.deepEqual(f.events.map(event => event[0]), ['create', 'prepare', 'load', 'state', 'first:start', 'first:end', 'second'])
  assert.equal(f.events.find(event => event[0] === 'load')[1], `${f.context.manifest.url}/?${f.suite.query}`)
  const report = await f.report()
  assert.deepEqual(report.samples, f.context.samples)
  assert.deepEqual(report.errors, []); assert.deepEqual(report.blocked, [])
  assert.deepEqual(report.runtime, process.versions)
  assert.deepEqual(Object.keys(report).sort(), ['samples', 'errors', 'blocked', 'runtime'].sort())
})

test('一段一段的专项不先开画板，由各段自己开；段经 stage 拿，只跑分到的，一段都没分到就报红（#883）', async t => {
  const saved = process.env.HICANVAS_NATIVE_PART
  t.after(() => { if (saved === undefined) delete process.env.HICANVAS_NATIVE_PART; else process.env.HICANVAS_NATIVE_PART = saved })
  const walk = async part => {
    const f = await fixture(t), went = []
    if (part) process.env.HICANVAS_NATIVE_PART = part; else delete process.env.HICANVAS_NATIVE_PART
    const take = names => async ({ stage }) => { went.push(...names.filter(name => stage(name))); return { went: went.length } }
    Object.assign(f.suite, { query: null, shares: true, samples: [{ first: take(['甲', '乙']) }, { second: take(['丙']) }] })
    const run = runNativeSuite(f.suite, f.context)
    return { f, run, went }
  }
  const whole = await walk()
  assert.equal(await whole.run, true)
  assert.deepEqual([whole.went, whole.f.events.map(([name]) => name)], [['甲', '乙', '丙'], ['create']])
  // The report says how many stages there are and how many of them ran, for the check to hold its own count against.
  assert.deepEqual((await whole.f.report()).stages, { asked: 3, ran: 3 })
  const second = await walk('2/2')
  await second.run
  const { samples, stages } = await second.f.report()
  assert.deepEqual([second.went, samples.length, stages], [['乙'], 2, { asked: 3, ran: 1 }])
  const idle = await walk('4/4')
  await assert.rejects(idle.run, /fixture 只有 3 段，分成 4 份，第 4 份什么都没跑。/)
  await assert.rejects(idle.f.report, { code: 'ENOENT' })
})

test('样本按份轮流跑的专项（inTurns）只跑分到的那几个，不分份时全跑；一个都没分到就报红', async t => {
  const saved = process.env.HICANVAS_NATIVE_PART
  t.after(() => { if (saved === undefined) delete process.env.HICANVAS_NATIVE_PART; else process.env.HICANVAS_NATIVE_PART = saved })
  const walk = async part => {
    const f = await fixture(t), went = []
    if (part) process.env.HICANVAS_NATIVE_PART = part; else delete process.env.HICANVAS_NATIVE_PART
    Object.assign(f.suite, { inTurns: true, samples: ['甲', '乙', '丙'].map(name => ({ [name]: async () => went.push(name) })) })
    return { f, run: runNativeSuite(f.suite, f.context), went }
  }
  const whole = await walk()
  assert.equal(await whole.run, true)
  assert.deepEqual(whole.went, ['甲', '乙', '丙'])
  const second = await walk('2/2')
  await second.run
  const { samples, stages } = await second.f.report()
  assert.deepEqual([second.went, samples.length, stages], [['乙'], 1, { asked: 3, ran: 1 }])
  await assert.rejects((await walk('4/4')).run, /只有 3 段，分成 4 份，第 4 份什么都没跑。/)
  assert.equal(selectNativeSuite({ imagesOnly: true }).inTurns, true)
})

test('camera报告不补runtime，带指纹的登记项回传当次sourceHash', async t => {
  const camera = await fixture(t)
  camera.suite.report = []
  await runNativeSuite(camera.suite, camera.context)
  assert.deepEqual(Object.keys(await camera.report()).sort(), ['samples', 'errors', 'blocked'].sort())
  const hashed = await fixture(t)
  hashed.suite.report = ['runtime', 'sourceHash']
  await runNativeSuite(hashed.suite, hashed.context)
  assert.equal((await hashed.report()).sourceHash, hashed.context.manifest.sourceHash)
})

test('同一sample里的几个字段顺序执行，都在同一个对象中', async t => {
  const f = await fixture(t)
  f.suite.samples = [{
    first: async () => { await null; f.calls.push('first'); return { undo: true } }, second: () => { f.calls.push('second'); return { seen: 1 } },
  }]
  await runNativeSuite(f.suite, f.context)
  assert.deepEqual((await f.report()).samples, [{ first: { undo: true }, second: { seen: 1 } }])
  assert.deepEqual(f.calls, ['first', 'second'])
})

test('第二sample失败时第一sample仍可取证，当前窗口不被提前销毁', async t => {
  const f = await fixture(t), failure = new Error('second-stage-failure')
  f.suite.samples = [{ first: async () => ({ checks: 2 }) }, { second: async () => { throw failure } }]
  await assert.rejects(() => runNativeSuite(f.suite, f.context), error => error === failure)
  assert.deepEqual(f.context.samples, [{ first: { checks: 2 } }])
  assert.equal(f.current(), f.window)
  assert.equal(f.events.some(event => event[0] === 'destroy'), false)
  await assert.rejects(f.report, { code: 'ENOENT' })
})

test('同一sample第二字段失败时不push半个对象，保持原求值语义', async t => {
  const f = await fixture(t), failure = new Error('second-field-failure')
  f.suite.samples = [{ first: async () => ({ checks: 1 }), second: async () => { throw failure } }]
  await assert.rejects(() => runNativeSuite(f.suite, f.context), error => error === failure)
  assert.deepEqual(f.context.samples, [])
  assert.equal(f.current(), f.window)
  await assert.rejects(f.report, { code: 'ENOENT' })
})

test('prepare失败不继续导航，也不把失败窗口提前销毁', async t => {
  const f = await fixture(t), failure = new Error('prepare-failure')
  f.suite.prepare = async () => { throw failure }
  await assert.rejects(() => runNativeSuite(f.suite, f.context), error => error === failure)
  assert.deepEqual(f.events, [['create', 'fixture']])
  assert.equal(f.current(), f.window)
})

test('导航或ready报告错误时原错误向外传播，不开始专项、不写成功结果', async t => {
  for (const options of [{ navigationError: new Error('navigation-failure') }, { state: { error: 'readiness-failure' } }]) {
    const f = await fixture(t, options)
    f.suite.samples = [{ shouldNotRun: async () => assert.fail('Check ran before ready') }]
    await assert.rejects(() => runNativeSuite(f.suite, f.context), options.navigationError ? error => error === options.navigationError : /readiness-failure/)
    assert.deepEqual(f.context.samples, [])
    assert.equal(f.events.some(event => event[0] === 'destroy'), false)
    await assert.rejects(f.report, { code: 'ENOENT' })
  }
})

test('控制台错误与外部拦截都拒绝写成功结果，已完成sample仍保留', async t => {
  for (const field of ['errors', 'blocked']) {
    const f = await fixture(t)
    f.suite.samples = [{ sample: async () => { f.context[field].push('unexpected-effect'); return { checks: 1 } } }]
    await assert.rejects(() => runNativeSuite(f.suite, f.context), /unexpected-effect/)
    assert.deepEqual(f.context.samples, [{ sample: { checks: 1 } }])
    await assert.rejects(f.report, { code: 'ENOENT' })
  }
})

test('专项准备守卫的calls有记录时继续拒绝，不能只核errors和blocked', async t => {
  const f = await fixture(t)
  f.suite.prepare = async () => ({ calls: ['forbidden-call'] })
  f.suite.guardCalls = context => context.prepared.calls
  await assert.rejects(() => runNativeSuite(f.suite, f.context), /forbidden-call/)
  assert.deepEqual(f.context.samples, [{ sample: { checks: 1 } }])
  await assert.rejects(f.report, { code: 'ENOENT' })
})

test('结果落盘失败不吞错、不清空部分证据或提前关闭失败截图窗口', async t => {
  const f = await fixture(t)
  f.context.manifest.result = join(f.directory, 'missing-parent', 'result.json')
  await assert.rejects(() => runNativeSuite(f.suite, f.context), { code: 'ENOENT' })
  assert.deepEqual(f.context.samples, [{ sample: { checks: 1 } }])
  assert.equal(f.current(), f.window)
  assert.equal(f.events.some(event => event[0] === 'destroy'), false)
})

test('shapeLinksOnly接入真实开窗准备，优先于embeds并保留报告身份前缀', () => {
  const selected = selectNativeSuite({ shapeLinksOnly: true, embedsOnly: true })
  assert.equal(selected.flag, 'shapeLinksOnly')
  assert.equal(typeof selected.open, 'function')
  assert.deepEqual(selected.reportBefore, ['pid', 'fingerprint'])
  assert.equal(selected.guardKey, 'native')
})

test('资源冲突专项独立入表、懒加载，并先准备原生守卫再建首窗', async () => {
  const selected = selectNativeSuite({ resourceConflictsOnly: true, recordConflictsOnly: true, shapeLinksOnly: true })
  assert.equal(selected.flag, 'resourceConflictsOnly')
  assert.equal(typeof selected.open, 'function'); assert.equal(selected.prepare, undefined)
  assert.deepEqual(selected.reportBefore, ['pid', 'fingerprint']); assert.equal(selected.guardKey, 'native')
  const source = await readFile(new URL('./renderer-preview/native-suites.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /^import .*resource-conflicts-smoke/m)
  const probe = await readFile(new URL('./renderer-preview/resource-conflicts-smoke.mjs', import.meta.url), 'utf8')
  assert.match(probe, /return prepareShapeLinksProbe\(context\)/)
})

test('copyImageOnly先装私有写入守卫，使用输出夹具且不改变旧入口间顺序', () => {
  const selected = selectNativeSuite({ copyImageOnly: true, recordConflictsOnly: true, shapeLinksOnly: true })
  assert.equal(selected.flag, 'copyImageOnly')
  assert.equal(selected.key, 'copy-image')
  assert.equal(selected.query, 'gallery=export&case=static&edgeScrolling=0&reduceMotion=1')
  assert.equal(typeof selected.open, 'function')
  assert.deepEqual(selected.samples.map(sample => Object.keys(sample)), [['copyImage']])
  assert.deepEqual(selected.reportBefore, ['pid', 'fingerprint'])
  assert.equal(selected.guardKey, 'native')
  assert.deepEqual(selected.guardCalls({ prepared: { blocked: ['denied'] } }), ['denied'])
  assert.equal(selectNativeSuite({ recordConflictsOnly: true, shapeLinksOnly: true }).flag, 'recordConflictsOnly')
})

test('复制图片和打印都只在 WebKit 里准备守卫（#622），Electron 那份已删', async () => {
  const read = name => readFile(new URL(`./renderer-preview/${name}`, import.meta.url), 'utf8')
  await assert.rejects(read('copy-image-electron.mjs'), { code: 'ENOENT' })
  const suites = await read('native-suites.mjs')
  assert.doesNotMatch(suites, /copy-image-electron|prepareCopyImageProbe/)
  const webkitOnly = /open: async context => \{\n\s+const prepared = /.source
    + /await \(await import\('\.\/copy-image-webkit\.mjs'\)\)\.prepareCopyImageWebKit\(context\)/.source
  assert.match(suites, new RegExp(webkitOnly))
})

test('导出和扁平化的页面只在 WebKit 里开（#719），不再起 Electron', async () => {
  const read = name => readFile(new URL(`./renderer-preview/${name}`, import.meta.url), 'utf8')
  for (const name of ['export-check.mjs', 'export-smoke.mjs', 'flatten-check.mjs', 'flatten-smoke.mjs']) {
    assert.doesNotMatch(await read(name), /from 'electron'|spawnElectron|HICANVAS_TEST_ELECTRON|electron\.mjs/, name)
  }
  assert.match(await read('export-check.mjs'), /runWebKitProcess\(/)
  // Its probe takes the network from its process for good: never the one a lane keeps for the checks after it (#918).
  assert.match(await read('flatten-check.mjs'), /runWebKitSuite\([^\n]*apart: true/)
})

test('printOnly先装守卫和外壳打印替身；框没守住就拒绝调用，框自己打印和其余打印入口一律拒绝', async () => {
  const selected = selectNativeSuite({ printOnly: true, recordConflictsOnly: true })
  assert.equal(selected.flag, 'printOnly'); assert.equal(selected.key, 'print')
  assert.equal(typeof selected.open, 'function'); assert.deepEqual(selected.samples.map(sample => Object.keys(sample)), [['print']])
  assert.deepEqual(selected.reportBefore, ['pid', 'fingerprint']); assert.equal(selected.guardKey, 'native')
  assert.deepEqual(selected.guardCalls({ prepared: { blocked: ['denied'] } }), ['denied'])
  const read = name => readFile(new URL(`./renderer-preview/${name}`, import.meta.url), 'utf8')
  const probe = await read('print-smoke.mjs'), guard = probe.indexOf('refusing to call print'), call = probe.indexOf('frame.contentWindow.print()}')
  assert.ok(guard > 0 && call > guard)
  // In WebKit (#622): its guards are copy-image's WebKit ones, and nothing of Electron is left in it.
  assert.match(probe, /prepareCopyImageWebKit\(\{ \.\.\.context, printSandbox: SANDBOX \}\)/)
  assert.doesNotMatch(probe, /from 'electron'|copy-image-electron|printToPDF/)
  // The page prints as the product does in the shell (#644): through its bridge, as the preview's output takes it.
  assert.match(probe, /set\(window, 'hiCanvasDesktop', Object\.freeze\(\{ print \}\)\)/)
  const preview = await read('main.js')
  assert.match(preview, /createBrowserPrint\(\{ document: host\.ownerDocument, shellPrint: host\.ownerDocument\.defaultView\?\.hiCanvasDesktop\?\.print \}\)/)
  // The product reaches the print frame only through the guarded getter.
  const host = (await readFile(new URL('../src/new-editor/print.js', import.meta.url), 'utf8')).replace(/^\s*\/\/.*$/gm, '')
  // In the Swift shell the sheet goes to the shell's print instead (#644); the frame itself only here.
  assert.match(host, /invoke = shellPrint \? \(frame, result\) => shellPrint\(shellSheet\(result\)\) : frame => frame\.contentWindow\.print\(\)/)
  assert.doesNotMatch(host, /defaultView\.print|window\.print|frames\[|\.open\(/)
  assert.match(host, new RegExp(`'${/SANDBOX = '([^']+)'/.exec(probe)[1]}'`))
})

test('特殊open先装守卫再建首窗，准备结果交给原sample，不能重复开窗或准备', async t => {
  const f = await fixture(t), prepared = { blocked: [] }
  f.suite.open = async context => {
    assert.equal(f.current(), undefined)
    f.events.push(['guards'])
    return { window: context.createWindow('shape-links'), prepared }
  }
  f.suite.prepare = async () => assert.fail('Ordinary preparation must not run again')
  f.suite.samples = [{ shapeLinks: async context => {
    assert.equal(context.window, f.window); assert.equal(context.prepared, prepared)
    assert.equal(context.errors, f.context.errors)
    return { guardsBeforeWindow: true }
  } }]
  await runNativeSuite(f.suite, f.context)
  assert.deepEqual(f.events.map(event => event[0]), ['guards', 'create', 'load', 'state'])
  assert.deepEqual(f.context.samples, [{ shapeLinks: { guardsBeforeWindow: true } }])
})

test('特殊open建窗后失败也保留当前取证窗口，不导航或写成功报告', async t => {
  const f = await fixture(t), failure = new Error('open-proof-failed')
  f.suite.open = async context => { context.createWindow('shape-links'); throw failure }
  await assert.rejects(() => runNativeSuite(f.suite, f.context), error => error === failure)
  assert.equal(f.current(), f.window)
  assert.deepEqual(f.events, [['create', 'shape-links']])
  assert.deepEqual(f.context.samples, [])
  await assert.rejects(f.report, { code: 'ENOENT' })
})

test('报告保留pid/fingerprint原前缀及实际进程身份，native守卫非空仍拒绝', async t => {
  const f = await fixture(t)
  f.context.manifest.fingerprint = 'actual-source-identity'
  f.suite.reportBefore = ['pid', 'fingerprint']
  await runNativeSuite(f.suite, f.context)
  const report = await f.report()
  assert.deepEqual(Object.keys(report), ['pid', 'fingerprint', 'samples', 'errors', 'blocked', 'runtime'])
  assert.equal(report.pid, process.pid)
  assert.equal(report.fingerprint, 'actual-source-identity')
  const denied = await fixture(t)
  denied.suite.open = async context => ({ window: context.createWindow('shape-links'), prepared: { blocked: ['native-forbidden'] } })
  denied.suite.guardKey = 'native'
  denied.suite.guardCalls = context => context.prepared.blocked
  await assert.rejects(() => runNativeSuite(denied.suite, denied.context), error => {
    assert.deepEqual(JSON.parse(error.message), { errors: [], blocked: [], native: ['native-forbidden'] })
    return true
  })
  assert.deepEqual(denied.context.samples, [{ sample: { checks: 1 } }])
  await assert.rejects(denied.report, { code: 'ENOENT' })
})

test('图片检查入表（#622）：没有主进程剪贴板可锁，准备时只装页面里的守卫', async () => {
  const suite = selectNativeSuite({ imagesOnly: true }), sent = []
  const window = {
    async loadURL(url) { sent.push(['load', url]) },
    webContents: { on() {}, debugger: { attach() {}, async sendCommand(method) { sent.push([method]) } } },
  }
  await suite.prepare({ window })
  assert.deepEqual(sent.map(([what]) => what).slice(-1), ['Page.addScriptToEvaluateOnNewDocument'])
  assert.equal(suite.guardCalls, undefined)
})

test('画框标题量之前先等页面静下来：还在整页排版就接着等，一直不静就报红并说清还在做什么（#733）', async () => {
  const whole = { type: 'Layout', data: { root: [0, 0, 1280, 0, 1280, 800, 0, 800] } }
  const title = { type: 'Layout', data: { root: [0, 0, 200, 0, 200, 28, 0, 28] } }
  // The first two frames still lay the page out, once without saying where; then only a title's own.
  const frames = [[whole], [title, { type: 'Layout', data: {} }], [title], [whole]]
  let asked = 0
  await quietPage(async () => frames[asked++], [1280, 800])
  assert.equal(asked, 3)
  let time = 0
  const script = { type: 'FunctionCall', data: { scriptName: 'http://127.0.0.1:1/deps/react-dom_client.js?v=1' } }
  await assert.rejects(quietPage(async () => { time += 2000; return [script, whole] }, [1280, 800], { now: () => time }),
    /页面 5 秒内没静下来，还在整页排版；最后两帧里在做：FunctionCall（react-dom_client\.js）×1、Layout×1/)
  assert.equal(time, 6000)
})

test('界面步骤按下前等要点的东西真的出现：出现了再等页面静下来、重新量位置；一直没有就按原话报红（#733）', async () => {
  const waits = [], driver = { wait: async ms => { waits.push(ms) }, run: async () => { waits.push('still'); return true } }
  const answers = [null, null, [1, 2, 3, 4], [5, 6, 3, 4]]
  assert.deepEqual(await appeared(driver, async () => answers.shift(), '找不到 style.font.sans'), [5, 6, 3, 4])
  assert.deepEqual(waits, [30, 30, 'still'])
  // There already: taken as it is, nothing waited for.
  waits.length = 0
  assert.deepEqual(await appeared(driver, async () => [1, 2, 3, 4], '找不到'), [1, 2, 3, 4])
  assert.deepEqual(waits, [])
  let time = 0
  await assert.rejects(appeared({ wait: async () => { time += 2000 }, run: driver.run }, async () => null, '找不到 style.font.sans', { now: () => time }),
    /^Error: 找不到 style\.font\.sans$/)
  assert.equal(time, 6000)
})

test('量按下位置的脚本：要按的东西还没在页面上时接着等，不报脚本错（#733）', async () => {
  const button = { getBoundingClientRect: () => ({ x: 10, y: 20, width: 7, height: 6 }) }
  const found = [null, undefined, button]
  // The script runs as the page would run it, over a stand-in document.
  const driver = { wait: async () => {}, run: async script => script.startsWith('new Promise') ? true
    : new Function('document', `return ${script}`)({ querySelector: () => found.length > 1 ? found.shift() : found[0] }) }
  assert.deepEqual(await middle(driver, "document.querySelector('button')"), [14, 23])
})


test('撤销要等前一次存完才做：读之前等它撤掉，一直没撤掉就照原样读（#804）', async () => {
  const answers = [false, false, true], waits = []
  const driver = { run: async () => true, wait: async ms => { waits.push(ms) } }
  await undone(driver, async () => answers.shift())
  assert.deepEqual([answers.length, waits], [0, [30, 30]])
  let time = 0, looked = 0
  await undone(driver, async () => { looked++; time += 2000; return false }, { now: () => time })
  assert.ok(looked > 1 && looked < 5, `到时限就不再等：看了 ${looked} 次`)
})
