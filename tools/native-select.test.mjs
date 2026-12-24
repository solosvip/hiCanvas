import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInThisContext } from 'node:vm'
import { executedLines, fullStamp, keepRecord, keptRecords, markFull, packLines, readCoverage, readRecords } from './native-coverage.mjs'
import { recordPath, recordingEnv, sameLines, saveRecord, servesFunctionText, snapshot, unpackLines } from './native-coverage.mjs'
import { inert, selectChecks, workspace } from './native-select.mjs'
import { selectRules } from './native-select-rules.mjs'

// Choosing the local native checks by the change (#322). A check that is wrongly left out
// lets a broken change through unseen, so these hold every way of choosing to "run it"
// whenever it is not known that the change cannot reach the check.
for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key]
const scratch = new URL('../.scratch/', import.meta.url).pathname, repo = new URL('../', import.meta.url).pathname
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

// What V8 reports for a script, read the way Node reports it.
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
function fixture(t) {
  const root = repository({ '.gitignore': '.scratch/\n', 'a.js': body('a'), 'b.js': body('b'), 'style.css': 'p {}\n', 'README.md': '# r\n', 'package.json': '{"version":"0.0.1"}\n', 'package-lock.json': '{"version":"0.0.1","packages":{"":{"version":"0.0.1"}}}\n' })
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const store = join(root, '.scratch/native-coverage')
  // The three checks run, the run begun when the files were as `before` (snapshot) says.
  const ran = (before = null) => {
    saveRecord(store, 'x', root, { files: new Map([['a.js', new Set([2, 3])]]), unknown: new Set(['style.css']) }, before)
    saveRecord(store, 'y', root, { files: new Map([['b.js', new Set([5])]]), unknown: new Set() }, before)
    saveRecord(store, 'z', root, { files: new Map(), unknown: new Set() }, before)
  }
  ran()
  markFull(store)
  const choose = () => selectChecks(root, store, checks).ids
  const reset = () => { git(root, 'checkout', '--', '.'); git(root, 'clean', '-fdq', '-e', '.scratch') }
  return { root, store, ran, choose, why: () => selectChecks(root, store, checks).lines, reset }
}
const replace = (root, path, line, text) => {
  const lines = readFileSync(join(root, path), 'utf8').split('\n')
  lines.splice(line - 1, 1, ...[text].flat())
  writeFileSync(join(root, path), lines.join('\n'))
}

test('按改动挑：改到哪项检查执行过的行就跑哪项，没执行过的行不跑，并写明理由', t => {
  const { root, choose, why, reset } = fixture(t)
  replace(root, 'a.js', 3, 'export const a3 = 30')
  assert.deepEqual(choose(), ['x'])
  assert.ok(why().includes('a.js 第 3 行：x（执行过这些行）'), why().join('\n'))
  reset(); replace(root, 'a.js', 9, 'export const a9 = 90')
  assert.deepEqual(choose(), [], '第 9 行没有哪项执行过')
  assert.ok(why().includes('a.js 第 9 行：不跑（这些行没有哪项检查执行过）'), why().join('\n'))
  reset(); replace(root, 'b.js', 5, ['export const b5 = 5 // why'])
  assert.deepEqual(choose(), [], '只加了注释')
  reset(); replace(root, 'a.js', 3, ['export const a3 = 3', 'export const inserted = 1'])
  assert.deepEqual(choose(), ['x'], '插在执行过的第 3 行后面')
  reset(); replace(root, 'a.js', 9, ['export const a9 = 9', 'export const inserted = 1'])
  assert.deepEqual(choose(), [], '插在没执行过的第 9、10 行之间')
  reset(); replace(root, 'a.js', 9, 'export const a9 = (')
  assert.deepEqual(choose(), ['x'], '没执行过的行改坏了，整个文件读不通')
  assert.ok(why().includes('a.js 第 9 行：x（改完读不通，整份算）'), why().join('\n'))
})

