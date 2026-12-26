import './test-sandbox.mjs'
import './renderer-test-fonts.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvasSnapshot } from '../model/index.js'
import { executeCanvasCommands } from '../engine/index.js'
import { renderCanvasExport } from '../renderer/index.js'
import { createExportScene } from '../renderer/export-scene.js'
import { captureEmbed, prepareExportMedia } from '../renderer/export-media.js'
import { bindContentChannel } from '../content-channel/index.js'
import { rasterFiles, animatedImage } from './renderer-preview/image-fixtures.js'
import { createExternalExportFixture } from './renderer-preview/export-fixture.js'

const captureShape = () => ({ id: 'shape:page', typeName: 'shape', type: 'embed', props: { w: 2, h: 2, url: 'data:text/html,synthetic' },
  meta: { cowartHtmlDraft: true } })
function channelPeer(shape) {
  const host = new EventTarget(), ports = [], src = 'http://synthetic/document.html'
  host.MessageChannel = MessageChannel
  host.ImageData = class ImageData { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
  const iframe = new EventTarget()
  iframe.ownerDocument = { defaultView: host, createElement: tag => tag === 'canvas'
    ? { width: 0, height: 0, getContext: () => ({ putImageData() {} }), toDataURL: () => 'data:image/png;base64,AA==' } : {} }
  iframe.isConnected = true
  iframe.getAttribute = () => src
  iframe.contentWindow = { postMessage(message, _origin, sent) {
    const port = sent[0], base = { protocol: message.protocol, instance: message.instance, generation: message.generation }
    ports.push(port)
    port.onmessage = event => {
      const data = event.data
      if (data.type === 'request' && data.command === 'capture') {
        port.postMessage({ ...base, type: 'capture-result', id: data.id, value: { width: 2, height: 2, pixels: new ArrayBuffer(16) } })
      }
    }
    port.start()
    port.postMessage({ ...base, type: 'ready' })
  } }
  const instanceId = 'a'.repeat(48)
  return { ports, iframe,
    bind: () => bindContentChannel(iframe, { instanceId, url: `http://${instanceId}.localhost:12345/document.html` }),
    options: { document: {}, instances: new Map([[shape.id, { node: iframe, src }]]), scale: 1, cleanups: [] },
  }
}

test('外链图片不请求或分配，输出占位和一条提示且固定快照不变', async () => {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', shapeType: 'image', id: 'shape:img' }]).snapshot
  snapshot.store['shape:img'].props.assetId = 'asset:external'
  snapshot.store['asset:external'] = { id: 'asset:external', typeName: 'asset', type: 'image', props: { src: 'https://example.invalid/private.png' } }
  const before = structuredClone(snapshot)
  let requested = false
  const result = await renderCanvasExport(snapshot, { format: 'svg', readAsset: () => { requested = true; throw new Error('不应读取') } })
  assert.equal(result.status, 'complete'); assert.equal(result.blockedResources, 1); assert.equal(result.failedResources, 0)
  assert.equal(result.warnings.length, 1); assert.match(result.warnings[0], /外部图片.*占位/)
  const xml = new TextDecoder().decode(result.bytes)
  assert.match(xml, /data-media-placeholder="image"/); assert.doesNotMatch(xml, /example\.invalid/)
  assert.equal(requested, false); assert.deepEqual(snapshot, before)
})

test('外网、其他本机端口和内网地址一律只占位，不借导出读取', async () => {
  const snapshot = createExternalExportFixture()
  let calls = 0
  for (const src of ['https://export-observation.example.invalid/image.png', 'http://127.0.0.1:9/private', 'http://[::1]:9/private', 'http://169.254.169.254/latest/meta-data/', '//export-observation.example.invalid/image.png', 'ftp://synthetic.invalid/image.png', 'file:///synthetic-private.png', 'https://cowart.local@synthetic.invalid/image.png', 'http://cowart.local/api/health']) {
    snapshot.store['asset:external-image'].props.src = src
    const result = await renderCanvasExport(snapshot, { format: 'svg', ids: ['shape:external-image'], readAsset() { calls++; throw new Error('禁止读取') } })
    assert.equal(result.status, 'complete'); assert.equal(result.blockedResources, 1); assert.equal(result.warnings.length, 1)
  }
  assert.equal(calls, 0)
})

test('书签外链预览和图标都不读取：图的位置留灰底，图标换成默认的，排版也见不到外链', async () => {
  const snapshot = createExternalExportFixture(), before = structuredClone(snapshot), previousFetch = globalThis.fetch
  let markup, assetCalls = 0, externalCalls = 0
  globalThis.fetch = async () => { externalCalls++; throw new Error('禁止外部请求') }
  const measureCard = (_doc, _host, text) => { markup = text; return { area: { x: 1, y: 1, right: 299, bottom: 200, kind: 'blank' }, copy: { x: 1, y: 200, right: 299, bottom: 319 }, icons: [{ kind: 'link', x: 13, y: 290, right: 28, bottom: 305 }], texts: [] } }
  try {
    const result = await renderCanvasExport(snapshot, { format: 'svg', ids: ['shape:external-card'], measureCard, readAsset() { assetCalls++; throw new Error('禁止素材请求') } })
    assert.equal(result.status, 'complete'); assert.equal(result.blockedResources, 2); assert.equal(result.warnings.length, 1)
    assert.match(markup, /data-bookmark-preview="blank"/); assert.match(markup, /data-bookmark-link-icon/); assert.doesNotMatch(markup, /<img/)
    const xml = new TextDecoder().decode(result.bytes)
    assert.match(xml, /data-bookmark-link-icon/); assert.doesNotMatch(xml, /<image|export-observation|https:/)
    assert.doesNotMatch(markup, /export-observation/)
    assert.equal(assetCalls, 0); assert.equal(externalCalls, 0); assert.deepEqual(snapshot, before)
  } finally { globalThis.fetch = previousFetch }
})

test('认不出网址的嵌入导出成和画面一样的卡片，认得出的外部嵌入仍然拒绝（#274）', async () => {
  const record = url => ({ id: 'shape:e', typeName: 'shape', type: 'embed', parentId: 'page:page', index: 'a1', x: 0, y: 0, rotation: 0, isLocked: false,
    opacity: 1, meta: {}, props: { w: 300, h: 200, url } })
  const embed = url => executeCanvasCommands(createCanvasSnapshot(), [{ type: 'put', record: record(url) }]).snapshot
  let measured = 0
  const measureCard = () => {
    measured++
    return { copy: { x: 1, y: 1, right: 299, bottom: 199 }, icons: [{ kind: 'link', x: 13, y: 170, right: 28, bottom: 185 }], texts: [] }
  }
  const result = await renderCanvasExport(embed('https://unknown.example.invalid/'), { format: 'svg', measureCard, readAsset() { throw new Error('禁止读取') } })
  const xml = new TextDecoder().decode(result.bytes)
  assert.equal(result.status, 'complete'); assert.equal(measured, 1)
  assert.match(xml, /data-bookmark-link-icon/); assert.doesNotMatch(xml, /<image|unknown\.example/)
  await assert.rejects(renderCanvasExport(embed('https://youtu.be/demo'), { format: 'svg', measureCard, document: {} }), /外部嵌入不提供隔离截图通道/)
  assert.equal(measured, 1)
})

test('书签的图和图标各自决定：读不到的图留灰底，读不到的图标只换图标，解不开的当作没有，取消照样取消', async () => {
  const cancelled = new AbortController()
  const doc = { createElement: name => name === 'img' ? { removeAttribute() {}, decode() { return new Promise((resolve, reject) => setTimeout(() => { if (/cancel/.test(this.src)) cancelled.abort(new Error('取消')); /good/.test(this.src) ? resolve() : reject(new Error('解不开')) })) }, naturalWidth: 2, naturalHeight: 2 } : { getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/png;base64,AA==' } }
  const area = text => text.match(/data-bookmark-preview="(\w+)"/)?.[1] ?? null, good = 'data:image/png;base64,good', broken = 'data:image/png;base64,broken'
  const prepare = async (image, favicon, signal = new AbortController().signal) => {
    const snapshot = createExternalExportFixture(), id = snapshot.store['shape:external-card'].props.assetId
    Object.assign(snapshot.store[id].props, { title: '标题', image, favicon })
    let markup
    const media = await prepareExportMedia(createExportScene(snapshot, { ids: ['shape:external-card'] }), { document: doc, host: null, signal, theme: 'light', scale: 1, cleanups: [], assets: { stats: {}, image: async src => src === 'outside' ? null : src }, measureCard: (_doc, _host, text) => { markup = text; return {} } })
    const { image: picture, favicon: icon } = media.get('shape:external-card')
    return [area(markup), Boolean(picture), Boolean(icon)]
  }
  assert.deepEqual(await prepare(good, good), ['image', true, true])
  assert.deepEqual(await prepare('outside', good), ['blank', false, true])
  assert.deepEqual(await prepare('', 'outside'), [null, false, false])
  assert.deepEqual(await prepare(broken, good), [null, false, true])
  assert.deepEqual(await prepare(good, broken), ['image', true, false])
  await assert.rejects(prepare('data:image/png;base64,cancel', good, cancelled.signal), /取消/)
})

test('字体等待中超时或取消不返回半文件，失败后下一次输出可正常完成', async () => {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', id: 'shape:t', shapeType: 'text', text: 'Hello 中文' }]).snapshot
  const before = structuredClone(snapshot), never = () => new Promise(() => {})
  await assert.rejects(renderCanvasExport(snapshot, { format: 'svg', timeout: 10, readAsset: never }), /期限/)
  const controller = new AbortController()
  const pending = renderCanvasExport(snapshot, { format: 'svg', signal: controller.signal, readAsset: never })
  controller.abort(new Error('Synthetic cancellation'))
  await assert.rejects(pending, /cancellation/)
  assert.deepEqual(snapshot, before)
  await assert.rejects(renderCanvasExport(snapshot, { format: 'svg', readAsset: async () => ({ type: 'font/woff2', bytes: new Uint8Array() }) }), error => /数据无效/.test(error.message) && error.failedResources === 1)
})

test('超大PNG头在创建任何浏览器节点前拒绝，超长响应立即取消body', async () => {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', shapeType: 'image', id: 'shape:img' }]).snapshot
  snapshot.store['shape:img'].props.assetId = 'asset:img'
  snapshot.store['asset:img'] = { id: 'asset:img', typeName: 'asset', type: 'image', props: { src: 'data:image/png;base64,iVBORw0KGgo=' } }
  const header = new Uint8Array(24), view = new DataView(header.buffer)
  header.set([137,80,78,71,13,10,26,10]); header.set([73,72,68,82],12); view.setUint32(16,100000);view.setUint32(20,100000)
  let allocations = 0
  await assert.rejects(renderCanvasExport(snapshot, { format: 'svg', document: { createElement() { allocations++ } }, readAsset: async () => ({ type: 'image/png', bytes: header }) }), /上限/)
  assert.equal(allocations, 0)
  const previous = globalThis.fetch
  let cancelled = false
  try {
    globalThis.fetch = async () => new Response(new ReadableStream({ cancel() { cancelled = true } }), { headers: { 'content-type': 'image/png', 'content-length': '64000001' } })
    await assert.rejects(renderCanvasExport(snapshot, { format: 'svg' }), /64MB/)
    assert.equal(cancelled, true)
  } finally { globalThis.fetch = previous }
})

test('已挂载视频等待画面期间换源或卸载必须失败，保持同一实例才输出', async () => {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', shapeType: 'video', id: 'shape:video' }]).snapshot
  snapshot.store['shape:video'].props.assetId = 'asset:video'
  snapshot.store['asset:video'] = { id: 'asset:video', typeName: 'asset', type: 'video', props: { src: '/assets/original.mp4' } }
  for (const change of ['source', 'disconnect', 'none']) {
    let src = '/assets/original.mp4', draws = 0
    const video = Object.assign(new EventTarget(), { isConnected: true, readyState: 1, videoWidth: 320, videoHeight: 180, currentTime: .5, paused: true,
      getAttribute: () => src, closest: () => ({ dataset: { shapeId: 'shape:video' } }) })
    const document = { createElement: () => ({ getContext: () => ({ drawImage() { draws++ } }), toDataURL: () => 'data:image/png;base64,AA==' }) }
    const task = renderCanvasExport(snapshot, { format: 'svg', host: { querySelectorAll: () => [video] }, document })
    if (change === 'source') src = '/assets/replacement.mp4'
    if (change === 'disconnect') video.isConnected = false
    video.readyState = 2; video.dispatchEvent(new Event('loadeddata'))
    if (change === 'none') { assert.equal((await task).status, 'complete'); assert.equal(draws, 1) }
    else { await assert.rejects(task, error => /更换/.test(error.message) && error.failedResources === 1); assert.equal(draws, 0) }
    assert.equal(video.currentTime, .5); assert.equal(video.paused, true)
  }
})

test('内容实例的释放请求或响应体卡住也有期限，原始输出失败仍可见', async () => {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', shapeType: 'embed', id: 'shape:page', props: { url: 'data:text/html,synthetic' }, meta: { cowartHtmlDraft: true } }]).snapshot
  const previousFetch = globalThis.fetch, previousLocation = globalThis.location
  globalThis.location = { origin: 'http://127.0.0.1:43300', search: '' }
  // The two ways a release can stall, at once: each instance made is told apart by its id, the first stalls before
  // its headers and the second in its body, and each has the same two seconds.
  const ids = ['a'.repeat(48), 'c'.repeat(48)], releases = new Map()
  let made = 0, timer
  globalThis.fetch = async (url, init = {}) => {
    if (url.startsWith('data:')) return new Response('synthetic')
    if (url === '/api/health') return Response.json({ contentHost: { port: 12345 } })
    if (init.method === 'POST') {
      const id = ids[made++]
      return Response.json({ id, url: `http://${id}.localhost:12345/document.html`, revokeToken: 'b'.repeat(48), leaseMs: 1800000 })
    }
    assert.equal(init.method, 'DELETE')
    const id = ids.find(one => init.body.includes(one)), release = { signal: init.signal, aborted: false }
    releases.set(id, release)
    release.signal.addEventListener('abort', () => { release.aborted = true }, { once: true })
    if (id === ids[0]) return new Promise(() => {})
    return { ok: true, json: () => new Promise(() => {}) }
  }
  try {
    const start = performance.now()
    const leaked = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('cleanup leaked')), 3500) })
    const document = { createElement() { throw new Error('Synthetic iframe setup failure') } }
    await Promise.all(ids.map(() => assert.rejects(Promise.race([renderCanvasExport(snapshot, { format: 'svg', document }), leaked]), /iframe setup failure/)))
    assert.equal(releases.size, 2)
    for (const release of releases.values()) { assert.ok(release.signal instanceof AbortSignal); assert.equal(release.aborted, true) }
    assert.ok(performance.now() - start < 3000)
  } finally { clearTimeout(timer); globalThis.fetch = previousFetch; globalThis.location = previousLocation }
})

