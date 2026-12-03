#!/usr/bin/env node
// The commit questions (#360; registered in docs/agents/钩子登记册.md). A Claude Code hook
// before every shell command (.claude/settings.json): when an agent commits in this
// repository, in the main checkout or any of its worktrees, the first try with a given set
// of staged changes is stopped (exit 2, the reason on stderr for the agent), showing each
// changed source file's lines before and after and the questions below. The agent answers
// them in its report to the user and runs the same commit again, which then goes through;
// staging anything else asks again. The line check only sees a file's size, not a file of
// 300 lines doing three jobs, and "check your own work" left to the agent fades away, so
// the moment of committing asks every time.
// After the same hook in histyle-next, another project of this repository's owner.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { countLines, isSourcePath, lineProblem, widthProblems } from './file-lines.mjs'
import { addedLines } from './git-diff.mjs'
import { analyzeCommand } from './shell-git.mjs'

const HOOK = '提交前拷问'
const TAIL = '若本次因此发现并修正了具体问题，在 docs/agents/钩子登记册.md 本钩子名下追加一行：日期＋拦住了什么'
const DAY = 24 * 60 * 60 * 1000

export const questions = [
  '逐个列出改动的文件，每个用一句话说它负责什么。一句话说不清、要用「和」连起两件事的，就该拆。',
  '哪些文件超过 500 行，或者比原来更长了？为什么不拆？有没有把几条语句、几个属性挤进一行来压行数？',
  '这次新写的逻辑，项目里原来有没有类似的实现？你搜了哪些关键词？',
  '修的是一个例子还是一类问题？同一类的地方还有哪些，这次一起处理了没有？',
  '有没有越过模块的公开入口引用它内部的文件，或者让低层模块反过来依赖高层？有没有新引用 tldraw 受限包（tldraw、@tldraw/editor、@tldraw/assets）？',
  '新功能和修的 bug，各对应哪一条测试？没有测试的，说明为什么。新测试文件的第一条导入是不是 tools/test-sandbox.mjs？',
  '有没有把密钥、本机的完整路径、用户画板里的内容写进代码、测试或文档？',
]
export const interfaceQuestion = '改了界面：有没有写死颜色、尺寸、字号、间距？是不是只引用了 DESIGN.md 的令牌？'

// Without the GIT_* a git hook exports, so a command always asks the folder it is given.
const gitEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
const git = (cwd, args) => execFileSync('git', args, {
  cwd, env: gitEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024,
})
const tryGit = (cwd, args) => {
  try {
    return git(cwd, args)
  } catch {
    return null
  }
}

