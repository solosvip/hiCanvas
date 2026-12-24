import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nativeChecks } from './run-native-checks.mjs'
import { oldOf } from './ui-preview/walks.mjs'
import { batchWhy, listWithin, readResult } from './ui-preview/register-webkit.mjs'
import { farthest, listLinux, reasons } from './ui-preview/register-linux.mjs'
import { against, apart, asOld, describe, fromMac, geometry, listed, missing, registered, written } from './ui-preview/webkit-differences.mjs'

// #716: the old interface's readings stay as they are; where WebKit reads otherwise, what it
// should read is listed, and the check holds each reading to the old value or to the listed one.
const found = [
  { path: '/menu/box/2', actual: 120.5, expected: 121 },
  { path: '/menu/words/text-rendering', actual: 'auto', expected: 'optimizelegibility' },
  { path: '/menu/ring', actual: undefined, expected: { outline: '2px' } },
]
const groups = [
  { why: '字宽', batch: true, both: { '/menu/box/2': 120.5 } },
  { why: '#708', light: { '/menu/words/text-rendering': 'auto', '/menu/ring': missing }, dark: { '/menu/words/text-rendering': 'auto' } },
]

test('登记过的、读出来和登记值一样的不算不同；别的照旧报', () => {
  assert.deepEqual(against(found, groups, 'light'), [])
  assert.deepEqual(against(found, groups, 'dark').map(p => [p.path, p.problem]), [['/menu/ring', 'unlisted']])
})

test('读出来和登记值不一样就报，不留任何余量', () => {
  const moved = [{ path: '/menu/box/2', actual: 120.51, expected: 121 }, ...found.slice(1)]
  assert.deepEqual(against(moved, groups, 'light'), [{ path: '/menu/box/2', actual: 120.51, expected: 121, listed: 120.5, problem: 'changed' }])
})

test('登记了但实际已和旧版一样（或那一项没了）也报出来让人删', () => {
  assert.deepEqual(against(found.slice(1), groups, 'light'), [{ path: '/menu/box/2', listed: 120.5, problem: 'stale' }])
})

test('同一处登记两次、没写原因，都直接报错', () => {
  assert.throws(() => against([], [{ why: 'a', both: { '/x': 1 } }, { why: 'b', light: { '/x': 2 } }], 'light'), /\/x.*登记了两次/)
  assert.throws(() => against([], [{ why: ' ', both: { '/x': 1 } }], 'light'), /原因/)
})

test('能批量登记的只有 1 像素以内的位置和大小', () => {
  assert.equal(geometry('/menu/box/2', 121, 120.5), true)
  assert.equal(geometry('/menu/box/2', 121, 119.9), false)
  assert.equal(geometry('/words/line-height', '19.2px', '19.200001px'), true)
  assert.equal(geometry('/words/padding', '4px 8px', '4px 8.4px'), true)
  assert.equal(geometry('/words/padding', '4px 8px', '4px'), false)
  assert.equal(geometry('/rows/0/2', '专注@12.5/30', '专注@12/30.25'), true)
  assert.equal(geometry('/rows/0/2', '专注@12.5/30', '别的@12.5/30'), false)
  // What is not a place or a size: words, colours, what has the focus, the Tab order.
  assert.equal(geometry('/words/color', 'rgb(32, 32, 37)', 'rgb(32, 32, 38)'), false)
  assert.equal(geometry('/button/tab', 0, -1), false)
  assert.equal(geometry('/ring', null, 1), false)
  assert.equal(geometry('/words/cursor', 'text', 'auto'), false)
})

test('报错的话说清是哪种：没登记、和登记的不一样、登记过时', () => {
  assert.equal(describe('light', { path: '/a', actual: 1, expected: 2, problem: 'unlisted' }), 'light/a: 1 ≠ 旧版 2')
  assert.equal(describe('dark', { path: '/a', actual: 1, expected: 2, listed: 3, problem: 'changed' }), 'dark/a: 1 ≠ 登记的 3（旧版 2）')
  assert.equal(describe('dark', { path: '/a', listed: 3, problem: 'stale' }), 'dark/a: 登记的是 3，实际和旧版一样：把这一条删掉')
})

test('批量登记：1 像素以内的归到一组，两套主题一样的写一次；手写的组原样留着，别的不登记', () => {
  const each = {
    light: [{ path: '/a/box/2', actual: 10.5, expected: 10 }, { path: '/a/color', actual: 'red', expected: 'blue' },
      { path: '/a/box/3', actual: 20, expected: 40 }, { path: '/only/light', actual: 1.5, expected: 1 }],
    dark: [{ path: '/a/box/2', actual: 10.5, expected: 10 }, { path: '/a/color', actual: 'red', expected: 'blue' }],
  }
  const byHand = [{ why: '手写', both: { '/a/color': 'red' } }]
  const old = { why: batchWhy, batch: true, both: { '/gone': 1 } }
  assert.deepEqual(listWithin(each, [...byHand, old]), [...byHand,
    { why: batchWhy, batch: true, both: { '/a/box/2': 10.5 }, light: { '/only/light': 1.5 } }])
  assert.deepEqual(listWithin({ light: [], dark: [] }, byHand), byHand)
})

