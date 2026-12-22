#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from '@babel/parser'
import { checkElectronLaunch } from './check-electron-launch.mjs'
import {checkContentIsolation} from './check-content-isolation.mjs'
import { checkIconLibrary, checkIconSources } from './check-icon-library.mjs'
import { checkImportCycles } from './check-import-cycles.mjs'
import { checkVisibleChinese } from './check-language.mjs'
import { checkOldClasses } from './check-old-classes.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const staged = process.argv.includes('--staged')
const errors = []
let baseline

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 })
}

function walk(directory = root) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (['.git', 'node_modules', '.scratch', '.local', 'dist', 'build'].includes(entry.name)) return []
    const path = join(directory, entry.name)
    return entry.isDirectory() ? walk(path) : [relative(root, path)]
  })
}

function listFiles() {
  try {
    const args = staged
      ? ['ls-files', '--cached', '-z']
      : ['ls-files', '--cached', '--others', '--exclude-standard', '-z']
    return [...new Set(git(args).split('\0').filter(Boolean))]
      .filter((path) => staged || existsSync(join(root, path)))
  } catch (error) {
    if (staged || existsSync(join(root, '.git'))) throw error
    return walk()
  }
}

function read(path) {
  return staged ? git(['show', `:${path}`]) : readFileSync(join(root, path), 'utf8')
}

function resolveBaseline() {
  const index = process.argv.indexOf('--base')
  const requested = index === -1 ? undefined : process.argv[index + 1]
  if (index !== -1 && (!requested || requested.startsWith('--'))) throw new Error('--base 缺少提交基点。')
  if (requested && /^0{40,64}$/.test(requested)) return undefined
  try {
    return git(['rev-parse', '--verify', `${requested ?? 'HEAD'}^{commit}`]).trim()
  } catch (error) {
    if (requested) throw new Error(`无法读取指定基点 ${requested}，请获取对应 Git 历史。`, { cause: error })
    return undefined
  }
}

