import '../tools/test-sandbox.mjs'
import '../tools/renderer-test-fonts.mjs'
import { createHash } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createConversations } from './conversations.mjs'
import { createClipboardAssets } from './clipboard-assets.mjs'
import { encodeClipboardContent, decodeClipboardContent, MAX_CLIPBOARD_FILE_BYTES, MAX_CLIPBOARD_FILES } from '../engine/index.js'

const MB = 1024 * 1024

async function fixture(t) {
  const scratch = fileURLToPath(new URL('../.scratch/', import.meta.url))
  await mkdir(scratch, { recursive: true })
  const root = await mkdtemp(join(scratch, 'clipboard-assets-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = createConversations(root)
  const source = (await workspace.open({ title: '合成来源' })).id
  const target = (await workspace.open({ title: '合成目标' })).id
  const assets = await workspace.assetsDir(source)
  await mkdir(assets, { recursive: true })
  const base = `/c/${source}/assets/`
  const html = '<link rel="stylesheet" href="style.css"><script type="module" src="main.js"></script><img src="picture.png"><script src="https://public.example/lib.js"></script>'
  for (const [name, data] of Object.entries({ 'draft.html': html, 'style.css': 'body{background:url(picture.png)}', 'main.js': 'import "./dep.js"; import "external-lib"', 'dep.js': 'export const n=1', 'picture.png': Buffer.from([0, 1, 2, 3]) })) await writeFile(join(assets, name), data)
  const initial = await workspace.read(source)
  await workspace.submitCommands(source, initial.revision, 'fixture', () => [{ type: 'create_shape', id: 'shape:html', shapeType: 'embed', props: { w: 300, h: 200, url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` }, meta: { cowartHtmlDraft: true, cowartHtmlDraftAssetUrl: base + 'draft.html' } }])
  return { root, workspace, source, target, assets, base, api: createClipboardAssets(workspace) }
}
async function copy(f) {
  return f.api.copy(f.source, { ids: ['shape:html'], expectedRevision: (await f.workspace.read(f.source)).revision })
}
// The page's HTML, both in the shape and in its file.
async function page(f, html) {
  await writeFile(join(f.assets, 'draft.html'), html)
  const url = `data:text/html;base64,${Buffer.from(html).toString('base64')}`, { revision } = await f.workspace.read(f.source)
  await f.workspace.submitCommands(f.source, revision, 'fixture', () => [{ type: 'update', id: 'shape:html', changes: { props: { url } } }])
}
const pasted = result => Buffer.from(result.snapshot.store[result.results[0].rootIds[0]].props.url.split(',')[1], 'base64').toString()
async function files(f) { try { return await readdir(await f.workspace.assetsDir(f.target)) } catch (e) { if (e.code === 'ENOENT') return []; throw e } }
const paste = async (f, content, extra = {}) => f.api.paste(f.target, { expectedRevision: (await f.workspace.read(f.target)).revision, commands: [{ type: 'paste_content', content, ...extra }] }, 'ui:synthetic')

test('内部网页自包含打包HTML/CSS/模块和共享图片，来源删除后可粘贴；一次撤销移除全部新记录但保留文件', async t => {
  const f = await fixture(t), content = await copy(f)
  assert.equal(content.resources.length, 5)
  assert.equal(content.resources.filter(r => r.url.endsWith('picture.png')).length, 1)
  await rm(f.assets, { recursive: true })
  const before = await f.workspace.read(f.target)
  const result = await paste(f, content)
  const root = result.snapshot.store[result.results[0].rootIds[0]]
  assert.ok(root.meta.cowartHtmlDraftAssetUrl.startsWith(`/c/${f.target}/assets/`))
  assert.ok(!root.meta.cowartHtmlDraftAssetUrl.includes(f.source))
  const saved = await files(f)
  assert.equal(saved.length, 5)
  const directory = await f.workspace.assetsDir(f.target)
  const texts = await Promise.all(saved.filter(n => /\.(html|css|js)$/.test(n)).map(n => readFile(join(directory, n), 'utf8')))
  for (const text of texts) assert.ok(!text.includes(f.base))
  for (const text of texts.filter(text => /url\(|import|stylesheet/.test(text))) assert.ok(text.includes(`/c/${f.target}/assets/`), text)
  assert.ok(texts.some(text => text.includes('import "external-lib"')))
  const inline = Buffer.from(root.props.url.split(',')[1], 'base64').toString()
  assert.match(inline, new RegExp(`/c/${f.target}/assets/`))
  assert.ok(inline.includes('https://public.example/lib.js'))
  await f.workspace.undo(f.target, result.revision, 'ui:synthetic')
  assert.deepEqual((await f.workspace.read(f.target)).snapshot, before.snapshot)
  assert.deepEqual(await files(f), saved)
})

test('资源缺失、跨板路径、目录穿越、重复引用和未引用附件整包拒绝，目标与文件均不变', async t => {
  const f = await fixture(t), valid = await copy(f), before = await f.workspace.read(f.target)
  const cases = [
    c => c.resources.pop(),
    c => { c.resources[0].url = `/c/${f.target}/assets/secret.png` },
    c => { c.resources[0].url = f.base + '%2Fsecret.png' },
    c => c.resources.push(c.resources[0]),
    c => c.resources.push({ url: f.base + 'extra.png', mimeType: 'image/png', data: 'AQID' }),
    c => { c.resources.find(r => r.url.endsWith('.html')).mimeType = 'image/png' },
  ]
  for (const change of cases) {
    const content = structuredClone(valid); change(content)
    await assert.rejects(paste(f, content))
    assert.deepEqual(await f.workspace.read(f.target), before)
    assert.deepEqual(await files(f), [])
  }
})

test('来源符号链接不能读出画板，整个不给复制', async t => {
  const f = await fixture(t)
  const secret = join(f.root, 'secret.png'); await writeFile(secret, 'secret')
  await rm(join(f.assets, 'picture.png'))
  await symlink(secret, join(f.assets, 'picture.png'))
  await assert.rejects(copy(f), e => e.status === 403)
  assert.deepEqual(await files(f), [])
})

test('文件太多、内容本身放不下剪贴板时不给复制，说清楚分几次来', async t => {
  const f = await fixture(t), before = await f.workspace.read(f.target)
  await page(f, Array.from({ length: MAX_CLIPBOARD_FILES + 1 }, (_, i) => `<img src="${f.base}${i}.png">`).join(''))
  await assert.rejects(copy(f), e => e.status === 413 && /分几次/.test(e.message))
  // The page itself: its file alone too large, then together with the HTML in the shape.
  await page(f, 'x'.repeat(5 * MB))
  for (const size of [MAX_CLIPBOARD_FILE_BYTES + 1, 19.5 * MB]) {
    await writeFile(join(f.assets, 'draft.html'), Buffer.alloc(size, 'x'))
    await assert.rejects(copy(f), e => e.status === 413 && /分几次/.test(e.message))
  }
  assert.deepEqual(await f.workspace.read(f.target), before)
  assert.deepEqual(await files(f), [])
})

test('来源服务地址改变也能粘贴；外部base不带偏本机引用，外网脚本仍保持原地址', async t => {
  const f = await fixture(t), sourceOrigin = 'http://127.0.0.1:49001'
  const html = `<base href="https://public.example/base/"><img src="${sourceOrigin}${f.base}picture.png"><script src="library.js"></script>`
  await writeFile(join(f.assets, 'draft.html'), html)
  const state = await f.workspace.read(f.source)
  await f.workspace.submitCommands(f.source, state.revision, 'fixture', () => [{ type: 'update', id: 'shape:html', changes: { props: { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` } } }])
  const content = await f.api.copy(f.source, { ids: ['shape:html'], expectedRevision: (await f.workspace.read(f.source)).revision, parentOrigin: sourceOrigin })
  const result = await f.api.paste(f.target, { expectedRevision: (await f.workspace.read(f.target)).revision, parentOrigin: 'http://127.0.0.1:49002', commands: [{ type: 'paste_content', content }] }, 'ui:test')
  const root = result.snapshot.store[result.results[0].rootIds[0]]
  const finalHtml = Buffer.from(root.props.url.split(',')[1], 'base64').toString()
  assert.ok(!finalHtml.includes('49001'))
  assert.ok(finalHtml.includes('https://public.example/base/library.js'))
  assert.match(finalHtml, /<base href="\/">/)
  assert.ok(finalHtml.includes(`/c/${f.target}/assets/`))
})

