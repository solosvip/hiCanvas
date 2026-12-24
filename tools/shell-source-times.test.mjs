import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { stampSources, timeOf } from './shell-source-times.mjs'

test('外壳源码的时间只跟内容走：新检出的同样内容是同一个时间，改了的不是；只动 git 记着的外壳文件 (#918)', async t => {
  const base = resolve(import.meta.dirname, '../.scratch')
  await mkdir(base, { recursive: true })
  const root = await mkdtemp(join(base, 'source-times-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { stdio: 'pipe' })
  git('init', '-q')
  const sources = join(root, 'desktop', 'mac', 'Sources')
  await mkdir(sources, { recursive: true })
  const [shell, built, other] = [join(sources, 'Shell.swift'), join(root, 'desktop', 'mac', 'built.o'), join(root, 'readme.md')]
  for (const [path, text] of [[shell, 'let a = 1'], [built, 'object'], [other, 'words']]) await writeFile(path, text)
  git('add', 'desktop/mac/Sources', 'readme.md')
  const later = new Date('2030-01-01T00:00:00Z'), at = async path => (await stat(path)).mtimeMs / 1000
  for (const path of [shell, built, other]) await utimes(path, later, later)

  assert.deepEqual(stampSources(root), ['desktop/mac/Sources/Shell.swift'])
  assert.equal(await at(shell), timeOf(Buffer.from('let a = 1')))
  assert.deepEqual([await at(built), await at(other)], [later.getTime() / 1000, later.getTime() / 1000], '别的文件不动')

  // As a fresh checkout has it: the same words, written now.
  await writeFile(shell, 'let a = 1')
  stampSources(root)
  assert.equal(await at(shell), timeOf(Buffer.from('let a = 1')))
  await writeFile(shell, 'let a = 2')
  stampSources(root)
  assert.notEqual(await at(shell), timeOf(Buffer.from('let a = 1')))
})
