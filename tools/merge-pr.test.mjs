import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { batchVerdict, listedSelection, cloudVerdict, localVerdict, mainVerdict, mergePr, nextVersions, versionVerdict, worktreeOf } from './merge-pr.mjs'
import { repoSlug, stopped } from './merge-guard.mjs'

// A pull request goes into main only through tools/merge-pr.mjs, which checks what used to
// rest on whoever merged remembering it (#336).
const ok = { status: 'COMPLETED', conclusion: 'SUCCESS' }, done = { status: 'completed', conclusion: 'success' }

test('合并闸门：云端检查没开始、没跑完、没全过都不合并；跳过的算过', () => {
  assert.match(cloudVerdict([]), /还没开始/)
  assert.match(cloudVerdict([{ name: '规则', ...ok }, { name: '真机检查 3/18', status: 'IN_PROGRESS' }]), /没跑完：真机检查 3\/18/)
  assert.match(cloudVerdict([{ name: '规则', ...ok }, { name: '单元测试 1/3', status: 'COMPLETED', conclusion: 'FAILURE' }]), /没全过：单元测试 1\/3（FAILURE）/)
  assert.equal(cloudVerdict([{ name: '规则', ...ok }, { name: '真机检查 1/18', status: 'COMPLETED', conclusion: 'SKIPPED' }, { context: '外部', state: 'SUCCESS' }]), null)
})

test('合并闸门：本机没有工作区、工作区不在 PR 的提交上、有没提交的改动、还有真机检查没跑，都不合并', () => {
  const ready = { worktree: '/wt', head: 'a'.repeat(40), oid: 'a'.repeat(40), dirty: '', selection: { ids: [], lines: [] } }
  assert.equal(localVerdict(ready), null)
  assert.match(localVerdict({}), /没有工作区/)
  assert.match(localVerdict({ ...ready, head: 'b'.repeat(40) }), /对不上/)
  assert.match(localVerdict({ ...ready, dirty: ' M README.md' }), /没提交的改动/)
  assert.match(localVerdict({ ...ready, selection: { ids: ['text', 'laser'], lines: ['超过 24 小时，全跑。'] } }), /还没在这份代码上跑过：text、laser[\s\S]*超过 24 小时/)
  const list = 'worktree /repo\nHEAD 1\nbranch refs/heads/main\n\nworktree /wt/a\nHEAD 2\nbranch refs/heads/feat/a\n'
  assert.equal(worktreeOf(list, 'feat/a'), '/wt/a'); assert.equal(worktreeOf(list, 'feat/b'), null)
})

test('合并闸门：版本号没升、没写版本条目、条目 main 上已有，都不合并', () => {
  const log = '# 版本\n\n## v0.0.173｜2026-12-02｜合并闸门\n', mainLog = '## v0.0.172｜2026-12-02｜排队\n'
  assert.equal(versionVerdict({ version: '0.0.173', mainVersion: '0.0.172', log, mainLog }), null)
  assert.equal(versionVerdict({ version: '0.1.0', mainVersion: '0.0.172', log: '## v0.1.0｜x｜y', mainLog }), null)
  assert.equal(versionVerdict({ version: '1.0.0', mainVersion: '0.0.172', log: '## v1.0.0｜x｜y', mainLog }), null)
  assert.match(versionVerdict({ version: '0.0.172', mainVersion: '0.0.172', log, mainLog }), /不比 main 的 0\.0\.172 大/)
  assert.match(versionVerdict({ version: '0.0.173', mainVersion: '0.0.172', log: '# 版本\n', mainLog }), /没有 v0\.0\.173 的条目/)
  assert.match(versionVerdict({ version: '0.0.173', mainVersion: '0.0.172', log, mainLog: `${mainLog}## v0.0.173｜x｜y\n` }), /已经有 v0\.0\.173/)
})