test('按改动挑：拿不准就跑——依赖（只改版本号不算）、不是代码的文件、删掉的执行过的文件', t => {
  const { root, choose, why, reset } = fixture(t)
  write(root, { 'package.json': '{"version":"0.0.2"}\n', 'package-lock.json': '{"version":"0.0.2","packages":{"":{"version":"0.0.2"}}}\n' })
  assert.deepEqual(choose(), [], '每张工单都改版本号')
  write(root, { 'package.json': '{"version":"0.0.2","dependencies":{"a":"1"}}\n' })
  assert.deepEqual(choose(), ['x', 'y', 'z'], '依赖变了')
  reset(); write(root, { 'fixture.json': '{}\n' })
  assert.deepEqual(choose(), ['x', 'y', 'z'], '检查从磁盘读文件不留执行记录')
  reset(); write(root, { 'style.css': 'p { color: red }\n' })
  assert.deepEqual(choose(), ['x', 'y', 'z'], '样式：x 加载过；别的检查可能另外读它')
  reset(); write(root, { 'b.js': null })
  assert.deepEqual(choose(), ['y'])
  reset(); git(root, 'mv', 'b.js', 'c.js')
  assert.deepEqual(choose(), ['y'], '挪走等于删掉')
  reset(); git(root, 'reset', '-q', '--hard')
  write(root, { 'README.md': '# changed\n', 'new.js': 'export const n = 1\n', 'tools/x.test.mjs': 'x\n', '.claude/settings.json': '{}\n' })
  assert.deepEqual(choose(), [], '文档、新文件（要被改动的代码引用才执行）、单元测试、AI 会话设置')
  assert.ok(why().includes('README.md：不跑（文档）'), why().join('\n'))
})

test('按改动挑：记录之后主干上的改动也算——新文件被执行过的代码用上、没执行过的函数被调用之后再改它，都要跑', t => {
  const { root, choose, why, reset } = fixture(t)
  // Merged after the record, without recording: a.js, run by x, starts using n.js.
  write(root, { 'n.js': 'export const n = 1\n' })
  replace(root, 'a.js', 2, ["import { n } from './n.js'", 'export const a2 = n'])
  commit(root)
  write(root, { 'n.js': 'export const n = 2\n' })
  assert.deepEqual(choose(), ['x'], '记录不知道 n.js，但 x 执行过的 a.js 第 2 行变了')
  assert.ok(why().some(line => line.startsWith('a.js 第 2–3 行：x（执行过这些行）')), why().join('\n'))
  // Merged after the record: x's line 3 now calls a9, which x never ran; then a9 changes.
  reset(); replace(root, 'a.js', 4, 'export const a3 = () => a9')
  commit(root)
  replace(root, 'a.js', 10, 'export const a9 = 90')
  assert.deepEqual(choose(), ['x'])
})

test('按改动挑：记录时的代码和现在不一样（别的工作区、没提交的改动），按记录时的版本比；提交找不到了就跑', t => {
  const { root, store, choose, reset } = fixture(t)
  replace(root, 'a.js', 3, 'export const a3 = 30')
  write(root, { 'fixture.json': '{}\n' })
  saveRecord(store, 'x', root, { files: new Map([['a.js', new Set([2, 3])]]), unknown: new Set(['style.css']) })
  saveRecord(store, 'z', root, { files: new Map(), unknown: new Set() })
  reset()
  assert.deepEqual(choose(), ['x', 'z'], 'x 记录时 a.js 第 3 行不一样；z 记录时多一个数据文件')
  const record = JSON.parse(readFileSync(join(store, 'y.json'), 'utf8'))
  writeFileSync(join(store, 'y.json'), JSON.stringify({ ...record, commit: '0'.repeat(40) }))
  assert.ok(choose().includes('y'))
})

// #535: the checks run on work not yet committed, then that work committed as it was. A check
// that never read a changed file need not run again for it (the merge command asked it to, as
// if the file had changed after); one changed after the run, or gone, still runs it, once.
test('按改动挑：在没提交的改动上跑过、再原样提交，不用再跑；跑完又改了或删掉了，照样要跑（#535）', t => {
  const { root, store, ran, choose, why } = fixture(t)
  write(root, { 'fixture.json': '{}\n', 'style.css': 'p { color: red }\n', 'README.md': null })
  ran(snapshot(root))
  assert.deepEqual(choose(), [], '刚跑完，还没提交')
  commit(root)
  assert.deepEqual(choose(), [], '原样提交以后')
  write(root, { 'fixture.json': '{"a":1}\n' })
  assert.deepEqual(choose(), ['x', 'y', 'z'], '跑完又改了数据文件')
  assert.ok(why().includes('fixture.json：x、y、z（不是代码的文件，检查可能读它而不留记录）'), why().join('\n'))
  write(root, { 'fixture.json': null })
  assert.deepEqual(choose(), ['x', 'y', 'z'], '跑完删掉了')
})

