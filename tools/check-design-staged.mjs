import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Before a commit (#511), the design checks the cloud's 规则与构建 makes, on what is staged: the official
// lint of DESIGN.md when it is staged, its errors only (its warnings the cloud lets by too); then the
// token files made from it (generate-tokens.mjs --staged, which looks for itself whether DESIGN.md or one
// of them is staged). Nothing of the design staged: nothing to check, and nothing said.
const root = fileURLToPath(new URL('../', import.meta.url))
const cli = fileURLToPath(new URL('../node_modules/@google/design.md/dist/index.js', import.meta.url))
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' })

if (git(['diff', '--cached', '--name-only', '-z']).split('\0').includes('DESIGN.md')) {
  const lint = spawnSync(process.execPath, [cli, 'lint', '--format', 'json', '--', '-'], { cwd: root, encoding: 'utf8', input: git(['show', ':DESIGN.md']) })
  let findings
  try { findings = JSON.parse(lint.stdout).findings } catch { throw new Error(`设计规范检查没有读出结果：\n${lint.stderr || lint.stdout}`) }
  const errors = findings.filter(finding => finding.severity === 'error')
  if (errors.length || lint.status !== 0) {
    throw new Error(`DESIGN.md 设计规范检查有错（npm run design:lint）：\n${errors.map(e => `  ${e.path ?? ''}：${e.message}`).join('\n')}`)
  }
  console.log('设计规范检查通过（DESIGN.md）。')
}
const tokens = spawnSync(process.execPath, [fileURLToPath(new URL('./generate-tokens.mjs', import.meta.url)), '--staged'], { cwd: root, stdio: 'inherit' })
if (tokens.status !== 0) process.exit(tokens.status ?? 1)
