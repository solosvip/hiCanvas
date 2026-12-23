import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Pause, Play, Volume2, VolumeX } from 'lucide'
import { FilmBar, filmBarLook, filmTime } from '../renderer/film-bar.js'
import { filmBarStyle } from '../renderer/film-bar-style.js'
import { creationFixture } from './creation-test-fixture.mjs'
import { atom } from '@tldraw/state'
import { Embed } from '../renderer/embed.js'

// The play bar under a film (#510, Cowart C22–C24), as the old app's on 2026-12-06 (its readings are
// held by the native film-bar check; here, what it shows for what the film says and what it writes).
const ready = { duration: 3, currentTime: 0, playing: false, muted: false, ready: true }
const unplayable = '影片缺少 CowartFilm 播放接口，且没有可控制的 HTML 媒体或 CSS 动画。请重新生成带播放接口的影片。'

test('时间写成分和秒：0:00、0:03、1:15，读不出来的当 0', () => {
  assert.deepEqual([0, 3.9, 75, 3599.5, Number.NaN, undefined].map(filmTime), ['0:00', '0:03', '1:15', '59:59', '0:00', '0:00'])
})

test('影片能放以前、编辑字时、锁定时整条变灰；名字、提示和旧版一样', () => {
  const look = filmBarLook(ready)
  assert.deepEqual(look, {
    play: { label: '播放影片', title: '播放影片', playing: false, disabled: false },
    progress: { max: 3, value: 0, played: 0, disabled: false }, time: '0:00 / 0:03',
    mute: { label: '静音影片', muted: false, disabled: false }, error: null,
  })
  const playing = filmBarLook({ ...ready, playing: true, currentTime: 1.5, muted: true })
  assert.deepEqual([playing.play.label, playing.play.title, playing.time, playing.mute.label, playing.mute.muted],
    ['暂停影片', '暂停影片', '0:01 / 0:03', '取消静音', true])
  const played = status => filmBarLook(status).progress.played
  assert.deepEqual([played({ ...ready, currentTime: 1.5 }), played({ ...ready, currentTime: 9 }), played({ ready: false })], [0.5, 1, 0],
    '深色下画到哪里：播放了多少，不超过整条，不知道多长时为 0')
  for (const [status, options] of [[{ ...ready, ready: false }, {}], [ready, { editing: true }], [ready, { locked: true }]]) {
    const off = filmBarLook(status, options)
    assert.deepEqual([off.play.disabled, off.progress.disabled, off.mute.disabled], [true, true, true], JSON.stringify(options))
  }
  // A film it cannot play: the reason is the play button's hint and a line below.
  const failed = filmBarLook({ duration: 3, currentTime: 0, playing: false, muted: false, ready: false, error: unplayable })
  assert.deepEqual([failed.play.title, failed.error, failed.play.disabled], [unplayable, unplayable, true])
  assert.equal(filmBarLook({ ready: false }).progress.max, 15, '还不知道多长时按 15 秒')
})

test('加载完以前就在：按钮灰着，读得出名字、图标和影片多长；按下是播放条自己的', () => {
  const markup = renderToStaticMarkup(createElement(FilmBar, { channel: null, duration: 3, muted: true, editing: false, locked: false, onMute() {} }))
  assert.match(markup, /^<div data-film-bar="" data-canvas-input-owner="film">/)
  assert.match(markup, /<button type="button" aria-label="播放影片" title="播放影片" disabled="">/)
  assert.match(markup, new RegExp('<input type="range" data-film-progress="" aria-label="影片进度" min="0" max="3" step="any" disabled=""'
    + ' style="--film-progress:0" value="0"/>'))
  assert.match(markup, /<span data-film-time="">0:00 \/ 0:03<\/span>/)
  assert.match(markup, /aria-label="取消静音" aria-pressed="true" disabled=""/, '记着静音的影片一打开就是静音')
  assert.ok(!/data-film-error/.test(markup))
  // Each icon by the last of its parts, which no other of the four has.
  const drawn = icon => {
    const [tag, values] = icon.at(-1)
    return markup.includes(`<${tag} ${Object.entries(values).map(([k, v]) => `${k}="${v}"`).join(' ')}`)
  }
  assert.deepEqual([Play, VolumeX, Pause, Volume2].map(drawn), [true, true, false, false])
})

