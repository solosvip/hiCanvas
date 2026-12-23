import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bundleAhead, pagesAhead } from './bundle-ahead.mjs'
import { sharedBundle } from './page-bundle.mjs'

test('页面在机器做别的准备时先打好包：检查从那里拿现成的，不再各等第一项；后面的步骤知道放在哪 (#906)', async () => {
  const root = mkdtempSync(join(tmpdir(), 'hicanvas-ahead-')), folder = join(root, 'bundles'), told = join(root, 'env')
  const page = 'page/index.html', change = { 'page/main.js': text => `${text}\nconsole.log('换过')` }
  try {
    mkdirSync(join(root, 'page'))
    writeFileSync(join(root, page), '<script type="module" src="./main.js"></script>')
    writeFileSync(join(root, 'page/main.js'), 'console.log(1)')
    await bundleAhead(root, folder, [[page, { also: [] }], [page, { also: [], change }]], { told })
    assert.equal(readFileSync(told, 'utf8'), `HICANVAS_PAGE_BUNDLES=${folder}\n`)
    // Were they bundled again, this would show.
    writeFileSync(join(root, 'page/main.js'), 'console.log(2)')
    const plain = await sharedBundle(root, page, {}, { folder }), other = await sharedBundle(root, page, { change }, { folder })
    assert.match(plain.get('/page/main.js').text, /console\.log\(1\)/)
    assert.doesNotMatch(plain.get('/page/main.js').text, /换过/)
    assert.match(other.get('/page/main.js').text, /console\.log\(1\)[\s\S]*换过/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('先打好包的页面都在；Linux、GitHub 的 Mac 和开应用的 Mac 各打各自检查要开的', () => {
  assert.deepEqual(Object.keys(pagesAhead), ['linux', 'mac', 'shell'])
  for (const [page] of Object.values(pagesAhead).flat()) assert.ok(existsSync(new URL(`../${page}`, import.meta.url)), page)
})
