import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = fileURLToPath(new URL('../node_modules/@google/design.md/dist/index.js', import.meta.url))
// The files made from DESIGN.md, by what each holds.
const files = {
  base: 'src/styles/tokens.css', ui: 'src/styles/ui-tokens.css', js: 'src/styles/tokens.js', text: 'renderer/text-tokens.js', kit: 'ui/kit/tokens.js',
}
// A part of the interface with many tokens has its own sheet beside ui-tokens.css (see below).
const partSheet = /^src\/styles\/ui-tokens-[a-z0-9]+\.css$/
// --check: are the files as DESIGN.md makes them. --staged, before a commit (#511): the same, of what is
// staged, and only when DESIGN.md or one of the files is.
const staged = process.argv.includes('--staged'), check = staged || process.argv.includes('--check')
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
const made = path => path === 'DESIGN.md' || Object.values(files).includes(path) || partSheet.test(path)
if (staged && !git(['diff', '--cached', '--name-only', '-z']).split('\0').some(made)) process.exit(0)
const read = file => staged ? git(['show', `:${file}`]) : readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
// A file not made yet reads as none (a part's sheet DESIGN.md has just started to make).
const readOr = file => { try { return read(file) } catch { return null } }
const design = read('DESIGN.md')
const exported = execFileSync(process.execPath, [cli, 'export', '--format', 'css-tailwind', '--', '-'], { cwd: root, encoding: 'utf8', input: design })
const base = exported
  .replace('@theme', ':root')
  .replace(/(--font-[\w-]+:\s*)("(?:[^"\\]|\\.)*")/g, (_, prefix, value) => prefix + JSON.parse(value))