// The lists in webkit-differences/, held against the old readings without a browser: every path
// listed reads otherwise than the old, and what was listed in batch is a place or a size within a
// pixel; anything further off is listed with its own reason.
const at = (old, path) => path.split('/').slice(1).reduce((value, key) => value?.[key], old)
test('清单里每一处都和旧版读数不同；批量登记的只有 1 像素以内的位置和大小', async () => {
  const folder = new URL('./ui-preview/webkit-differences/', import.meta.url)
  for (const file of existsSync(folder) ? readdirSync(folder) : []) {
    const check = file.replace(/\.json$/, ''), groups = await listed(check)
    assert.ok(nativeChecks.some(item => item.id.replace(/-\d+$/, '') === check), `${file} 没有对应的检查`)
    for (const theme of ['light', 'dark']) {
      const old = await oldOf(check, theme)
      for (const [path, { value, batch }] of registered(groups, theme)) {
        const before = at(old, path)
        assert.notDeepEqual(before === undefined ? missing : before, value, `${check} ${theme}${path} 和旧版一样`)
        if (batch) assert.ok(geometry(path, before, value), `${check} ${theme}${path} 超出 1 像素或不是位置大小，不能批量登记`)
      }
    }
  }
})

// #886: GitHub's Linux machines lay the page out with other fonts. What is read there otherwise than on a Mac is listed
// apart, and held to as exactly; what the Mac's list accounts for on Linux too is not listed again.
test('Linux 上读的：先按 Mac 的清单比，剩下的再按 Linux 自己的一份，都是一处不差才算过', () => {
  const read = [{ path: '/menu/box/2', actual: 118, expected: 121 }, { path: '/menu/ring', actual: undefined, expected: { outline: '2px' } },
    { path: '/menu/close/1', actual: 7, expected: 8 }]
  const left = fromMac(against(read, groups, 'light'))
  assert.deepEqual(left, [
    { path: '/menu/box/2', actual: 118, expected: 120.5 }, { path: '/menu/close/1', actual: 7, expected: 8 },
    { path: '/menu/words/text-rendering', actual: asOld, expected: 'auto' }])
  const linux = [{ why: '字不同', both: { '/menu/box/2': 118, '/menu/close/1': 7, '/menu/words/text-rendering': asOld } }]
  assert.deepEqual(against(left, linux, 'light'), [])
  assert.deepEqual(against(left.slice(1), linux, 'light').map(p => [p.path, p.problem]), [['/menu/box/2', 'stale']])
  assert.deepEqual(against([{ ...left[0], actual: 118.01 }, ...left.slice(1)], linux, 'light').map(p => p.problem), ['changed'])
  assert.deepEqual(against([...left, { path: '/menu/color', actual: 'red', expected: 'blue' }], linux, 'light').map(p => p.problem), ['unlisted'])
})

test('Linux 的清单由脚本从云端那次的结果写：字宽、焦点、文字渲染各归各的原因，别的说不出原因就不收', () => {
  const old = { menu: { focus: 'more', words: { 'text-rendering': 'optimizelegibility' }, rows: [['x', 'auto optimizelegibility']] } }
  const each = [
    { path: '/menu/box/2', actual: 120, expected: 120.5 }, { path: '/menu/box/3', actual: 182, expected: 190 },
    { path: '/menu/focus', actual: asOld, expected: 'body' }, { path: '/menu/words/text-rendering', actual: asOld, expected: 'auto' },
    { path: '/menu/rows/0/1', actual: asOld, expected: 'auto auto' },
  ]
  const { groups: made, left } = listLinux({ light: [...each, { path: '/only', actual: 2, expected: 1 }], dark: each }, { light: old, dark: old })
  assert.deepEqual(left, [])
  assert.deepEqual(made, [
    { why: reasons[0].why, batch: true, both: { '/menu/box/2': 120 }, light: { '/only': 2 } },
    { why: reasons[1].why, both: { '/menu/box/3': 182 } },
    { why: reasons[2].why, both: { '/menu/rows/0/1': asOld, '/menu/words/text-rendering': asOld } },
    { why: reasons[3].why, both: { '/menu/focus': asOld } }])
  const odd = [{ path: '/menu/box/1', actual: 40, expected: 20 }, { path: '/menu/words/text', actual: 'Exit', expected: '退出' },
    { path: '/menu/words/color', actual: 'red', expected: 'blue' }, { path: '/menu/open', actual: false, expected: true },
    { path: '/menu/hint', actual: undefined, expected: { box: [1, 2] } }]
  assert.deepEqual(listLinux({ light: odd, dark: [] }, { light: old, dark: old }).left.map(line => line.split(':')[0]),
    ['light/menu/box/1', 'light/menu/words/text', 'light/menu/words/color', 'light/menu/open', 'light/menu/hint'])
  // Looked into and given its reason, it is listed with the value read.
  const why = 'Linux 上滚一下的远近是系统定的', given = [{ why, is: ({ path }) => path.endsWith('/box/1') }]
  assert.deepEqual(listLinux({ light: odd.slice(0, 1), dark: [] }, { light: old, dark: old }, given),
    { groups: [{ why, light: { '/menu/box/1': 40 } }], left: [] })
})

