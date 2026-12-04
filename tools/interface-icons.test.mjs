import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { iconNamesIn } from './check-icon-library.mjs'
import { interfaceIconUrls, interfaceIcons, keptInterfaceIcons } from '../src/editor/interface-icons.js'

const root = new URL('../', import.meta.url).pathname
const sources = directory => readdirSync(join(root, directory), { withFileTypes: true }).flatMap(entry => {
  const path = join(directory, entry.name)
  return entry.isDirectory() ? sources(path) : /\.jsx?$/.test(entry.name) ? [path] : []
})

test('旧界面的每个图标都是 Lucide 或按它的规范画的：24 格的线条，地址完整', () => {
  const urls = interfaceIconUrls()
  assert.deepEqual(Object.keys(urls), Object.keys(interfaceIcons))
  for (const [name, icon] of Object.entries(interfaceIcons)) {
    assert.ok(Array.isArray(icon) && icon.length, name)
    for (const [tag, attributes] of icon) {
      assert.match(tag, /^(?:path|circle|rect|ellipse|line|polyline|polygon)$/, name)
      for (const value of Object.values(attributes)) assert.equal(typeof value, 'string', name)
    }
    assert.match(urls[name], /^data:image\/svg\+xml,[^()'"\s]+$/, `${name} 的地址放进 CSS url() 也不断开`)
    const markup = decodeURIComponent(urls[name].slice('data:image/svg+xml,'.length))
    assert.match(markup, /viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/)
  }
  for (const name of keptInterfaceIcons) assert.equal(name in interfaceIcons, false, `${name} 留用 tldraw 的字样，不重复登记`)
})

test('界面代码要的每个 tldraw 图标名都换成了 Lucide（字体样张除外）', () => {
  const known = new Set([...Object.keys(interfaceIcons), ...keptInterfaceIcons])
  const asked = sources('src').flatMap(path => iconNamesIn(readFileSync(join(root, path), 'utf8')).map(name => `${path}: ${name}`))
  assert.ok(asked.length > 5, '读到了界面代码里的图标名')
  assert.deepEqual(asked.filter(entry => !known.has(entry.split(': ')[1])), [], '没换成 Lucide 的会退回 tldraw 的图标')
})
