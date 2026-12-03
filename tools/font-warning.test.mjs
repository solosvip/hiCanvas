import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fontWarningPath, takeFontWarning, validFontWarning } from './renderer-preview/font-warning.mjs'

const warning = { font: 'sans', weight: 400, style: 'normal', sample: '天', actual: 11.33, expected: 24 }

test('字体警告：只认排版校准能报的内容，别的一概不收 (#347)', () => {
  assert.equal(validFontWarning({ kind: 'text-layout-calibration', warnings: [warning] }), true)
  for (const bad of [null, {}, { kind: 'other', warnings: [] }, { kind: 'text-layout-calibration', warnings: [{ ...warning, font: 'x' }] },
    { kind: 'text-layout-calibration', warnings: [{ ...warning, sample: 'A' }] }, { kind: 'text-layout-calibration', warnings: [{ ...warning, actual: 'big' }] },
    { kind: 'text-layout-calibration', warnings: [null] }, { kind: 'text-layout-calibration', warnings: Array(97).fill(warning) }]) assert.equal(validFontWarning(bad), false, JSON.stringify(bad)?.slice(0, 80))
})

test('字体警告：两个预览服务共用一个接法，本机页面报来的写进 .scratch 的校准日志，乱写的、不是本机页面的、不是 POST 的都拒 (#347)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'font-warning-')), log = join(root, '.scratch/renderer-font-calibration.log')
  const server = createServer((request, response) => takeFontWarning(request, response, root, () => new Date('2026-12-03T00:00:00Z')))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${server.address().port}${fontWarningPath}`
  const post = (body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hicanvas-client': '1', ...headers }, body: JSON.stringify(body) })
  try {
    assert.equal((await post({ kind: 'text-layout-calibration', warnings: [warning] })).status, 204)
    assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)), [{ at: '2026-12-03T00:00:00.000Z', kind: 'text-layout-calibration', warnings: [warning] }])
    assert.equal((await post({ kind: 'text-layout-calibration', warnings: [{ ...warning, sample: 'A' }] })).status, 400)
    assert.equal((await post({ kind: 'text-layout-calibration', warnings: [warning] }, { 'x-hicanvas-client': '' })).status, 400)
    assert.equal((await fetch(url, { headers: { 'x-hicanvas-client': '1' } })).status, 405)
    assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 1, '被拒的不写')
  } finally { server.close() }
  // Both hosts route it here.
  for (const file of ['./renderer-preview.mjs', './renderer-preview/service.mjs']) assert.match(readFileSync(new URL(file, import.meta.url), 'utf8'), /=== fontWarningPath\) return takeFontWarning\(/, file)
  assert.ok(existsSync(log))
})