// The official format has no group for durations (#422), for how see-through a part is (#443), for
// which part lies over which (#447), nor for a whole shadow, how a movement eases or how much a part
// grows or shrinks (#946): DESIGN.md keeps them under its own `motion:`, `opacity:`, `layer:`,
// `shadow:`, `easing:` and `scale:` keys, which the export leaves out, and they are written here as
// --motion-<name>, --opacity-<name> and so on (easing as --ease-<name>). A value with spaces in it, a
// shadow's, is written between quotes.
const front = design.match(/^---\n([\s\S]*?)\n---/)[1]
const ownGroup = (key, valid, wrong, prefix = key) =>
  [...(front.match(new RegExp(`^${key}:\\n((?: {2}.*\\n?)*)`, 'm'))?.[1] ?? '').matchAll(/^ {2}([\w-]+):\s*(?:"([^"]*)"|(\S+))\s*$/gm)]
    .map(([, name, quoted, plain]) => {
      const value = quoted ?? plain
      if (!valid.test(value)) throw new Error(`${wrong}：${name}`)
      return `  --${prefix}-${name}: ${value};\n`
    }).join('')
const motion = ownGroup('motion', /^(?:\d+|\d*\.\d+)m?s$/, '动效时长令牌需要毫秒或秒')
const opacity = ownGroup('opacity', /^(?:0|1|0?\.\d+)$/, '不透明度令牌需要 0 到 1 之间的数')
const layer = ownGroup('layer', /^\d+$/, '层级令牌需要不带单位的整数')
const length = '(?:0|-?\\d*\\.?\\d+px)', edge = `(?:inset )?${length}(?: ${length}){1,3} #(?:[0-9a-f]{6}|[0-9a-f]{8})`
const shadow = ownGroup('shadow', new RegExp(`^${edge}(?:, ${edge})*$`), '阴影令牌需要整条阴影，长度带 px、颜色用十六进制')
const easing = ownGroup('easing', /^cubic-bezier\((?:-?\d*\.?\d+,){3}-?\d*\.?\d+\)$/, '缓动令牌需要不带空格的 cubic-bezier', 'ease')
const scale = ownGroup('scale', /^(?:\d+|\d*\.\d+)$/, '缩放比例令牌需要不带单位的正数')
// Nor does it write a line height given as a ratio of the font size (#442), which the browser
// lays out unlike the same height in pixels: the old interface's 1.6 × 12px lines are 19.1875
// high, 19.2px ones 19.2031. They are written here as --leading-<name>.
const typography = front.match(/^typography:\n((?: {2}.*\n?)*)/m)?.[1] ?? ''
const ratios = [...typography.matchAll(/^ {2}([\w-]+):\n((?: {4}.*\n?)*)/gm)].flatMap(([, name, body]) => {
  const value = body.match(/^ {4}lineHeight:\s*(\S+)\s*$/m)?.[1]
  return value && /^(?:\d+|\d*\.\d+)$/.test(value) ? [`  --leading-${name}: ${value};\n`] : []
}).join('')
const added = ratios + motion + opacity + layer + shadow + easing + scale
const completed = added ? base.replace(/\n\}\s*$/, `\n${added}}\n`) : base
// A token named X-dark is what X becomes on a dark board. It takes effect where
// the renderer marks the board dark; a page that never does stays as it was.
const dark = [...completed.matchAll(/--([a-z]+)-([\w-]+)-dark:/g)].map(([, group, name]) => {
  if (!new RegExp(`--${group}-${name}:`).test(completed)) throw new Error(`深色令牌没有对应的浅色令牌：${group}-${name}`)
  return `  --${group}-${name}: var(--${group}-${name}-dark);\n`
}).join('')
// All the tokens as one sheet, which the numbers below are read from. It is written as two: the
// interface's own (named ui-*) in ui-tokens.css, the rest in tokens.css, so that neither outgrows
// the line rule (#441); every page that loads tokens.css loads ui-tokens.css after it. The interface's
// own grow with each of its parts: a part (the name after ui-) with more than `ownSheet` lines, light
// and dark together, is written to a sheet of its own, ui-tokens-<part>.css, which ui-tokens.css takes
// in (#447), so that no sheet outgrows the rule either and the pages still load ui-tokens.css alone.
const css = '/* 从 DESIGN.md 经官方 CLI 导出；运行 npm run design:tokens 更新。 */\n' + completed + `\n[data-canvas-theme="dark"] {\n${dark}}\n`
const isUi = line => /^ {2}--[a-z]+(?:-weight)?-ui-/.test(line)
const partOf = line => line.match(/^ {2}--[a-z]+(?:-weight)?-ui-([a-z0-9]+)/)?.[1]
const ownSheet = 40
// An interface that is loaded only when asked for (#946) has its sheet whatever its size, and takes it
// in itself: ui-tokens.css leaves it out, so that no other page reads it.
const apart = new Set(['studio'])
const sheet = (keep, header) => {
  const [light, darkPart] = css.split('\n[data-canvas-theme="dark"] {\n')
  const pick = text => text.split('\n').filter(line => !line.startsWith('  --') || keep(line)).join('\n')
  return header + pick(light.replace(/^\/\*.*\*\/\n/, '')) + '\n[data-canvas-theme="dark"] {\n' + pick(darkPart)
}
const baseCss = sheet(line => !isUi(line), '/* 从 DESIGN.md 经官方 CLI 导出；运行 npm run design:tokens 更新。界面层的 ui-* 令牌在 ui-tokens.css。 */\n')
const sizes = new Map()
for (const line of css.split('\n')) if (isUi(line)) sizes.set(partOf(line), (sizes.get(partOf(line)) ?? 0) + 1)
const own = [...sizes].filter(([part, size]) => apart.has(part) || size > ownSheet).map(([part]) => part).sort()
const partSheets = own.map(part => [`src/styles/ui-tokens-${part}.css`, sheet(line => isUi(line) && partOf(line) === part,
  `/* 从 DESIGN.md 经官方 CLI 导出；运行 npm run design:tokens 更新。界面层 ui-${part}-* 令牌，${apart.has(part) ? '用它的界面自己载入' : '由 ui-tokens.css 带进来'}。 */\n`)])