// The repository a folder belongs to, by the .git folder every worktree shares; null outside git.
function repositoryOf(dir) {
  const common = tryGit(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  return common ? realpathSync(common.trim()) : null
}

const stop = (event, detail, message) => ({ event, detail, message: `${message}\n\n${TAIL}` })

// What stops `command`, run in `cwd`, as { event, detail, message }; null lets it run.
// `project` is any folder of this repository.
export function quiz(command, cwd, project, now = Date.now()) {
  if (!/\bgit\b/.test(command) || !/\bcommit\b/.test(command)) return null
  const analysis = analyzeCommand(command, cwd)
  if (analysis.commits.some(commit => commit.dir === null)) {
    return stop('看不懂命令', '提交目录里有变量',
      '这条命令里的 git 提交在哪个目录执行，钩子认不出来（路径里有变量或命令替换）。\n请先 cd 到写明的路径，或用 git -C <写明的路径>，再提交。')
  }
  const ours = repositoryOf(project)
  const commits = analysis.commits.filter(commit => repositoryOf(commit.dir) === ours)
  if (!commits.length) return null
  if (commits.length > 1) return stop('一条命令提交了几次', `${commits.length} 次`, '一条命令只提交一次：拷问要逐次看暂存的内容。请分开执行。')
  const stagesHere = analysis.stagings.some(staging => staging.dir === null || repositoryOf(staging.dir) === ours)
  if (stagesHere || analysis.bypassesStaging) {
    return stop('要求分开暂存', stagesHere ? '暂存与提交写在同一条命令' : '提交绕过暂存区',
      '请先单独执行暂存（git add / git rm / git mv），再单独执行 git commit；提交时不要带 -a、-o、-i、-p，也不要在 commit 后面写文件路径。\n'
      + '拷问要看暂存以后的内容；暂存和提交写在一条命令里、或者提交时绕过暂存区，钩子看到的就不是要提交的东西。')
  }
  const top = git(commits[0].dir, ['rev-parse', '--show-toplevel']).trim()
  const changes = parseNameStatus(git(top, ['diff', '--cached', '--name-status', '-z', '-M']))
  if (!changes.length) return null
  const head = tryGit(top, ['rev-parse', '-q', '--verify', 'HEAD'])?.trim() ?? '无提交'
  const fingerprint = createHash('sha256').update(head).update(git(top, ['diff', '--cached', '--binary', '--no-color'])).digest('hex')
  const markers = join(resolve(top, git(top, ['rev-parse', '--git-dir']).trim()), 'commit-quiz')
  prune(markers, now)
  const marker = join(markers, fingerprint)
  if (existsSync(marker)) {
    rmSync(marker, { force: true })
    return null
  }
  mkdirSync(markers, { recursive: true })
  writeFileSync(marker, String(now))
  return stop('拷问', `暂存 ${changes.length} 个文件（${fingerprint.slice(0, 8)}）`, questionsFor(top, changes))
}

// git diff --name-status -z: a status and a path, or for a rename or copy a status, the old path and the new.
function parseNameStatus(text) {
  const parts = text.split('\0').filter(Boolean), list = []
  for (let i = 0; i < parts.length;) {
    const status = parts[i++][0]
    list.push(status === 'R' || status === 'C' ? { status, from: parts[i++], path: parts[i++] } : { status, path: parts[i++] })
  }
  return list
}

const isInterface = path => /\.(?:jsx|tsx|css)$/.test(path) || /^(?:renderer|src\/styles)\//.test(path)

function questionsFor(top, changes) {
  const rows = [], others = [], problems = []
  for (const change of changes) {
    if (change.status === 'D' || !isSourcePath(change.path)) {
      others.push(`  ${change.path}${change.status === 'D' ? '（已删除）' : '（非源码，不计行数）'}`)
      continue
    }
    const count = countLines(git(top, ['show', `:${change.path}`]))
    const before = tryGit(top, ['show', `HEAD:${change.from ?? change.path}`])
    const previous = before === null ? undefined : countLines(before)
    const renamed = change.from ? `（由 ${change.from} 改名）` : ''
    rows.push(`  ${change.path}${renamed}：${previous === undefined ? '新文件' : `${previous} 行`} → ${count} 行`)
    const problem = lineProblem(count, previous)
    if (problem) problems.push(`${change.path}：${problem}`)
  }
  // As the commit check: before the first commit there are no old lines to tell new ones from.
  const first = tryGit(top, ['rev-parse', '-q', '--verify', 'HEAD']) === null
  const diff = first ? '' : git(top, ['-c', 'core.quotePath=false', 'diff', '--cached', '-U0', '--no-color', '--no-ext-diff', '-M', 'HEAD'])
  const wide = widthProblems(addedLines(diff))
  const asked = changes.some(change => change.status !== 'D' && isInterface(change.path)) ? [...questions, interfaceQuestion] : questions
  return [
    `【${HOOK}】hiCanvas 的提交先停一下（#360）。`,
    '',
    '本次暂存的源码文件（改前 → 改后）：',
    ...(rows.length ? rows : ['  （没有新增或修改的源码文件）']),
    ...(others.length ? ['其他暂存的改动：', ...others] : []),
    problems.length ? `\n行数检查不通过（提交前检查也会拦）：${problems.join('')}先按职责拆开。` : '\n行数检查：通过。',
    wide.length ? `行宽检查不通过（提交前检查也会拦）：${wide.join('')}拆成几行，不要把几条语句或几个属性挤进一行。` : '行宽检查：通过。',
    '',
    '请逐条回答，写进给用户的交付报告，然后原样再执行一次这条提交命令（暂存内容不变时第二次放行）。',
    '每一问都要说出具体内容（文件名、职责、搜过的关键词、测试名），不能只答「是」「否」或「已检查」：',
    ...asked.map((question, index) => `${index + 1}. ${question}`),
  ].join('\n')
}

// Marks of questions asked but never committed go after a day, by the time written in them.
function prune(dir, now) {
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (!(Number(readFileSync(path, 'utf8')) >= now - DAY)) rmSync(path, { force: true })
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let input = {}
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  } catch {
    // Nothing readable: nothing to ask about.
  }
  const command = input.tool_name === 'Bash' ? input.tool_input?.command ?? '' : ''
  const project = process.env.CLAUDE_PROJECT_DIR || resolve(dirname(fileURLToPath(import.meta.url)), '..')
  let result
  try {
    result = quiz(command, input.cwd || process.cwd(), project)
  } catch (error) {
    // A command that looked like a commit and broke the hook is stopped rather than let through unasked.
    result = stop('钩子出错', String(error?.message ?? error).split('\n')[0], `提交前拷问钩子自身出错：${error?.message ?? error}\n请把这条报错告诉用户，修好钩子再提交。`)
  }
  if (result) {
    try {
      appendFileSync(join(project, 'docs/agents/钩子触发日志.log'), `${new Date().toISOString()} ${HOOK} ${result.event}：${result.detail}\n`)
    } catch {
      // The log not being written does not change the stop.
    }
    process.stderr.write(`${result.message}\n`)
    process.exit(2)
  }
}