// 2026-12-10: v0.0.348 was merged while #659 still held v0.0.347, which then had to become v0.0.349
// and leave v0.0.347 unused (#663).
test('合并闸门：版本号跳号（另一个 PR 还占着更小的号）、条目不在版本日志最后，都不合并', () => {
  const mainLog = '## v0.0.346｜a｜b\n'
  const log = `${mainLog}\n## v0.0.348｜2026-12-10｜检查第六批\n`
  assert.match(versionVerdict({ version: '0.0.348', mainVersion: '0.0.346', log, mainLog }), /跳过了号：main 是 0\.0\.346，这个 PR 应该用 0\.0\.347/)
  assert.match(versionVerdict({ version: '0.2.0', mainVersion: '0.0.346', log: '## v0.2.0｜x｜y', mainLog }), /跳过了号/)
  const early = `## v0.0.347｜2026-12-10｜新的\n\n${mainLog}`
  assert.match(versionVerdict({ version: '0.0.347', mainVersion: '0.0.346', log: early, mainLog }), /不在最后（最后一条是「v0\.0\.346｜a｜b」）/)
  assert.deepEqual(nextVersions('0.0.346'), ['0.0.347', '0.1.0', '1.0.0'])
})

// A fake gh and git that answer like the real ones and keep what they were asked.
function repo({ title = '修复', body = '', tickets = [], log = () => {}, listed, rollup = [{ name: '规则', ...ok }],
  selection = { ids: [], lines: [] }, version = '0.0.173', head = 'c'.repeat(40), broken = [], closing = [],
  batch, behind = 0, steps = ['t1', 't2', 't3'], unsaved = '', cleared = () => '', rounds = [{ displayTitle: '整轮 full', ...done }] } = {}) {
  const calls = []
  const run = (program, args, { cwd }) => {
    const call = `${program} ${args.join(' ')}`; calls.push(`${cwd}: ${call}`)
    if (call.includes('scratch-prune.mjs')) return cleared()
    if (call.startsWith('gh pr view 9 --json number')) return JSON.stringify({
      number: 9, state: 'OPEN', baseRefName: 'main', headRefName: 'feat/a', headRefOid: 'c'.repeat(40), isCrossRepository: false,
      mergeable: 'MERGEABLE', headRepositoryOwner: { login: 'owner' }, statusCheckRollup: rollup,
      closingIssuesReferences: closing.map(number => ({ number })), title, body,
    })
    if (call.startsWith('gh api --paginate repos/{owner}/{repo}/issues?state=open')) {
      if (tickets === null) throw new Error('gh: API rate limit exceeded\nmore')
      return tickets.map(ticket => JSON.stringify({ parts: 0, title: '工单', ...ticket })).join('\n')
    }
    if (call.startsWith('gh issue list --label main-broken')) return JSON.stringify(broken.map(number => ({ number })))
    if (call === `gh run list --workflow checks.yml --commit ${head} --json displayTitle,status,conclusion`) return JSON.stringify(rounds)
    if (call.startsWith('gh pr view 9 --json state')) return JSON.stringify({ state: 'MERGED', mergeCommit: { oid: 'd'.repeat(40) } })
    if (call === 'git worktree list --porcelain') return 'worktree /repo\nHEAD 1\nbranch refs/heads/main\n\nworktree /wt/a\nHEAD c\nbranch refs/heads/feat/a\n'
    if (call === 'git rev-parse HEAD') return `${head}\n`
    if (call === 'git rev-parse --git-common-dir') return '/repo/.git\n'
    if (call === 'git branch --show-current') return 'main\n'
    if (call === 'git status --porcelain' && cwd === batch) return unsaved
    if (call === `git rev-list --count ${'c'.repeat(40)}..origin/main`) return `${behind}\n`
    if (call === `git rev-parse ${'c'.repeat(40)}^{tree}`) return 't2\n'
    if (call === 'git log --first-parent --format=%T origin/main..HEAD') return `${steps.join('\n')}\n`
    if (call === `git show ${'c'.repeat(40)}:package.json`) return JSON.stringify({ version })
    if (call === 'git show origin/main:package.json') return JSON.stringify({ version: '0.0.172' })
    if (call === `git show ${'c'.repeat(40)}:版本管理.md`) return `## v0.0.172｜a｜b\n\n## v${version}｜2026-12-02｜合并闸门\n`
    if (call === 'git show origin/main:版本管理.md') return '## v0.0.172｜a｜b\n'
    if (program === process.execPath && args.join(' ') === 'tools/run-native-checks.mjs --where local --list') return listed
    return ''
  }
  // listed: what the branch's own tool prints, taken instead of a given selection (#349).
  return { calls, merge: () => mergePr(9, { run, root: '/repo', batch, log, ...listed === undefined && { select: () => selection } }) }
}