test('Linux 的清单里每一处都和 Mac 上该读到的不同；算在字宽头上的只有位置和大小，差得再多也有个头', async () => {
  const folder = new URL('./ui-preview/linux-differences/', import.meta.url)
  for (const file of existsSync(folder) ? readdirSync(folder) : []) {
    const check = file.replace(/\.json$/, ''), own = await listed(check, 'linux'), macs = await listed(check)
    assert.ok(nativeChecks.some(item => item.id.replace(/-\d+$/, '') === check), `${file} 没有对应的检查`)
    for (const theme of ['light', 'dark']) {
      const old = await oldOf(check, theme), mac = registered(macs, theme)
      for (const [path, { value, why }] of registered(own, theme)) {
        const before = at(old, path) ?? missing, now = value === asOld ? before : value
        const wanted = mac.has(path) ? mac.get(path).value : before
        assert.notDeepEqual(now, wanted, `${check} ${theme}${path} 和 Mac 上一样`)
        const off = apart(path, wanted, now), most = { [reasons[0].why]: 1, [reasons[1].why]: farthest }[why]
        if (most) assert.ok(off !== null && off <= most, `${check} ${theme}${path} 差 ${off}，不能算在字宽头上`)
      }
    }
  }
})

// The two engines write some computed values differently for the same thing: WebKit's reading is
// written as Chromium writes it before it is compared. Real differences stay.
test('WebKit 对同一个值的不同写法先改成 Chromium 的写法：系统字体的名字、outline 三段的次序、行高的浮点尾数', () => {
  const chromium = { font: 'Inter, -apple-system, "system-ui", "Segoe UI", sans-serif', ring: { outline: 'rgb(45, 103, 210) solid 2px' },
    rows: [{ outline: 'rgb(31, 36, 48) none 3px' }], line: '19.2px', border: '0px none rgb(165, 171, 180)' }
  const webkit = { font: 'Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif', ring: { outline: '2px solid rgb(45, 103, 210)' },
    rows: [{ outline: '3px none rgb(31, 36, 48)' }], line: '19.200001px', border: '0px none rgb(165, 171, 180)' }
  assert.deepEqual(written(webkit), chromium)
  assert.deepEqual(written(chromium), chromium)
  // What differs in value stays different: another width, another height, another face; a border's
  // parts both write width first; numbers, and words that are not a font list, stay as read.
  assert.equal(written({ outline: '3px solid rgb(45, 103, 210)' }).outline, 'rgb(45, 103, 210) solid 3px')
  assert.equal(written('19.50001px'), '19.5px')
  assert.equal(written('Arial'), 'Arial')
  assert.equal(written('Segoe UI'), 'Segoe UI')
  assert.deepEqual(written([1.200001, null, true, 'auto', undefined]), [1.200001, null, true, 'auto', undefined])
})

test('登记读的是上一次的结果：整份的、或浅色深色两份合起来的；少一份、没走完都不登记（#886）', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'hicanvas-readings-'))
  const put = async (name, themes, error) => {
    await mkdir(join(folder, name), { recursive: true })
    await writeFile(join(folder, name, 'result.json'), JSON.stringify({ themes, refused: [], error }))
  }
  try {
    await assert.rejects(readResult(folder, 'navigation'), /没有 navigation/)
    await put('navigation-check-1-of-2', { light: { found: [1], actual: { rest: 1 } } })
    await assert.rejects(readResult(folder, 'navigation'), /没有 navigation/)
    await put('navigation-check-2-of-2', { light: { found: [3], actual: { open: 3 } }, dark: { found: [2], actual: { rest: 2 } } })
    assert.deepEqual(await readResult(folder, 'navigation'), { light: { found: [1, 3], actual: { rest: 1, open: 3 } },
      dark: { found: [2], actual: { rest: 2 } } })
    await put('toolbar-check', { light: { found: [] }, dark: { found: [] } }, 'Error: 页面没有准备好')
    await assert.rejects(readResult(folder, 'toolbar'), /没走完.*页面没有准备好/)
  } finally { await rm(folder, { recursive: true, force: true }) }
})