// The version a run is held to is the one when it began: a file changed while the checks ran
// may have been read either way (#535 review).
test('按改动挑：跑的过程中改过的数据文件照样要跑；#535 以前的记录只有路径，也照样要跑', t => {
  const { root, store, ran, choose } = fixture(t)
  write(root, { 'fixture.json': '{}\n' })
  const before = snapshot(root)
  write(root, { 'fixture.json': '{"a":1}\n' })
  ran(before)
  assert.deepEqual(choose(), ['x', 'y', 'z'], '跑的时候改过')
  commit(root)
  assert.deepEqual(choose(), ['x', 'y', 'z'], '改过的那一版提交以后')
  ran(snapshot(root))
  assert.deepEqual(choose(), [])
  write(root, { 'fixture.json': '{"b":2}\n' })
  ran(snapshot(root))
  const record = JSON.parse(readFileSync(join(store, 'y.json'), 'utf8'))
  writeFileSync(join(store, 'y.json'), JSON.stringify({ ...record, dirty: Object.keys(record.dirty) }))
  assert.deepEqual(choose(), ['y'], '旧格式的记录不知道当时的版本')
})

// #557: every worktree's run used to leave one record per check, all worktrees sharing it, so a
// run in another worktree replaced it and the first one had to run again before merging.
// The three checks run on a branch (slot), as the fixture's ran() does.
const ranOn = (root, store, slot, ids = ['x', 'y', 'z']) => {
  const before = snapshot(root), ran = { x: [['a.js', [2, 3]]], y: [['b.js', [5]]], z: [] }
  for (const id of ids) {
    const files = new Map(ran[id].map(([path, lines]) => [path, new Set(lines)]))
    saveRecord(store, id, root, { files, unknown: new Set(id === 'x' ? ['style.css'] : []) }, before, { slot })
  }
}
// Every record file in the store with what it holds.
const stored = store => readdirSync(store, { recursive: true }).filter(name => name.endsWith('.json')).sort()
  .map(name => `${name}:${readFileSync(join(store, name), 'utf8')}`)
test('按改动挑：别的工作区后跑，不会作废这个工作区跑过的记录；都对不上时按最接近的一份说理由（#557）', t => {
  const { root, store, choose, why } = fixture(t)
  git(root, 'checkout', '-q', '-b', 'feat/a')
  replace(root, 'a.js', 3, 'export const a3 = 30'); commit(root); ranOn(root, store, 'feat/a')
  git(root, 'checkout', '-q', '-b', 'feat/b', 'main')
  replace(root, 'b.js', 5, 'export const b5 = 50'); commit(root); ranOn(root, store, 'feat/b')
  assert.deepEqual(choose(), [], 'B 刚跑完')
  git(root, 'checkout', '-q', 'feat/a')
  assert.deepEqual(choose(), [], 'A 跑过的记录还在：A 跑一次就能合并')
  git(root, 'checkout', '-q', 'main')
  assert.deepEqual(choose(), [], '以前那种一项一份的记录照样算一份')
  git(root, 'checkout', '-q', 'feat/a')
  replace(root, 'a.js', 2, 'export const a2 = 20')
  assert.deepEqual(choose(), ['x'], 'A 又改了 x 执行过的行，照样要跑')
  assert.ok(why().some(line => /^x：3 份记录都对不上，理由按最接近的一份（feat\/a，/.test(line)), why().join('\n'))
  // One whose commit is gone cannot be compared: one reason only, yet not the closest.
  git(root, 'checkout', '-q', '--', '.'); git(root, 'checkout', '-q', '-b', 'feat/c', 'main')
  keepRecord(store, 'x', { ...readRecords(store, 'x').find(record => record.slot === 'feat/a'), commit: '0'.repeat(40) }, 'feat/gone')
  replace(root, 'a.js', 2, 'export const a2 = 20')
  assert.deepEqual(choose(), ['x'])
  assert.ok(why().some(line => /^x：4 份记录都对不上，理由按最接近的一份（feat\/b，/.test(line)), why().join('\n'))
})