// What the bar draws, with its own handlers on it: the component run inside a render, no window.
function drawnBar(props) {
  let element
  const Probe = () => { element = FilmBar(props); return null }
  renderToStaticMarkup(createElement(Probe))
  return element
}

test('按下播放键、进度条、声音键，按下的那个拿到焦点：空格和方向键归影片（#720）', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const bar = drawnBar({ channel: null, duration: 3, muted: false, editing: false, locked: false, onMute() {} }), focused = []
  const page = { activeElement: null }
  const made = (name, takes = true) => ({ name, dataset: {}, ownerDocument: page,
    focus(options) { focused.push([name, options]); if (takes) page.activeElement = this } })
  // The press lands on a control or on something drawn in it (an icon), or on the card itself.
  const press = (control, over = {}) => bar.props.onPointerDown({ button: 0, ctrlKey: false, ...over,
    target: { closest: selector => selector === 'button, input' ? control : null } })
  const [play, progress, mute] = ['play', 'progress', 'mute'].map(name => made(name))
  press(play)
  assert.deepEqual(focused, [], '等按下自己的事做完再拿：当场拿，会被画板拿走')
  t.mock.timers.tick(1)
  press(progress); press(mute); t.mock.timers.tick(1)
  assert.deepEqual(focused, ['play', 'progress', 'mute'].map(name => [name, { preventScroll: true }]))
  press(play, { button: 2 }); press(play, { button: 1 }); press(play, { ctrlKey: true }); press(null)
  t.mock.timers.tick(1)
  assert.equal(focused.length, 3, '右键（含按住 Control）开的是画板菜单，中键、按在空处也都不拿')

  // Marked while it has that focus, which the stylesheet leaves unringed: WebKit would ring it at the next key.
  assert.equal(mute.dataset.filmPressed, '')
  page.activeElement = mute
  bar.props.onBlur({ target: mute })
  assert.equal(mute.dataset.filmPressed, '', '切走窗口：控件还是焦点所在，记号留着')
  page.activeElement = play
  bar.props.onBlur({ target: mute })
  assert.equal(mute.dataset.filmPressed, undefined, '焦点去了别处：记号去掉，键盘再走回来照样画圈')
  const off = made('off', false)
  press(off); t.mock.timers.tick(1)
  assert.equal(off.dataset.filmPressed, undefined, '没拿到焦点（灰着的）不打记号')
  assert.match(filmBarStyle, /button:focus-visible:not\(\[data-film-pressed\]\) \{ outline:/)
})

// Drawn by the renderer below every film, before it has loaded too (its place then holds the words
// 内容加载中); not below a web page.
test('影片下面有播放条，加载完以前也有；网页没有', () => {
  const scene = { embedInteraction: atom('interaction', null), heldEmbeds: atom('held', []) }
  const shape = meta => ({
    id: 'shape:f', typeName: 'shape', type: 'embed', x: 0, y: 0, rotation: 0, opacity: 1, isLocked: false, parentId: 'page:p', index: 'a1',
    props: { w: 400, h: 225, url: '/c/b/assets/f.html' }, meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: '/c/b/assets/f.html', ...meta } })
  const film = renderToStaticMarkup(createElement(Embed, { shape: shape({ cowartFilm: true, cowartFilmDuration: 3 }), scene, theme: 'light' }))
  assert.match(film, /^<div style="position:relative;width:400px;height:225px"><div data-content-placeholder=""/)
  assert.match(film, /<div data-film-bar=""[^>]*>.*<span data-film-time="">0:00 \/ 0:03<\/span>/)
  const page = renderToStaticMarkup(createElement(Embed, { shape: shape({}), scene, theme: 'light' }))
  assert.ok(page.startsWith('<div data-content-placeholder=""') && !page.includes('data-film-bar'), page.slice(0, 80))
})