test('合并闸门：都满足才合并，合并后打标签、跟上 main、删分支和工作区；任何一条不满足就停在合并之前', async () => {
  const good = repo()
  assert.deepEqual(await good.merge(), { version: '0.0.173', commit: 'd'.repeat(40) })
  const after = good.calls.slice(good.calls.findIndex(call => call.includes('gh pr merge')))
  assert.deepEqual(after.map(call => call.replace(/[cd]{40}/g, sha => sha[0])), [
    '/repo: gh pr merge 9 --merge --match-head-commit c --subject Merge pull request #9 from owner/feat/a',
    '/repo: gh pr view 9 --json state,mergeCommit', '/repo: git fetch -q origin main',
    '/repo: git tag -a v0.0.173 -m v0.0.173｜2026-12-02｜合并闸门 d', '/repo: git push -q origin refs/tags/v0.0.173', '/repo: git rev-parse --git-common-dir',
    '/repo: git branch --show-current', '/repo: git status --porcelain --untracked-files=no', '/repo: git merge -q --ff-only origin/main',
    '/repo: git worktree remove --force /wt/a', '/repo: git branch -D feat/a', '/repo: git push -q origin --delete feat/a',
    `/repo: ${process.execPath} /repo/tools/scratch-prune.mjs --daily`,
  ])
  assert.deepEqual(await repo({ broken: [50], closing: [50] }).merge(), { version: '0.0.173', commit: 'd'.repeat(40) }, '修 main 的那个 PR 照常合并')
  for (const [bad, message] of [[{ broken: [50] }, /main 上的整轮检查没过（#50）/], [{ rollup: [] }, /云端检查还没开始/], [{ head: 'e'.repeat(40) }, /对不上/], [{ selection: { ids: ['text'], lines: [] } }, /还没在这份代码上跑过/], [{ version: '0.0.172' }, /不比 main/]]) {
    const pr = repo(bad)
    await assert.rejects(pr.merge(), message)
    assert.ok(!pr.calls.some(call => call.includes('gh pr merge')), '没合并')
  }
})

test('合并成功后每天清一次主目录的 .scratch，删了什么照说；没清成只说一声，合并照样算成 (#325)', async () => {
  const merged = async cleared => { const said = []; await repo({ cleared, log: line => said.push(line) }).merge(); return said }
  assert.equal((await merged(() => '清理主目录 .scratch：删了 2 项，0.1 GB。\n')).at(-1), '清理主目录 .scratch：删了 2 项，0.1 GB。')
  assert.match((await merged(() => '')).at(-1), /已删除分支/, '没到一天、没东西可删就不说')
  assert.match((await merged(() => { throw new Error('gh 断了\n更多') })).at(-1), /没跑成（不影响合并）：gh 断了$/)
  const stopped = repo({ rollup: [] })
  await assert.rejects(stopped.merge())
  assert.ok(!stopped.calls.some(call => call.includes('scratch-prune')), '没合并就不清')
})

test('合并闸门：会话钩子拦住手动合并、推 main、推版本标签，放行合并命令和平常的推送', () => {
  const onMain = () => 'main', onBranch = () => 'feat/a'
  for (const command of ['gh pr merge 9 --merge', 'cd /repo && gh pr merge 9', 'GH_TOKEN=x gh pr merge 9', 'gh api -X PUT repos/o/r/pulls/9/merge', 'git push origin main', 'git push -q origin HEAD:main', 'git push -q origin v0.0.173', 'git push origin --tags', 'git push origin refs/tags/v1'])
    assert.ok(stopped(command, onBranch), command)
  assert.ok(stopped('git push', onMain)); assert.ok(stopped('git push -q origin', onMain))
  for (const command of ['node tools/merge-pr.mjs 9', 'git push -q -u origin feat/a', 'git push -q -f origin feat/main-thing 2>&1 | tail -1', 'git push -q origin --delete feat/a', 'git push', 'gh pr view 9', 'echo "说明里写 gh pr merge 不算"'])
    assert.equal(stopped(command, onBranch), null, command)
  const settings = JSON.parse(readFileSync(new URL('../.claude/settings.json', import.meta.url), 'utf8'))
  assert.ok(settings.hooks.PreToolUse.some(entry => entry.matcher === 'Bash' && entry.hooks.some(hook => hook.command.includes('tools/merge-guard.mjs'))), '钩子接在每条命令前')
})

test('合并闸门：main 上的整轮检查没过、工单开着时，只合并写了 Closes 那张工单的 PR (#329)', () => {
  assert.equal(mainVerdict([], []), null)
  assert.match(mainVerdict([{ number: 50 }], []), /没过（#50）.*Closes #50/)
  assert.equal(mainVerdict([{ number: 50 }], [50]), null)
  assert.match(mainVerdict([{ number: 50 }, { number: 51 }], [50]), /#51/)
})


test('合并闸门：本机检查按分支自己的名单和规则挑——在分支工作区里运行它的 run-native-checks，读它列出的结果；不按主工作区的 (#349)', async () => {
  const none = '按改动挑本机真机检查（--all 全跑）：\n  tools/run-native-checks.mjs：不跑（只影响怎么分路）\n要跑：不用跑\n\n\n'
  const some = '按改动挑本机真机检查（--all 全跑）：\n  renderer/text.js：text、typing-1（执行过的行变了）\n  README.md：不跑（文档）\n要跑：text、typing-1\n\ntext typing-1\n'
  assert.deepEqual(listedSelection(none), { ids: [], lines: ['tools/run-native-checks.mjs：不跑（只影响怎么分路）'] })
  assert.deepEqual(listedSelection(some), { ids: ['text', 'typing-1'], lines: ['renderer/text.js：text、typing-1（执行过的行变了）', 'README.md：不跑（文档）'] })
  assert.throws(() => listedSelection('text typing-1\n'), /没有按改动挑/)
  const ready = repo({ listed: none })
  await ready.merge()
  assert.ok(ready.calls.includes(`/wt/a: ${process.execPath} tools/run-native-checks.mjs --where local --list`), '在分支工作区里用它自己的工具')
  await assert.rejects(repo({ listed: some }).merge(), /还没在这份代码上跑过：text、typing-1[\s\S]*renderer\/text\.js/)
})

// Several pull requests checked on this Mac at once (#749, the user, 2026-12-22): what was checked
// is the last step, so each of them must be a step of it to the byte, on top of main.
test('合并闸门：几张拼在一起验过的，和拼好的某一步一模一样、最后一步本机没有检查没跑、云端全跑过一轮，才合并；本机检查只问拼好的工作区', async () => {
  const none = '按改动挑本机真机检查（--all 全跑）：\n要跑：不用跑\n', some = '按改动挑本机真机检查（--all 全跑）：\n  ui/kit.js：ui-kit（执行过的行变了）\n要跑：ui-kit\n'
  const said = [], good = repo({ batch: '/wt/batch', listed: none, log: line => said.push(line) })
  assert.deepEqual(await good.merge(), { version: '0.0.173', commit: 'd'.repeat(40) })
  assert.deepEqual(good.calls.filter(call => call.includes('run-native-checks')).map(call => call.split(':')[0]), ['/wt/batch'])
  assert.ok(said.some(line => line.includes('本机真机检查已和同一批的一起通过（最后一步云端也全跑过）')), said.join('\n'))
  const fetched = good.calls.findIndex(call => call.includes('git fetch')), asked = good.calls.findIndex(call => call.includes('origin/main..HEAD'))
  assert.ok(fetched < asked, '先取最新的 main，再比')
  const stops = [
    [{ steps: ['t1', 't3'] }, /和 \/wt\/batch 里拼好的哪一步都不一样/], [{ behind: 2 }, /落后 main 2 个提交/],
    [{ unsaved: ' M ui/kit.js' }, /拼好的工作区 \/wt\/batch 有没提交的改动/], [{ listed: some }, /还有本机真机检查没跑：ui-kit[\s\S]*ui\/kit\.js/],
    [{ head: 'e'.repeat(40) }, /对不上/], [{ version: '0.0.174' }, /跳过了号/], [{ rollup: [] }, /云端检查还没开始/],
    // A check moved from this Mac to the cloud within the batch (#733) ran for no step before the move: only a whole round of the last has it.
    ...[[], [{ displayTitle: '试跑 shell', ...done }], [{ displayTitle: '整轮 select', ...done }],
      [{ displayTitle: '整轮 full', status: 'in_progress', conclusion: '' }],
      [{ displayTitle: '整轮 full', status: 'completed', conclusion: 'failure' }]].map(rounds => [{ rounds }, /云端还没有一轮全跑、全过的/]),
  ]
  for (const [bad, message] of stops) {
    const pr = repo({ batch: '/wt/batch', listed: none, ...bad })
    await assert.rejects(pr.merge(), message)
    assert.ok(!pr.calls.some(call => call.includes('gh pr merge')), '没合并')
  }
  const fine = { worktree: '/wt/batch', dirty: '', behind: 0, tree: 't2', steps: ['t1', 't2'], selection: { ids: [], lines: [] }, whole: true }
  assert.equal(batchVerdict(fine), null)
})

// 2026-12-10: #587's work was merged by a pull request that did not say Closes, and the progress
// page showed it as not started for five days (#676).
test('合并提醒：PR 提到、合并后不会关的工单打印一行；写了 Closes 的、父单、不是开着的工单不算；提醒不挡合并', async () => {
  const open = [{ number: 676 }, { number: 622 }, { number: 582, parts: 9 }, { number: 15, title: '路线图：换掉受限部分' }, { number: 700 }]
  const said = async options => {
    const lines = []
    await repo({ tickets: open, log: line => lines.push(line), ...options }).merge()
    return lines.filter(line => /提醒|没查到/.test(line))
  }
  const [line, ...more] = await said({ title: '提醒没关的工单（#676）', body: '分批做 #622，见 #582、#15，接 PR #721。' })
  assert.match(line, /PR 提到了 #622、#676，合并后不会自动关。.*Closes #号/)
  assert.deepEqual(more, [])
  assert.deepEqual(await said({ title: '提醒没关的工单（#676）', body: 'Closes #676', closing: [676] }), [])
  assert.deepEqual(await said({ title: '改了点东西', body: '不提工单' }), [])
  assert.match((await said({ tickets: null }))[0], /没查到开着的工单（gh: API rate limit exceeded）/, '查不到也照样合并')
})

// The gate looks after hiCanvas only (#667): a session here also merges and pushes for other
// projects, whose own rules may merge with gh pr merge; tools/merge-pr.mjs cannot merge them.
test('合并闸门：只管 hiCanvas 自己，别的仓库的合并和推送放行；认不出目标的照旧拦', () => {
  const seen = []
  const ours = target => {
    seen.push(target)
    return target.repo ? repoSlug(target.repo) === 'solosvip/hicanvas' : !/other/.test(target.dir ?? '')
  }
  const onMain = () => 'main', onBranch = () => 'feat/a'
  const passing = [
    'gh pr merge 339 -R solosvip/histyle-next --merge', 'gh pr merge 9 --repo=solosvip/other', 'cd /x/other && gh pr merge 9 --merge',
    'gh api -X PUT repos/solosvip/other/pulls/9/merge', 'git -C /x/other push origin main', 'git -C "/x/other repo" push',
    "cd '/x/other' && git push origin v0.0.9", 'gh release create v1.0.0 -R solosvip/other']
  for (const command of passing) assert.equal(stopped(command, onMain, () => 'x', ours), null, command)
  const stopping = [
    'gh pr merge 9 --merge', 'gh pr merge 9 -R solosvip/hiCanvas', 'gh pr merge 9 --repo github.com/solosvip/hiCanvas',
    'cd /x/mine && gh pr merge 9', 'gh api -X PUT repos/solosvip/hiCanvas/pulls/9/merge', 'git -C /x/mine push origin main',
    'cd /x/other && echo x; cd /x/mine && gh pr merge 9']
  for (const command of stopping) assert.ok(stopped(command, onBranch, () => null, ours), command)
  assert.ok(stopped('git -C /x/mine push', dir => (dir === '/x/mine' ? 'main' : 'feat/a'), () => null, ours), '推送看的是那个工作区的分支')
  assert.equal(stopped('git push', dir => (dir === undefined ? 'feat/a' : 'main'), () => null, ours), null, '没写目录就看会话所在的工作区')
  assert.ok(seen.some(target => target.repo === 'solosvip/histyle-next'), '认出 -R 写的仓库')
  const urls = [['git@github.com:solosvip/hiCanvas.git', 'solosvip/hicanvas'], ['https://github.com/solosvip/hiCanvas', 'solosvip/hicanvas'],
    ['github.com/solosvip/hiCanvas', 'solosvip/hicanvas'], ['solosvip/hiCanvas', 'solosvip/hicanvas']]
  for (const [url, slug] of urls) assert.equal(repoSlug(url), slug, url)
})