test('百分号HTML、百分号base64和本机目录base都能枚举并迁移嵌套图片', async t => {
  const f = await fixture(t)
  const html = `<base href="${f.base}"><img src="picture.png">100% 中文`
  for (const url of [`data:text/html,${encodeURIComponent(html)}`, `data:text/html;charset=utf-8;base64,${encodeURIComponent(Buffer.from(html).toString('base64'))}`]) {
    const state = await f.workspace.read(f.source)
    await f.workspace.submitCommands(f.source, state.revision, 'fixture', () => [{ type: 'update', id: 'shape:html', changes: { props: { url }, meta: { cowartHtmlDraftAssetUrl: '' } } }])
    const content = await copy(f)
    assert.equal(content.resources.length, 1)
    const result = await paste(f, content)
    const final = Buffer.from(result.snapshot.store[result.results[0].rootIds[0]].props.url.split(',')[1], 'base64').toString()
    assert.ok(final.includes(`/c/${f.target}/assets/`))
    assert.ok(!final.includes(f.source))
    assert.ok(final.includes('100% 中文'))
  }
})

test('HTML内联模块保留import-map的bare名称，不读取同名本机文件', async t => {
  const f = await fixture(t)
  const html = '<script type="importmap">{"imports":{"external-lib":"https://public.example/lib.js"}}</script><script type="module">import "external-lib"; import "./dep.js"</script>'
  await writeFile(join(f.assets, 'draft.html'), html)
  const content = await copy(f)
  assert.equal(content.resources.length, 5)
  const result = await paste(f, content)
  const saved = await files(f), dir = await f.workspace.assetsDir(f.target)
  const file = saved.find(name => name.endsWith('draft.html'))
  const text = await readFile(join(dir, file), 'utf8')
  assert.ok(text.includes('import "external-lib"'))
  assert.ok(text.includes('https://public.example/lib.js'))
  assert.ok(text.includes(`/c/${f.target}/assets/`))
  assert.ok(result.results[0].rootIds.length)
})

