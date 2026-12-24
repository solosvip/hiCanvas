import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import test from 'node:test'

// Before a commit (#511): the design is checked as staged, and only when DESIGN.md or a token file is.
test('提交前：暂存了 DESIGN.md 或令牌文件才查，查的是暂存的那份；设计规范有错、令牌没重新生成都拦下', async () => {
  const root = await mkdtemp(resolve('.scratch/design-staged-'))
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], { cwd: root, env, stdio: 'pipe' })
  const tool = (file, ...args) => execFileSync(process.execPath, [join(root, 'tools', file), ...args], { cwd: root, env, encoding: 'utf8', stdio: 'pipe' })
  const check = () => tool('check-design-staged.mjs')
  try {
    await mkdir(join(root, 'tools')); await symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir')
    for (const file of ['generate-tokens.mjs', 'check-design-staged.mjs']) await copyFile(new URL(`./${file}`, import.meta.url), join(root, 'tools', file))
    const design = await readFile(new URL('../DESIGN.md', import.meta.url), 'utf8')
    await writeFile(join(root, 'DESIGN.md'), design); await writeFile(join(root, '.gitignore'), 'node_modules\n')
    tool('generate-tokens.mjs')
    git('init', '-q'); git('add', '-A')
    assert.equal(check(), '设计规范检查通过（DESIGN.md）。\n设计令牌与 DESIGN.md 一致（暂存区）。\n')
    git('commit', '-q', '-m', 'start')
    // Nothing of the design staged: nothing checked, though DESIGN.md on disk is wrong.
    const wrong = design.replace(/^typography:\n/m, 'typography:\n  staged-test:\n    fontSize: 12px\n    lineHeight: normal\n')
    await writeFile(join(root, 'DESIGN.md'), wrong); await writeFile(join(root, 'other.txt'), 'x'); git('add', 'other.txt')
    assert.equal(check(), '')
    // Staged with an error of the design rules; put right on disk only, still the staged one counts.
    git('add', 'DESIGN.md')
    assert.throws(check, /typography\.staged-test\.lineHeight：'normal' is not a valid dimension/)
    await writeFile(join(root, 'DESIGN.md'), design)
    assert.throws(check, /'normal' is not a valid dimension/)
    // A token changed without the files made again, then made again but not staged.
    await writeFile(join(root, 'DESIGN.md'), design.replace('overlay-handle-hit: 12px', 'overlay-handle-hit: 18px')); git('add', 'DESIGN.md')
    assert.throws(check, /设计令牌 src\/styles\/tokens\.css 与 DESIGN\.md 不一致，请运行 npm run design:tokens，再暂存。/)
    tool('generate-tokens.mjs')
    assert.throws(check, /tokens\.css 与 DESIGN\.md 不一致/)
    git('add', '-A')
    assert.match(check(), /设计令牌与 DESIGN\.md 一致（暂存区）。/)
    git('commit', '-q', '-m', 'tokens')
    // A token file edited by hand and staged alone.
    const uiPath = join(root, 'src/styles/ui-tokens.css')
    await writeFile(uiPath, await readFile(uiPath, 'utf8') + '/* by hand */\n'); git('add', 'src/styles/ui-tokens.css')
    assert.throws(check, /ui-tokens\.css 与 DESIGN\.md 不一致/)
  } finally { await rm(root, { recursive: true, force: true }) }
})
