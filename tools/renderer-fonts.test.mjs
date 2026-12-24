import './test-sandbox.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, readdir, rm, cp, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { build } from 'vite'
import { build as bundle } from 'esbuild'
import config from '../vite.config.js'
import { canvasFontFaces, canvasFontFamily } from '../renderer/fonts/manifest.js'
import { prepareCanvasFonts } from '../renderer/fonts/prepare.js'
import { canvasFontStyle } from '../renderer/font-families.js'
import { checkTextCalibration } from '../renderer/fonts/calibration.js'
import { variableReference } from './renderer-preview/text-variable-reference.js'

function fontDocument(failed = -1) {
  const calls = [], fetches = [], added = new Set()
  class FontFace {
    constructor(family, source, descriptors) {
      Object.assign(this, { family, source, ...descriptors, index: calls.length })
      calls.push(this)
    }
    async load() {
      if (this.index === failed) throw new Error('synthetic missing font')
      return this
    }
  }
  return { doc: { defaultView: { FontFace, fetch: async url => { fetches.push(url); const bytes = await readFile(new URL(url)); return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) } } }, fonts: { add: f => added.add(f), delete: f => added.delete(f) } }, calls, fetches, added }
}

test('sixteen original local fonts retain pinned bytes and CSS style mapping', async () => {
  assert.equal(canvasFontFaces.length, 16)
  assert.equal(new Set(canvasFontFaces.map(f => `${f.family}/${f.weight}/${f.style}`)).size, 16)
  const sources = (await readFile(new URL('../licenses/fonts-sources.txt', import.meta.url), 'utf8'))
    .split('\n').filter(line => line.includes(' | renderer/fonts/files/')).map(line => line.split(' | '))
  assert.equal(sources.length, 16)
  for (const face of canvasFontFaces) {
    const bytes = await readFile(face.url)
    assert.equal(bytes.subarray(0, 4).toString(), 'wOF2')
    assert.equal(bytes.length, face.bytes)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), face.sha256)
    assert.equal(face.url.protocol, 'file:')
    const source = sources.find(row => face.url.pathname.endsWith(row[1]))
    assert.ok(source)
    assert.equal(source[4], face.sha256)
    assert.match(source[2], /^https:\/\/raw\.githubusercontent\.com\/(?:IBM\/plex|arrowtype\/shantell-sans)\/[a-f0-9]{40}\//)
    if (face.key !== 'draw' && face.weight === '400') assert.match(face.url.pathname, /Medium(?:Italic)?\.woff2$/)
  }
  assert.match(canvasFontFamily('draw'), /sans-serif$/)
  assert.match(canvasFontFamily('serif'), /, serif$/)
  assert.match(canvasFontFamily('mono'), /monospace$/)
  for (const [file, hash] of [
    ['IBM-Plex-OFL.txt', '7e6b2818edbd8f6a01ae80641cc8f16a51080d08fb4e532be3a0b6f74adb07da'],
    ['Shantell-Sans-OFL.txt', 'ebfce7d104d597c385b71e9fbf8f0e2034e73320f857086105dc265b82c05caa'],
  ]) assert.equal(createHash('sha256').update(await readFile(new URL(`../licenses/${file}`, import.meta.url))).digest('hex'), hash)
})

test('preparation awaits every face, registers once per document, and isolates documents', async () => {
  const { doc, calls, fetches, added } = fontDocument()
  const first = prepareCanvasFonts(doc), second = prepareCanvasFonts(doc)
  assert.equal(first, second)
  await first
  // Sixteen of our own, and the system's four beside the hand-drawn one.
  assert.equal(calls.length, 20)
  assert.equal(added.size, 20)
  assert.equal(fetches.length, 13, 'the four variable roles share one fetch')
  assert.ok(calls.slice(0, 16).every(call => call.source instanceof Uint8Array))
  await prepareCanvasFonts(doc)
  assert.equal(calls.length, 20)
  const other = fontDocument()
  await prepareCanvasFonts(other.doc)
  assert.equal(other.added.size, 20)
})

