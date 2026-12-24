import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { atom } from '@tldraw/state'
import { UiRoot } from '../ui/kit/index.js'
import { StudioUi } from '../ui/studio/index.js'
import { ago } from '../ui/studio/ago.js'
import { StudioLanguage } from '../ui/studio/language.js'
import { Look } from '../ui/studio/look.js'
import { Models } from '../ui/studio/settings-models.js'
import { studioText } from '../ui/studio/text.js'
import { studioTextEn } from '../ui/studio/text-en.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { noChinese } from './ui-english-render.mjs'

// #947: the studio's top left: the mark's menu, the board's name, the other boards and the windows. What each shows for
// what the host knows; what is pressed, the windows and their looks in a real page are studio-check's.
const known = value => ({ get: () => value, subscribe: () => () => {} })
const corner = (board, extra = {}) => ({
  boards: { ...known({ boards: [], loading: false, error: null, ...board }), currentId: 'a' }, models: known({ models: [] }),
  logo: 'mark.svg', connection: null, ...extra,
})
const draw = (f, app) => renderToStaticMarkup(h(StudioUi, { interaction: f.interaction, navigate: () => {}, attachMinimap: () => {}, app }))
const bar = markup => markup.slice(markup.indexOf('<header'), markup.indexOf('</header>'))
const names = markup => [...markup.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map(([, name]) => name)

test('左上角从左到右：标志菜单、画板名字、换画板；宿主没给这些时整块不出现', async () => {
  const f = await creationFixture()
  try {
    const top = bar(draw(f, corner({ name: '节气海报' })))
    assert.deepEqual(names(top), ['hiCanvas 菜单', '改画板名字', '换一块画板'])
    assert.match(top, /<img src="mark\.svg" alt=""/)
    assert.match(top, /<span class="st-cut">节气海报<\/span>/)
    assert.doesNotMatch(draw(f, null), /<header|st-top/)
  } finally { f.close() }
})

test('画板名字还不知道时写「画板」，也按不动；专注模式里左上角收起来', async () => {
  const f = await creationFixture()
  try {
    assert.match(bar(draw(f, corner({ name: null }))), /<button[^>]*disabled=""[^>]*aria-label="改画板名字"[^>]*><span class="st-cut">画板<\/span>/)
    f.interaction.setPreferences({ focusMode: true })
    assert.doesNotMatch(draw(f, corner({ name: '海报' })), /<header/)
  } finally { f.close() }
})

test('界面语言是英文时，左上角一个中文都没有；两张文字表的条目一样多、一一对得上', async () => {
  const f = await creationFixture({ language: 'en' })
  try {
    f.interaction.setPreferences({ language: 'en' })
    const top = bar(draw(f, corner({ name: 'Posters' })))
    assert.deepEqual(names(top), ['hiCanvas menu', 'Rename Board', 'Switch Board'])
    noChinese(top)
  } finally { f.close() }
  const keys = (table, at = '') => Object.entries(table).flatMap(([key, value]) => value && typeof value === 'object' ? keys(value, `${at}${key}.`)
    : [`${at}${key}:${typeof value}`])
  assert.deepEqual(keys(studioTextEn).sort(), keys(studioText).sort())
})

test('过去多久：不到一分钟是刚刚，一天以内按小时，再往前按日历数天，两个月以前写日期', () => {
  const now = new Date(2026, 11, 23, 9, 0).getTime(), minute = 6e4, hour = 60 * minute
  const said = back => ago(now - back, studioText.ago, now)
  assert.deepEqual([0, 20 * 1000, minute, 59 * minute, hour, 23 * hour].map(said), ['刚刚', '刚刚', '1 分钟前', '59 分钟前', '1 小时前', '23 小时前'])
  assert.equal(said(25 * hour), '昨天')
  assert.equal(said(34 * hour), '2 天前', '前天夜里，隔了不到两个整天也是两天前')
  assert.deepEqual([said(59 * 24 * hour), said(60 * 24 * hour)], ['59 天前', '2026 年 10 月 24 日'])
  assert.equal(ago(now + 5 * minute, studioText.ago, now), '刚刚', '钟走得不准，写成将来的也算刚刚')
  assert.deepEqual([5 * minute, 30 * hour, 61 * 24 * hour].map(back => ago(now - back, studioTextEn.ago, now)), ['5 min ago', 'Yesterday', 'Oct 23, 2026'])
})

test('画板小样：东西按它们合起来占的地方摆，画出去的线不画；图从小图取，还没有时先空着那一块', () => {
  const look = { count: 5, things: [
    { type: 'frame', x: -100, y: 0, w: 400, h: 200 }, { type: 'image', x: 0, y: 50, w: 100, h: 100, src: '/c/a/assets/one.png' },
    { type: 'geo', x: 200, y: 50, w: 100, h: 50, geo: 'ellipse', color: 'blue', fill: 'none' },
    { type: 'draw', x: -900, y: -900, w: 5000, h: 5000, color: 'red' },
  ] }
  const asked = [], hold = (src, points) => {
    asked.push([src, points])
    return { file: atom('file', null), letGo() {} }
  }
  const markup = renderToStaticMarkup(h(Look, { look, size: 200, theme: 'light', hold }))
  assert.match(markup, /--st-look-ratio:2"/)
  const things = [...markup.matchAll(/<i data-type="(\w+)"([^>]*)>/g)].map(([, type, rest]) => [type, rest])
  assert.deepEqual(things.map(([type]) => type), ['frame', 'image', 'geo'])
  assert.match(things[1][1], /left:25%;top:25%;width:25%;height:50%/)
  assert.doesNotMatch(things[1][1], /background-image/)
  assert.match(things[2][1], /data-round="true"/)
  assert.match(things[2][1], /--paint:#/)
  assert.doesNotMatch(things[2][1], /--fill/)
  assert.deepEqual(asked, [], '还没滚到眼前，图先不要')
  for (const none of [null, { count: 0, things: [] }, { count: 1, things: [look.things[3]] }]) {
    assert.equal(renderToStaticMarkup(h(Look, { look: none, size: 200, theme: 'light', hold })), '<span class="st-look" aria-hidden="true"></span>')
  }
})

test('模型：在用的那个标出来，别的能换上；没填密钥的提醒，装在本机的不用密钥；一个都没有时说清楚', () => {
  const model = (id, more) => ({
    id, name: `模型 ${id}`, protocol: 'openai-images', baseUrl: 'https://api.example.com/v1', model: 'image-1', hasApiKey: true, ...more,
  })
  const page = (state, language = 'zh-cn') => renderToStaticMarkup(h(UiRoot, {}, h(StudioLanguage.Provider, { value: language },
    h(Models, { models: { ...known({ models: [], activeModelId: null, loading: false, error: null, ...state }), refresh() {} } }))))
  const cards = page({ activeModelId: 'a', models: [
    model('a'), model('b', { hasApiKey: false }), model('c', { hasApiKey: false, baseUrl: 'http://127.0.0.1:8188/v1' }),
  ] }).split('class="st-model"').slice(1)
  assert.deepEqual(cards.map(card => ['正在用', '用这个', '没填密钥'].filter(words => card.includes(words))), [['正在用'], ['用这个', '没填密钥'], ['用这个']])
  assert.deepEqual(cards.map(card => card.includes('data-on')), [true, false, false])
  assert.match(cards[2], /image-1 · 127\.0\.0\.1:8188/)
  assert.match(page({}), /还没有模型/)
  assert.doesNotMatch(page({ loading: true }), /还没有模型/, '还没读出来不说没有')
  const failed = page({ error: new Error('读不到'), models: [model('a')] })
  assert.match(failed, /role="alert">读不到</)
  assert.match(failed, /模型 a/, '读不到新的，原来的还在')
  noChinese(page({ models: [model('b', { name: 'Work', hasApiKey: false })] }, 'en'))
})
