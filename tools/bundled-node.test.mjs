import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { archiveProblem, bundledNode, pinnedNode, sha256 } from './bundled-node.mjs'

// The Node the Swift app carries (#620) is only ever the pinned one: a download with another hash, a
// release list that names another, or a cached copy changed since, never gets into the app.
const listFor = (name, hash) => `0000  node-v0-other.tar.xz\n${hash}  ${name}.tar.xz\n`

test('锁定的是 Node 24 官方的 Apple 芯片构建，SHA-256 是 64 位十六进制', () => {
  assert.match(pinnedNode.version, /^24\.\d+\.\d+$/)
  assert.equal(pinnedNode.name, `node-v${pinnedNode.version}-darwin-arm64`)
  assert.match(pinnedNode.sha256, /^[0-9a-f]{64}$/)
})

test('核对：哈希不对、官网清单没列或写的不一样，都不过', () => {
  const bytes = Buffer.from('archive'), pin = { version: '9.9.9', name: 'node-v9.9.9-darwin-arm64', sha256: sha256(Buffer.from('archive')) }
  assert.equal(archiveProblem({ bytes }, pin), null)
  assert.equal(archiveProblem({ bytes, list: listFor(pin.name, pin.sha256) }, pin), null)
  assert.match(archiveProblem({ bytes: Buffer.from('changed') }, pin), /SHA-256 是 [0-9a-f]{64}，和仓库锁定的/)
  assert.match(archiveProblem({ bytes, list: listFor('node-v9.9.8-darwin-arm64', pin.sha256) }, pin), /SHASUMS256\.txt 里没有 node-v9\.9\.9-darwin-arm64\.tar\.xz/)
  assert.match(archiveProblem({ bytes, list: listFor(pin.name, 'f'.repeat(64)) }, pin), /写的 node-v9\.9\.9-darwin-arm64\.tar\.xz 是 f{64}，和仓库锁定的不同/)
})

// A stand-in release: an archive laid out as Node's, whose "node" is a script printing `printed`.
function release(t, printed = 'v9.9.9') {
  const base = mkdtempSync(join(tmpdir(), 'hicanvas-bundled-node-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const name = 'node-v9.9.9-darwin-arm64', source = join(base, 'source'), archive = join(base, `${name}.tar.xz`)
  mkdirSync(join(source, name, 'bin'), { recursive: true })
  writeFileSync(join(source, name, 'bin', 'node'), `#!/bin/sh\necho ${printed}\n`)
  chmodSync(join(source, name, 'bin', 'node'), 0o755)
  writeFileSync(join(source, name, 'LICENSE'), 'Node.js is licensed for use as follows')
  writeFileSync(join(source, name, 'README.md'), 'not shipped')
  execFileSync('/usr/bin/tar', ['-cJf', archive, '-C', source, name])
  const bytes = readFileSync(archive), pin = { version: '9.9.9', name, sha256: sha256(bytes) }
  const asked = []
  const get = list => async url => {
    asked.push(url)
    const body = url.endsWith('/SHASUMS256.txt') ? Buffer.from(list ?? listFor(name, pin.sha256)) : bytes
    return { ok: true, status: 200, arrayBuffer: async () => body }
  }
  return { cache: join(base, 'cache'), pin, asked, get, cached: join(base, 'cache', 'node', `${name}.tar.xz`) }
}

test('第一次从官网下载并核对，之后用缓存；只解出 node 和许可', { skip: process.platform !== 'darwin' }, async t => {
  const r = release(t)
  const first = await bundledNode({ cache: r.cache, get: r.get(), pin: r.pin })
  assert.deepEqual(r.asked.sort(), ['https://nodejs.org/dist/v9.9.9/SHASUMS256.txt', 'https://nodejs.org/dist/v9.9.9/node-v9.9.9-darwin-arm64.tar.xz'])
  assert.equal(readFileSync(first.license, 'utf8'), 'Node.js is licensed for use as follows')
  assert.equal(execFileSync(first.node, { encoding: 'utf8' }).trim(), 'v9.9.9')
  assert.equal(existsSync(join(first.node, '..', '..', 'README.md')), false)
  await bundledNode({ cache: r.cache, get: r.get(), pin: r.pin })
  assert.equal(r.asked.length, 2, '缓存里有就不再下载')
})

test('官网清单对不上就不下载进缓存；缓存里的被改过就删掉，下回重新下载', { skip: process.platform !== 'darwin' }, async t => {
  const r = release(t)
  await assert.rejects(bundledNode({ cache: r.cache, get: r.get(listFor(r.pin.name, 'f'.repeat(64))), pin: r.pin }), /和仓库锁定的不同/)
  assert.equal(existsSync(r.cached), false)
  await bundledNode({ cache: r.cache, get: r.get(), pin: r.pin })
  writeFileSync(r.cached, 'changed')
  await assert.rejects(bundledNode({ cache: r.cache, get: r.get(), pin: r.pin }), /缓存里的[\s\S]*已删掉/)
  assert.equal(existsSync(r.cached), false)
})

test('解出来的 Node 报的版本不是锁定的就不用', { skip: process.platform !== 'darwin' }, async t => {
  const r = release(t, 'v9.9.8')
  await assert.rejects(bundledNode({ cache: r.cache, get: r.get(), pin: r.pin }), /解开的 Node 是 v9\.9\.8，不是锁定的 v9\.9\.9/)
})