const uiCss = sheet(line => isUi(line) && !own.includes(partOf(line)),
  '/* 从 DESIGN.md 经官方 CLI 导出；运行 npm run design:tokens 更新。界面层自己的 ui-* 令牌，其余在 tokens.css；令牌多的部件各在 ui-tokens-<部件>.css。 */\n'
  + own.filter(part => !apart.has(part)).map(part => `@import './ui-tokens-${part}.css';\n`).join(''))
const numericTokens = {
  handleCornerHitSize: 'overlay-handle-hit', handleEdgeHitSize: 'overlay-edge-hit',
  handleRotationOffset: 'overlay-rotate-offset', handleRotationRadius: 'overlay-rotate-radius',
  pointHitSize: 'overlay-point-hit', touchHitSize: 'overlay-touch-hit', touchRotationOffset: 'overlay-touch-rotate-offset',
}
const values = Object.entries(numericTokens).map(([name, token]) => {
  const match = css.match(new RegExp(`--spacing-${token}:\\s*([0-9.]+)px;`))
  const value = Number(match?.[1])
  if (!Number.isFinite(value) || value <= 0) throw new Error(`手柄令牌需要正数 px：${token}`)
  return `export const ${name} = ${value}\n`
}).join('')
const js = '// 从 DESIGN.md 经同一次官方 CSS 导出生成；运行 npm run design:tokens 更新。\n' + values
// Exported pictures have no page stylesheet, and layout has no DOM: canvas text
// and the board read the same tokens as plain data. A token with a dark value is
// written as both, and a set of paints once per theme.
const textTokens = {
  canvasBackgrounds: 'color-canvas-background', textHighlightColors: 'color-text-highlight', textLinkColor: 'color-text-link',
  textHighlightRadius: 'radius-text-highlight', textHeadingBefore: 'spacing-text-heading-before', textHeadingAfter: 'spacing-text-heading-after',
  cursorInk: 'color-cursor-ink', cursorRim: 'color-cursor-rim', cursorShadow: 'color-cursor-shadow', cursorRimWidth: 'spacing-cursor-rim',
  cursorShadowBlur: 'spacing-cursor-shadow-blur', cursorShadowOffset: 'spacing-cursor-shadow-offset',
  cardShadowNear: 'color-card-shadow-near', cardShadowFar: 'color-card-shadow-far',
  filmShadow: 'color-film-shadow', filmShadowFall: 'spacing-film-shadow-fall', filmShadowBlur: 'spacing-film-shadow-blur',
  embedRadius: 'radius-md', cardRadius: 'radius-sm', filmBarBreakpoint: 'spacing-film-bar-breakpoint',
}
const paintTokens = { cardPaints: ['card', 'background', 'border', 'ink', 'line', 'muted', 'copy'], placeholderPaints: ['placeholder', 'surface', 'border', 'ink'] }
const plain = token => {
  const value = css.match(new RegExp(`--${token}:\\s*([^;]+);`))?.[1]
  const valid = token.startsWith('color-') ? /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) : /^[0-9.]+px$/.test(value) && Number.parseFloat(value) > 0
  if (!valid) throw new Error(`画布文字令牌无效：${token}`)
  return token.startsWith('color-') ? `'${value}'` : Number.parseFloat(value)
}
const text = '// 从 DESIGN.md 经同一次官方 CSS 导出生成；运行 npm run design:tokens 更新。\n' + Object.entries(textTokens).map(([name, token]) =>
  `export const ${name} = ${base.includes(`--${token}-dark:`) ? `Object.freeze({ light: ${plain(token)}, dark: ${plain(`${token}-dark`)} })` : plain(token)}\n`).join('')
  + Object.entries(paintTokens).map(([name, [group, ...paints]]) => {
    const set = suffix => `Object.freeze({ ${paints.map(paint => `${paint}: ${plain(`color-${group}-${paint}${suffix}`)}`).join(', ')} })`
    return `export const ${name} = Object.freeze({\n  light: ${set('')},\n  dark: ${set('-dark')},\n})\n`
  }).join('')