test('版本冲突在落盘前拒绝；写完资源后命令被拒清掉本次文件，已有文件不碰', async t => {
  const f = await fixture(t), content = await copy(f)
  await assert.rejects(f.api.paste(f.target, { expectedRevision: 'stale', commands: [{ type: 'paste_content', content }] }, 'ui:test'), e => e.status === 409)
  assert.deepEqual(await files(f), [])
  const dir = await f.workspace.assetsDir(f.target)
  await mkdir(dir, { recursive: true }); await writeFile(join(dir, 'existing.png'), 'keep')
  const submit = f.workspace.submitCommands
  f.workspace.submitCommands = (id, revision, actor, prepare, options) => submit(id, revision, actor, prepare, { ...options, prepareResources: async (...args) => {
    await options.prepareResources(...args)
    assert.equal((await files(f)).length, 6, '故障注入在全部五份新文件写完之后')
    throw new Error('injected after files')
  } })
  const before = await f.workspace.read(f.target)
  await assert.rejects(paste(f, content), /injected after files/)
  assert.deepEqual(await files(f), ['existing.png'])
  assert.equal(await readFile(join(dir, 'existing.png'), 'utf8'), 'keep')
  assert.deepEqual(await f.workspace.read(f.target), before)
})

test('缺了文件的网页照样能复制，粘出来同样空着那几处；本来就缺的包里写明，没写明的照旧整包拒绝（#873）', async t => {
  const f = await fixture(t), wrong = `/c/${f.source}/assets/sub/wrong.png`
  await writeFile(join(f.assets, 'style.css'), 'body{background:url(away.png)}h1{background:url(picture.png)}')
  await page(f, `<link rel="stylesheet" href="style.css"><img src="picture.png"><img src="gone.png"><img src="${wrong}"><script src="lost.js"></script>`)
  const content = await copy(f)
  assert.deepEqual([...content.missing].sort(), [...['away.png', 'gone.png', 'lost.js'].map(name => f.base + name), wrong].sort())
  assert.deepEqual(content.resources.map(one => one.url.slice(f.base.length)).sort(), ['draft.html', 'picture.png', 'style.css'])
  for (const board of [f.target, f.source]) {
    const before = (await readdir(f.assets)).length, on = { ...f, target: board }, html = pasted(await paste(on, content)), saved = await files(on)
    assert.equal(saved.length - (board === f.source ? before : 0), 3)
    const asked = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1])
    assert.equal(asked.length, 5)
    for (const address of asked) assert.ok(address.startsWith(`/c/${board}/assets/`), address)
    const there = asked.map(address => saved.includes(decodeURIComponent(address.split('/').at(-1))))
    assert.deepEqual(there, [true, true, false, false, false], '缺的几处还是空着，也不会碰巧指到那块画板里别的文件')
  }
  const before = await f.workspace.read(f.target), kept = await files(f)
  for (const change of [
    c => { delete c.missing }, c => c.missing.pop(), c => c.missing.push(f.base + 'unnamed.png'), c => c.missing.push(f.base + 'picture.png'),
    c => c.missing.push(c.missing[0]), c => { c.missing = 'gone.png' }, c => c.resources.pop(),
  ]) {
    const broken = structuredClone(content); change(broken)
    await assert.rejects(paste(f, broken), `${change}`)
  }
  assert.deepEqual([await f.workspace.read(f.target), await files(f)], [before, kept])
})

