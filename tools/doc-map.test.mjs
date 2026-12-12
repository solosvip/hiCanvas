import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

// Where documents may live is the guard kit's document map (scripts/guard/guard.json, checked by
// scripts/check.py). hiCanvas ships one skill only, hicanvas, with its references beside it: the
// map must keep letting those through and keep stopping a second skill, a second entry hidden
// among the references, or a note left anywhere. Asked of the kit's own code, so the answer is
// the one the check gives.
const guard = fileURLToPath(new URL('../scripts/guard/', import.meta.url))

function unregistered(paths) {
  const program = [
    'import json, sys',
    'import doc_rules',
    'print(json.dumps([problem.split("：")[0] for problem in doc_rules.unregistered_docs(json.loads(sys.argv[1]))]))',
  ].join('\n')
  const output = execFileSync('python3', ['-B', '-c', program, JSON.stringify(paths)], { cwd: guard, encoding: 'utf8' })
  return JSON.parse(output)
}

test('文档地图：只分发一个 hicanvas 技能和它的参考文档，拦住第二个技能、参考目录里藏的入口和随手的笔记', () => {
  const allowed = [
    'README.md', 'AGENTS.md', 'CONTEXT.md', 'DESIGN.md', '版本管理.md', '架构说明.md', 'todolist.md',
    'docs/adr/0001-数据模型.md', 'docs/agents/工单说明.md', 'docs/agents/钩子登记册.md', 'docs/验收/功能清单-新编辑器.md',
    'docs/事故档案.md', '.github/pull_request_template.md',
    'skills/hicanvas/SKILL.md', 'skills/hicanvas/references/runtime-contract.md', 'licenses/postcss.txt',
  ]
  assert.deepEqual(unregistered(allowed), [])
  const stopped = [
    'notes.md', 'docs/notes.md', 'skills/hicanvas/notes.md', 'skills/hicanvas-extra/SKILL.md',
    'skills/hicanvas/references/SKILL.md', 'skills/hicanvas/references/deep/guide.md', 'licenses/deep/x.txt',
  ]
  assert.deepEqual(unregistered(stopped), stopped)
})