// The gap the review found: a check A left out because B's record matched had no record of A's;
// B changing it and running it again took that away, and A had to run it before merging.
test('按改动挑：靠别的分支的记录没跑的一项，真跑时记到本分支名下，那个分支再改再跑也不用补跑；只挑不跑什么都不记（#557）', t => {
  const { root, store, choose, why } = fixture(t)
  for (const id of ['x', 'y', 'z']) rmSync(join(store, `${id}.json`))
  git(root, 'checkout', '-q', '-b', 'feat/b')
  replace(root, 'b.js', 9, 'export const b9 = 90'); commit(root); ranOn(root, store, 'feat/b')
  git(root, 'checkout', '-q', '-b', 'feat/a', 'main')
  replace(root, 'a.js', 3, 'export const a3 = 30'); commit(root)
  const before = stored(store), { ids, held } = selectChecks(root, store, checks)
  assert.deepEqual(stored(store), before, '只挑不跑（--list、合并命令）什么都不记')
  assert.deepEqual(ids, ['x'])
  assert.deepEqual(held.map(({ id, record }) => `${id} ${record.slot}`), ['y feat/b', 'z feat/b'])
  // A's run: what it left out kept under its name, what it ran recorded.
  for (const { id, record } of held) keepRecord(store, id, record, 'feat/a')
  ranOn(root, store, 'feat/a', ids)
  assert.deepEqual(selectChecks(root, store, checks), { ids: [], lines: why(), held: [] }, '都是本分支的了')
  git(root, 'checkout', '-q', 'feat/b')
  replace(root, 'b.js', 5, 'export const b5 = 50'); commit(root)
  assert.deepEqual(choose(), ['y'])
  ranOn(root, store, 'feat/b', ['y'])
  git(root, 'checkout', '-q', 'feat/a')
  assert.deepEqual(choose(), [], 'A 跑一次就能合并：B 后来改了 y 执行过的行又跑了，A 照样不用补跑')
  replace(root, 'b.js', 5, 'export const b5 = 5000')
  assert.deepEqual(choose(), ['y'])
  assert.ok(why().some(line => /^y：2 份记录都对不上，理由按最接近的一份（feat\/a，.*，feat\/b 跑的）$/.test(line)), why().join('\n'))
})

test('按改动挑：几份记录里同一个版本的文件，读、去注释、逐行比各只做一次（#557）', t => {
  const { root, store, reset } = fixture(t)
  const work = () => { const tree = workspace(root), { ids, lines } = selectChecks(root, store, checks, { tree }); return { ids, lines, ...tree.work } }
  const change = () => { replace(root, 'a.js', 3, 'export const a3 = 30'); replace(root, 'b.js', 5, 'export const b5 = 50') }
  change()
  const { lines, ...one } = work()
  assert.ok(one.reads && one.strips && one.compares, JSON.stringify(one))
  reset()
  for (const slot of ['feat/a', 'feat/b', 'feat/c']) ranOn(root, store, slot)
  change()
  const { lines: four, ...again } = work()
  assert.ok(four.some(line => line.startsWith('x：4 份记录都对不上')), four.join('\n'))
  assert.deepEqual(again, one, '四份记录和一份一样多的活')
})

