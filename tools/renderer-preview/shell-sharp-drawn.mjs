import assert from 'node:assert/strict'

// What is drawn over the board only while the pointer is at work, at four times (#878), for ./shell-sharp-steps.mjs:
// the box dragged out to choose with, the trails of the laser, the eraser and the scribble, the pale picture round a
// crop, and words being written. Drawn at the size they show, their edges take a pixel or two; magnified from 100%
// they take four or more.
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const TRAILS = ['marquee', 'laser', 'eraser', 'scribble'].map(kind => `[data-overlay-kind="${kind}"]`).join()

// In each row of `box` in the window: its steepest step from a pixel to the next, as a share of how far its darkest and
// its lightest are apart; averaged over the rows that show anything (`least` apart).
export function edgeShare(shot, { left, top, width, height }, what, least = 60) {
  const across = Math.floor((width - 4) * shot.scale), shares = []
  const light = at => shot.data[at] * .3 + shot.data[at + 1] * .59 + shot.data[at + 2] * .11
  for (let y = top + 2; y < top + height - 2; y += 1 / shot.scale) {
    const from = shot.at(left + 2, y), row = Array.from({ length: across }, (_, x) => light(from + x * 4))
    const range = Math.max(...row) - Math.min(...row)
    if (range > least) shares.push(Math.max(...row.slice(1).map((value, x) => Math.abs(value - row[x]))) / range)
  }
  assert.ok(shares.length > 20, `量不到${what}：它没画出来，或者不在窗口里`)
  return Math.round(shares.reduce((sum, share) => sum + share, 0) / shares.length * 100) / 100
}

// How many points wide the way is from the colour at `from` to that at `to`: the pixels between that have neither.
function between(shot, from, to, what) {
  const steps = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) * shot.scale)
  const line = Array.from({ length: steps + 1 }, (_, i) => {
    const at = shot.at(from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps)
    return [...shot.data.subarray(at, at + 3)]
  })
  const first = line[0], along = line.at(-1).map((value, channel) => value - first[channel])
  const long = along.reduce((sum, value) => sum + value * value, 0)
  assert.ok(long > 60, `量不到${what}：两边颜色一样 ${JSON.stringify([first, line.at(-1)])}`)
  // How far along the way from the one colour to the other each pixel is: 0 the one, 1 the other.
  const shares = line.map(one => one.reduce((sum, value, channel) => sum + (value - first[channel]) * along[channel], 0) / long)
  return shares.filter(share => Math.abs(share) > .15 && Math.abs(share - 1) > .15).length / shot.scale
}

export async function drawnForAMoment(it, { shoot, shootStill, shootUntil }) {
  const { shell, until } = it, count = selector => shell.evaluate(`return document.querySelectorAll('${selector}').length`)
  const boxOf = selector => shell.evaluate(`const { left, top, right, bottom, width, height } = document.querySelector('${selector}').getBoundingClientRect()
    return { left, top, right, bottom, width, height }`)
  // Empty board to begin on, below the picture on the right.
  await it.draw([{ type: 'delete', ids: ['shape:ground'] }])
  await until(() => count('[data-shape-id="shape:ground"]'), number => number === 0, '垫底的大块拿掉')
  const wide = await shell.evaluate('return innerWidth'), from = [wide - 480.5, 540.5], read = {}
  const drag = async (to, steps, held, look) => {
    // What the one before left on the same way fades out first.
    await until(() => count(TRAILS), number => number === 0, '前一样的框和笔迹消掉')
    await shell.mouse('move', ...from)
    await shell.mouse('down', ...from, held)
    for (let step = 1; step <= steps; step++) {
      await shell.mouse('drag', from[0] + (to[0] - from[0]) * step / steps, from[1] + (to[1] - from[1]) * step / steps, held)
      await pause(16)
    }
    try { await look(to) } finally { await shell.mouse('up', ...to, held) }
  }

  await drag([from[0] + 360, from[1] + 130], 12, {}, async () => {
    await until(() => count('[data-overlay-kind="marquee"]'), number => number === 1, '从空白处拖出框选的框')
    await pause(200)
    const shot = await shoot(it, 'brush'), { left, top, right, bottom } = await boxOf('[data-overlay-kind="marquee"]')
    const [x, y] = [(left + right) / 2, (top + bottom) / 2], line = 1
    // The line itself is one point wide.
    read.brush = Math.max(between(shot, [left + 9, y], [left - 9, y], '框的左边'), between(shot, [right - 9, y], [right + 9, y], '框的右边'),
      between(shot, [x, top + 9], [x, top - 9], '框的上边'), between(shot, [x, bottom - 9], [x, bottom + 9], '框的下边')) - line
  })
  // Held still, the scribble and the eraser leave a round dot under the pointer: from its middle up, out of it.
  // The laser's takes longest to fade, so it comes last: what follows is done elsewhere on the board.
  for (const [name, key, code, held] of [['eraser', 'e', 14, {}], ['scribble', 'v', 9, { modifiers: ['option'] }], ['laser', 'k', 40, {}]]) {
    await shell.press(key, code)
    await pause(200)
    await drag([from[0] + 360, from[1] + 60], 24, held, async ([x, y]) => {
      const shot = await shoot(it, name)
      read[name] = between(shot, [x, y], [x, y - 14], `${name} 的笔迹`)
    })
  }

  // Half of the striped picture cut away all round, and the crop opened: the stripes beside what is left are pale.
  const crop = { topLeft: { x: .25, y: .25 }, bottomRight: { x: .75, y: .75 } }
  await it.draw([{ type: 'update', id: 'shape:under', changes: { props: { w: 50, h: 50, crop } } }])
  await until(() => it.drawn('shape:under'), ([, , width]) => Math.round(width) === 200, '裁过的图画出来')
  await shell.press('v', 9)
  const under = await boxOf('[data-shape-id="shape:under"]')
  await shell.click(under.left + 100, under.top + 100, { count: 2 })
  await until(() => count('[data-overlay-kind="crop"] img'), number => number === 1, '双击裁过的图：外面露出整张淡图')
  const pale = { left: under.right + 12, top: under.top + 10, width: 80, height: 150 }
  read.crop = await shootUntil(it, 'crop', async shot => edgeShare(shot, pale, '裁剪时外面的淡图', 12), edge => edge > .5)
  await shell.press('Escape', 53)

  // Words, as they stand and then as they are being written.
  const { store } = (await it.api(`/api/canvas${it.board}`)).snapshot, picture = store['shape:over']
  await it.draw([{ type: 'create_shape', id: 'shape:words', shapeType: 'text', x: picture.x, y: picture.y + 120, props: { size: 'm' }, text: '写字' }])
  await until(() => count('[data-shape-id="shape:words"]'), number => number === 1, '文字画出来')
  // What the writing is held against, so with nothing left to come.
  const still = await shootStill(it, 'words'), words = await boxOf('[data-shape-id="shape:words"]')
  read.words = edgeShare(still, words, '文字')
  await shell.click(words.left + words.width / 2, words.top + words.height / 2, { count: 2 })
  await until(() => count('[data-canvas-input-owner="text-editing"]'), number => number === 1, '双击开始改字')
  read.writing = await shootUntil(it, 'writing', async shot => edgeShare(shot, words, '正在改的字'), edge => edge > read.words * .8)
  await shell.press('Escape', 53)
  return read
}