function checkTestSandbox(path, content) {
  if (!path.endsWith('.test.mjs')) return
  let source = content.replace(/^\uFEFF/, '').replace(/^#![^\n]*(?:\n|$)/, '')
  // 按首个注释结束符前进；重复正则会回溯跨过业务导入，误认后面的隔离导入。
  while (true) {
    source = source.trimStart()
    if (source.startsWith('//')) {
      const end = source.indexOf('\n')
      source = end === -1 ? '' : source.slice(end + 1)
    } else if (source.startsWith('/*')) {
      const end = source.indexOf('*/', 2)
      if (end === -1) break
      source = source.slice(end + 2)
    } else break
  }
  const first = source.match(/^import\s*(['"])([^'"\r\n]+)\1\s*(?:;|\r?\n|$)/)
  if (!first || !first[2].startsWith('.') || resolve(root, dirname(path), first[2]) !== join(root, 'tools/test-sandbox.mjs')) {
    errors.push(`${path}：测试必须第一条导入 tools/test-sandbox.mjs；否则可能读取或删除真实资料目录。`)
  }
}

function checkCommandWrites(path, content) {
  if (!path.startsWith('server/') || path.endsWith('.test.mjs') || !/\.[cm]?js$/.test(path)) return
  // ADR 0006 判据清单（检查工作区与暂存区同样生效）：
  // 1. 禁止读取或调用已移除的 .mutate 通用快照写入接口。
  // 2. 禁止对 .store 及从它取得的记录/属性赋值、自增、delete。
  // 3. 禁止 Object.assign/defineProperty、Reflect.set/deleteProperty 或数组方法就地修改它。
  // 跟踪声明、解构、遍历与集合回调中的别名；读取、构造命令和格式迁移的新对象可保留。
  const nodes = [], aliases = new Set(), scopes = new WeakMap(), parents = new WeakMap()
  const isFunction = node => /^(?:FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod)$/.test(node.type)
  function walk(node, scope, parent) {
    if (!node || typeof node.type !== 'string') return
    if (node.type === 'Program' || isFunction(node) || ['BlockStatement', 'CatchClause', 'ForStatement', 'ForOfStatement', 'ForInStatement'].includes(node.type)) {
      scope = { parent: scope, bindings: new Map(), function: node.type === 'Program' || isFunction(node) }
    }
    nodes.push(node); scopes.set(node, scope); parents.set(node, parent)
    for (const child of Object.values(node)) if (Array.isArray(child)) child.forEach(value => walk(value, scope, node)); else if (child && typeof child === 'object') walk(child, scope, node)
  }
  walk(parse(content, { sourceType: 'module' }).program)
  function identifiers(pattern) {
    if (!pattern) return []
    if (pattern.type === 'Identifier') return [pattern]
    if (pattern.type === 'ObjectPattern') return pattern.properties.flatMap(property => identifiers(property.value || property.argument))
    if (pattern.type === 'ArrayPattern') return pattern.elements.flatMap(identifiers)
    if (pattern.type === 'AssignmentPattern') return identifiers(pattern.left)
    if (pattern.type === 'RestElement') return identifiers(pattern.argument)
    return []
  }
  function declare(pattern, scope) {
    for (const identifier of identifiers(pattern)) if (!scope.bindings.has(identifier.name)) scope.bindings.set(identifier.name, {})
  }
  for (const node of nodes) {
    let scope = scopes.get(node)
    if (node.type === 'VariableDeclarator') {
      if (parents.get(node).kind === 'var') while (!scope.function) scope = scope.parent
      declare(node.id, scope)
    }
    if (isFunction(node)) node.params.forEach(parameter => declare(parameter, scope))
    if (node.type === 'CatchClause') declare(node.param, scope)
  }
  function binding(identifier) {
    for (let scope = scopes.get(identifier); scope; scope = scope.parent) if (scope.bindings.has(identifier.name)) return scope.bindings.get(identifier.name)
  }
  const member = node => ['MemberExpression', 'OptionalMemberExpression'].includes(node?.type)
  const name = node => node?.computed ? node.property.value : node?.property?.name
  function stored(node) {
    if (!node) return false
    if (node.type === 'Identifier') return aliases.has(binding(node))
    if (member(node)) return name(node) === 'store' || stored(node.object)
    if (node.type === 'CallExpression') return stored(node.callee?.object) ||
      (['values', 'entries'].includes(name(node.callee)) && node.callee.object?.name === 'Object' && stored(node.arguments[0])) ||
      (node.callee.name === 'structuredClone' && stored(node.arguments[0]))
    return false
  }
  function bind(pattern) {
    for (const identifier of identifiers(pattern)) { const symbol = binding(identifier); if (symbol) aliases.add(symbol) }
  }
  function propagate(pattern, value) {
    if (stored(value)) bind(pattern)
    else if (pattern.type === 'AssignmentPattern') propagate(pattern.left, pattern.right)
    else if (pattern.type === 'ObjectPattern') for (const property of pattern.properties) if ((property.key?.name || property.key?.value) === 'store') bind(property.value)
  }
  let size
  do {
    size = aliases.size
    for (const node of nodes) {
      if (node.type === 'VariableDeclarator') propagate(node.id, node.init)
      if (node.type === 'AssignmentExpression') propagate(node.left, node.right)
      if (isFunction(node)) node.params.forEach(parameter => propagate(parameter))
      if (node.type === 'ForOfStatement' && stored(node.right)) bind(node.left.declarations?.[0]?.id || node.left)
      if (node.type === 'CallExpression' && member(node.callee) && stored(node.callee.object)) {
        for (const callback of node.arguments.filter(arg => ['ArrowFunctionExpression', 'FunctionExpression'].includes(arg.type))) {
          // reduce 的首参是调用方创建的累加器，其余集合方法的首参是记录。
          bind(callback.params[name(node.callee) === 'reduce' ? 1 : 0])
        }
      }
    }
  } while (aliases.size !== size)
  for (const node of nodes) {
    const direct = node.type === 'AssignmentExpression' ? member(node.left) && stored(node.left) : node.type === 'UpdateExpression' || (node.type === 'UnaryExpression' && node.operator === 'delete') ? member(node.argument) && stored(node.argument) : false
    const removed = (member(node) && name(node) === 'mutate') || (node.type === 'ObjectPattern' && node.properties.some(property => (property.key?.name || property.key?.value) === 'mutate'))
    const call = node.type === 'CallExpression' && member(node.callee) && (
      (['assign', 'defineProperty', 'defineProperties', 'set', 'deleteProperty'].includes(name(node.callee)) && ['Object', 'Reflect'].includes(node.callee.object?.name) && stored(node.arguments[0])) ||
      (['push', 'pop', 'shift', 'unshift', 'splice', 'fill', 'copyWithin', 'reverse', 'sort'].includes(name(node.callee)) && stored(node.callee.object) && node.callee.object.type !== 'CallExpression'))
    if (direct || removed || call) errors.push(`${path}:${node.loc.start.line}：服务端不得直接修改快照记录或使用通用写入；改用 submitCommands；旧界面整份提交仅可使用临时例外 replaceLegacySnapshot。`)
  }
}

function checkPrivateFile(path) {
  const segments = path.split('/')
  if (segments.some((part) => ['canvas', 'data', 'userdata', 'models', '.scratch', '.local', 'node_modules', '.venv'].includes(part))) {
    errors.push(`${path}：本地数据或运行目录不应进入仓库。`)
  }
  const name = segments.at(-1)
  if ((/^\.env(?:\.|$)/.test(name) && name !== '.env.example')
    || /\.(?:db|sqlite3?)(?:-.*)?$|\.(?:pem|key|log)$/.test(name)) {
    errors.push(`${path}：密钥配置、数据库或日志不应进入仓库。`)
  }
}

// The rule files themselves (CLAUDE.md, the 32KB the rules may take) and where documents may live are the
// guard kit's (scripts/check.py); here only what is hiCanvas's own.
function checkProjectFiles(files, contents) {
  if (!contents.has('AGENTS.md')) errors.push('缺少项目根 AGENTS.md。')
  const hasPages = files.some((path) => /^(?:src|web\/src)\/.+\.(?:jsx|tsx|css)$/.test(path))
  if (hasPages && !contents.has('DESIGN.md')) errors.push('已有正式界面，但缺少经确认的 DESIGN.md。')
}

try {
  baseline = resolveBaseline()
  const files = listFiles()
  const contents = new Map()
  for (const path of files) {
    checkPrivateFile(path)
    if (/\.(?:[cm]?js|jsx|tsx?|py|sh|swift|rs|css|html|md|json|ya?ml)$/.test(path)) {
      const content = read(path)
      contents.set(path, content)
      checkTestSandbox(path, content)
      checkCommandWrites(path, content)
      errors.push(...checkContentIsolation(path, content), ...checkElectronLaunch(path, content))
    }
  }
  checkProjectFiles(files, contents)
  errors.push(...checkImportCycles(contents))
  if (contents.has('package.json')) errors.push(...checkIconLibrary(JSON.parse(contents.get('package.json'))))
  errors.push(...checkIconSources(files, contents))
  errors.push(...checkVisibleChinese(files, contents))
  errors.push(...checkOldClasses(contents))
  if (files.includes('tools/check-restricted-imports.mjs')) {
    try {
      execFileSync(process.execPath, ['tools/check-restricted-imports.mjs', ...(staged ? ['--staged'] : []), ...(baseline ? ['--base', baseline] : [])], { cwd: root, stdio: 'pipe' })
    } catch (error) {
      errors.push(`受限引用检查未通过：${error.stderr?.toString().trim() || error.message}`)
    }
  }
  if (errors.length) {
    process.stderr.write(`${errors.map((error) => `✗ ${error}`).join('\n')}\n`)
    process.exitCode = 1
  } else {
    process.stdout.write(`hiCanvas 基础检查通过（${staged ? '暂存区' : '工作区'}，${files.length} 个文件）。\n`)
  }
} catch (error) {
  process.stderr.write(`hiCanvas 检查无法完成：${error.message}\n`)
  process.exitCode = 1
}
