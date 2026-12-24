import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundlePage, loadedByAddress, serveBundle, sharedBundle } from './page-bundle.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

async function project(files) {
  const folder = await mkdtemp(join(tmpdir(), 'page-bundle-'))
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, path)), { recursive: true })
    await writeFile(join(folder, path), text)
  }
  return folder
}
const small = {
  'page/index.html': '<!doctype html><script type="module" src="./main.jsx"></script>',
  'page/main.jsx': ["import './outer.css'", "import { count } from '../lib/count.js'", "import '/page/last.css'",
    'export const n = () => count.n', 'export const version = __VERSION__', "export const late = () => import('../lib/late.js')"].join('\n'),
  'page/outer.css': "@import './inner.css';\n.outer { color: red }",
  'page/inner.css': '.inner { color: blue }',
  'page/last.css': '.last { color: lime }',
  'lib/count.js': 'export const count = { n: 0 }',
  'lib/asked.js': "import { count } from './count.js'\nexport const add = () => ++count.n",
  'lib/late.js': "export const font = new URL('./files/a.woff2', import.meta.url).href\nexport const old = async () => (await import('old')).greet()",
  'node_modules/old/index.js': "module.exports = { greet: () => 'hello' }",
  'lib/unused.js': 'export const unused = 1',
}
// The page as a browser opens it, and then a module by its address, as a check's step does.
const opens = `const sheets = []
globalThis.document = { createElement: name => ({ name }), head: { append: sheet => sheets.push(sheet) } }
const page = await import('./page/main.js'), asked = await import('./lib/asked.js')
asked.add()
const { font, old } = await page.late()
console.log(JSON.stringify({ n: page.n(), version: page.version, font, old: await old(), sheets }))
`