test('别的画板的图跟着一起复制，写在脚本里的也算；它的网页、样式、脚本照旧拿不到（#873）', async t => {
  const f = await fixture(t), other = await f.workspace.assetsDir(f.target), first = await f.workspace.assetsDir('legacy'), from = `/c/${f.target}/assets/`
  await mkdir(other, { recursive: true }); await mkdir(first, { recursive: true })
  for (const name of ['photo.png', 'listed.png', 'theme.css', 'inner.html', 'app.js']) await writeFile(join(other, name), `its ${name}`)
  await writeFile(join(first, 'first.png'), 'its first.png')
  await page(f, `<link rel="stylesheet" href="${from}theme.css"><iframe src="${from}inner.html"></iframe><script src="${from}app.js"></script>
<img src="${from}photo.png"><img src="/assets/first.png"><img src="../../${f.target}/assets/listed.png"><script>const list=["${from}listed.png"]</script>`)
  const content = await copy(f)
  assert.deepEqual(content.resources.map(one => one.url).sort(), [f.base + 'draft.html', '/assets/first.png', `${from}listed.png`, `${from}photo.png`].sort())
  assert.deepEqual([...content.missing].sort(), ['app.js', 'inner.html', 'theme.css'].map(name => from + name))
  const html = pasted(await paste(f, content)), saved = await files(f)
  assert.doesNotMatch(html, /assets\/(?:theme|inner|app|photo|listed|first)/)
  for (const name of ['theme.css', 'inner.html', 'app.js', 'photo.png', 'first.png', 'listed.png']) {
    const [address] = html.match(new RegExp(`${from}[\\w-]+-${name}`)) ?? []
    assert.ok(address, `${name}: ${html}`)
    assert.equal(saved.includes(address.slice(from.length)), name.endsWith('.png'), name)
  }
  assert.match(html, new RegExp(`list=\\["${from}[\\w-]+-listed\\.png"\\]`))
  const sheet = structuredClone(content)
  sheet.resources.push({ url: sheet.missing.splice(sheet.missing.indexOf(`${from}theme.css`), 1)[0], mimeType: 'text/css; charset=utf-8', data: '' })
  await assert.rejects(paste(f, sheet), e => e.status === 403, '包里自称带着别的画板的样式也不收')
})

