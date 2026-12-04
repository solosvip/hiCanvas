import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Geometry } from '../renderer/geo.js'

const record = props => ({ type: 'geo', props: { geo: 'rectangle', w: 100, h: 40, size: 'm', scale: 1, fill: 'none', color: 'black', dash: 'solid', ...props } })
const render = props => renderToStaticMarkup(createElement(Geometry, { shape: record(props), theme: 'light' }))
const attributes = markup => Object.fromEntries([...markup.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]))
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-8, `${message}: ${actual} ≠ ${expected}`)

// Dashes and dots are checked against legacy's own values in dash-layout.test.mjs (#379).

test('斜纹每格三个独立圆头短划，线宽和间距随文档 scale 同比变化', () => {
  for (const scale of [1, 2]) {
    const markup = render({ fill: 'pattern', scale })
    assert.match(markup, new RegExp(`patternUnits="userSpaceOnUse" width="${8 * scale}" height="${8 * scale}"`))
    const patternPath = attributes(markup.match(/<path d="[^"]*" stroke="#494949"[^>]*>/)[0])
    assert.equal(Number(patternPath['stroke-width']), 1.25 * scale)
    assert.equal(patternPath['stroke-linecap'], 'round')
    const marks = [...patternPath.d.matchAll(/M([\d.e+-]+),([\d.e+-]+) L([\d.e+-]+),([\d.e+-]+)/g)]
    assert.equal(marks.length, 3)
    for (const [, x1, y1, x2, y2] of marks) near(Math.hypot(x2 - x1, y2 - y1), 2 * scale, '图案短划中心线长度')
  }
})

test('黑色与蓝色 lined-fill 均为实色面，不叠加旧实现的横线', () => {
  for (const [color, fill] of [['black', '#363636'], ['blue', '#6580ec']]) {
    const markup = render({ fill: 'lined-fill', color })
    assert.doesNotMatch(markup, /<pattern/)
    assert.match(markup, new RegExp(`data-geo-outline=""[^>]*fill="${fill}"`))
  }
})
