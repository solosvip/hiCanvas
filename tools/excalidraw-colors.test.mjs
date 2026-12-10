import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseExternalClipboard } from '../src/new-editor/clipboard-external.js'
import { describe } from '../src/app-language.js'

// #613 (the user chose it on 2026-12-09, #586): Excalidraw's other colours become the board's nearest
// one instead of black. Its palette, as its colour picker offers it: twelve families, five shades each.
const palette = {
  gray: ['#f8f9fa', '#e9ecef', '#ced4da', '#868e96', '#343a40'],
  red: ['#fff5f5', '#ffc9c9', '#ff8787', '#fa5252', '#e03131'],
  pink: ['#fff0f6', '#fcc2d7', '#f783ac', '#e64980', '#c2255c'],
  grape: ['#f8f0fc', '#eebefa', '#da77f2', '#be4bdb', '#9c36b5'],
  violet: ['#f3f0ff', '#d0bfff', '#9775fa', '#7950f2', '#6741d9'],
  blue: ['#e7f5ff', '#a5d8ff', '#4dabf7', '#228be6', '#1971c2'],
  cyan: ['#e3fafc', '#99e9f2', '#3bc9db', '#15aabf', '#0c8599'],
  teal: ['#e6fcf5', '#96f2d7', '#38d9a9', '#12b886', '#099268'],
  green: ['#ebfbee', '#b2f2bb', '#69db7c', '#40c057', '#2f9e44'],
  yellow: ['#fff9db', '#ffec99', '#ffd43b', '#fab005', '#f08c00'],
  orange: ['#fff4e6', '#ffd8a8', '#ffa94d', '#fd7e14', '#e8590c'],
  bronze: ['#f8f1ee', '#eaddd7', '#d2bab0', '#a18072', '#846358'],
}
// The board's colour for each as a stroke: the palest are near enough to white, the greys by how dark
// they are; the others by hue, and of a pair (red and light red, blue and light blue…) by how light.
const strokes = {
  gray: ['white', 'grey', 'grey', 'grey', 'black'],
  red: ['white', 'light-red', 'light-red', 'light-red', 'red'],
  pink: ['white', 'light-red', 'light-red', 'light-red', 'red'],
  grape: ['white', 'light-violet', 'light-violet', 'violet', 'violet'],
  violet: ['white', 'light-violet', 'blue', 'blue', 'blue'],
  blue: ['white', 'light-blue', 'light-blue', 'light-blue', 'blue'],
  cyan: ['white', 'light-blue', 'light-blue', 'light-blue', 'light-blue'],
  teal: ['white', 'green', 'green', 'green', 'green'],
  green: ['white', 'light-green', 'light-green', 'light-green', 'green'],
  yellow: ['yellow', 'yellow', 'yellow', 'yellow', 'orange'],
  orange: ['white', 'yellow', 'yellow', 'orange', 'orange'],
  bronze: ['white', 'grey', 'grey', 'orange', 'red'],
}
// Those the old app already knew, kept as they were.
const known = ['#1e1e1e', '#ffffff', '#e03131', '#1971c2', '#2f9e44', '#f08c00']

const element = (fields = {}) => ({ id: 'a', type: 'rectangle', x: 20, y: 30, width: 160, height: 90, angle: 0,
  strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 0, opacity: 100,
  groupIds: [], frameId: null, roundness: null, isDeleted: false, boundElements: null, link: null, locked: false, ...fields })
const paste = elements => parseExternalClipboard({ 'text/plain': JSON.stringify({ type: 'excalidraw/clipboard', elements, files: {} }) })
const pasted = list => paste(list.map((fields, i) => element({ id: String(i), x: i * 200, ...fields })))

test('Excalidraw 调色板里每一种描边色都换成画板里最接近的颜色，认得的照旧', () => {
  const colours = Object.values(palette).flat()
  const result = pasted(colours.map(strokeColor => ({ strokeColor })))
  const colorsOf = shapes => shapes.map(shape => shape.props.color)
  const got = Object.fromEntries(Object.keys(palette).map((family, f) => [family, colorsOf(result.content.shapes.slice(f * 5, f * 5 + 5))]))
  assert.deepEqual(got, strokes)
  assert.equal(result.notice.counts.nearestColors, colours.filter(colour => !known.includes(colour)).length)
  assert.equal(result.notice.counts.colorsToBlack, undefined)
  // Written with capitals, three digits or an alpha, it is the same colour.
  const forms = pasted(['#E64980', '#c2255cff', '#f0c', ' #FA5252 '].map(strokeColor => ({ strokeColor }))).content.shapes
  assert.deepEqual(forms.map(shape => shape.props.color), ['light-red', 'red', 'light-violet', 'light-red'])
})

test('背景色换成有颜色的那种就用它；换出来是黑白灰的，照旧用描边的颜色，图形不会变白', () => {
  const result = pasted([
    { strokeColor: '#1e1e1e', backgroundColor: '#b2f2bb' }, { strokeColor: '#1e1e1e', backgroundColor: '#ffec99', fillStyle: 'hachure' },
    { strokeColor: '#e03131', backgroundColor: '#fff5f5' }, { strokeColor: '#1971c2', backgroundColor: '#e9ecef' },
    { strokeColor: '#1e1e1e', backgroundColor: '#ffc9c9' }, { strokeColor: '#c2255c', backgroundColor: '#fcc2d7' },
  ])
  assert.deepEqual(result.content.shapes.map(shape => [shape.props.color, shape.props.fill]), [
    ['light-green', 'solid'], ['yellow', 'pattern'], ['red', 'solid'], ['blue', 'solid'], ['light-red', 'solid'], ['light-red', 'solid'],
  ])
  assert.deepEqual(result.notice.counts, { nearestColors: 4, mergedColors: 4, patternFills: 1, backgroundFallbacks: 2 })
})

test('读不懂的颜色写法照旧：描边变黑，背景改用描边色', () => {
  const result = pasted([{ strokeColor: 'rebeccapurple' }, { strokeColor: 'rgb(230, 73, 128)', backgroundColor: 'hsl(0 100% 90%)' }, { strokeColor: '#12345' }])
  assert.deepEqual(result.content.shapes.map(shape => shape.props.color), ['black', 'black', 'black'])
  assert.deepEqual(result.notice.counts, { colorsToBlack: 3, backgroundFallbacks: 1 })
})

test('换色的提示中英文都说清楚', () => {
  const result = pasted([{ strokeColor: '#be4bdb' }, { strokeColor: '#12b886' }])
  assert.equal(result.notice.message, '2 处颜色已换成画板里最接近的颜色')
  assert.equal(describe(result.notice, 'zh-cn'), result.notice.message)
  assert.equal(describe(result.notice, 'en'), 'Matched 2 colors to the nearest board colors.')
  assert.equal(describe(pasted([{ strokeColor: '#be4bdb' }]).notice, 'en'), 'Matched 1 color to the nearest board color.')
})