// WebKit chose the system's Hebrew and Arabic by the hand-drawn font's own weight and took the bold
// ones, wider than laid out: the words of a line ran into each other (#709).
test('手写字体旁的希伯来文、阿拉伯文用指名的系统字体，只管这两段字；电脑上没有就照旧，旧外壳不登记', async () => {
  const system = calls => calls.filter(call => call.family === 'hiCanvas Draw System')
  const { doc, calls } = fontDocument()
  await prepareCanvasFonts(doc)
  assert.deepEqual(system(calls).map(call => `${call.source} ${call.weight} ${call.style}`),
    ['local("LucidaGrande") 400 normal', 'local("GeezaPro") 400 normal', 'local("LucidaGrande-Bold") 700 normal', 'local("GeezaPro-Bold") 700 normal'])
  const covers = (call, letter) => call.unicodeRange.split(', ').some(range => {
    const [from, to] = range.slice(2).split('-').map(code => Number.parseInt(code, 16)), code = letter.codePointAt(0)
    return code >= from && code <= to
  })
  const [hebrew, arabic] = system(calls)
  for (const letter of 'שםﬞ') assert.ok(covers(hebrew, letter) && !covers(arabic, letter), letter)
  for (const letter of 'مة٣ﷲ') assert.ok(covers(arabic, letter) && !covers(hebrew, letter), letter)
  for (const letter of 'a 中한Γ→' ) assert.ok(!covers(hebrew, letter) && !covers(arabic, letter), letter)
  assert.equal(canvasFontFamily('draw'), '"hiCanvas Draw", "hiCanvas Draw System", sans-serif')

  const without = fontDocument()
  without.doc.defaultView.FontFace = class extends without.doc.defaultView.FontFace {
    async load() { if (typeof this.source === 'string') throw new Error('no such local font'); return super.load() }
  }
  await prepareCanvasFonts(without.doc)
  assert.equal(without.added.size, 16)

  const chrome = fontDocument()
  chrome.doc.defaultView.navigator = { userAgent: 'Mozilla/5.0 Chrome/148.0 Safari/537.36' }
  await prepareCanvasFonts(chrome.doc)
  assert.equal(system(chrome.calls).length, 0)
})

// WebKit gives a text's own axes to the system's fonts too: a wght among them made Hebrew, Arabic and
// Chinese between hand-drawn letters bolder and wider than they were laid out (#709).
test('手写字体的粗细写在字体登记里，不写在文字样式里；别的字体照旧 400 和 700', async () => {
  const { doc, calls } = fontDocument()
  await prepareCanvasFonts(doc)
  const registered = family => Object.fromEntries(calls.filter(call => call.family === family)
    .map(call => [`${call.weight} ${call.style}`, call.variationSettings]).sort())
  assert.deepEqual(Object.keys(registered('hiCanvas Draw')), ['598 normal', '608 italic', '780 normal', '794 italic'])
  for (const family of ['hiCanvas Sans', 'hiCanvas Serif', 'hiCanvas Mono']) {
    assert.deepEqual(registered(family), { '400 italic': 'normal', '400 normal': 'normal', '700 italic': 'normal', '700 normal': 'normal' })
  }
  for (const weight of [400, 700]) for (const style of ['normal', 'italic']) {
    const { fontWeight, fontVariationSettings } = canvasFontStyle('draw', weight, style)
    assert.equal(fontWeight, weight); assert.doesNotMatch(fontVariationSettings, /wght/)
    assert.match(fontVariationSettings, new RegExp(`^"ital" ${style === 'italic' ? 1 : 0}, "INFM" 78, "BNCE" 0, "SPAC" 0\\.\\d+$`))
  }
})

test('a changed system font warns and reaches the host logger without blocking use', async () => {
  const warnings = [], logged = []
  let removed = false
  const doc = { createElement: () => ({ style: {}, remove: () => { removed = true }, getBoundingClientRect: () => { read++; return { width: 0 } } }),
    body: { append() {} }, defaultView: { console: { warn: (...args) => warnings.push(args) } } }
  // The board is there before any of it, and has the page to itself after each face (#906).
  let read = 0
  const rests = [], pause = async () => { rests.push(read) }
  const onWarning = value => { logged.push(value); throw new Error('synthetic logger unavailable') }
  const result = await checkTextCalibration(doc, { onWarning, pause })
  assert.deepEqual(rests, Array.from({ length: 17 }, (_, face) => face * 6))
  assert.equal(result.length, 96)
  assert.equal(new Set(result.map(({ font, weight, style, sample }) => [font, weight, style, sample].join())).size, 96)
  assert.equal(removed, true)
  assert.deepEqual(await checkTextCalibration(doc, { onWarning, pause }), [])
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(logged.length, 1)
  assert.equal(logged[0].kind, 'text-layout-calibration')
  assert.equal(warnings.length, 2)
})

