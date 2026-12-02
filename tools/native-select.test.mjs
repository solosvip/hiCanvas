import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { join } from 'node:path'
import { runInThisContext } from 'node:vm'
import { executedLines, packLines, readCoverage, sameLines, saveRecord, unpackLines } from './native-coverage.mjs'
import { fullStamp, inert, markFull, olderLine, parseHunks, selectChecks } from './native-select.mjs'
import { selectRules } from './native-select-rules.mjs'

// Choosing the local native checks by the change (#322). A check that is wrongly left out
// lets a broken change through unseen, so these hold every way of choosing to "run it"
// whenever it is not known that the change cannot reach the check.
for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key]
const scratch = new URL('../.scratch/', import.meta.url).pathname
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
function repository(files) {
  const root = mkdtempSync(join(scratch, 'native-select-'))
  git(root, 'init', '-q', '-b', 'main')
  write(root, files)
  commit(root)
  return root
}
function write(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    if (text === null) rmSync(join(root, path)); else writeFileSync(join(root, path), text)
  }
}
const commit = root => { git(root, 'add', '-A'); git(root, '-c', 'user.name=hiCanvas Test', '-c', 'user.email=test@example.invalid', 'commit', '-q', '--no-gpg-sign', '--no-verify', '-m', 'fixture') }

// What V8 reports for a script, read the way the Electron and Node processes report it.
async function coverageOf(source, run) {
  const filename = join(scratch, 'native-select-subject.js'), session = new Session()
  session.connect()
  await session.post('Profiler.enable')
  await session.post('Profiler.startPreciseCoverage', { callCount: false, detailed: true })
  run(runInThisContext(source, { filename }))
  const { result } = await session.post('Profiler.takePreciseCoverage')
  session.disconnect()
  return result.find(entry => entry.url.endsWith('native-select-subject.js')).functions
}

test('执行记录：只算真跑过的行；没调用的函数只有声明那一行算（改名会让引用它的地方出错）', async () => {
  const source = [
    'const table = { later: unused }', // 1
    'function used(flag) {', // 2
    '  if (flag) {', // 3
    "    return 'never'", // 4
    '  }', // 5
    "  return 'ran'", // 6
    '}', // 7
    'function unused() {', // 8
    "  return 'not run'", // 9
    '}', // 10
    'const nested = () => {', // 11
    "  return 'not run'", // 12
    '}', // 13
    '({ used, table, nested })', // 14
  ].join('\n')
  const functions = await coverageOf(source, subject => subject.used(false))
  const lines = executedLines(source, functions)
  for (const line of [1, 2, 3, 6, 8, 11]) assert.ok(lines.has(line), `第 ${line} 行跑过`)
  for (const line of [4, 9, 12]) assert.ok(!lines.has(line), `第 ${line} 行没跑过`)
})

test('执行记录：页面拿到的文件只改了导入路径时按行对得上，别的不同就整份算', () => {
  const own = "import { a } from './a.js'\nexport const b = a + 1\n"
  assert.ok(sameLines("import { a } from '/renderer/a.js?v=1'\nexport const b = a + 1\n", own))
  assert.ok(sameLines(`${own}\n//# sourceMappingURL=data:application/json;base64,e30=`, own), 'Vite 在末尾接的源码对照不算')
  assert.ok(!sameLines("import { a } from './a.js'\nexport const b = a + 2\n", own))
  assert.ok(!sameLines("import { a } from './a.js'\nconst extra = 1\nexport const b = a + 1\n", own))
  assert.ok(sameLines("import { a } from \"/a.js?v=2\"\nexport * from \"/b.js\"\nconst c = await import(\"/c.js\")\n", "import { a } from './a.js'\nexport * from './b.js'\nconst c = await import('./c.js')\n"))
  assert.ok(sameLines('import __vite__cjsImport0_react from "/node_modules/.vite/deps/react.js?v=1"; const React = __vite__cjsImport0_react\n', "import React from 'react'\n"))
  assert.ok(sameLines("const url = new URL(\"/renderer/fonts/a.woff2\", import.meta.url)\n//# sourceMappingURL=x", "const url = new URL('./fonts/a.woff2', import.meta.url)\n"))
  assert.ok(!sameLines("export const b = 2\nimport x from \"/x.js\"\n", "export const b = 1\nimport x from './x.js'\n"), '不是导入的行变了')
  for (const lines of [[], [1], [1, 2, 3, 7, 9, 10]]) assert.deepEqual([...unpackLines(packLines(new Set(lines)))], lines)
  assert.equal(packLines(new Set([3, 1, 2, 7])), '1-3,7')
})

