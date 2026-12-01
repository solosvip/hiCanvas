import { parse } from '@babel/parser'

// These hand a command on that their callers chose: the calls are checked instead.
const wrappers = { 'tools/content-host/desktop-process.mjs': 'launchDesktopProcess', 'tools/perf/strokes-process.mjs': 'runStrokeProcess' }
const launcher = 'tools/electron-launch.mjs'
const starts = new Set(['spawn', 'spawnSync', 'fork', 'exec', 'execSync', 'execFile', 'execFileSync'])
// Programs of the system by their path or name, this very Node, or a helper of
// metadata commands that was handed the name.
const harmless = (node, source) => node?.type === 'StringLiteral' || /^process\.execPath$/.test(source) || /^program$/.test(source)

// Electron started by itself, past electron-launch.mjs, can leave a system dialog
// on the user's screen after a crash. Nothing but a person would ever notice.
export function checkElectronLaunch(path, content) {
  if (!/^tools\/.+\.[cm]?js$/.test(path) || /\.test\.mjs$/.test(path) || path === launcher || path in wrappers) return []
  const errors = [], aliases = new Map(), tree = parse(content, { sourceType: 'unambiguous', allowReturnOutsideFunction: true, plugins: ['jsx'] })
  const text = node => content.slice(node.start, node.end)
  const report = (node, message) => errors.push(`${path}:${node.loc.start.line}：${message}`)
  for (const node of tree.program.body) if (node.type === 'ImportDeclaration') for (const part of node.specifiers) {
    if (part.type !== 'ImportSpecifier') continue
    if (node.source.value === 'node:child_process' || node.source.value === 'child_process' || Object.values(wrappers).includes(part.imported.name)) aliases.set(part.local.name, part.imported.name)
  }
  function walk(node) {
    if (!node || typeof node.type !== 'string') return
    if (node.type === 'CallExpression') {
      const name = node.callee.type === 'Identifier' ? aliases.get(node.callee.name) : node.callee.type === 'MemberExpression' && /^(?:child_process|childProcess)$/.test(text(node.callee.object)) ? node.callee.property.name : null
      const [first] = node.arguments
      if (starts.has(name) && !harmless(first, first ? text(first) : '')) report(node, '启动 Electron 请用 tools/electron-launch.mjs 的 spawnElectron；直接启动崩溃后会在用户屏幕上弹系统框。')
      if (Object.values(wrappers).includes(name) && !/\belectronArgs\(/.test(text(node)) && !/ELECTRON_RUN_AS_NODE\s*:\s*['"]1['"]/.test(text(node))) report(node, `${name} 启动 Electron 时参数要经过 electronArgs。`)
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk)
      else if (value && typeof value === 'object' && value.type) walk(value)
    }
  }
  walk(tree.program)
  return errors
}