test('脚本里别的网站的地址、拼出来的地址一个字都不动；写全了是画板的图，包里少了照样拒绝（#873）', async t => {
  const f = await fixture(t)
  const script = ["a='https://example.com/assets/logo.png'", "b='//example.com/assets/logo.png'", "c=cdn+'/assets/logo.png'",
    'd=`${cdn}/assets/logo.png`', "e='/c/'+id+'/assets/logo.png'"].join(';')
  await page(f, `<script>${script}</script><script>const mine="${f.base}picture.png?v=2",gone="http://cowart.local${f.base}gone.png"</script>
<p data-later="${f.base}picture.png?a=1&amp;b=2">`)
  const content = await copy(f), html = pasted(await paste(f, content)), saved = await files(f)
  assert.deepEqual(content.missing, [f.base + 'gone.png'])
  assert.ok(html.includes(script), html)
  assert.match(html, new RegExp(`mine="/c/${f.target}/assets/[\\w-]+-picture\\.png\\?v=2",gone="/c/${f.target}/assets/[\\w-]+-gone\\.png"`))
  assert.match(html, /<p data-later="[^"]+-picture\.png\?a=1&amp;b=2">/)
  assert.deepEqual(saved.map(name => name.slice(37)).sort(), ['draft.html', 'picture.png'])
  for (const change of [c => { c.resources = c.resources.filter(one => !one.url.endsWith('picture.png')) }, c => { delete c.missing }]) {
    const broken = structuredClone(content); change(broken)
    await assert.rejects(paste(f, broken), /缺少/)
  }
  assert.deepEqual(await files(f), saved)
})

test('粘出来的网页里，跳到本页某处的链接、空着的地址照原样，不指向粘贴那一刻的文件（#873）', async t => {
  const f = await fixture(t), own = ['<a href="#end">', '<svg><use href="#mark"/></svg>', '<img src="">']
  await page(f, `${own.join('')}<img src="picture.png">`)
  const html = pasted(await paste(f, await copy(f)))
  for (const one of own) assert.ok(html.includes(one), `${one}：${html}`)
  assert.match(html, new RegExp(`<img src="/c/${f.target}/assets/[\\w-]+-picture\\.png">`))
})

test('图加起来到 1 MB 都整张装，再大就只记在哪；以前整张装的大图照样能贴（#959）', async t => {
  const f = await fixture(t), size = async (...weights) => {
    for (const [n, weight] of weights.entries()) await writeFile(join(f.assets, `own-${n}.png`), Buffer.alloc(weight, n + 1))
    await page(f, weights.map((_, n) => `<img src="own-${n}.png">`).join(''))
    const content = await copy(f)
    return { content, pictures: content.resources.filter(one => one.url.endsWith('.png')) }
  }
  for (const weights of [[MB], [MB / 2, MB / 2]]) {
    const { content, pictures } = await size(...weights)
    assert.deepEqual(pictures.map(one => Buffer.from(one.data, 'base64').length), weights)
    const elsewhere = await fixture(t)
    await paste(elsewhere, content)
    assert.equal((await files(elsewhere)).length, weights.length + 1, '换一台电脑也贴得上')
  }
  for (const weights of [[MB + 1], [MB / 2, MB / 2 + 1]]) {
    const { content, pictures } = await size(...weights)
    assert.deepEqual(pictures.map(one => [one.size, one.data]), weights.map(weight => [weight, undefined]))
    assert.ok(content.resources.find(one => one.url.endsWith('draft.html')).data, '网页本身总是整个带着')
  }
  // As the version before this one made it: three pictures of 3.6 MB whole.
  const { content, pictures } = await size(3.6 * MB, 3.6 * MB, 3.6 * MB), earlier = await fixture(t)
  for (const [n, one] of pictures.entries()) {
    delete one.size
    delete one.sha256
    one.data = Buffer.alloc(3.6 * MB, n + 1).toString('base64')
  }
  await paste(earlier, content)
  assert.equal((await files(earlier)).length, 4)
})

