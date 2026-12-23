import '../tools/test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createContentAssets } from './content-assets.mjs'
import { createContentHost } from './content-host.mjs'
import { unembedPictures } from './embedded-pictures.mjs'

// #859: what a page shown on a board gets of the boards' files, from the content host as the service sets it up.
// Two boards and the first one, 'legacy', whose addresses name no board.
const MB = 1024 * 1024
async function boards(t, limits) {
  const scratch = fileURLToPath(new URL('../.scratch/', import.meta.url))
  await mkdir(scratch, { recursive: true })
  const root = await mkdtemp(join(scratch, 'page-pictures-')), folder = id => id === 'legacy' ? root : join(root, 'conversations', id)
  const workspace = {
    async storageFor(id) {
      if (!['legacy', 'one', 'two'].includes(id)) throw Object.assign(new Error('no such board'), { status: 404 })
      return { canvasDir: folder(id) }
    },
  }
  const host = createContentHost({ prepare: createContentAssets(workspace, { shown: true, onDisk: true, maxFiles: 1000 }), ...limits })
  t.after(async () => { await host.close(); await rm(root, { recursive: true, force: true }) })
  return {
    workspace,
    // A file of a board, `bytes` or a length of nothing (the disk keeps none of it).
    async write(id, name, bytes) {
      const path = join(folder(id), name)
      await mkdir(join(path, '..'), { recursive: true })
      if (typeof bytes !== 'number') return writeFile(path, bytes)
      await writeFile(path, 'big')
      await truncate(path, bytes)
    },
    remove: (id, name) => rm(join(folder(id), name)),
    show: (html, options) => host.register({ html, parentOrigin: 'http://127.0.0.1:43218', conversationId: 'one', ...options }),
  }
}
const get = (page, path, { method = 'GET', headers } = {}) => new Promise((resolve, reject) => {
  const url = new URL(path, page.url)
  http.request({ hostname: '127.0.0.1', port: url.port, path: url.pathname, method, headers: { host: url.host, ...headers }, agent: false }, response => {
    const chunks = []
    response.on('data', chunk => chunks.push(chunk))
    response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }))
  }).on('error', reject).end()
})
const statuses = async (page, paths) =>
  Object.fromEntries(await Promise.all(paths.map(async path => [path, (await get(page, path, { method: 'HEAD' })).status])))

test('网页里的图再大再多都开得开：从磁盘边读边发，不占内存那份上限', async t => {
  const on = await boards(t, { maxTotalBytes: MB }), paths = Array.from({ length: 12 }, (_, n) => `/c/one/assets/${n}.png`)
  for (const path of paths) await on.write('one', `assets/${path.split('/').pop()}`, 4 * MB)
  await on.write('one', 'assets/huge.png', 25 * MB)
  const page = await on.show([...paths, '/c/one/assets/huge.png'].map(path => `<img src="${path}">`).join(''))
  assert.deepEqual(await statuses(page, paths), Object.fromEntries(paths.map(path => [path, 200])))
  const whole = await get(page, paths[0]), huge = await get(page, '/c/one/assets/huge.png', { method: 'HEAD' })
  assert.deepEqual([whole.body.length, whole.body.subarray(0, 3).toString(), whole.headers['content-type']], [4 * MB, 'big', 'image/png'])
  assert.deepEqual([huge.status, huge.headers['content-length']], [200, String(25 * MB)])
})

