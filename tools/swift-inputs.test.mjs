import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { inputsNumber, loadedFiles, swiftInputs } from './swift-inputs.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

test('Swift 外壳的检查用到哪些文件：外壳自己的、它起的助手一路载入的，一个不漏 (#883)', async () => {
  const entries = ['desktop/helper.mjs', 'tools/shell-control.mjs']
  const { metafile } = await build({
    absWorkingDir: root, entryPoints: entries, bundle: true, write: false, metafile: true, outdir: '.bundle', packages: 'external',
    platform: 'node', format: 'esm', logLevel: 'error',
  })
  assert.deepEqual(loadedFiles(root, entries), Object.keys(metafile.inputs).sort(), '和打包工具找出来的一样')
  const files = swiftInputs(root), own = ['desktop/mac/Package.swift', 'desktop/mac/Tests/ShellCoreTests/HelperProcessTests.swift']
  for (const name of [...own, ...entries]) assert.ok(files.includes(name), name)
  assert.ok(!files.some(name => /^(ui|renderer|src)\//.test(name)), '界面怎么改都不用重跑')
})

test('用到的文件有一个变了，记号就变；都没变就不变', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'swift-inputs-'))
  try {
    await mkdir(join(folder, 'lib'))
    await writeFile(join(folder, 'start.mjs'), "import { a } from './lib/a.mjs'\nexport const later = () => import('./lib/b.mjs')\nimport 'node:fs'\n")
    await writeFile(join(folder, 'lib/a.mjs'), "export { b as a } from './b.mjs'\n")
    await writeFile(join(folder, 'lib/b.mjs'), 'export const b = 1\n')
    const files = loadedFiles(folder, ['start.mjs']), first = inputsNumber(folder, files)
    assert.deepEqual(files, ['lib/a.mjs', 'lib/b.mjs', 'start.mjs'])
    assert.equal(inputsNumber(folder, files), first)
    await writeFile(join(folder, 'lib/b.mjs'), 'export const b = 2\n')
    assert.notEqual(inputsNumber(folder, files), first)
  } finally { await rm(folder, { recursive: true, force: true }) }
})
