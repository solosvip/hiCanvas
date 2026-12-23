#!/usr/bin/env node
// The one way a pull request goes into main (#336): node tools/merge-pr.mjs <number>.
// Nothing in GitHub stops a merge here (the repository is not protected, and its rules
// are not ours to change), so this checks, in order, what used to rest on whoever merged
// remembering it, and stops at the first that fails, saying what is missing:
//   1. every cloud check on the pull request's last commit passed;
//   2. the branch's worktree is at that commit with nothing uncommitted, and choosing the
//      local native checks by the change finds none left to run (#322: they ran and passed
//      on this code, and all of them passed within 24 hours); or, with --batch, it is a step
//      of pull requests checked together (#749, below);
//   3. it adds the entry of its version to 版本管理.md, last in the log, and that version is the
//      one right after main's (#663: no number skipped, none merged out of turn);
//   4. main's own full run is not failing (an open main-broken issue, tools/main-alarm.mjs),
//      or this is the pull request that closes it (#329).
// --batch <worktree>: several pull requests put together there, one commit for each on top of
// main in the order they are merged, and the local native checks run once, on the last, with a whole
// cloud round of it: that has the checks a later step moved from this Mac to the cloud (#733). Each
// must then hold, on top of main, exactly what its step holds: so main ends as what was checked. The
// steps between were not checked here alone; going back is safest to the last of a batch.
// Before them it names the tickets the pull request mentions and will leave open (#676); that only
// reminds, and stops nothing.
// Then it merges (a merge commit, only if the head is still that commit), tags the version,
// removes the branch and its worktree, and once a day clears the main checkout's .scratch by its
// rules (#325). tools/merge-guard.mjs stops a merge by hand.
import { execFileSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const passed = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL'])

// What GitHub says of the checks on the head commit: null when all passed.
export function cloudVerdict(rollup, then = '合并') {
  if (!rollup?.length) return `云端检查还没开始（这个提交上没有任何检查），等它跑完再${then}。`
  const pending = rollup.filter(check => (check.status ?? 'COMPLETED') !== 'COMPLETED' || check.state === 'PENDING')
  if (pending.length) return `云端检查还没跑完：${pending.map(check => check.name ?? check.context).join('、')}。`
  const failed = rollup.filter(check => !passed.has(check.conclusion ?? check.state))
  return failed.length ? `云端检查没全过：${failed.map(check => `${check.name ?? check.context}（${check.conclusion ?? check.state}）`).join('、')}。` : null
}

// Tickets the pull request names and will leave open (#676): the progress page takes a ticket for
// done only once it is closed, and #587 stayed open after its work was merged. closing is what
// GitHub will close on the merge. A parent (one with sub-issues, or the road map) stays open on
// purpose; numbers that are no open ticket (a pull request, a closed one) are not counted.
export function leftOpen({ title = '', body = '' }, open, closing) {
  const named = new Set([...`${title}\n${body}`.matchAll(/#(\d+)/g)].map(match => Number(match[1])))
  const stays = ticket => named.has(ticket.number) && !closing.includes(ticket.number) && !ticket.parts && !ticket.title.startsWith('路线图')
  return open.filter(stays).map(ticket => ticket.number).sort((a, b) => a - b)
}
// One line of JSON for each open ticket; GitHub lists pull requests among the issues.
const OPEN_TICKETS = ['api', '--paginate', 'repos/{owner}/{repo}/issues?state=open&per_page=100',
  '--jq', '.[] | select(has("pull_request") | not) | {number, title, parts: (.sub_issues_summary.total // 0)}']

// Main's full run failing stops every merge but the one that mends it: null when free.
export function mainVerdict(open, closing) {
  const left = open.filter(issue => !closing.includes(issue.number))
  return left.length ? `main 上的整轮检查没过（${left.map(issue => `#${issue.number}`).join('、')}）：先修好或撤销出问题的那次合并，那个 PR 写上 Closes #${left[0].number}；只有它能合并。` : null
}

// The worktree of the branch and what choosing by the change found there: null when ready.
export function localVerdict({ worktree, head, oid, dirty, selection }) {
  if (!worktree) return '这个分支在本机没有工作区，本机真机检查没法核对；在它的工作区里跑完再合并。'
  if (head !== oid) return `工作区 ${worktree} 在 ${head.slice(0, 7)}，PR 在 ${oid.slice(0, 7)}：两边对不上，先同步。`
  if (dirty) return `工作区 ${worktree} 有没提交的改动：\n${dirty}`
  if (selection.ids.length) return `本机真机检查还没在这份代码上跑过：${selection.ids.join('、')}。在工作区里运行 npm run check:native -- --where local，通过后再合并。\n${selection.lines.map(line => `  ${line}`).join('\n')}`
  return null
}

// A pull request checked together with others (#749): null when it holds exactly what one of the
// batch's steps holds, and the last step has no local check left to run and passed a whole cloud round.
export function batchVerdict({ worktree, dirty, behind, tree, steps, selection, whole }) {
  if (behind) return `PR 落后 main ${behind} 个提交：拼在一起验的，要先跟上 main、和拼好的那一步一模一样。`
  if (dirty) return `拼好的工作区 ${worktree} 有没提交的改动：\n${dirty}`
  if (!steps.includes(tree)) return `PR 的内容和 ${worktree} 里拼好的哪一步都不一样，那里验过的不能算它的：重新拼，或在它自己的工作区里验。`
  if (selection.ids.length) {
    const why = selection.lines.map(line => `\n  ${line}`).join('')
    return `拼好的最后一步还有本机真机检查没跑：${selection.ids.join('、')}。在 ${worktree} 里运行 npm run check:native -- --where local，通过后再合并。${why}`
  }
  return whole ? null : `拼好的最后一步在云端还没有一轮全跑、全过的：在 ${worktree} 里推成 try/… 分支，gh workflow run checks.yml --ref <那个分支> -f mode=full，全绿后再合并。`
}

const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
const entry = (log, version) => log.split('\n').find(line => line.startsWith(`## v${version}｜`)) ?? null
// The versions that may follow main's: the next patch, or the next minor or major from zero.
export function nextVersions(mainVersion) {
  const [major, minor, patch] = mainVersion.split('.').map(Number)
  return [`${major}.${minor}.${patch + 1}`, `${major}.${minor + 1}.0`, `${major + 1}.0.0`]
}
// The version the pull request brings: null when it is in order. Pull requests made side by side
// each take a number; the one merged first must hold the next, so that the log has no gap and no
// number lands before a smaller one still waiting (#663). The other renumbers when it rebases.
export function versionVerdict({ version, mainVersion, log, mainLog }) {
  if (!newer(version, mainVersion)) return `package.json 的版本 ${version} 不比 main 的 ${mainVersion} 大：先用 npm version <新版本> --no-git-tag-version 升版本。`
  const next = nextVersions(mainVersion)
  if (!next.includes(version)) return `版本 ${version} 跳过了号：main 是 ${mainVersion}，这个 PR 应该用 ${next[0]}（变基后改 package.json、package-lock.json 和版本管理.md 的条目）。`
  if (!entry(log, version)) return `版本管理.md 里没有 v${version} 的条目（「## v${version}｜日期｜标题」），和功能同一次提交写上。`
  if (entry(mainLog, version)) return `main 的版本管理.md 里已经有 v${version}，换一个版本号。`
  const last = log.split('\n').filter(line => /^## v\d+\.\d+\.\d+｜/.test(line)).at(-1)
  if (last !== entry(log, version)) return `版本管理.md 里 v${version} 的条目不在最后（最后一条是「${last?.slice(3)}」）：版本日志从旧到新，新条目放最后。`
  return null
}

// The worktree that has the branch out, from git worktree list --porcelain.
export function worktreeOf(list, branch) {
  for (const block of list.split('\n\n')) {
    const lines = block.split('\n'), path = lines.find(line => line.startsWith('worktree '))?.slice(9)
    if (lines.includes(`branch refs/heads/${branch}`)) return path
  }
  return null
}

// The branch's own choice of local native checks (#349): its list and its rules, as its
// worktree prints them with node tools/run-native-checks.mjs --where local --list. Taken
// from this checkout, a pull request that moves a check to the cloud or changes the rules
// would be judged by main's.
export function listedSelection(output) {
  const lines = output.split('\n'), at = lines.findIndex(line => line.startsWith('要跑：'))
  if (at === -1) throw new Error(`分支的本机真机检查没有按改动挑：\n${output.trim()}`)
  const listed = lines[at].slice(3)
  return { ids: listed === '不用跑' ? [] : listed.split('、'), lines: lines.slice(0, at).filter(line => line.startsWith('  ')).map(line => line.slice(2)) }
}

// run(program, args, { cwd }) → its output; every step goes through it.
export async function mergePr(number, { run, root, batch, log = console.log, select }) {
  select ??= at => listedSelection(run(process.execPath, ['tools/run-native-checks.mjs', '--where', 'local', '--list'], { cwd: at }))
  const json = (program, args, cwd = root) => JSON.parse(run(program, args, { cwd }))
  const pr = json('gh', ['pr', 'view', String(number), '--json',
    'number,state,baseRefName,headRefName,headRefOid,isCrossRepository,mergeable,headRepositoryOwner,statusCheckRollup,closingIssuesReferences,title,body'])
  const stop = message => { throw new Error(`#${number} 不合并：${message}`) }
  if (pr.state !== 'OPEN') stop(`PR 的状态是 ${pr.state}。`)
  if (pr.baseRefName !== 'main' || pr.isCrossRepository) stop('只合并本仓库分支进 main 的 PR。')
  if (pr.mergeable === 'CONFLICTING') stop('和 main 有冲突，先在分支上解决。')
  const closing = (pr.closingIssuesReferences ?? []).map(issue => issue.number)
  try {
    const open = run('gh', OPEN_TICKETS, { cwd: root }).split('\n').filter(Boolean).map(line => JSON.parse(line))
    const left = leftOpen(pr, open, closing)
    if (left.length) log(`提醒（不挡合并）：PR 提到了 ${left.map(ticket => `#${ticket}`).join('、')}，合并后不会自动关。` +
      '做完了的现在就在 PR 正文补上「Closes #号」（一个号写一次；合并过了就手动关），分批做的不用管。')
  } catch (error) {
    log(`没查到开着的工单（${error.message.split('\n')[0]}）：PR 提到的工单要不要关，自己看一眼。`)
  }
  const cloud = cloudVerdict(pr.statusCheckRollup)
  if (cloud) stop(cloud)
  const broken = mainVerdict(json('gh', ['issue', 'list', '--label', 'main-broken', '--state', 'open', '--json', 'number']), closing)
  if (broken) stop(broken)
  const worktree = worktreeOf(run('git', ['worktree', 'list', '--porcelain'], { cwd: root }), pr.headRefName)
  const local = localVerdict(!worktree ? {} : {
    worktree, oid: pr.headRefOid, head: run('git', ['rev-parse', 'HEAD'], { cwd: worktree }).trim(),
    dirty: run('git', ['status', '--porcelain'], { cwd: worktree }).trim(), selection: batch ? { ids: [] } : select(worktree),
  })
  if (local) stop(local)
  run('git', ['fetch', '-q', 'origin', 'main'], { cwd: root })
  if (batch) {
    const ask = (...args) => run('git', args, { cwd: batch }).trim()
    const behind = Number(ask('rev-list', '--count', `${pr.headRefOid}..origin/main`)), tree = ask('rev-parse', `${pr.headRefOid}^{tree}`)
    const steps = ask('log', '--first-parent', '--format=%T', 'origin/main..HEAD').split('\n')
    // The workflow names its rounds started by hand (run-name): 整轮 full or record, 整轮 select, 试跑 <checks>.
    const rounds = json('gh', ['run', 'list', '--workflow', 'checks.yml', '--commit', ask('rev-parse', 'HEAD'), '--json', 'displayTitle,status,conclusion'])
    const whole = rounds.some(round => /^整轮 (full|record)$/.test(round.displayTitle) && round.conclusion === 'success')
    const together = batchVerdict({ worktree: batch, dirty: ask('status', '--porcelain'), behind, tree, steps, selection: select(batch), whole })
    if (together) stop(together)
  }
  const show = (ref, path) => run('git', ['show', `${ref}:${path}`], { cwd: root })
  const version = JSON.parse(show(pr.headRefOid, 'package.json')).version, notes = show(pr.headRefOid, '版本管理.md')
  const versioned = versionVerdict({ version, mainVersion: JSON.parse(show('origin/main', 'package.json')).version, log: notes, mainLog: show('origin/main', '版本管理.md') })
  if (versioned) stop(versioned)
  log(`#${number}：云端全绿，本机真机检查${batch ? '已和同一批的一起通过（最后一步云端也全跑过）' : '已在这份代码上通过'}，版本 v${version} 已登记。合并…`)
  run('gh', ['pr', 'merge', String(number), '--merge', '--match-head-commit', pr.headRefOid, '--subject', `Merge pull request #${number} from ${pr.headRepositoryOwner.login}/${pr.headRefName}`], { cwd: root })
  const merged = json('gh', ['pr', 'view', String(number), '--json', 'state,mergeCommit'])
  if (merged.state !== 'MERGED') stop(`合并后状态是 ${merged.state}。`)
  const commit = merged.mergeCommit.oid
  run('git', ['fetch', '-q', 'origin', 'main'], { cwd: root })
  run('git', ['tag', '-a', `v${version}`, '-m', entry(notes, version).slice(3), commit], { cwd: root })
  run('git', ['push', '-q', 'origin', `refs/tags/v${version}`], { cwd: root })
  log(`已合并（${commit.slice(0, 7)}），打好标签 v${version}。`)
  // The main checkout follows main when it is on it with nothing changed.
  const mainCheckout = dirname(resolve(root, run('git', ['rev-parse', '--git-common-dir'], { cwd: root }).trim()))
  if (run('git', ['branch', '--show-current'], { cwd: mainCheckout }).trim() === 'main' && !run('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: mainCheckout }).trim()) run('git', ['merge', '-q', '--ff-only', 'origin/main'], { cwd: mainCheckout })
  else log(`主工作区不在 main 或有改动，没有跟上 main。`)
  run('git', ['worktree', 'remove', '--force', worktree], { cwd: mainCheckout })
  run('git', ['branch', '-D', pr.headRefName], { cwd: mainCheckout })
  run('git', ['push', '-q', 'origin', '--delete', pr.headRefName], { cwd: mainCheckout })
  log(`已删除分支 ${pr.headRefName} 和工作区 ${worktree}。`)
  // It used to run beside the local native checks, which this Mac no longer has (#733). The merge is done: a failure here is only told.
  try {
    const cleared = run(process.execPath, [join(mainCheckout, 'tools/scratch-prune.mjs'), '--daily'], { cwd: mainCheckout }).trim()
    if (cleared) log(cleared)
  } catch (error) { log(`清理主目录 .scratch 没跑成（不影响合并）：${error.message.split('\n')[0]}`) }
  return { version, commit }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [given, flag, batch, ...more] = process.argv.slice(2), number = Number(given)
  if (!Number.isInteger(number) || number < 1 || more.length || flag !== undefined && (flag !== '--batch' || !batch)) {
    console.error('用法：node tools/merge-pr.mjs <PR 号> [--batch <几张拼在一起、验过的工作区>]')
    process.exit(2)
  }
  const run = (program, args, options) => execFileSync(program, args, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'], ...options })
  try { await mergePr(number, { run, root: process.cwd(), batch: batch && resolve(batch) }) } catch (error) {
    console.error(error.stderr ? `${error.message}\n${error.stderr}` : error.message)
    process.exit(1)
  }
}