test('缺了图、样式、脚本、字体，或地址写错了，网页照样开，只是缺的那个没有；后来删掉的也一样', async t => {
  const on = await boards(t)
  await on.write('one', 'assets/here.png', 'png')
  await on.write('one', 'assets/later.png', 'png')
  const page = await on.show(`<link rel="stylesheet" href="gone.css"><style>@font-face{font-family:x;src:url(gone.woff2)}</style><script src="gone.js"></script>
    <img src="here.png"><img src="later.png"><img src="/c/one/assets/gone.png"><img src="/assets/images/logo.png"><img src="/c/three/assets/a.png">`,
  { sourceUrl: '/c/one/assets/page.html' })
  assert.equal((await get(page, page.url)).status, 200)
  assert.deepEqual(await statuses(page, ['/c/one/assets/here.png', '/c/one/assets/later.png', '/c/one/assets/gone.css', '/c/one/assets/gone.woff2',
    '/c/one/assets/gone.js', '/c/one/assets/gone.png', '/assets/images/logo.png', '/c/three/assets/a.png']), {
    '/c/one/assets/here.png': 200, '/c/one/assets/later.png': 200, '/c/one/assets/gone.css': 404, '/c/one/assets/gone.woff2': 404,
    '/c/one/assets/gone.js': 404, '/c/one/assets/gone.png': 404, '/assets/images/logo.png': 404, '/c/three/assets/a.png': 404,
  })
  await on.remove('one', 'assets/later.png')
  assert.deepEqual(await statuses(page, ['/c/one/assets/later.png', '/c/one/assets/here.png']),
    { '/c/one/assets/later.png': 404, '/c/one/assets/here.png': 200 })
})

