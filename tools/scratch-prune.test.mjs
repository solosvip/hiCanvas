import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { due, namedOnMain, pruneList, pruneScratch, sizeWarning, ticketOf } from './scratch-prune.mjs'

const now = Date.parse('2026-12-10T12:00:00Z'), daysAgo = days => new Date(now - days * 24 * 60 * 60 * 1000)
function scratchOf(t, layout) {
  const scratch = mkdtempSync(join(tmpdir(), 'scratch-prune-'))
  t.after(() => rmSync(scratch, { recursive: true, force: true }))
  for (const [path, age] of Object.entries(layout)) {
    const full = join(scratch, path)
    if (path.endsWith('/')) mkdirSync(full, { recursive: true })
    else { mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, 'x') }
    utimesSync(full, daysAgo(age), daysAgo(age))
  }
  return scratch
}

test('工单号：名字里单独的 2 到 4 位数字；没有的不算', () => {
  assert.equal(ticketOf('flatten-213'), 213)
  assert.equal(ticketOf('perf-144-A1.log'), 144)
  assert.equal(ticketOf('ci-cloud-316'), 316)
  assert.equal(ticketOf('rules-no-codex--'), null)
  assert.equal(ticketOf('renderer-smoke-1-of-3'), null)
  assert.equal(ticketOf('renderer-smoke-3-of-10'), null)
  assert.equal(ticketOf('dark-1796042601679'), null)
  assert.equal(ticketOf('native-coverage'), null)
})

test('按规则挑：没被引用又超过 7 天的观察记录、已关工单的证据和文件夹才删；被引用的、最近的、开着的、没有工单号的都留', t => {
  const scratch = scratchOf(t, {
    'flatten-observation/runs/dark-1/': 8, 'flatten-observation/runs/dark-2/': 3, 'flatten-observation/runs/multi-3/': 30,
    'flatten-observation/cases.mjs': 30, 'embed-observation/runs/legacy-Ab/': 30,
    '证据/crop-frame-287/': 1, '证据/ci-cloud-316/': 30, '证据/rules-no-codex--/': 30,
    'gist-220/': 1, 'perf-144-A1.log': 1, 'clip-fraction-226/': 30, '合并脚本/': 30, 'native-coverage/': 30, 'scratch-prune.json': 30,
  })
  const list = pruneList(scratch, { named: () => new Set(['multi-3', 'legacy-Ab', 'clip-fraction-226']), closed: new Set([220, 144, 226, 287]), now })
  assert.deepEqual(list.map(item => item.path).sort(), ['flatten-observation/runs/dark-1', 'gist-220', 'perf-144-A1.log', '证据/crop-frame-287'].sort())
  assert.match(list.find(item => item.path === 'gist-220').why, /#220 已关/)
  // GitHub could not be asked: nothing of a ticket goes, old runs still do.
  assert.deepEqual(pruneList(scratch, { named: () => new Set(), closed: null, now }).map(item => item.path).sort(), ['flatten-observation/runs/dark-1', 'flatten-observation/runs/multi-3', 'embed-observation/runs/legacy-Ab'].sort())
})

// #474: the evidence a failed local native check keeps goes after 14 days, whatever its name says.
test('真机检查失败的证据：超过 14 天才删，名字里的数字不当工单号', t => {
  const scratch = scratchOf(t, {
    'native-failures/20261120T083012 copy-image/': 20, 'native-failures/20261205T090000 host/': 5,
    'native-failures/20261205T090000 preferences-458/': 3,
  })
  const list = pruneList(scratch, { named: () => new Set(), closed: new Set([458]), now })
  assert.deepEqual(list, [{ path: 'native-failures/20261120T083012 copy-image', why: '超过 14 天的真机检查失败证据' }])
})

test('引用：只认 main 上的文件，没提到的不算', t => {
  const repo = mkdtempSync(join(tmpdir(), 'scratch-prune-repo-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const env = { ...process.env }
  for (const name of Object.keys(env)) if (name.startsWith('GIT_')) delete env[name]
  const git = (...args) => execFileSync('git', args, { cwd: repo, env, stdio: 'pipe' })
  git('init', '-q', '-b', 'main')
  writeFileSync(join(repo, 'note.md'), '证据在 .scratch/embed-observation/runs/legacy-Ab/ 里\n')
  git('add', '.'); git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'x')
  git('checkout', '-q', '-b', 'other'); writeFileSync(join(repo, 'later.md'), 'dark-9\n'); git('add', '.'); git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'y')
  assert.deepEqual([...namedOnMain(repo, ['legacy-Ab', 'dark-9', 'gist-220'])], ['legacy-Ab'])
  assert.deepEqual([...namedOnMain(repo, ['nothing-here'])], [])
})

test('清理：删掉挑出来的，记下时间，一天之内不再清；列出删了什么', t => {
  const scratch = scratchOf(t, { 'flatten-observation/runs/dark-1/': 8, 'gist-220/': 1, '合并脚本/': 1 })
  assert.equal(due(scratch, now), true)
  const lines = pruneScratch(scratch, { scratch, named: () => new Set(), closed: new Set([220]), now })
  assert.deepEqual(readdirSync(scratch).sort(), ['flatten-observation', 'scratch-prune.json', '合并脚本'].sort())
  assert.equal(existsSync(join(scratch, 'flatten-observation/runs/dark-1')), false)
  assert.match(lines[0], /删了 2 项/)
  assert.equal(due(scratch, now + 60 * 60 * 1000), false)
  assert.equal(due(scratch, now + 25 * 60 * 60 * 1000), true)
  // Only listing leaves everything.
  const kept = scratchOf(t, { 'gist-220/': 1 })
  assert.match(pruneScratch(kept, { scratch: kept, named: () => new Set(), closed: new Set([220]), now, dry: true })[0], /要删 1 项/)
  assert.deepEqual(readdirSync(kept), ['gist-220'])
})

test('清完还超过上限（平时 2 GB）才报黄，并列出最大的几项', t => {
  const scratch = scratchOf(t, { 'small/': 1 })
  execFileSync('dd', ['if=/dev/zero', `of=${join(scratch, 'small', 'a')}`, 'bs=1024', 'count=1024'], { stdio: 'ignore' })
  assert.equal(sizeWarning(scratch), null)
  assert.match(sizeWarning(scratch, 512), /清完还有 .*最大的是：small /)
})
