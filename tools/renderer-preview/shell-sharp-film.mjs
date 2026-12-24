import assert from 'node:assert/strict'
import { edgeShare } from './shell-sharp-drawn.mjs'

// #847: what a film shows and its play bar are as sharp zoomed in as at 100%, stopped and playing, though something
// moves in the film: on a board of its own, the film opened at 100% where it then shows whole once zoomed about the
// middle. The frame shows the stripes the checks of pages show, and the bar is measured by the icon of its button,
// 1 to 2 pixels from one colour to the other at its size, four or more magnified from 100%.
const wide = 160, high = 90, at = [100, 80]

// Zoomed four times about the middle of the window, as with two fingers.
export const zoomIn = it => it.shell.evaluate(`const board = document.querySelector('.hicanvas-new-editor-canvas')
    for (let step = 0; step < 18; step++) {
      const middle = { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 2 }
      board.dispatchEvent(new WheelEvent('wheel', { ...middle, ctrlKey: true, deltaY: -8 }))
      await new Promise(requestAnimationFrame)
    }`)

export async function filmSharp(it, { page, zoom, shoot, shootUntil, steepest }) {
  await it.next()
  const [width, height] = await it.shell.evaluate('return [innerWidth, innerHeight]')
  const [x, y] = [width, height].map((whole, i) => whole / 2 + (at[i] - whole / 2) / zoom)
  const { revision } = await it.api(`/api/canvas${it.board}`)
  const { shapeId } = await it.api(`/api/canvas/html${it.board}`, 'POST', { expectedRevision: revision, htmlContent: page,
    fileName: 'film.html', x, y, displayWidth: wide, displayHeight: high, avoidOverlap: false,
    shapeMeta: { cowartFilm: true, cowartFilmDuration: 3 } })
  assert.ok(shapeId, '影片没放上')
  const button = () => it.shell.evaluate(`const one = document.querySelector('[data-film-bar] button')
    return one && !one.disabled ? one.getAttribute('aria-label') : null`)
  await it.until(button, Boolean, '影片可以播', 60000)
  await zoomIn(it)
  const read = name => shootUntil(it, name, async shot => ({
    frame: await steepest(it, shot, shapeId, [wide * zoom, high * zoom]),
    icon: edgeShare(shot, await it.shell.evaluate(`return document.querySelector('[data-film-bar] button svg')
      .getBoundingClientRect().toJSON()`), '播放条图标'),
  }), ({ frame, icon }) => frame > 100 && icon > .5)
  const stopped = await read('film-stopped')
  const before = await button()
  await it.shell.evaluate(`document.querySelector('[data-film-bar] button').click()`)
  await it.until(button, label => label && label !== before, '影片播起来', 15000)
  const playing = await read('film-playing')
  for (const [when, { frame, icon }] of Object.entries({ 停着: stopped, 播着: playing })) {
    assert.ok(frame > 100, `影片${when}放大到 ${zoom} 倍后框里是糊的，边缘最陡处只有 ${frame}`)
    assert.ok(icon > .5, `影片${when}放大到 ${zoom} 倍后播放条是糊的：图标边缘最陡的一步只有深浅差的 ${icon}`)
  }
  return { stopped, playing }
}