test('页面打好包：按地址取的模块和页面用的是同一份，样式按先后进页面，旁边的字体、后来才取的包照样找得到', async () => {
  const folder = await project(small), out = await project({ 'package.json': '{"type":"module"}', 'open.js': opens })
  try {
    const change = { 'lib/count.js': text => text.replace('n: 0', 'n: 40') }
    const files = await bundlePage(folder, 'page/index.html', { also: ['lib/asked.js'], define: { __VERSION__: '"1.2"' }, change })
    assert.match(files.get('/page/index.html').text, /src="\/page\/main\.jsx"/, '在哪个地址打开页面，脚本都找得到')
    for (const [address, { text }] of files) {
      await mkdir(dirname(join(out, address)), { recursive: true })
      await writeFile(join(out, address), text)
    }
    const opened = spawnSync(process.execPath, [join(out, 'open.js')], { encoding: 'utf8' })
    assert.equal(opened.status, 0, opened.stderr)
    const { n, version, font, old, sheets } = JSON.parse(opened.stdout)
    assert.equal(n, 41, '换过内容的模块只有一份，按地址取的那个改的就是页面看到的')
    assert.equal(version, '1.2')
    assert.equal(new URL(font).pathname, '/lib/files/a.woff2')
    assert.equal(old, 'hello', '老式的包后来才取，名字也拿得到')
    assert.deepEqual(sheets.map(({ name, textContent }) => [name, [...textContent.matchAll(/\.(\w+) \{/g)].map(match => match[1])]),
      [['style', ['inner', 'outer']], ['style', ['last']]])
    assert.equal(files.get('/page/main.jsx'), files.get('/page/main.js'), '页面按源文件的名字要自己的脚本')
    const sources = new Set([...files.values()].flatMap(file => file.sources).filter(name => !name.startsWith('node_modules/')))
    assert.deepEqual([...sources].sort(),
      ['lib/asked.js', 'lib/count.js', 'lib/late.js', 'page/inner.css', 'page/last.css', 'page/main.jsx', 'page/outer.css'])
  } finally { for (const made of [folder, out]) await rm(made, { recursive: true, force: true }) }
})

test('打好包的页面按地址答：没打进去的脚本当场说清要加在哪，别的请求照常往后传', async () => {
  const folder = await project(small), noted = []
  try {
    const files = await bundlePage(folder, 'page/index.html', { also: ['lib/asked.js'], define: { __VERSION__: '""' } })
    const answer = serveBundle(files, 'page/index.html', { note: file => noted.push(...file.sources) })
    const ask = url => {
      const got = { passed: false }
      const response = { writeHead: (status, headers) => Object.assign(got, { status, headers }), end: text => { got.text = text } }
      answer({ url }, response, () => { got.passed = true })
      return got
    }
    assert.equal(ask('/?gallery=notes').text, files.get('/page/index.html').text)
    assert.equal(ask('/lib/asked.js').headers['content-type'], 'text/javascript; charset=utf-8')
    assert.ok(noted.includes('lib/asked.js') && !noted.includes('page/main.jsx'), '记下的只有页面要过的')
    const piece = [...files.keys()].find(address => address.startsWith('/@bundle/'))
    assert.match(ask(piece).headers['cache-control'], /immutable/)
    assert.equal(ask('/page/main.jsx').headers['cache-control'], 'no-cache')
    for (const url of ['/api/canvas?conversation=a', '/lib/files/a.woff2']) assert.equal(ask(url).passed, true, url)
    const said = [], { error } = console
    console.error = text => said.push(text)
    try {
      const refused = ask('/lib/unused.js')
      assert.equal(refused.status, 404)
      assert.match(refused.text, /\/lib\/unused\.js.*loadedByAddress/)
      assert.deepEqual(said, [refused.text])
    } finally { console.error = error }
  } finally { await rm(folder, { recursive: true, force: true }) }
})

test('同时跑的几项检查共用一份打好的页面：只打一次；换过内容的另算；先动手的那个没打成，后面的自己打', async () => {
  const folder = await project(small), kept = await project({}), made = []
  const given = who => ({ also: [], define: { __VERSION__: '""' }, change: { 'lib/count.js': text => { made.push(who); return text } } })
  const text = (files, page = 'index') => files.get(`/page/${page}.html`).text
  try {
    const all = await Promise.all(['甲', '乙', '丙'].map(who => sharedBundle(folder, 'page/index.html', given(who), { folder: kept })))
    assert.equal(made.length, 1, `打了几次包：${made.join('、')}`)
    const alone = await bundlePage(folder, 'page/index.html', given('自己'))
    for (const files of all) assert.deepEqual([...files], [...alone])
    const plain = await sharedBundle(folder, 'page/index.html', { ...given('不换'), change: {} }, { folder: kept })
    assert.equal(text(plain), text(alone))
    assert.equal(readdirSync(kept).filter(name => name.endsWith('.json')).length, 2, '换过内容的和没换的各存一份')
    await mkdir(join(kept, 'page~late.html+development.making'))
    await writeFile(join(folder, 'page/late.html'), small['page/index.html'])
    const own = await sharedBundle(folder, 'page/late.html', { ...given('等不到'), change: {} }, { folder: kept, wait: 100 })
    assert.equal(text(own, 'late'), text(alone))
  } finally { for (const gone of [folder, kept]) await rm(gone, { recursive: true, force: true }) }
})

test('页面按发布的样子打包，或按开发的样子，各存各的（#918）', async () => {
  const says = "export const built = process.env.NODE_ENV\nexport { which } from 'two'"
  const two = { exports: { production: './shipped.js', development: './own.js' } }
  const folder = await project({
    'page/index.html': small['page/index.html'], 'page/main.jsx': says, 'node_modules/two/package.json': JSON.stringify(two),
    'node_modules/two/shipped.js': "export const which = '发布'", 'node_modules/two/own.js': "export const which = '开发'",
    'kept/说明.txt': '',
  })
  const { HICANVAS_PAGES } = process.env, texts = []
  try {
    for (const pages of ['', 'shipped', '']) {
      process.env.HICANVAS_PAGES = pages
      texts.push((await sharedBundle(folder, 'page/index.html', { also: [] }, { folder: join(folder, 'kept') })).get('/page/main.js').text)
    }
  } finally {
    if (HICANVAS_PAGES === undefined) delete process.env.HICANVAS_PAGES
    else process.env.HICANVAS_PAGES = HICANVAS_PAGES
    await rm(folder, { recursive: true, force: true })
  }
  for (const [i, words] of [['"development"', '开发'], ['"production"', '发布'], ['"development"', '开发']].entries()) {
    for (const word of words) assert.ok(texts[i].includes(word), `第 ${i + 1} 次少了${word}：${texts[i]}`)
  }
})

test('要按改动挑检查时，服务进程一结束就写下页面用过哪些文件', async () => {
  const folder = await project({ 'files.txt': '' }), records = join(folder, 'page')
  try {
    const code = `import { serveBundle } from ${JSON.stringify(new URL('./page-bundle.mjs', import.meta.url).href)}
      const file = { text: '', type: 'text/javascript', sources: ['ui/index.js', 'ui/ui.css'] }
      serveBundle(new Map([['/a.js', file]]), 'index.html')({ url: '/a.js' }, { writeHead() {}, end() {} }, () => {})`
    const env = { ...process.env, HICANVAS_NATIVE_COVERAGE: records }
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env, encoding: 'utf8' })
    assert.equal(child.status, 0, child.stderr)
    const [page, started] = readdirSync(records).sort()
    assert.equal(page, `page-${started.slice('started-'.length)}-0.json`)
    assert.deepEqual(JSON.parse(readFileSync(join(records, page), 'utf8')),
      { scripts: [], lost: [], failures: [], content: 0, whole: ['ui/index.js', 'ui/ui.css'] })
  } finally { await rm(folder, { recursive: true, force: true }) }
})

test('检查按地址取的每个模块都在清单里，清单里的文件都还在', async () => {
  for (const name of loadedByAddress) assert.ok(existsSync(join(root, name)), `${name} 不在了，从清单里拿掉。`)
  // Wherever its address stands, not only inside `import('…')`: a check may keep it in a constant first.
  const asked = new Map(), quoted = /['"`]\/((?:renderer|model|engine|ui|content-channel|src|tools|server)\/[\w/.-]+\.js)['"`]/g
  for (const file of await readdir(join(root, 'tools'), { recursive: true })) {
    if (!/\.m?js$/.test(file) || file.endsWith('.test.mjs') || file.startsWith('perf')) continue
    const text = await readFile(join(root, 'tools', file), 'utf8')
    for (const [, address] of text.matchAll(quoted)) asked.set(address, file)
  }
  for (const known of ['renderer/index.js', 'tools/renderer-preview/theme-fixture.js', 'tools/renderer-preview/clip-pixel-mask.js']) {
    assert.ok(asked.has(known), `没有认出按地址取的 /${known}，扫描失效了。`)
  }
  for (const [address, file] of asked) assert.ok(loadedByAddress.includes(address), `${file} 按地址取 /${address}，清单里没有。`)
})
