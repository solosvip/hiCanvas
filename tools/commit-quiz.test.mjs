import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { interfaceQuestion, questions, quiz } from './commit-quiz.mjs'
import { analyzeCommand } from './shell-git.mjs'

const hook = fileURLToPath(new URL('./commit-quiz.mjs', import.meta.url))
// A git hook exports GIT_DIR and friends; the fixtures must never reach the real repository.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
const lines = count => Array.from({ length: count }, (_, i) => `line ${i}`).join('\n') + '\n'

function fixture(run) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'hicanvas-quiz-')))
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Quiz', '-c', 'user.email=quiz@example.invalid', ...args], {
    cwd, env, stdio: 'pipe',
  }).toString()
  const repo = join(base, 'repo'), worktree = join(base, 'worktree'), other = join(base, 'other')
  try {
    for (const dir of [repo, other]) {
      execFileSync('mkdir', ['-p', dir])
      git(dir, 'init', '-q', '-b', 'main')
      git(dir, 'config', 'core.hooksPath', '.disabled-hooks')
      writeFileSync(join(dir, 'kept.js'), lines(3))
      writeFileSync(join(dir, 'long.js'), lines(600))
      git(dir, 'add', '.')
      git(dir, 'commit', '-q', '--no-gpg-sign', '-m', 'start')
    }
    git(repo, 'worktree', 'add', '-q', '-b', 'side', worktree)
    const put = (dir, path, content) => {
      writeFileSync(join(dir, path), content)
      git(dir, 'add', path)
    }
    run({ base, repo, worktree, other, put, ask: (command, cwd = repo) => quiz(command, cwd, repo) })
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

test('第一次提交拦下并列出行数和拷问，原样再提交放行，暂存变了再拦', () => fixture(({ repo, put, ask }) => {
  put(repo, 'new.js', lines(4))
  put(repo, 'kept.js', lines(5))
  const first = ask('git commit -m "加一个文件"')
  assert.equal(first.event, '拷问')
  assert.match(first.message, /new\.js：新文件 → 4 行/)
  assert.match(first.message, /kept\.js：3 行 → 5 行/)
  assert.match(first.message, /行数检查：通过。\n行宽检查：通过。/)
  for (const [index, question] of questions.entries()) assert.ok(first.message.includes(`${index + 1}. ${question}`), question)
  assert.ok(!first.message.includes(interfaceQuestion), '没改界面时不问界面')
  assert.match(first.message, /钩子登记册\.md 本钩子名下追加一行/)
  assert.equal(ask('git commit -m "加一个文件"'), null, '答完原样再提交放行')
  assert.equal(ask('git commit -m "加一个文件"').event, '拷问', '放行一次以后同样的暂存再提交又问')
  assert.equal(ask('git commit -m "加一个文件"'), null)
  put(repo, 'new.js', lines(6))
  assert.match(ask('git commit -m "加一个文件"').message, /new\.js：新文件 → 6 行/, '暂存变了重新拦')
}))

test('行数超限、行宽超限和改名写进拷问，改了界面多问一条', () => fixture(({ repo, put, ask }) => {
  put(repo, 'wide.js', `const ok = 1\nconst packed = [${'1, '.repeat(60)}1]\n`)
  put(repo, 'long.js', lines(601))
  put(repo, 'huge.js', lines(901))
  put(repo, 'look.css', 'a { color: red }\n')
  const result = ask('git commit -m x')
  assert.match(result.message, /long\.js：原文件已超过 500 行，本次仍在增长。/)
  assert.match(result.message, /huge\.js：901 行，超过源码 900 行上限。/)
  assert.match(result.message, /行宽检查不通过（提交前检查也会拦）：wide\.js 第 2 行：\d+ 个字符，超过行宽 160。拆成几行/)
  assert.ok(result.message.includes(`${questions.length + 1}. ${interfaceQuestion}`))
  execFileSync('git', ['mv', 'kept.js', 'moved.js'], { cwd: repo, env })
  writeFileSync(join(repo, 'notes.md'), '说明\n')
  execFileSync('git', ['add', 'notes.md'], { cwd: repo, env })
  assert.match(ask('git commit -m y').message, /moved\.js（由 kept\.js 改名）：3 行 → 3 行[\s\S]*notes\.md（非源码，不计行数）/)
}))

test('暂存和提交写一条、提交绕过暂存区、一条命令提交两次、目录认不出时拦下', () => fixture(({ repo, worktree, put, ask }) => {
  put(repo, 'new.js', lines(2))
  for (const command of ['git add -A && git commit -m x', 'git rm -q kept.js; git commit -m x', 'git stage new.js\ngit commit -m x']) {
    assert.equal(ask(command).detail, '暂存与提交写在同一条命令', command)
  }
  for (const command of ['git commit -am x', 'git commit -m x -a', 'git commit --all -m x', 'git commit -o -m x', 'git commit -m x new.js', 'git commit -m x -- new.js']) {
    assert.equal(ask(command).detail, '提交绕过暂存区', command)
  }
  assert.equal(ask(`git commit -m a && git -C ${worktree} commit -m b`).event, '一条命令提交了几次')
  for (const command of ['cd "$WORKTREE" && git commit -m x', 'git -C $(pwd) commit -m x', 'git -C "$(git rev-parse --show-toplevel)" commit -m x',
    'git -C `pwd` commit -m x']) {
    assert.equal(ask(command)?.event, '看不懂命令', command)
  }
}))

test('提交说明里的字、别的仓库、不是提交的命令都不误拦', () => fixture(({ repo, other, put, ask }) => {
  put(repo, 'new.js', lines(2))
  const message = "git commit -q -F - <<'EOF'\n功能: 先 git add -A 再提交，-a 也写在说明里\n\ngit commit -am x\nEOF"
  assert.equal(ask(message).event, '拷问', 'heredoc 里的 git add、-a 不算')
  put(repo, 'new.js', lines(3))
  assert.equal(ask('git commit -m "改了 git add 的提示" -m \'-a 也一样\'').event, '拷问', '引号里的字不算')
  put(other, 'new.js', lines(2))
  assert.equal(ask(`cd ${other} && git commit -m x`), null, '别的仓库不管')
  assert.equal(ask('git commit -m x', other), null)
  for (const command of ['git status && git log -1', 'echo "git commit -m x"', 'git commit-tree HEAD^{tree} -m x', 'grep -n commit tools/x.mjs']) {
    assert.equal(ask(command), null, command)
  }
}))

test('worktree 里的提交、git -C、bash -c 和 env 前缀里的提交同样拦下', () => fixture(({ base, worktree, put, ask }) => {
  put(worktree, 'side.js', lines(3))
  for (const command of [`cd ${worktree} && git commit -m x`, `git -C ${worktree} commit -m x`, `bash -lc "cd ${worktree} && git commit -m x"`,
    `cd ${worktree}; env LC_ALL=C command git -c core.quotepath=false commit -m x`]) {
    const result = ask(command, base)
    assert.equal(result?.event, '拷问', command)
    assert.match(result.message, /side\.js：新文件 → 3 行/)
    assert.equal(ask(command, base), null, `${command} 原样再提交放行`)
  }
}))

test('没有暂存内容时不拦，拷问过没再提交的记号一天后清掉', () => fixture(({ repo, put }) => {
  assert.equal(quiz('git commit --amend --no-edit', repo, repo), null)
  put(repo, 'new.js', lines(2))
  const start = Date.parse('2026-12-03T00:00:00Z')
  assert.equal(quiz('git commit -m x', repo, repo, start).event, '拷问')
  assert.equal(quiz('git commit -m x', repo, repo, start + 25 * 60 * 60 * 1000).event, '拷问', '一天前的记号已清掉，重新拦')
}))

test('作为 Claude Code 钩子运行：拦下退出码 2、说明写到 stderr、记一行触发日志；不是终端命令不管', () => fixture(({ repo, put }) => {
  put(repo, 'new.js', lines(2))
  execFileSync('mkdir', ['-p', join(repo, 'docs/agents')])
  const run = input => spawnSync(process.execPath, [hook], { input: JSON.stringify(input), env: { ...env, CLAUDE_PROJECT_DIR: repo }, encoding: 'utf8' })
  const bash = { tool_name: 'Bash', tool_input: { command: 'git commit -m x' }, cwd: repo }
  const first = run(bash)
  assert.equal(first.status, 2)
  assert.match(first.stderr, /【提交前拷问】/)
  assert.equal(run(bash).status, 0)
  assert.equal(run({ tool_name: 'Write', tool_input: { command: 'git commit -m x' }, cwd: repo }).status, 0)
  assert.match(readFileSync(join(repo, 'docs/agents/钩子触发日志.log'), 'utf8'), /提交前拷问 拷问：暂存 1 个文件/)
}))

test('命令解析：认得引号、转义、选项的值，不把它们当成要提交的文件', () => {
  const at = '/repo'
  const cases = [
    ['git commit -m "a b" --author "X <x@y.z>"', false],
    ['git commit --message=x --trailer "Co-Authored-By: Y"', false],
    ['git commit -qm x', false],
    ['git commit -F msg.txt', false],
    ['git commit -m x\\ y', false],
    ['git commit -qam x', true],
    ['git commit --patch', true],
    ['git commit -m x some/file.js', true],
  ]
  for (const [command, bypass] of cases) assert.equal(analyzeCommand(command, at).bypassesStaging, bypass, command)
  assert.deepEqual(analyzeCommand('cd sub && cd .. && cd ~/x && git commit -m y', at).commits.map(commit => commit.dir), [join(env.HOME, 'x')])
  assert.deepEqual(analyzeCommand('git -C a -c x=y commit -m z', at).commits, [{ dir: '/repo/a' }])
})
