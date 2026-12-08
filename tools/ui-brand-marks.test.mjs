import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { EMBED_SERVICES } from '../engine/index.js'
import { BRAND_MARKS } from '../ui/brand-marks.js'
import { ServiceRow } from '../ui/embed-dialog.js'

// #449: each service's own mark in 创建嵌入 (the user's choice on 2026-12-08: every row has one, the
// brand's official file, its own colours). Each is listed in licenses/brand-marks.txt with where it
// came from and the owner's rules, by the SHA-256 of what the row shows, so neither changes alone.
const listed = async () => (await readFile(new URL('../licenses/brand-marks.txt', import.meta.url), 'utf8'))
  .split('\n').filter(line => /^G\d\d \| /.test(line)).map(line => line.split(' | '))
const sha = text => createHash('sha256').update(text).digest('hex')
const shown = EMBED_SERVICES.filter(service => service.available)

test('列表里每个服务都有自己的标志，没有多出来的；深色版只在品牌方给了的那几家有', () => {
  assert.deepEqual(Object.keys(BRAND_MARKS).sort(), shown.map(service => service.id).sort())
  for (const mark of Object.values(BRAND_MARKS)) {
    assert.deepEqual(Object.keys(mark).filter(key => !['light', 'dark'].includes(key)), [])
    assert.ok(Object.isFrozen(mark))
  }
  assert.ok(Object.isFrozen(BRAND_MARKS))
})

test('每个标志都在许可清单上登记了服务名、来源、处理方式和品牌方的规定，登记的指纹就是列表里显示的这一张', async () => {
  const rows = await listed()
  assert.deepEqual(rows.map(row => row[0]), Object.keys(BRAND_MARKS))
  for (const [id, name, source, how, hashes, rules] of rows) {
    const mark = BRAND_MARKS[id]
    assert.equal(name, EMBED_SERVICES.find(service => service.id === id).name)
    assert.match(source, /^https:\/\/\S+/, id)
    assert.ok(how.trim(), id)
    assert.deepEqual(hashes.split(' '), [sha(mark.light), ...mark.dark ? [sha(mark.dark)] : []], id)
    assert.ok(/^https:\/\/\S+$/.test(rules) || rules === '没找到公开规定', id)
  }
})

test('标志只是图：SVG 里没有脚本、外链、内嵌网页或样式表，PNG 就是 PNG', () => {
  for (const [id, mark] of Object.entries(BRAND_MARKS)) {
    for (const src of [mark.light, mark.dark].filter(Boolean)) {
      const [, type, data] = src.match(/^data:image\/(svg\+xml|png);base64,([A-Za-z0-9+/=]+)$/) ?? []
      assert.ok(type, id)
      const bytes = Buffer.from(data, 'base64')
      if (type === 'png') { assert.deepEqual([...bytes.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], id); continue }
      const svg = bytes.toString('utf8')
      assert.match(svg, /^<svg [^>]*viewBox="[\d.\s-]+"/, id)
      assert.doesNotMatch(svg, /<script|<image|<style|<foreignObject|\son[a-z]+\s*=|javascript:|href="(?!#)/i, id)
    }
  }
})

test('服务列表的一行：名字，右边是它的标志（读屏不念）；有深色版的两张都在，按画板深浅显示一张；按下就选这个服务', () => {
  for (const service of shown) {
    const mark = BRAND_MARKS[service.id], pressed = []
    const row = h(ServiceRow, { service, onPress: () => pressed.push(service.id) })
    const image = (src, theme) => `<img src="${src}" alt="" draggable="false"${theme ? ` class="ui-embed-for-${theme}"` : ''}/>`
    const marks = mark.dark ? image(mark.light, 'light') + image(mark.dark, 'dark') : image(mark.light)
    assert.equal(renderToStaticMarkup(row), '<button type="button" draggable="false" class="ui-menu-item ui-embed-service">'
      + `<span>${service.name}</span><span class="ui-embed-mark" aria-hidden="true">${marks}</span></button>`, service.name)
    row.type({ service, onPress: row.props.onPress }).props.onClick()
    assert.deepEqual(pressed, [service.id])
  }
})