test('执行记录：每项按分支各留一份，同一分支再跑换掉自己那份；最多留最近几份，最旧的先去（#557）', t => {
  const { root, store } = fixture(t)
  const run = (slot, at) => saveRecord(store, 'z', root, { files: new Map(), unknown: new Set() }, null, { slot, now: new Date(at) })
  const start = Date.now() + 1000
  run('feat/a', start); run('feat/a', start + 1)
  assert.deepEqual(readRecords(store, 'z').map(record => record.slot), ['feat/a', null], '同一分支只留新的一份')
  for (let i = 0; i < keptRecords; i++) run(`feat/${i}`, start + 10 + i)
  const left = readRecords(store, 'z').map(record => record.slot)
  assert.equal(left.length, keptRecords)
  assert.ok(!left.includes(null) && !left.includes('feat/a'), left.join('、'))
  assert.equal(left[0], `feat/${keptRecords - 1}`, '新的在前')
  assert.equal(recordPath(store, 'z', 'feat/a'), join(store, 'z', 'feat%2Fa.json'))
  // One kept for another branch counts from when it was kept, and keeps when it ran and whose.
  const oldest = readRecords(store, 'z').at(-1)
  keepRecord(store, 'z', oldest, 'feat/keep', new Date(start + 100))
  const [kept, ...rest] = readRecords(store, 'z')
  assert.deepEqual([kept.slot, kept.from, kept.measured], ['feat/keep', oldest.slot, oldest.measured])
  assert.equal(rest.length, keptRecords - 1); assert.ok(!rest.some(record => record.slot === oldest.slot), '最旧的那份挤掉了')
})

test('按改动挑：没有全部通过过、超过 24 小时、或某项没有记录，都要跑', t => {
  const { root, store, choose } = fixture(t)
  replace(root, 'a.js', 9, 'export const a9 = 90')
  rmSync(join(store, 'y.json'))
  assert.deepEqual(choose(), ['y'])
  const old = new Date(Date.now() - 25 * 60 * 60 * 1000)
  writeFileSync(fullStamp(store), JSON.stringify({ at: old.toISOString() }))
  assert.deepEqual(choose(), ['x', 'y', 'z'])
  rmSync(fullStamp(store))
  assert.deepEqual(choose(), ['x', 'y', 'z'])
})

test('执行记录：有进程没写下记录、或记下了出错，整份记录作废；加载过但没来得及取的脚本、碰过内容那边时内容那边，都整份算', async t => {
  const root = new URL('../', import.meta.url).pathname, folder = mkdtempSync(join(scratch, 'native-select-run-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const env = recordingEnv(folder, { NODE_OPTIONS: '--max-old-space-size=4096' })
  assert.match(env.NODE_OPTIONS, /^--max-old-space-size=4096 --import=file:\S+coverage-node\.mjs$/)
  assert.equal(recordingEnv(folder, env).NODE_OPTIONS, env.NODE_OPTIONS, '不重复加载')
  writeFileSync(join(folder, 'page', 'started-7'), 'entry\n')
  await assert.rejects(readCoverage(root, folder), /没留下记录/)
  writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts: [], lost: [], failures: [{ error: 'take 超时' }], content: 0 }))
  await assert.rejects(readCoverage(root, folder), /没记全/)
  writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts: [], lost: ['http://127.0.0.1:43400/renderer/bounds.js'], failures: [], content: 0 }))
  assert.deepEqual([...(await readCoverage(root, folder)).unknown], ['renderer/bounds.js'])
  // What the Swift shell ran (#621), which cannot say which lines: each of its files as a whole.
  const whole = ['desktop/mac/Package.swift', 'desktop/mac/Sources/hiCanvas/Shell.swift']
  writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts: [], lost: [], failures: [], content: 0, whole }))
  assert.deepEqual([...(await readCoverage(root, folder)).unknown], whole)
  writeFileSync(join(folder, 'node', 'started-8'), '')
  await assert.rejects(readCoverage(root, folder), /1 个进程没写下执行记录/)
  writeFileSync(join(folder, 'node', 'coverage-8-1-0.json'), JSON.stringify({ result: [] }))
  writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts: [], lost: [], failures: [], content: 2 }))
  const { unknown } = await readCoverage(root, folder)
  for (const path of ['content-channel/child.js', 'content-channel/capture-render.js', 'content-channel/film-video-frames.js']) assert.ok(unknown.has(path), path)
  writeFileSync(join(folder, 'page', 'failed-7.txt'), 'connect 超时\n')
  await assert.rejects(readCoverage(root, folder), /connect 超时/)
})