test('图太大放不进剪贴板时只记它们在哪，粘贴时由服务拷，原画板删了也行；原来的没了、变了整包拒绝（#873）', async t => {
  const f = await fixture(t), names = Array.from({ length: 7 }, (_, n) => `big-${n}.png`)
  for (const [n, name] of names.entries()) await writeFile(join(f.assets, name), Buffer.alloc(3.6 * MB, n + 1))
  await writeFile(join(f.assets, 'long.mp4'), Buffer.alloc(MAX_CLIPBOARD_FILE_BYTES + 1, 9))
  await page(f, [...names.map(name => `<img src="${name}">`), '<video src="long.mp4"></video>'].join(''))
  // As it goes over the clipboard: words only.
  const formats = encodeClipboardContent(await copy(f)), content = decodeClipboardContent(formats)
  assert.ok(formats['text/html'].length < 64 * 1024, String(formats['text/html'].length))
  const html = pasted(await paste(f, content)), saved = await files(f), dir = await f.workspace.assetsDir(f.target)
  assert.equal(saved.length, names.length + 2)
  for (const name of [...names, 'long.mp4']) {
    const file = saved.find(one => one.endsWith(name))
    assert.ok(html.includes(`/c/${f.target}/assets/${file}`))
    assert.ok((await readFile(join(dir, file))).equals(await readFile(join(f.assets, name))), name)
  }
  const before = await f.workspace.read(f.target), refused = async (change, sentence) => {
    const broken = structuredClone(content); await change(broken)
    await assert.rejects(paste(f, broken), sentence)
    assert.deepEqual([await f.workspace.read(f.target), await files(f)], [before, saved])
  }
  const big = c => c.resources.find(one => one.url.endsWith(names[3]))
  await refused(c => { big(c).sha256 = big(c).sha256.replace(/^./, one => one === '0' ? '1' : '0') }, /原来的文件/)
  await refused(c => { big(c).size++ }, /原来的文件/)
  await refused(c => Object.assign(big(c), { size: 5, sha256: createHash('sha256').digest('hex') }), /原来的文件/)
  await refused(c => {
    const html = c.resources.find(one => one.url.endsWith('draft.html')), bytes = Buffer.from(html.data, 'base64')
    delete html.data
    Object.assign(html, { size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') })
  }, /缺少/)
  await writeFile(join(f.assets, names[3]), Buffer.alloc(3.6 * MB, 99))
  await refused(() => {}, /原来的文件/)
  await rm(join(f.assets, names[3]))
  await refused(() => {}, /原来的文件/)
  // The very bytes, but out of the board.
  await writeFile(join(f.root, 'outside.png'), Buffer.alloc(3.6 * MB, 4))
  await symlink(join(f.root, 'outside.png'), join(f.assets, names[3]))
  await refused(() => {}, /原来的文件/)
  const elsewhere = await fixture(t)
  await assert.rejects(paste(elsewhere, content), /原来的文件/, '粘到另一台电脑上的 hiCanvas')
  assert.deepEqual(await files(elsewhere), [])
  // Cut, its board deleted, and only then pasted: a deleted board's files are kept.
  await rm(join(f.assets, names[3]))
  await writeFile(join(f.assets, names[3]), Buffer.alloc(3.6 * MB, 4))
  await f.workspace.remove(f.source, (await f.workspace.read(f.source)).revision)
  await paste(f, content)
  assert.equal((await files(f)).length, 2 * saved.length)
})