test('播放条的样式只用令牌；窄窗口不写时间', () => {
  const values = filmBarStyle.replace(/@media \(max-width: \d+px\)/, '').match(/:\s*[^;{}]+;/g)
  for (const value of values) assert.ok(!/#[0-9a-f]{3,8}\b|\b\d+(\.\d+)?px\b|rgba?\(/i.test(value), `写死了：${value}`)
  assert.match(filmBarStyle, /@media \(max-width: 600px\) \{\n {2}\[data-film-time\] \{ display: none; \}/)
})

// The browser's own thumb is a white knob on a Mac's WebKit, hardly seen on the white card (#815).
test('进度条的圆点自己画、用进度色：浅色深色都不交给浏览器（#815）', () => {
  assert.match(filmBarStyle, /\n\[data-film-progress\] \{[^}]*appearance: none;[^}]*--film-played: var\(--color-film-bar-progress\);/)
  assert.match(filmBarStyle, /\n\[data-film-progress\]::-webkit-slider-thumb \{[^}]*appearance: none;[^}]*background: var\(--film-played\) content-box;/)
  // Its box as wide as the thumb, not the 16 it stands in: it travels end to end as the old one's.
  assert.match(filmBarStyle, /\n\[data-film-progress\]::-webkit-slider-thumb \{[^}]*width: var\(--spacing-film-bar-thumb\);/)
})

// The film's sound written from its bar: kept with it as the old one's (cowartFilmMuted), one step to
// undo, what is chosen left be; a film locked or already so, nothing.
const film = (id, x, meta = {}) => ({
  type: 'create_shape', id, shapeType: 'embed', x, y: 100, props: { w: 400, h: 225, url: 'data:text/html,<p>a</p>' },
  meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: `/assets/${id.slice(6)}.html`, cowartFilm: true, cowartFilmDuration: 3, ...meta },
})

test('静音写进影片自己的记录，一步撤销；不改选中；锁着的、已经是这样的不写', async () => {
  const f = await creationFixture({ commands: [film('shape:film', 100), film('shape:locked', 600), film('shape:page', 1100, { cowartFilm: false })] })
  try {
    await f.session.commitCommands([{ type: 'update', id: 'shape:locked', changes: { isLocked: true } }])
    const chosen = f.interaction.state.get().selectedIds
    assert.equal(await f.interaction.embed({ type: 'film-mute', id: 'shape:film', muted: true }), true)
    assert.equal(f.current().store['shape:film'].meta.cowartFilmMuted, true)
    assert.equal(f.current().store['shape:film'].meta.cowartFilmDuration, 3, '别的记录照旧')
    assert.deepEqual(f.interaction.state.get().selectedIds, chosen)
    const commits = f.commits.length
    for (const value of [{ id: 'shape:film', muted: true }, { id: 'shape:locked', muted: true }, { id: 'shape:page', muted: true },
      { id: 'shape:gone', muted: true }, { id: 'shape:film', muted: 'yes' }]) {
      assert.equal(await f.interaction.embed({ type: 'film-mute', ...value }), false, JSON.stringify(value))
    }
    assert.equal(f.commits.length, commits)
    await f.interaction.undo()
    assert.equal(f.current().store['shape:film'].meta.cowartFilmMuted, undefined)
  } finally { f.close() }
})

test('本机服务不收这次静音：说出来，不抛给播放条', async () => {
  const f = await creationFixture({
    commands: [film('shape:film', 100)],
    beforeCommit: request => { if (request.commands[0].changes?.meta) throw Object.assign(new Error('Synthetic refusal'), { code: 'conflict' }) },
  })
  try {
    assert.equal(await f.interaction.embed({ type: 'film-mute', id: 'shape:film', muted: true }), false)
    assert.ok(f.interaction.state.get().lastError, '说出来')
    assert.equal(f.current().store['shape:film'].meta.cowartFilmMuted, undefined)
  } finally { f.close() }
})