test('网页框的通道晚一会儿才接上，图片照样导出', { timeout: 5000 }, async t => {
  const shape = captureShape(), peer = channelPeer(shape)
  let channel
  const binding = setTimeout(() => { channel = peer.bind() }, 20)
  t.after(() => { clearTimeout(binding); channel?.dispose(); for (const port of peer.ports) port.close() })
  const url = await captureEmbed(shape, { ...peer.options, signal: new AbortController().signal })
  assert.equal(url, 'data:image/png;base64,AA==')
})

test('网页框的通道一直没接上，到时限报原来的错', { timeout: 5000 }, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const shape = captureShape(), peer = channelPeer(shape)
  let settled = false
  const task = captureEmbed(shape, { ...peer.options, signal: new AbortController().signal })
  task.then(() => { settled = true }, () => { settled = true })
  const refused = assert.rejects(task, /隔离内容截图通道尚未就绪/)
  t.mock.timers.tick(2999)
  await Promise.resolve(); await Promise.resolve()
  assert.equal(settled, false)
  t.mock.timers.tick(1)
  await refused
  assert.equal(settled, true)
})

test('等通道期间取消，马上停下且不留定时器', { timeout: 5000 }, async () => {
  const shape = captureShape(), peer = channelPeer(shape), controller = new AbortController(), timers = new Set()
  const setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout
  globalThis.setTimeout = (fn, delay, ...args) => { const id = setTimer(fn, delay, ...args); timers.add(id); return id }
  globalThis.clearTimeout = id => { timers.delete(id); return clearTimer(id) }
  try {
    const task = captureEmbed(shape, { ...peer.options, signal: controller.signal })
    assert.equal(timers.size, 1)
    controller.abort(new Error('取消'))
    await assert.rejects(task, /取消/)
    assert.equal(timers.size, 0)
  } finally {
    globalThis.setTimeout = setTimer; globalThis.clearTimeout = clearTimer
    for (const port of peer.ports) port.close()
  }
})

test('正常PNG/JPEG/WebP/GIF/APNG/AVIF均可通过解码前的尺寸预检', async () => {
  const snapshot = executeCanvasCommands(createCanvasSnapshot(), [{ type: 'create_shape', shapeType: 'image', id: 'shape:img' }]).snapshot
  snapshot.store['shape:img'].props.assetId = 'asset:img'
  const files = { ...rasterFiles, gif: { mimeType: 'image/gif', base64: animatedImage.split(',')[1] } }
  for (const type of ['png', 'jpeg', 'webp', 'gif', 'apng', 'avif']) {
    const file = files[type]
    snapshot.store['asset:img'] = { id: 'asset:img', typeName: 'asset', type: 'image', props: { src: `data:${file.mimeType};base64,${file.base64}` } }
    let decodes = 0
    const document = { createElement: tag => tag === 'img'
      ? { naturalWidth: 320, naturalHeight: 180, async decode() { decodes++ }, removeAttribute() {} }
      : { getContext: () => ({ drawImage() {} }), toDataURL: () => 'data:image/png;base64,AA==' } }
    const result = await renderCanvasExport(snapshot, { document, format: 'svg' })
    assert.equal(result.status, 'complete', type); assert.equal(decodes, 1, type)
  }
})
