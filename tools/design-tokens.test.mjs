import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, writeFile, copyFile, symlink, rm } from 'node:fs/promises'
import { resolve, join } from 'node:path'

test('官方同次导出生成CSS与宿主数值令牌；任一产物漂移都会被check拒绝', async () => {
  const root = await mkdtemp(resolve('.scratch/design-tokens-'))
  try {
    await mkdir(join(root, 'tools')); await symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir')
    await copyFile(new URL('./generate-tokens.mjs', import.meta.url), join(root, 'tools/generate-tokens.mjs'))
    const design = await readFile(new URL('../DESIGN.md', import.meta.url), 'utf8')
    await writeFile(join(root, 'DESIGN.md'), design.replace('overlay-handle-hit: 12px', 'overlay-handle-hit: 18px').replace('text-highlight: "#fddd00"', 'text-highlight: "#fddd01"').replace('text-heading-before: 5px', 'text-heading-before: 6px'))
    const run = (...args) => execFileSync(process.execPath, [join(root, 'tools/generate-tokens.mjs'), ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' })
    run(); run('--check')
    const cssPath = join(root, 'src/styles/tokens.css'), jsPath = join(root, 'src/styles/tokens.js')
    const css = await readFile(cssPath, 'utf8'), js = await readFile(jsPath, 'utf8')
    const values = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', "import('./src/styles/tokens.js').then(values => process.stdout.write(JSON.stringify(values)))"], { cwd: root, encoding: 'utf8' }))
    const mapping = { handleCornerHitSize: 'overlay-handle-hit', handleEdgeHitSize: 'overlay-edge-hit', handleRotationOffset: 'overlay-rotate-offset', handleRotationRadius: 'overlay-rotate-radius', pointHitSize: 'overlay-point-hit', touchHitSize: 'overlay-touch-hit', touchRotationOffset: 'overlay-touch-rotate-offset' }
    for (const [name, token] of Object.entries(mapping)) assert.equal(values[name], Number(css.match(new RegExp(`--spacing-${token}:\\s*([0-9.]+)px;`))[1]))
    assert.equal(values.handleCornerHitSize, 18, '改DESIGN必须同时改变数值产物')
    const textPath = join(root, 'renderer/text-tokens.js'), text = await readFile(textPath, 'utf8')
    for (const line of ["textHighlightColors = Object.freeze({ light: '#fddd01', dark: '#d1b500' })", "textLinkColor = '#3182ed'", 'textHighlightRadius = 2', 'textHeadingBefore = 6', 'textHeadingAfter = 10', 'cardRadius = 6']) assert.ok(text.includes(`export const ${line}\n`), line)
    assert.match(text.replace(/\s+/g, ' '), /cardPaints = Object\.freeze\(\{ light: Object\.freeze\(\{ background: '#fcfcfc', border: '#ffffff', ink: '#2e2e2e', line: '#e8e8e8', muted: '#0000000b', copy: '#00000005' \}\),/)
    await writeFile(textPath, text + '// drift\n'); assert.throws(() => run('--check'), /text-tokens.js/); await writeFile(textPath, text)
    // The interface's own tokens are written apart (#441): all of them there, none of them here.
    const uiPath = join(root, 'src/styles/ui-tokens.css'), uiCss = await readFile(uiPath, 'utf8')
    assert.doesNotMatch(css, /--[a-z]+(?:-weight)?-ui-/); assert.match(uiCss, /--color-ui-surface: #fcfcfc;/); assert.doesNotMatch(uiCss, /--spacing-overlay-/)
    await writeFile(uiPath, uiCss + '/* drift */\n'); assert.throws(() => run('--check'), /ui-tokens.css/); await writeFile(uiPath, uiCss)
    // A part with many of them has its own sheet, which ui-tokens.css takes in (#447); a stale one is refused, then taken away.
    const genPath = join(root, 'src/styles/ui-tokens-gen.css'), genCss = await readFile(genPath, 'utf8')
    assert.match(uiCss, /^\/\*.*\*\/\n(?:@import '\.\/ui-tokens-[a-z0-9]+\.css';\n)*@import '\.\/ui-tokens-gen\.css';\n/)
    assert.match(genCss, /--color-ui-gen-surface: #fffffff5;/)
    assert.doesNotMatch(uiCss, /--[a-z]+-ui-gen-/); assert.doesNotMatch(genCss, /--color-ui-surface:/)
    await writeFile(genPath, genCss + '/* drift */\n'); assert.throws(() => run('--check'), /ui-tokens-gen.css/); await writeFile(genPath, genCss)
    const stale = join(root, 'src/styles/ui-tokens-gone.css')
    await writeFile(stale, ':root {}\n'); assert.throws(() => run('--check'), /ui-tokens-gone\.css 已不由 DESIGN\.md 生成/)
    run(); await assert.rejects(readFile(stale, 'utf8'), /ENOENT/)
    await writeFile(jsPath, js + '// drift\n'); assert.throws(() => run('--check'), /tokens.js/)
    await writeFile(jsPath, js); await writeFile(cssPath, css + '/* drift */\n'); assert.throws(() => run('--check'), /tokens.css/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('名为 X-dark 的令牌在深色画板上换掉 X；没有浅色对应的报错', async () => {
  const root = await mkdtemp(resolve('.scratch/design-tokens-dark-'))
  try {
    await mkdir(join(root, 'tools')); await symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir')
    await copyFile(new URL('./generate-tokens.mjs', import.meta.url), join(root, 'tools/generate-tokens.mjs'))
    await mkdir(join(root, 'renderer'))
    const design = await readFile(new URL('../DESIGN.md', import.meta.url), 'utf8')
    const run = () => execFileSync(process.execPath, [join(root, 'tools/generate-tokens.mjs')], { cwd: root, encoding: 'utf8', stdio: 'pipe' })
    const declared = design.match(/^---\n([\s\S]*?)\n---/)[1].match(/^\s+[\w-]+-dark:/gm).map(line => line.trim().slice(0, -1))
    assert.ok(declared.length > 20)
    await writeFile(join(root, 'DESIGN.md'), design.replace('canvas-background-dark: "#101011"', 'canvas-background-dark: "#101012"')); run()
    // Every sheet: the interface's own in ui-tokens.css and its parts' sheets, the rest in tokens.css (#441, #447).
    const names = (await readdir(join(root, 'src/styles'))).filter(name => /^(?:ui-)?tokens(?:-[a-z0-9]+)?\.css$/.test(name)).sort()
    assert.equal(names[0], 'tokens.css')
    const sheets = await Promise.all(names.map(async name => (await readFile(join(root, 'src/styles', name), 'utf8'))
      .split('[data-canvas-theme="dark"] {')))
    const [light] = sheets[0], dark = sheets.map(([, part]) => part).join('')
    assert.match(light, /--color-canvas-background: #f9fafb;/); assert.match(light, /--color-canvas-background-dark: #101012;/)
    assert.equal(dark.split('\n').filter(line => line.startsWith('  --')).length, declared.length, '每个 -dark 令牌正好一行')
    for (const name of declared) assert.match(dark, new RegExp(`--(color|spacing)-${name.slice(0, -5)}: var\\(--\\1-${name}\\);`))
    assert.match(await readFile(join(root, 'renderer/text-tokens.js'), 'utf8'), /canvasBackgrounds = Object\.freeze\(\{ light: '#f9fafb', dark: '#101012' \}\)/)
    await writeFile(join(root, 'DESIGN.md'), design.replace('canvas-background-dark:', 'canvas-ground-dark:')); assert.throws(run, /深色令牌没有对应的浅色令牌：color-canvas-ground/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

// #422: the official format has no durations; DESIGN.md's own motion group becomes --motion-*.
test('令牌区 motion 里的时长写成 --motion-* 变量；改 DESIGN.md 就跟着变，不是时长的报错', async () => {
  const root = await mkdtemp(resolve('.scratch/design-tokens-motion-'))
  try {
    await mkdir(join(root, 'tools')); await symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir')
    await copyFile(new URL('./generate-tokens.mjs', import.meta.url), join(root, 'tools/generate-tokens.mjs'))
    await mkdir(join(root, 'renderer'))
    const design = await readFile(new URL('../DESIGN.md', import.meta.url), 'utf8')
    const run = () => execFileSync(process.execPath, [join(root, 'tools/generate-tokens.mjs')], { cwd: root, encoding: 'utf8', stdio: 'pipe' })
    assert.match(design, /^motion:\n {2}toast-in: 200ms\n/m)
    await writeFile(join(root, 'DESIGN.md'), design.replace('toast-in: 200ms', 'toast-in: 250ms\n  fade: .3s')); run()
    const [light] = (await readFile(join(root, 'src/styles/tokens.css'), 'utf8')).split('[data-canvas-theme="dark"] {')
    assert.match(light, /--motion-toast-in: 250ms;\n {2}--motion-fade: \.3s;\n/)
    await writeFile(join(root, 'DESIGN.md'), design.replace('toast-in: 200ms', 'toast-in: 200px')); assert.throws(run, /动效时长令牌需要毫秒或秒：toast-in/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

// #443: nor how see-through a part is; DESIGN.md's own opacity group becomes --opacity-*, each in its own sheet.
test('令牌区 opacity 里的不透明度写成 --opacity-* 变量；改 DESIGN.md 就跟着变，不在 0 到 1 之间的报错', async () => {
  const root = await mkdtemp(resolve('.scratch/design-tokens-opacity-'))
  try {
    await mkdir(join(root, 'tools')); await symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir')
    await copyFile(new URL('./generate-tokens.mjs', import.meta.url), join(root, 'tools/generate-tokens.mjs'))
    const design = await readFile(new URL('../DESIGN.md', import.meta.url), 'utf8')
    const run = () => execFileSync(process.execPath, [join(root, 'tools/generate-tokens.mjs')], { cwd: root, encoding: 'utf8', stdio: 'pipe' })
    assert.match(design, /^opacity:\n {2}ui-sending: 0\.65\n/m)
    await writeFile(join(root, 'DESIGN.md'), design.replace('ui-sending: 0.65', 'ui-sending: .5\n  ui-faint: 1')); run()
    const [light] = (await readFile(join(root, 'src/styles/ui-tokens.css'), 'utf8')).split('[data-canvas-theme="dark"] {')
    assert.match(light, /--opacity-ui-sending: \.5;\n {2}--opacity-ui-faint: 1;\n/)
    // The interface's own in its sheet only; the canvas's (the film bar's, #510) in tokens.css.
    const canvasSheet = await readFile(join(root, 'src/styles/tokens.css'), 'utf8')
    assert.doesNotMatch(canvasSheet, /--opacity-ui-/)
    assert.match(canvasSheet, /--opacity-film-bar-disabled: 0\.4;/)
    assert.doesNotMatch(light, /--opacity-film-bar-/)
    await writeFile(join(root, 'DESIGN.md'), design.replace('ui-sending: 0.65', 'ui-sending: 65%')); assert.throws(run, /不透明度令牌需要 0 到 1 之间的数：ui-sending/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

// #437: the interface's parts are placed by numbers, so the same export also writes them out.
test('界面零件的位置和提示等待时间从同一次导出写进 ui/kit/tokens.js；改 DESIGN.md 跟着变，漂移被拒绝', async () => {
  const root = await mkdtemp(resolve('.scratch/design-tokens-ui-'))
  try {
    await mkdir(join(root, 'tools')); await symlink(resolve('node_modules'), join(root, 'node_modules'), 'dir')
    await copyFile(new URL('./generate-tokens.mjs', import.meta.url), join(root, 'tools/generate-tokens.mjs'))
    const design = await readFile(new URL('../DESIGN.md', import.meta.url), 'utf8')
    const run = (...args) => execFileSync(process.execPath, [join(root, 'tools/generate-tokens.mjs'), ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' })
    assert.match(design, /^ {2}ui-tooltip-delay: 700ms$/m); assert.match(design, /^ {2}ui-menu-offset: 6px$/m)
    const changed = design.replace('ui-tooltip-delay: 700ms', 'ui-tooltip-delay: 500ms').replace('ui-menu-offset: 6px', 'ui-menu-offset: 7px')
    await writeFile(join(root, 'DESIGN.md'), changed)
    run()
    const path = join(root, 'ui/kit/tokens.js'), ui = await readFile(path, 'utf8')
    assert.match(ui, /^export const tooltipDelay = 500$/m); assert.match(ui, /^export const menuOffset = 7$/m)
    await writeFile(path, ui + '// drift\n'); assert.throws(() => run('--check'), /ui\/kit\/tokens\.js/)
    await writeFile(join(root, 'DESIGN.md'), design.replace(/^ {2}ui-tooltip-delay: 700ms\n/m, '')); assert.throws(() => run(), /ui-tooltip-delay/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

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
