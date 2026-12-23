import assert from 'node:assert/strict'

// The corners of the keyboard's ring as the system's WebKit draws them, which only the shell shows
// (#775: it gave an outline drawn inward the part's own corners, too round, where the computed
// styles read as they should, and Playwright's newer WebKit draws it right). Measured in the
// pixels of a snapshot, on a tool of the toolbar.
const TOOL = 'tools.hand' // not the tool in hand, whose tile is filled
// How far from where it should its colour may start, in points.
const OFF = 1.2

// The keys first (a modifier alone does not count), so the focus put on the tool is the keyboard's.
const FOCUS = `const tool = document.querySelector('[data-testid="' + id + '"]')
  tool.focus()
  await new Promise(done => setTimeout(done, 200))
  const box = tool.getBoundingClientRect(), token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const inset = parseFloat(token('--spacing-ui-tile-inset')), ring = parseFloat(token('--spacing-ui-focus-ring'))
  return { left: box.left + inset - ring / 2, top: box.top + inset - ring / 2, radius: parseFloat(token('--radius-ui-tool-tile')) + ring / 2,
    colour: token('--color-ui-focus'), inner: innerWidth }`

// Along the ring's outermost row of pixels, from the corner of its box: where its colour starts,
// and where a corner of \`radius\` would have it start.
const MEASURE = `const picture = new Image()
  picture.src = 'data:image/png;base64,' + png
  await picture.decode()
  const canvas = document.createElement('canvas'), scale = picture.width / at.inner
  canvas.width = picture.width; canvas.height = picture.height
  const context = canvas.getContext('2d')
  context.drawImage(picture, 0, 0)
  const pixel = (x, y) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3)
  context.fillStyle = at.colour
  context.fillRect(0, 0, 1, 1)
  const ring = pixel(0, 0), left = Math.round(at.left * scale), row = Math.round(at.top * scale)
  context.drawImage(picture, 0, 0)
  const ground = pixel(left - 1, row - 1), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const span = Math.ceil(at.radius * 2 * scale)
  let first = 0
  while (first < span && far(pixel(left + first, row), ring) > far(pixel(left + first, row), ground)) first++
  const down = 0.5 / scale
  return { scale, starts: first / scale, expected: at.radius - Math.sqrt(at.radius ** 2 - (at.radius - down) ** 2), ring, ground }`

export async function assertRing(shell) {
  await shell.press('\t', 48)
  // A Mac that is busy may get to the key after the focus is put, or draw the ring later: looked at again until it is
  // there, for some three seconds.
  let at, got
  for (let time = 0; time < 12; time++) {
    at = await shell.evaluate(FOCUS, { id: TOOL })
    const { png } = await shell.snapshot()
    got = await shell.evaluate(MEASURE, { png: png.toString('base64'), at })
    if (Math.abs(got.starts - got.expected) <= OFF) break
  }
  // One ring only: the app's own styles drew another round its settings button (#817).
  const second = await shell.evaluate(`document.querySelector('[data-testid="hicanvas.settings-button"]').focus()
    const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement)
    return { focus: document.activeElement.dataset.testid, outline: outlineStyle === 'none' ? 'none' : outlineStyle + ' ' + outlineWidth }`)
  await shell.evaluate('document.activeElement.blur()')
  assert.deepEqual(second, { focus: 'hicanvas.settings-button', outline: 'none' }, '「设置」按钮套了两圈（#817）')
  assert.ok(Math.abs(got.starts - got.expected) <= OFF, `键盘焦点圈的拐角半径不是 ${at.radius}px（#775）：${JSON.stringify(got)}`)
  return got
}