test('写在脚本里的图片：地址写全了的给，拼出来的不猜；带不带旧的虚拟域名都认', async t => {
  const on = await boards(t)
  for (const name of ['full', 'virtual', 'data', 'service', 'pieced', 'elsewhere']) await on.write('one', `assets/${name}.png`, name)
  const page = await on.show(`<div data-later="/c/one/assets/data.png?v=2"></div><script>
    const one = new Image(); one.src = '/c/one/assets/full.png'
    const two = { cover: "http://cowart.local/c/one/assets/virtual.png" }
    const three = '/c/' + 'one' + '/assets/' + 'pieced' + '.png', four = 'http://127.0.0.1:43218/c/one/assets/service.png'
    const five = ['https://example.com/c/one/assets/elsewhere.png', cdn + 'x/c/one/assets/elsewhere.png']</script>`)
  assert.deepEqual(await statuses(page, ['full', 'virtual', 'data', 'service', 'pieced', 'elsewhere'].map(name => `/c/one/assets/${name}.png`)), {
    '/c/one/assets/full.png': 200, '/c/one/assets/virtual.png': 200, '/c/one/assets/data.png': 200, '/c/one/assets/service.png': 200,
    '/c/one/assets/pieced.png': 404, '/c/one/assets/elsewhere.png': 404,
  }, '别的网站的地址，尾巴像画板的图也不算（#873）')
  const body = (await get(page, page.url)).body.toString()
  assert.match(body, /cover: "\/c\/one\/assets\/virtual\.png"/, '旧的虚拟域名换成网页打得开的')
  assert.match(body, /four = '\/c\/one\/assets\/service\.png'/)
  assert.match(body, /five = \['https:\/\/example\.com\/c\/one\/assets\/elsewhere\.png'/)
})

// 按标注生成网页 asks the Agent to put a page's pictures in the first board's page folder, by addresses without a board;
// a page pasted from another board still names that board in its scripts.
test('别的画板：写全了地址的图片照样显示；网页、样式、脚本、字体、影片照旧拿不到，没写到的图也拿不到', async t => {
  const on = await boards(t), own = name => `/c/two/assets/${name}`
  for (const name of ['shown.png', 'script.webp', 'unnamed.png', 'page.html', 'sheet.css', 'code.js', 'font.woff2', 'film.mp4']) {
    await on.write('two', `assets/${name}`, name)
  }
  await on.write('legacy', 'pages/page1/assets/photo.jpg', 'photo')
  const page = await on.show(`<link rel="stylesheet" href="${own('sheet.css')}"><script src="${own('code.js')}"></script>
    <style>@font-face{font-family:x;src:url(${own('font.woff2')})}</style><iframe src="${own('page.html')}"></iframe><video src="${own('film.mp4')}"></video>
    <img src="${own('shown.png')}"><img src="/page-assets/page1/photo.jpg"><img src="../../two/assets/unnamed.png">
    <script>new Image().src='${own('script.webp')}'</script>`, { sourceUrl: '/c/one/assets/page.html' })
  assert.deepEqual(await statuses(page, [...['shown.png', 'script.webp', 'unnamed.png', 'page.html', 'sheet.css', 'code.js', 'font.woff2', 'film.mp4'].map(own),
    '/page-assets/page1/photo.jpg']), {
    [own('shown.png')]: 200, [own('script.webp')]: 200, [own('unnamed.png')]: 404, [own('page.html')]: 404, [own('sheet.css')]: 404, [own('code.js')]: 404,
    [own('font.woff2')]: 404, [own('film.mp4')]: 404, '/page-assets/page1/photo.jpg': 200,
  })
  assert.equal((await get(page, own('shown.png'))).body.toString(), 'shown.png')
})

test('网页里的影片分段给，播放器才拖得动；只问大小时不发内容', async t => {
  const on = await boards(t), path = '/c/one/assets/film.mp4'
  await on.write('one', 'assets/film.mp4', '0123456789')
  const page = await on.show(`<video src="${path}"></video>`)
  const part = async range => {
    const { status, headers, body } = await get(page, path, { headers: { range } })
    return [status, headers['content-range'], body.toString()]
  }
  assert.deepEqual(await part('bytes=2-5'), [206, 'bytes 2-5/10', '2345'])
  assert.deepEqual(await part('bytes=7-'), [206, 'bytes 7-9/10', '789'])
  assert.deepEqual(await part('bytes=-3'), [206, 'bytes 7-9/10', '789'])
  assert.deepEqual(await part('bytes=10-'), [416, 'bytes */10', ''])
  const head = await get(page, path, { method: 'HEAD' })
  assert.deepEqual([head.status, head.headers['content-length'], head.headers['accept-ranges'], head.body.length], [200, '10', 'bytes', 0])
})

test('导出影片用的那份，图片浏览器可以自己留着；平时显示的不留，地址每次都是新的，留了只占磁盘', async t => {
  const on = await boards(t)
  await on.write('one', 'assets/a.png', 'a')
  const html = '<img src="/c/one/assets/a.png">'
  for (const [forExport, kept] of [[true, 'private, max-age=86400, immutable'], [undefined, 'no-store'], ['yes', 'no-store']]) {
    const page = await on.show(html, { forExport })
    assert.equal((await get(page, '/c/one/assets/a.png')).headers['cache-control'], kept)
  }
})
test('以前改字时被写死在网页里的图：和画板里哪个文件一模一样的换回地址，认不出的不动', async t => {
  const on = await boards(t), data = (bytes, type = 'png') => `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`
  await on.write('one', 'assets/1-图 a.png', 'picture one')
  await on.write('one', 'assets/2.png', 'picture two')
  await on.write('two', 'assets/3.png', 'other board')
  await on.write('legacy', 'pages/page1/assets/photo.jpg', 'photo')
  const page = (a, b, c) => `<style>.x{background:url("${a}")}</style><img src="${a}"><img src="${b}"><img src="${c}"><img src="data:image/svg+xml,%3Csvg%3E">`
  const unknown = data('picture twO')
  assert.equal(await unembedPictures(on.workspace, 'one', page(data('picture one'), data('photo', 'jpeg'), unknown)),
    page(`/c/one/assets/${encodeURIComponent('1-图 a.png')}`, '/page-assets/page1/photo.jpg', unknown))
  const other = page(data('other board'), unknown, unknown)
  assert.equal(await unembedPictures(on.workspace, 'one', other), other, '只在自己这块画板和没写画板的老地址里找')
  assert.equal(await unembedPictures(on.workspace, 'legacy', data('photo', 'jpeg')), '/page-assets/page1/photo.jpg')
  assert.equal(await unembedPictures(on.workspace, 'one', undefined), undefined, '没有内容的交给后面说')
})
