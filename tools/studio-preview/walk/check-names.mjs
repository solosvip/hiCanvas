// Names used but never brought in or made, and names brought in for nothing, in every file of the interface and its
// preview: read by the parser Vite brings along.
import { readFileSync, readdirSync } from 'node:fs'
import { parseAst } from 'rollup/parseAst'

const known = new Set([
  ...Object.getOwnPropertyNames(globalThis),
  ...`window document navigator requestAnimationFrame cancelAnimationFrame ResizeObserver MutationObserver PointerEvent
    KeyboardEvent MouseEvent DragEvent ClipboardEvent Image Path2D OffscreenCanvas FileReader DOMMatrix ClipboardItem HTMLElement
    Node getComputedStyle arguments undefined location history localStorage sessionStorage MediaRecorder createImageBitmap
    ImageData FontFace CSS self Range Selection InputEvent devicePixelRatio HTMLCanvasElement HTMLImageElement DataTransfer
    DOMPoint XMLSerializer DOMParser getSelection matchMedia innerWidth innerHeight`.split(/\s+/),
])
const jumps = new Set(['LabeledStatement', 'BreakStatement', 'ContinueStatement', 'MetaProperty'])

export function namesIn(text) {
  const made = new Set(),
    used = new Map()
  const bind = pattern => {
    if (!pattern) return
    if (pattern.type === 'Identifier') made.add(pattern.name)
    else if (pattern.type === 'ObjectPattern') pattern.properties.forEach(one => bind(one.value ?? one.argument))
    else if (pattern.type === 'ArrayPattern') pattern.elements.forEach(bind)
    else if (pattern.type === 'RestElement') bind(pattern.argument)
    else if (pattern.type === 'AssignmentPattern') {
      bind(pattern.left)
      walk(pattern.right, pattern)
    }
  }
  function walk(node, up, key) {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach(one => walk(one, up, key))
    if (!node.type) return
    if (node.type === 'Identifier') {
      const field = ['MemberExpression', 'Property'].includes(up?.type) && !up.computed && ['property', 'key'].includes(key)
      if (!field && !jumps.has(up?.type)) used.set(node.name, node.start)
      return
    }
    if (/^Import.*Specifier$/.test(node.type)) return made.add(node.local.name)
    if (node.type === 'ExportSpecifier') return used.set(node.local.name, node.start)
    if (node.type === 'VariableDeclarator') bind(node.id)
    if (/Function/.test(node.type)) {
      if (node.id) made.add(node.id.name)
      node.params.forEach(bind)
    }
    if (/^Class/.test(node.type) && node.id) made.add(node.id.name)
    if (node.type === 'CatchClause') bind(node.param)
    for (const [name, value] of Object.entries(node)) if (!['type', 'start', 'end', 'loc'].includes(name)) walk(value, node, name)
  }
  walk(parseAst(text), null)
  const lost = [...used]
    .filter(([name]) => !made.has(name) && !known.has(name))
    .map(([name, at]) => `${name}（第 ${text.slice(0, at).split('\n').length} 行）`)
  const brought = [...text.matchAll(/^import \{([^}]*)\}/gm)].flatMap(([, list]) => list.split(',').map(one => one.trim().split(' as ').pop())),
    idle = brought.filter(name => name && (text.match(new RegExp(`(?<![\\w$])${name}(?![\\w$])`, 'g')) ?? []).length < 2)
  return { lost, idle }
}

let bad = 0
for (const folder of ['ui/studio', 'tools/studio-preview', 'tools/studio-preview/scenes'])
  for (const name of readdirSync(folder).filter(name => /\.m?js$/.test(name))) {
    const { lost, idle } = namesIn(readFileSync(`${folder}/${name}`, 'utf8'))
    if (lost.length) console.log(`✗ ${folder}/${name} 用了没定义的名字：${lost.join('、')}`)
    if (idle.length) console.log(`✗ ${folder}/${name} 引了没用：${idle.join('、')}`)
    bad += lost.length + idle.length
  }
console.log(bad ? `${bad} 处不对` : '都对')
process.exitCode = bad ? 1 : 0
