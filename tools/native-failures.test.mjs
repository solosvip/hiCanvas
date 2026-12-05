import './test-sandbox.mjs'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { keepFailure, namedFolders } from './native-failures.mjs'

// #474: a failed local native check's evidence used to stay only in the work copy, which merging
// deletes, and in a log that running it again writes over.
function workCopy(t) {
  const base = mkdtempSync(join(tmpdir(), 'native-failures-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const root = join(base, 'work'), scratch = join(base, 'main/.scratch')
  const put = (path, text = 'x') => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text) }
  return { root, scratch, put }
}

test('失败的真机检查：输出和它提到的 .scratch 文件夹另存到主目录，每次失败一个文件夹，互不覆盖', t => {
  const { root, scratch, put } = workCopy(t)
  const said = '子进程以 1 退出，见 .scratch/copy-image-check/result.json 和 .scratch/gone/x.png'
  put('.scratch/native-checks/copy-image.log', `${said}；全部输出 .scratch/native-checks/copy-image.log`)
  put('.scratch/native-checks/copy-image-recorded.log', '第一次：截图在 .scratch/copy-image-shots/a.png')
  put('.scratch/native-checks/copy-image-2.log', '别的检查的输出')
  put('.scratch/copy-image-check/result.json', '{"code":1}')
  put('.scratch/copy-image-shots/a.png', 'png')
  const first = keepFailure({ root, id: 'copy-image', scratch, note: '工作区 work，分支 fix/x，提交 abc1234', now: new Date(2026, 11, 5, 8, 30, 12) })
  assert.equal(first, join(scratch, 'native-failures', '20261205T083012 copy-image'))
  assert.deepEqual(readdirSync(first).sort(), ['copy-image-check', 'copy-image-recorded.log', 'copy-image-shots', 'copy-image.log', '来源.txt'].sort())
  assert.equal(readFileSync(join(first, 'copy-image-check/result.json'), 'utf8'), '{"code":1}')
  assert.match(readFileSync(join(first, '来源.txt'), 'utf8'), /分支 fix\/x，提交 abc1234/)
  put('.scratch/native-checks/copy-image.log', '第二次失败')
  const second = keepFailure({ root, id: 'copy-image', scratch, now: new Date(2026, 11, 5, 9, 0, 0) })
  assert.notEqual(second, first)
  assert.match(readFileSync(join(first, 'copy-image.log'), 'utf8'), /子进程以 1 退出/, '前一次的不被覆盖')
})

test('提到的文件夹：只认 .scratch 下一层的名字，不收真机检查自己的输出和记录', () => {
  const output = "见 .scratch/a-check/result.json、.scratch/b-shots。'.scratch/c' (.scratch/d) .scratch/native-checks/x.log .scratch/native-coverage-run/x"
  assert.deepEqual(namedFolders(output), ['a-check', 'b-shots', 'c', 'd'])
  assert.deepEqual(namedFolders('see .scratch/e-check. Then .scratch/f.json；.scratch/证据'), ['e-check', 'f.json', '证据'])
})

test('没有输出也留一个文件夹写明来源；主目录还没有存放处时建出来', t => {
  const { root, scratch } = workCopy(t)
  const kept = keepFailure({ root, id: 'host', scratch, note: '工作区 work', now: new Date(2026, 11, 5, 10, 0, 0) })
  assert.ok(existsSync(join(kept, '来源.txt')))
  assert.deepEqual(readdirSync(kept), ['来源.txt'])
})
