import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { gitContents, stagedReader } from './git-contents.mjs'

const tools = dirname(fileURLToPath(import.meta.url))

// A repository of its own, with the checks a commit runs in its tools/ and a git that counts how often it is started.
function fixture(run) {
  const root = mkdtempSync(join(tmpdir(), 'hicanvas-git-contents-')), bin = mkdtempSync(join(tmpdir(), 'hicanvas-counting-git-'))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  const git = (...args) => execFileSync('git', args, { cwd: root, env, stdio: 'pipe', maxBuffer: 1024 ** 3 }).toString()
  const write = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  const log = join(bin, 'log'), real = execFileSync('/bin/sh', ['-c', 'command -v git'], { env, encoding: 'utf8' }).trim()
  writeFileSync(join(bin, 'git'), `#!/bin/sh\necho x >> '${log}'\nexec '${real}' "$@"\n`, { mode: 0o755 })
  const check = name => {
    writeFileSync(log, '')
    const options = { cwd: root, env: { ...env, PATH: `${bin}:${env.PATH}` }, encoding: 'utf8' }
    const { status, stdout, stderr } = spawnSync(process.execPath, [join('tools', name), '--staged'], options)
    return { status, output: stdout + stderr, gits: readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length }
  }
  try {
    git('init', '-q', '-b', 'main')
    git('config', 'core.hooksPath', '.disabled-hooks')
    run({ root, env, git, write, check })
  } finally { for (const made of [root, bin]) rmSync(made, { recursive: true, force: true }) }
}

test('一次读出的内容和逐个 git show 一字不差：空文件、没有行尾、很长的、名字里有空格中文引号和换行的', () => fixture(({ root, env, git, write }) => {
  const files = {
    'plain.js': 'const a = 1\n', '空 文件.md': '', '没有行尾.txt': '最后一行', 'it\'s "a" 名字.json': '{}\r\n', 'line\nbreak.js': 'x\n',
    'missing': 'a file called missing\n', 'long.css': `${'字'.repeat(200000)}\n`, 'looks like a header': 'abc blob 3\nabc missing\n',
    'bad-utf8.txt': Buffer.from([0x61, 0xff, 0xfe, 0x0a]),
  }
  for (const [path, content] of Object.entries(files)) write(path, content)
  git('add', '.')
  const specs = Object.keys(files).map(path => `:${path}`), contents = gitContents([...specs, ':no such file', ':plain.js'], { cwd: root, env })
  assert.deepEqual([...contents.keys()].sort(), [...specs].sort(), '没有的不在里面，要两遍的只有一份')
  for (const spec of specs) assert.equal(contents.get(spec), git('show', spec), JSON.stringify(spec))
  assert.equal(gitContents([], { cwd: root, env }).size, 0)
}))

test('读的是暂存的和指定提交的，不是工作区的；没暂存的读不到就报错', () => fixture(({ root, env, git, write }) => {
  write('a.js', 'first\n')
  write('gone.js', 'gone\n')
  git('add', '.')
  git('-c', 'user.name=hiCanvas Test', '-c', 'user.email=test@example.invalid', 'commit', '--no-gpg-sign', '--no-verify', '-q', '-m', 'start')
  write('a.js', 'staged\n')
  git('rm', '-q', '--cached', 'gone.js')
  git('add', 'a.js')
  write('a.js', 'not staged\n')
  assert.deepEqual([...gitContents([':a.js', 'HEAD:a.js', 'HEAD:gone.js', ':gone.js', 'no-such-commit:a.js'], { cwd: root, env })],
    [[':a.js', 'staged\n'], ['HEAD:a.js', 'first\n'], ['HEAD:gone.js', 'gone\n']])
  const read = stagedReader(['a.js', 'gone.js'], { cwd: root, env })
  assert.equal(read('a.js'), 'staged\n')
  assert.throws(() => read('gone.js'), /暂存区里读不到这个文件：gone\.js/)
}))

test('提交前的三个检查起几个 git 和仓库有多少文件无关（#855）', () => fixture(({ root, git, write, check }) => {
  symlinkSync(join(tools, '..', 'node_modules'), join(root, 'node_modules'))
  for (const name of ['check.mjs', 'check-content-isolation.mjs', 'check-icon-library.mjs', 'check-language.mjs', 'check-import-cycles.mjs',
    'check-old-classes.mjs', 'source-imports.mjs', 'git-contents.mjs', 'check-styles.mjs', 'style-values.mjs', 'check-restricted-imports.mjs',
    'restricted-imports.mjs']) {
    mkdirSync(join(root, 'tools'), { recursive: true })
    copyFileSync(join(tools, name), join(root, 'tools', name))
  }
  for (const [path, content] of Object.entries({ '.gitignore': 'node_modules\n', 'AGENTS.md': '# Rules\n', 'DESIGN.md': '# Design\n',
    'tools/upstream-styles.json': '{}\n', 'tools/restricted-imports-baseline.json': '{}\n' })) write(path, content)
  const add = (from, to) => {
    for (let i = from; i < to; i++) {
      write(`src/part-${i}.jsx`, `export const part${i} = ${i}\n`)
      write(`src/styles/part-${i}.css`, `.part-${i} { display: block; }\n`)
    }
    git('add', '.')
  }
  const all = () => ['check.mjs', 'check-styles.mjs', 'check-restricted-imports.mjs'].map(name => {
    const { status, output, gits } = check(name)
    assert.equal(status, 0, `${name}\n${output}`)
    return [name, gits]
  })
  add(0, 2)
  git('-c', 'user.name=hiCanvas Test', '-c', 'user.email=test@example.invalid', 'commit', '--no-gpg-sign', '--no-verify', '-q', '-m', 'start')
  const few = all()
  add(2, 14)
  assert.deepEqual(all(), few)
}))