test('行号对照：记录之后文件变了，按改动前后的对应找回记录时的行；新加的行没有对应', () => {
  const root = mkdtempSync(join(scratch, 'native-select-diff-'))
  const old = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`)
  const now = [...old.slice(0, 2), 'changed 3', ...old.slice(3, 6), 'new a', 'new b', old[6], old[7], old[9]]
  writeFileSync(join(root, 'old'), `${old.join('\n')}\n`); writeFileSync(join(root, 'now'), `${now.join('\n')}\n`)
  let diff = ''
  try { git(root, 'diff', '--no-index', '-U0', 'old', 'now') } catch (error) { diff = error.stdout }
  const hunks = parseHunks(diff), older = olderLine(hunks)
  assert.deepEqual(hunks.map(({ oldStart, oldCount, newStart, newCount }) => [oldStart, oldCount, newStart, newCount]), [[3, 1, 3, 1], [6, 0, 7, 2], [9, 1, 10, 0]])
  assert.deepEqual(now.map((text, i) => older(i + 1)), [1, 2, null, 4, 5, 6, null, null, 7, 8, 10])
  rmSync(root, { recursive: true, force: true })
})

test('只改注释或空白不算改动；字符串和模板里的空行、代码都算', () => {
  const text = "const a = 1\n// note\nconst b = `x\n\ny`\n"
  assert.ok(inert(text, 'a.js', { oldStart: 2, oldCount: 1, added: ['// a better note'] }))
  assert.ok(inert(text, 'a.js', { oldStart: 1, oldCount: 0, added: ['', '   '] }))
  assert.ok(inert(text, 'a.js', { oldStart: 1, oldCount: 1, added: ['  const  a = 1'] }))
  assert.ok(!inert(text, 'a.js', { oldStart: 3, oldCount: 0, added: [''] }), '模板里多一个空行，字符串就变了')
  assert.ok(!inert(text, 'a.js', { oldStart: 1, oldCount: 1, added: ['const a = 2'] }))
  assert.ok(!inert(text, 'a.js', { oldStart: 1, oldCount: 1, added: ['const a = ('] }), '改坏的文件不算没改')
})

const checks = [{ id: 'x' }, { id: 'y' }, { id: 'z' }]
const body = name => Array.from({ length: 12 }, (_, i) => `export const ${name}${i + 1} = ${i + 1}`).join('\n') + '\n'
// x ran lines 2-3 of a.js and loaded style.css; y ran line 5 of b.js; z ran nothing of these.
function fixture() {
  const root = repository({ '.gitignore': '.scratch/\n', 'a.js': body('a'), 'b.js': body('b'), 'style.css': 'p {}\n', 'README.md': '# r\n', 'package.json': '{"version":"0.0.1"}\n', 'package-lock.json': '{"version":"0.0.1","packages":{"":{"version":"0.0.1"}}}\n' })
  const store = join(root, '.scratch/native-coverage')
  saveRecord(store, 'x', root, { files: new Map([['a.js', new Set([2, 3])]]), unknown: new Set(['style.css']) })
  saveRecord(store, 'y', root, { files: new Map([['b.js', new Set([5])]]), unknown: new Set() })
  saveRecord(store, 'z', root, { files: new Map(), unknown: new Set() })
  markFull(store, root)
  return { root, store, choose: () => selectChecks(root, store, checks).ids }
}
const replace = (root, path, line, text) => {
  const lines = readFileSync(join(root, path), 'utf8').split('\n')
  lines.splice(line - 1, 1, ...[text].flat())
  writeFileSync(join(root, path), lines.join('\n'))
}

test('按改动挑：改到哪项检查跑过的行就跑哪项，没跑过的行不跑', () => {
  const { root, choose } = fixture()
  replace(root, 'a.js', 3, 'export const a3 = 30')
  assert.deepEqual(choose(), ['x'])
  git(root, 'checkout', '--', '.')
  replace(root, 'a.js', 9, 'export const a9 = 90')
  assert.deepEqual(choose(), [], '第 9 行没有哪项跑过')
  git(root, 'checkout', '--', '.')
  replace(root, 'b.js', 5, ['export const b5 = 5 // why'])
  assert.deepEqual(choose(), [], '只加了注释')
  git(root, 'checkout', '--', '.')
  replace(root, 'a.js', 3, ['export const a3 = 3', 'export const inserted = 1'])
  assert.deepEqual(choose(), ['x'], '插在跑过的第 3 行后面')
  git(root, 'checkout', '--', '.')
  replace(root, 'a.js', 9, ['export const a9 = 9', 'export const inserted = 1'])
  assert.deepEqual(choose(), [], '插在没跑过的第 9、10 行之间')
  rmSync(root, { recursive: true, force: true })
})

test('按改动挑：拿不准就跑——依赖（只改版本号不算）、没人记录的文件、删掉的文件、整份记录的文件', () => {
  const { root, choose } = fixture()
  write(root, { 'package.json': '{"version":"0.0.2"}\n', 'package-lock.json': '{"version":"0.0.2","packages":{"":{"version":"0.0.2"}}}\n' })
  assert.deepEqual(choose(), [], '每张工单都改版本号')
  write(root, { 'package.json': '{"version":"0.0.2","dependencies":{"a":"1"}}\n' })
  assert.deepEqual(choose(), ['x', 'y', 'z'], '依赖变了')
  git(root, 'checkout', '--', '.')
  write(root, { 'fixture.json': '{}\n' })
  assert.deepEqual(choose(), ['x', 'y', 'z'], '检查读文件不留执行记录')
  rmSync(join(root, 'fixture.json'))
  write(root, { 'style.css': 'p { color: red }\n' })
  assert.deepEqual(choose(), ['x'])
  git(root, 'checkout', '--', '.')
  write(root, { 'b.js': null })
  assert.deepEqual(choose(), ['y'])
  git(root, 'checkout', '--', '.')
  write(root, { 'README.md': '# changed\n', 'new.js': 'export const n = 1\n', 'tools/x.test.mjs': 'x\n' })
  assert.deepEqual(choose(), [], '文档、新文件（要被改动的代码引用才执行）、单元测试')
  rmSync(root, { recursive: true, force: true })
})

test('按改动挑：记录之后主干改了同一个文件，按对应的行判断；记录之后才有的行要跑', () => {
  const { root, choose } = fixture()
  replace(root, 'a.js', 1, ['export const top = 0', 'export const a1 = 1'])
  commit(root)
  replace(root, 'a.js', 4, 'export const a3 = 30')
  assert.deepEqual(choose(), ['x'], '现在的第 4 行是记录时的第 3 行')
  git(root, 'checkout', '--', '.')
  replace(root, 'a.js', 10, 'export const a9 = 90')
  assert.deepEqual(choose(), [])
  git(root, 'checkout', '--', '.')
  replace(root, 'a.js', 1, 'export const top = 1')
  assert.deepEqual(choose(), ['x'], '第 1 行是记录之后才加的，记录时的版本没有它，不知道谁会跑')
  rmSync(root, { recursive: true, force: true })
})

test('按改动挑：没有全部通过过、超过 24 小时、或某项没有记录，都要跑', () => {
  const { root, store, choose } = fixture()
  replace(root, 'a.js', 9, 'export const a9 = 90')
  rmSync(join(store, 'y.json'))
  assert.deepEqual(choose(), ['y'])
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000)
  writeFileSync(fullStamp(store), JSON.stringify({ at: old.toISOString() }))
  assert.deepEqual(choose(), ['x', 'y', 'z'])
  rmSync(fullStamp(store))
  assert.deepEqual(choose(), ['x', 'y', 'z'])
  rmSync(root, { recursive: true, force: true })
})

test('执行记录：有窗口进程没留下记录、或记下了出错，整份记录作废；加载过但没来得及取的脚本、开过内容窗口时内容那边，都整份算', async () => {
  const root = new URL('../', import.meta.url).pathname, folder = mkdtempSync(join(scratch, 'native-select-run-'))
  mkdirSync(join(folder, 'page')); mkdirSync(join(folder, 'node'))
  writeFileSync(join(folder, 'page', 'started-7'), 'entry\n')
  await assert.rejects(readCoverage(root, folder), /没留下记录/)
  writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts: [], lost: [], failures: [{ error: 'take 超时' }], frames: 0 }))
  await assert.rejects(readCoverage(root, folder), /没记全/)
  writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts: [], lost: ['http://127.0.0.1:43400/renderer/bounds.js'], failures: [], frames: 0 }))
  assert.deepEqual([...(await readCoverage(root, folder)).unknown], ['renderer/bounds.js'])
  writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts: [], lost: [], failures: [], frames: 2 }))
  const { unknown } = await readCoverage(root, folder)
  for (const path of ['content-channel/child.js', 'content-channel/capture-render.js', 'content-channel/film-video-frames.js']) assert.ok(unknown.has(path), path)
  writeFileSync(join(folder, 'page', 'failed-7.txt'), 'connect 超时\n')
  await assert.rejects(readCoverage(root, folder), /connect 超时/)
  rmSync(folder, { recursive: true, force: true })
})

test('规则表：每条「全跑」的规则都还对得上仓库里的文件（改名后不会悄悄失去保护）', () => {
  const root = new URL('../', import.meta.url).pathname
  const files = git(root, 'ls-files').split('\n').concat(['tools/native-select.mjs', 'tools/native-select-rules.mjs', 'tools/native-coverage.mjs', 'tools/renderer-preview/coverage-main.mjs', 'tools/renderer-preview/coverage-helper.mjs'])
  for (const [pattern, choice] of selectRules.filter(([, choice]) => choice === 'all')) assert.ok(files.some(path => pattern.test(path)), `${pattern} 没对上任何文件`)
  for (const path of ['tools/run-native-checks.mjs', 'tools/electron-launch.mjs', 'tools/renderer-preview/coverage-main.mjs', 'tools/renderer-preview/coverage-helper.mjs', 'tools/native-select-rules.mjs']) {
    assert.equal(selectRules.find(([pattern]) => pattern.test(path))?.[1], 'all', path)
  }
})
