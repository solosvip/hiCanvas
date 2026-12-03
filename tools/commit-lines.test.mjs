import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { EXCEPTION, checkCommits } from './commit-lines.mjs'

// A git hook exports GIT_DIR and friends; the fixture must never reach the real repository.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
const lines = count => Array.from({ length: count }, (_, i) => `line ${i}`).join('\n') + '\n'
const wide = `export const packed = [${'1, '.repeat(60)}1]\n`

function fixture(run) {
  const root = mkdtempSync(join(new URL('../.scratch/', import.meta.url).pathname, 'commit-lines-'))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Lines', '-c', 'user.email=lines@example.invalid', ...args], {
    cwd: root, env, encoding: 'utf8', stdio: 'pipe',
  }).trim()
  const commit = (files, message) => {
    for (const [path, content] of Object.entries(files)) writeFileSync(join(root, path), content)
    git('add', '.')
    git('commit', '-q', '--no-gpg-sign', '--no-verify', '-m', message)
    return git('rev-parse', '--short=7', 'HEAD')
  }
  try {
    git('init', '-q', '-b', 'main')
    git('config', 'core.hooksPath', '.disabled-hooks')
    commit({ 'big.js': lines(600), 'old.js': `// keep\n${wide}`, 'notes.md': '说明\n' }, 'start')
    run({ git, commit, base: git('rev-parse', 'HEAD') })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('每个提交和它的上一个提交比：中间某个提交违规，后面又改回来，也点名那个提交', () => fixture(({ commit, base, git }) => {
  const grew = commit({ 'big.js': lines(601) }, '加一行')
  commit({ 'big.js': lines(599) }, '再删两行')
  const regrew = commit({ 'big.js': lines(600) }, '又加一行，没超过起点')
  const packed = commit({ 'new.js': wide }, '挤成一行')
  commit({ 'new.js': '// 排短了\n' }, '排短')
  const huge = commit({ 'huge.js': lines(901) }, '新文件太长')
  commit({ 'huge.js': lines(10), 'old.js': `// changed\n${wide}`, 'notes.md': `${wide}` }, '没碰的长行、文档不算')
  const root = git('rev-parse', '--show-toplevel')
  assert.deepEqual(checkCommits(root, base), {
    errors: [
      `提交 ${grew}「加一行」：big.js：原文件已超过 500 行，本次仍在增长。`,
      `提交 ${regrew}「又加一行，没超过起点」：big.js：原文件已超过 500 行，本次仍在增长。`,
      `提交 ${packed}「挤成一行」：new.js 第 1 行：${[...wide.trim()].length} 个字符，超过行宽 160。`,
      `提交 ${huge}「新文件太长」：huge.js：901 行，超过源码 900 行上限。`,
    ],
    excepted: [],
  })
}))

test('改名的文件按原文件比；合并提交本身不查，合进来的提交照查', () => fixture(({ commit, base, git }) => {
  git('mv', 'big.js', 'moved.js')
  const moved = commit({ 'moved.js': lines(602) }, '改名并加长')
  git('checkout', '-q', '-b', 'side', base)
  const side = commit({ 'side.js': wide }, '旁支挤成一行')
  git('checkout', '-q', 'main')
  git('merge', '-q', '--no-ff', '--no-gpg-sign', '-m', `Merge ${wide.trim()}`, 'side')
  const { errors } = checkCommits(git('rev-parse', '--show-toplevel'), base)
  assert.deepEqual(errors.map(error => error.split('：')[0]).sort(), [`提交 ${moved}「改名并加长」`, `提交 ${side}「旁支挤成一行」`].sort())
  assert.match(errors.join('\n'), /moved\.js：原文件已超过 500 行，本次仍在增长。/)
}))

test('提交说明里写了「行数例外：原因」的提交放行并点名；只写个开头不算', () => fixture(({ commit, base, git }) => {
  const allowed = commit({ 'big.js': lines(700) }, '生成的对照表一次写入\n\n行数例外：对照表由脚本生成，拆开反而难核对（用户已同意）')
  const bare = commit({ 'big.js': lines(701) }, '再加一行\n\n行数例外：')
  const { errors, excepted } = checkCommits(git('rev-parse', '--show-toplevel'), base)
  assert.deepEqual(excepted, [`提交 ${allowed}「生成的对照表一次写入」：行数例外：对照表由脚本生成，拆开反而难核对（用户已同意）`])
  assert.deepEqual(errors, [`提交 ${bare}「再加一行」：big.js：原文件已超过 500 行，本次仍在增长。`])
  assert.ok(EXCEPTION.test('行数例外: half-width colon works too'))
  assert.ok(!EXCEPTION.test('说明里提到行数例外：不在行首不算'))
}))
