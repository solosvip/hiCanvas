import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const cli = fileURLToPath(new URL('../node_modules/@google/design.md/dist/index.js', import.meta.url))
// The files made from DESIGN.md, by what each holds.
const files = {
  base: 'src/styles/tokens.css', ui: 'src/styles/ui-tokens.css', js: 'src/styles/tokens.js', text: 'renderer/text-tokens.js', kit: 'ui/kit/tokens.js',
}
// --check: are the files as DESIGN.md makes them. --staged, before a commit (#511): the same, of what is
// staged, and only when DESIGN.md or one of the files is.
const staged = process.argv.includes('--staged'), check = staged || process.argv.includes('--check')
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
if (staged && !git(['diff', '--cached', '--name-only', '-z']).split('\0').some(path => path === 'DESIGN.md' || Object.values(files).includes(path))) {
  process.exit(0)
}
const read = file => staged ? git(['show', `:${file}`]) : readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const design = read('DESIGN.md')
const exported = execFileSync(process.execPath, [cli, 'export', '--format', 'css-tailwind', '--', '-'], { cwd: root, encoding: 'utf8', input: design })
const base = exported
  .replace('@theme', ':root')
  .replace(/(--font-[\w-]+:\s*)("(?:[^"\\]|\\.)*")/g, (_, prefix, value) => prefix + JSON.parse(value))
// A token named X-dark is what X becomes on a dark board. It takes effect where
// the renderer marks the board dark; a page that never does stays as it was.
const dark = [...base.matchAll(/--([a-z]+)-([\w-]+)-dark:/g)].map(([, group, name]) => {
  if (!new RegExp(`--${group}-${name}:`).test(base)) throw new Error(`深色令牌没有对应的浅色令牌：${group}-${name}`)
  return `  --${group}-${name}: var(--${group}-${name}-dark);\n`
}).join('')
// The official format has no group for durations (#422), for how see-through a part is (#443) nor for
// which part lies over which (#447): DESIGN.md keeps them under its own `motion:`, `opacity:` and
// `layer:` keys, which the export leaves out, and they are written here as --motion-<name>,
// --opacity-<name> and --layer-<name>.
const front = design.match(/^---\n([\s\S]*?)\n---/)[1]
const ownGroup = (key, valid, wrong) => [...(front.match(new RegExp(`^${key}:\\n((?: {2}.*\\n?)*)`, 'm'))?.[1] ?? '').matchAll(/^ {2}([\w-]+):\s*(\S+)\s*$/gm)]
  .map(([, name, value]) => {
    if (!valid.test(value)) throw new Error(`${wrong}：${name}`)
    return `  --${key}-${name}: ${value};\n`
  }).join('')
const motion = ownGroup('motion', /^(?:\d+|\d*\.\d+)m?s$/, '动效时长令牌需要毫秒或秒')
const opacity = ownGroup('opacity', /^(?:0|1|0?\.\d+)$/, '不透明度令牌需要 0 到 1 之间的数')
const layer = ownGroup('layer', /^\d+$/, '层级令牌需要不带单位的整数')
// Nor does it write a line height given as a ratio of the font size (#442), which the browser
// lays out unlike the same height in pixels: the old interface's 1.6 × 12px lines are 19.1875
// high, 19.2px ones 19.2031. They are written here as --leading-<name>.
const typography = front.match(/^typography:\n((?: {2}.*\n?)*)/m)?.[1] ?? ''
const ratios = [...typography.matchAll(/^ {2}([\w-]+):\n((?: {4}.*\n?)*)/gm)].flatMap(([, name, body]) => {
  const value = body.match(/^ {4}lineHeight:\s*(\S+)\s*$/m)?.[1]
  return value && /^(?:\d+|\d*\.\d+)$/.test(value) ? [`  --leading-${name}: ${value};\n`] : []
}).join('')
const added = ratios + motion + opacity + layer
const completed = added ? base.replace(/\n\}\s*$/, `\n${added}}\n`) : base
// All the tokens as one sheet, which the numbers below are read from. It is written as two: the
// interface's own (named ui-*) in ui-tokens.css, the rest in tokens.css, so that neither outgrows
// the line rule (#441); every page that loads tokens.css loads ui-tokens.css after it.
const css = '/* 从 DESIGN.md 经官方 CLI 导出；运行 npm run design:tokens 更新。 */\n' + completed + `\n[data-canvas-theme="dark"] {\n${dark}}\n`
const isUi = line => /^ {2}--[a-z]+(?:-weight)?-ui-/.test(line)
const sheet = (keep, header) => {
  const [light, darkPart] = css.split('\n[data-canvas-theme="dark"] {\n')
  const pick = text => text.split('\n').filter(line => !line.startsWith('  --') || keep(line)).join('\n')
  return header + pick(light.replace(/^\/\*.*\*\/\n/, '')) + '\n[data-canvas-theme="dark"] {\n' + pick(darkPart)
}
const baseCss = sheet(line => !isUi(line), '/* 从 DESIGN.md 经官方 CLI 导出；运行 npm run design:tokens 更新。界面层的 ui-* 令牌在 ui-tokens.css。 */\n')
const uiCss = sheet(isUi, '/* 从 DESIGN.md 经官方 CLI 导出；运行 npm run design:tokens 更新。界面层自己的 ui-* 令牌，其余在 tokens.css。 */\n')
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
const outputs = [[files.base, baseCss], [files.ui, uiCss], [files.js, js], [files.text, text], [files.kit, ui]]
for (const [file, content] of outputs) {
  const target = new URL(`../${file}`, import.meta.url)
  if (check) {
    const again = staged ? '，再暂存' : ''
    if (read(file) !== content) throw new Error(`设计令牌 ${file} 与 DESIGN.md 不一致，请运行 npm run design:tokens${again}。`)
  } else {
    mkdirSync(new URL('./', target), { recursive: true })
    writeFileSync(target, content)
  }
}
if (staged) console.log('设计令牌与 DESIGN.md 一致（暂存区）。')