// Where the interface's menus, hints and panels open, how near the edge the toolbar may be moved,
// from what width the minimap may show, and where the panel under an AI frame goes (#447) are passed to its parts as numbers (#437, #438, #442):
// the distances in CSS pixels and the hint's wait in milliseconds, read from the same export.
const uiTokens = {
  menuOffset: 'spacing-ui-menu-offset', submenuOverlap: 'spacing-ui-submenu-overlap', submenuShift: 'spacing-ui-submenu-shift',
  contextMenuOffset: 'spacing-ui-context-menu-offset', contextMenuShift: 'spacing-ui-context-menu-shift',
  contextSubmenuOverlap: 'spacing-ui-context-submenu-overlap',
  windowGap: 'spacing-ui-window-gap', tooltipOffset: 'spacing-ui-tooltip-offset', tooltipEdge: 'spacing-ui-tooltip-edge',
  tooltipArrowWidth: 'spacing-ui-tooltip-arrow-w', tooltipArrowHeight: 'spacing-ui-tooltip-arrow-h',
  panelOffset: 'spacing-ui-panel-offset', toolbarEdge: 'spacing-ui-toolbar-edge', aiMark: 'spacing-ui-ai-mark', aiMarkMin: 'spacing-ui-ai-mark-min',
  contextToolbarGap: 'spacing-ui-context-toolbar-gap', contextToolbarEdge: 'spacing-ui-context-toolbar-edge',
  zoomMenuOffset: 'spacing-ui-zoom-menu-offset', minimapBreakpoint: 'spacing-minimap-breakpoint',
  navigationBreakpoint: 'spacing-navigation-breakpoint', shortcutsBreakpoint: 'spacing-shortcuts-breakpoint',
  compactBreakpoint: 'spacing-compact-breakpoint',
  genOffset: 'spacing-ui-gen-offset', genMin: 'spacing-ui-gen-min', genMax: 'spacing-ui-gen-max', genEdge: 'spacing-ui-gen-edge',
  genBottom: 'spacing-ui-gen-bottom', genHeight: 'spacing-ui-gen-height', showBreakpoint: 'spacing-ui-show-breakpoint',
}
const tooltipDelay = Number(/--motion-ui-tooltip-delay: (\d+)ms;/.exec(css)?.[1])
if (!Number.isFinite(tooltipDelay)) throw new Error('界面令牌缺少 ui-tooltip-delay 毫秒数')
const ui = '// 从 DESIGN.md 经同一次官方 CSS 导出生成；运行 npm run design:tokens 更新。\n'
  + Object.entries(uiTokens).map(([name, token]) => `export const ${name} = ${plain(token)}\n`).join('') + `export const tooltipDelay = ${tooltipDelay}\n`
const outputs = [[files.base, baseCss], [files.ui, uiCss], ...partSheets, [files.js, js], [files.text, text], [files.kit, ui]]
for (const [file, content] of outputs) {
  const target = new URL(`../${file}`, import.meta.url)
  if (check) {
    const again = staged ? '，再暂存' : ''
    if (readOr(file) !== content) throw new Error(`设计令牌 ${file} 与 DESIGN.md 不一致，请运行 npm run design:tokens${again}。`)
  } else {
    mkdirSync(new URL('./', target), { recursive: true })
    writeFileSync(target, content)
  }
}
// A part's sheet that DESIGN.md no longer makes (its part has shrunk or gone) is taken away.
const present = staged ? git(['ls-files', '--cached', '-z', '--', 'src/styles']).split('\0')
  : readdirSync(new URL('../src/styles/', import.meta.url)).map(name => `src/styles/${name}`)
for (const file of present.filter(path => partSheet.test(path) && !partSheets.some(([made]) => made === path))) {
  if (check) throw new Error(`设计令牌 ${file} 已不由 DESIGN.md 生成，请运行 npm run design:tokens${staged ? '，再暂存' : ''}。`)
  rmSync(new URL(`../${file}`, import.meta.url))
}
if (staged) console.log('设计令牌与 DESIGN.md 一致（暂存区）。')