test('执行记录：检查当文字塞进页面运行的函数，那几行算执行过；页面代码这样做就整份算；检查自己打包的脚本按打包里注明的文件整份算，对不上就作废；跑的过程中改过的文件不记', async t => {
  const root = mkdtempSync(join(scratch, 'native-select-own-')), folder = join(root, 'run')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  git(root, 'init', '-q', '-b', 'main')
  const guard = "export const guard = () => {\n  const denied = name => { throw new Error(name) }\n  globalThis.fetch = () => denied('network')\n}\nexport const source = `(${guard})()`\n"
  write(root, { 'lib/guard.mjs': guard, 'lib/film.js': 'export const film = run => `<script>(${run.toString()})()</script>`\n', 'lib/other.js': 'export const other = 1\n', 'lib/probe.js': 'export const probe = 1\n' })
  // Run for real, recorded as the checks are: the guard's body only ever becomes text.
  execFileSync(process.execPath, ['--input-type=module', '-e', `import { source } from ${JSON.stringify(pathToFileURL(join(root, 'lib/guard.mjs')).href)}; if (!source.includes('denied')) process.exit(1)`], { env: { ...process.env, ...recordingEnv(folder) } })
  writeFileSync(join(folder, 'page', 'started-7'), '')
  const page = (scripts = []) => writeFileSync(join(folder, 'page', 'page-7-1.json'), JSON.stringify({ scripts, lost: [], failures: [], content: 0 }))
  page()
  const ran = await readCoverage(root, folder)
  assert.deepEqual([...ran.files.get('lib/guard.mjs')].sort((a, b) => a - b), [1, 2, 3, 4, 5], '函数体变成文字在页面里跑，每一行都算')
  const served = (path, text) => ({ url: `http://127.0.0.1:1/${path}`, text, takes: [[{ ranges: [{ startOffset: 0, endOffset: text.length, count: 1 }] }]] })
  page([served('lib/film.js', readFileSync(join(root, 'lib/film.js'), 'utf8')), served('lib/other.js', 'export const other = 1\n')])
  assert.deepEqual([...(await readCoverage(root, folder)).unknown], ['lib/film.js'], '页面代码把函数变成文字，整份算')
  page([{ url: 'http://127.0.0.1:1/probe.js', text: '// lib/probe.js\nvar probe = 1;\n', takes: [[]] }])
  assert.deepEqual([...(await readCoverage(root, folder)).unknown], ['lib/probe.js'])
  page([{ url: `http://127.0.0.1:1/@fs${root}/.scratch/built.js`, text: 'var built = 1;\n', takes: [[]] }])
  await assert.rejects(readCoverage(root, folder), /对不上仓库文件的脚本/)
  const store = join(root, '.scratch/native-coverage'), before = snapshot(root)
  write(root, { 'lib/guard.mjs': `${guard}// edited while it ran\n` })
  assert.throws(() => saveRecord(store, 'x', root, ran, before), /跑的过程中这些文件改过：lib\/guard\.mjs/)
  const known = ['content-channel/film-export-clock.js', 'tools/renderer-preview/flatten-smoke.mjs', 'tools/renderer-preview/gist-fixtures.mjs']
  known.push('tools/renderer-preview/laser-smoke.mjs')
  assert.deepEqual(known.filter(path => !servesFunctionText(readFileSync(join(repo, path), 'utf8'))), [], '仓库里已知的写法都认得出')
})

test('规则表：每条「全跑」的规则都还对得上仓库里的文件（改名后不会悄悄失去保护）', () => {
  const root = new URL('../', import.meta.url).pathname, files = git(root, 'ls-files').split('\n')
  for (const [pattern, choice] of selectRules.filter(([, choice]) => choice === 'all')) assert.ok(files.some(path => pattern.test(path)), `${pattern} 没对上任何文件`)
  const own = ['tools/run-native-checks.mjs', 'tools/webkit-page.mjs', 'tools/webkit-on-linux.mjs', 'tools/webkit-requests.mjs', 'tools/page-record.mjs',
    'tools/stuck-videos.mjs', 'tools/renderer-preview/coverage-node.mjs', 'tools/native-select-rules.mjs',
    'tools/native-select.mjs', 'tools/native-coverage.mjs', 'tools/native-browser.mjs',
    'tools/renderer-preview/webkit-lane.mjs', 'tools/renderer-preview/webkit-process.mjs']
  for (const path of own) {
    assert.ok(files.includes(path), path)
    assert.equal(selectRules.find(([pattern]) => pattern.test(path))?.[1], 'all', path)
  }
})
