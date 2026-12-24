import assert from 'node:assert/strict'
import { selected, toBoard, until } from './host-window.mjs'

// A part of the window check (./host-check.mjs) on a board of its own (./host-window.mjs): copying, pasting and cutting
// in the product app (#404), and a pasted web address, which becomes a card with the page's title and picture (#410).
// A picture one pixel across, for a web page's preview.
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

export async function clipboard(it, report) {
  const { run, api, beside, press, writes } = it
  await it.open()
  await run(`(() => {
    window.__copied = null
    const write = async items => {
      const out = {}
      for (const item of items) for (const type of item.types) out[type] = await (await item.getType(type)).text()
      window.__copied = out
    }
    const writeText = async text => { window.__copied = { 'text/plain': text } }
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write, writeText } })
  })()`)
  press([401, 160])
  await until(() => beside('selection'), value => selected(value) === 'shape:b', '新编辑器选中第二个矩形')
  writes.splice(0)
  // Whether the page took the event (it then prevents the browser's own copy or paste). The
  // editor takes no clipboard action while its last one is still being saved (the board can
  // already have it before the window hears back), and a refused one changes nothing: the
  // event is sent again until it is taken, for at most two seconds (#466).
  const dispatch = (type, formats) => run(`(() => {
    const data = new DataTransfer()
    for (const [type, text] of Object.entries(${formats} || {})) data.setData(type, text)
    return !document.activeElement.dispatchEvent(new ClipboardEvent('${type}', { bubbles: true, cancelable: true, clipboardData: data }))
  })()`)
  const send = (type, formats) => until(() => dispatch(type, formats), Boolean, `窗口接下 ${type}`, 2000).catch(() => false)
  const seen = report.clipboard = { copyTaken: await send('copy', 'null') }
  seen.copied = Object.keys(await until(() => run('window.__copied'), Boolean, '复制写进剪贴板')).sort()
  seen.pasteTaken = await send('paste', 'window.__copied')
  const onBoard = async () => Object.values((await api('/api/canvas')).snapshot.store).filter(record => record.typeName === 'shape')
  seen.shapes = (await until(onBoard, list => list.length === 4, '粘贴存进本机服务')).length
  seen.writes = toBoard(writes.splice(0))
  // Cutting the pasted copy takes it away again; plain text from another app becomes a text.
  seen.cutTaken = await send('cut', 'null')
  seen.afterCut = (await until(onBoard, list => list.length === 3, '剪切存进本机服务')).length
  seen.cutWrites = toBoard(writes.splice(0))
  seen.textTaken = await send('paste', JSON.stringify({ 'text/plain': '别处的文字' }))
  const pasted = await until(onBoard, list => list.length === 4, '贴进别处的文字')
  seen.text = pasted.filter(shape => JSON.stringify(shape.props.richText ?? '').includes('别处的文字')).map(shape => shape.type)
  seen.textWrites = toBoard(writes.splice(0))
  // #404: copying writes the board's own and plain text to the clipboard; pasting it saves a copy through the paste route;
  // cutting the copy takes it away; plain text from another app becomes a text.
  assert.deepEqual(seen, {
    copyTaken: true, copied: ['text/html', 'text/plain'], pasteTaken: true, shapes: 4,
    writes: ['POST /api/canvas/clipboard/copy', 'POST /api/canvas/clipboard/paste'],
    cutTaken: true, afterCut: 3, cutWrites: ['POST /api/canvas/clipboard/copy', 'POST /api/canvas/operations'],
    textTaken: true, text: ['text'], textWrites: ['POST /api/canvas/clipboard/paste'],
  })

  // A pasted web address becomes a card that reads the page's title, description and picture
  // (#410). The page answers its own request for the page's preview, so no website is asked;
  // the picture is still saved with the board by the local service. The address's name can
  // never be looked up (.invalid): should that stand-in be missed, no website is reached either.
  await run(`(() => {
    const real = window.fetch
    window.fetch = (input, init) => {
      if (String(input) !== '/api/bookmark/preview') return real(input, init)
      const metadata = { title: '合成网页', description: '合成网页的描述', url: JSON.parse(init.body).url }
      const media = { image: { status: 'ready', dataUrl: 'data:image/png;base64,${PIXEL}' }, favicon: { status: 'absent' } }
      return Promise.resolve(new Response(JSON.stringify({ metadata, media, notices: [] }), { headers: { 'content-type': 'application/json' } }))
    }
  })()`)
  report.bookmark = { taken: await send('paste', JSON.stringify({ 'text/plain': 'https://hicanvas-check.invalid/' })) }
  const card = async () => {
    const store = (await api('/api/canvas')).snapshot.store
    const shape = Object.values(store).find(record => record.typeName === 'shape' && record.type === 'bookmark')
    return shape && { size: [shape.props.w, shape.props.h], ...store[shape.props.assetId]?.props }
  }
  const { title, description, image, favicon, size } = await until(card, value => value?.title === '合成网页', '书签补上标题和描述')
  const boardPicture = new RegExp(`^/c/${it.board}/assets/[\\w-]+-media-import-`)
  report.bookmark.card = { title, description, image: boardPicture.test(image), favicon, size }
  // Then the upload's pass is given back, which clears what the board did not take (#204).
  await until(() => toBoard(writes).length, n => n >= 5, '书签上传收尾')
  report.bookmark.writes = toBoard(writes.splice(0))
  // #410: a pasted web address's card gets the page's title, description and picture, the
  // picture saved with the board and the card grown to hold it (#204); the card goes in with the
  // paste, the picture is saved, then the details in one more write, and the upload's pass is
  // given back.
  assert.deepEqual(report.bookmark, {
    taken: true, card: { title: '合成网页', description: '合成网页的描述', image: true, favicon: '', size: [300, 320] },
    writes: ['POST /api/canvas/clipboard/paste', 'POST /api/canvas/reference', 'POST /api/canvas/reference', 'POST /api/canvas/operations',
      'POST /api/canvas/reference'],
  })
}
