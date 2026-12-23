import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { haveCommits } from './record-commits.mjs'

const who = ['-c', 'user.name=测试', '-c', 'user.email=test@example.invalid']
const run = (cwd, ...args) => execFileSync('git', [...who, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()

// A repository of three commits, what a cloud machine checks out of it (the last alone), and records made on the first.
function setUp() {
  const folder = mkdtempSync(join(tmpdir(), 'hicanvas-commits-')), [origin, machine, store] = ['origin', 'machine', 'records'].map(name => join(folder, name))
  for (const dir of [origin, store]) mkdirSync(dir)
  run(origin, 'init', '-q', '-b', 'main')
  run(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true')
  const commits = ['一', '二', '三'].map(text => {
    writeFileSync(join(origin, 'a.txt'), `${text}\n`); run(origin, 'add', '-A'); run(origin, 'commit', '-q', '-m', text)
    return run(origin, 'rev-parse', 'HEAD')
  })
  run(folder, 'clone', '-q', '--depth=1', pathToFileURL(origin).href, machine)
  for (const id of ['text', 'theme']) writeFileSync(join(store, `${id}.json`), JSON.stringify({ check: id, commit: commits[0], files: {}, dirty: {} }))
  writeFileSync(join(store, 'video.json'), JSON.stringify({ check: 'video', commit: commits[2], files: {}, dirty: {} }))
  return { folder, machine, store, commits }
}

test('云端机器只有要检查的那个提交：执行记录是在哪个提交上记的就单取那个，不带它之前的历史；有了就不再取 (#906)', async () => {
  const { folder, machine, store, commits: [first, second, last] } = setUp()
  try {
    assert.throws(() => run(machine, 'cat-file', '-e', `${first}^{commit}`))
    assert.deepEqual(await haveCommits(machine, store, ['text', 'theme', 'video', '没有记录的']), [first], '同一个提交只取一次，本来就有的不取')
    assert.equal(run(machine, 'show', `${first}:a.txt`), '一')
    assert.equal(run(machine, 'diff', '--name-status', first), 'M\ta.txt', '挑检查时要和它比')
    assert.throws(() => run(machine, 'cat-file', '-e', `${second}^{commit}`), '它们之间的不取')
    assert.equal(run(machine, 'rev-parse', 'HEAD'), last)
    assert.deepEqual(await haveCommits(machine, store, ['text', 'theme', 'video']), [])
  } finally { rmSync(folder, { recursive: true, force: true }) }
})

test('取记录的提交：历史完整的仓库里不截短它；连不上 GitHub 隔几秒再试，共三次，三次都不行才算没过（#734）', async () => {
  const { folder, store, commits: [first] } = setUp()
  const answers = shallow => {
    const asked = [], rests = []
    let failing = 0
    const git = args => {
      asked.push(args.join(' '))
      if (args[0] === 'cat-file') throw new Error('没有')
      if (args[0] === 'rev-parse') return `${shallow}\n`
      if (failing-- > 0) throw new Error('连不上')
      return ''
    }
    return { asked, rests, fail(times) { failing = times }, given: { git, rest: async time => { rests.push(time) } } }
  }
  try {
    const whole = answers(false), short = answers(true), cut = answers(true), down = answers(true)
    await haveCommits(folder, store, ['text'], whole.given)
    await haveCommits(folder, store, ['text'], short.given)
    assert.equal(whole.asked.at(-1), `fetch -q --no-tags origin ${first}`)
    assert.equal(short.asked.at(-1), `fetch -q --no-tags --depth=1 origin ${first}`)
    cut.fail(2)
    assert.deepEqual(await haveCommits(folder, store, ['text'], cut.given), [first])
    assert.deepEqual(cut.rests, [10000, 20000])
    down.fail(3)
    await assert.rejects(haveCommits(folder, store, ['text'], down.given), new RegExp(`试了 3 次.*${first}`))
    assert.deepEqual(down.rests, [10000, 20000])
  } finally { rmSync(folder, { recursive: true, force: true }) }
})