test('a failed face rejects preparation, leaves no partial registration, and can retry', async () => {
  const { doc, added } = fontDocument(5)
  await assert.rejects(prepareCanvasFonts(doc), /画板字体加载失败/)
  assert.equal(added.size, 0)
  await prepareCanvasFonts(doc)
  assert.equal(added.size, 20)
  assert.throws(() => prepareCanvasFonts({}), /不支持本地字体/)
})

test('a standalone Vite build emits thirteen unchanged font files for sixteen styles without inlining', async t => {
  const output = await mkdtemp(join(tmpdir(), 'hicanvas-font-build-'))
  // Built as `npm run build` builds: tests run in development (tools/run-tests.mjs, #412), and
  // Vite builds in whatever mode NODE_ENV names.
  const mode = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  t.after(() => { if (mode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = mode })
  try {
    await build({ configFile: false, publicDir: false, logLevel: 'silent', build: {
      assetsInlineLimit: config.build.assetsInlineLimit, outDir: output,
      rollupOptions: { input: new URL('../renderer/fonts/manifest.js', import.meta.url).pathname, preserveEntrySignatures: 'strict' },
    } })
    const emitted = await readdir(join(output, 'assets'))
    const hashes = []
    for (const file of emitted.filter(file => file.endsWith('.woff2'))) {
      hashes.push(createHash('sha256').update(await readFile(join(output, 'assets', file))).digest('hex'))
    }
    assert.deepEqual(hashes.sort(), [...new Set(canvasFontFaces.map(face => face.sha256))].sort())
    const scripts = emitted.filter(file => file.endsWith('.js'))
    assert.equal(scripts.length, 1)
    const script = await readFile(join(output, 'assets', scripts[0]), 'utf8')
    assert.doesNotMatch(script, /data:font|base64|file:\/\//)
    for (const file of emitted.filter(file => file.endsWith('.woff2'))) assert.ok(script.includes(file))
  } finally { await rm(output, { recursive: true, force: true }) }
})

test('a bundled Node host resolves exactly the same original font bytes at its packaged path', async () => {
  const output = await mkdtemp(join(tmpdir(), 'hicanvas-node-fonts-'))
  try {
    await mkdir(join(output, 'runtime'))
    await cp(fileURLToPath(import.meta.resolve('unicode-properties/data.trie')), join(output, 'runtime/data.trie'))
    await cp(new URL('../renderer/fonts/files/', import.meta.url), join(output, 'renderer/fonts/files'), { recursive: true })
    const module = join(output, 'runtime/font-host.mjs')
    await bundle({ stdin: { contents: "export { prepareNodeTextLayout } from './server/text-layout.mjs'; export { measureText } from './renderer/geometry.js'", resolveDir: new URL('../', import.meta.url).pathname }, outfile: module, bundle: true, platform: 'node', format: 'esm', logLevel: 'silent' })
    const reference = variableReference.find(row => row.size === 24 && row.weight === 700 && row.style === 'italic' && row.text.startsWith('ABC'))
    const result = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `const m = await import(${JSON.stringify(pathToFileURL(module).href)}); m.prepareNodeTextLayout(); console.log(JSON.stringify({chinese:m.measureText('天地', {font:'sans',size:24}), variable:m.measureText(${JSON.stringify(reference.text)}, {font:'draw',size:24,weight:700,style:'italic'})}))`], { encoding: 'utf8', timeout: 10000 }))
    assert.deepEqual(result.chinese, { width: 48, unknown: [] })
    assert.ok(Math.abs(result.variable.width - reference.width) < .05, 'the bundled Node host must apply the same C variable-font repair')
    assert.deepEqual(result.variable.unknown, [])
  } finally { await rm(output, { recursive: true, force: true }) }
})
