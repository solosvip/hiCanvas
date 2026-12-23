import './test-sandbox.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkRendererBoundary } from './check-renderer-boundary.mjs'

// #477: a ticket's work copy reaches node_modules (and here every folder) through a link.
test('依赖经链接到达（工单工作区的 node_modules）时渲染层边界照样放行', async () => {
  const root = await mkdtemp(join(tmpdir(), 'renderer-linked-boundary-'))
  try {
    for (const name of ['renderer', 'model', 'content-channel', 'node_modules']) {
      await symlink(fileURLToPath(new URL(`../${name}`, import.meta.url)), join(root, name), 'dir')
    }
    assert.ok((await checkRendererBoundary({ root })).some(path => path.startsWith('node_modules/react/')))
    assert.ok((await checkRendererBoundary({ root, geometry: true })).includes('renderer/geometry.js'))
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('TipTap仅能由文字视图和schema引用；绘图、模型和几何不能借此放宽依赖', async () => {
  const root = await mkdtemp(join(tmpdir(), 'renderer-text-boundary-'))
  try {
    await mkdir(join(root, 'renderer')); await mkdir(join(root, 'model'))
    await mkdir(join(root, 'node_modules/@tiptap/core'), { recursive: true })
    await writeFile(join(root, 'node_modules/@tiptap/core/package.json'), JSON.stringify({ name: '@tiptap/core', main: 'index.js' }))
    await writeFile(join(root, 'node_modules/@tiptap/core/index.js'), 'export const value = 1')
    for (const file of ['text-editing-view', 'text-schema']) {
      await writeFile(join(root, `renderer/${file}.js`), "export { value } from '@tiptap/core'")
      await writeFile(join(root, 'renderer/index.js'), `export * from './${file}.js'`)
      await checkRendererBoundary({ root })
      await writeFile(join(root, 'renderer/geometry.js'), `export * from './${file}.js'`)
      await assert.rejects(checkRendererBoundary({ root, geometry: true }), /几何/)
    }
    for (const [file, source] of [['renderer/drawing.js', "export * from '@tiptap/core'"], ['model/index.js', "export * from '@tiptap/core'"], ['renderer/text-schema.js', "export * from '@tiptap-pro/extension-ai'"]]) {
      await writeFile(join(root, file), source)
      await writeFile(join(root, 'renderer/index.js'), `export * from '../${file}'`)
      await assert.rejects(checkRendererBoundary({ root }), /未允许|越界/)
    }
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('真实渲染入口可浏览器打包，几何入口独立且没有 React/DOM', async () => {
  const inputs = await checkRendererBoundary()
  assert.ok(inputs.some(path => path.includes('@tldraw/state-react/')))
  assert.ok(inputs.some(path => path.includes('react-dom/')))
  const pure = await checkRendererBoundary({ geometry: true })
  assert.ok(pure.some(path => path.includes('node_modules/fontkit/')))
  assert.ok(pure.some(path => path.includes('node_modules/linebreak/')))
  assert.ok(pure.some(path => path.includes('node_modules/unicode-segmenter/')))
  assert.deepEqual(pure.filter(path => /node_modules\/(?:react|react-dom)\//.test(path)), [])
})

// A project with nothing but a content channel the renderer uses: `write` puts a file in it, `check`
// runs the boundary check on it. In several tests, since each check bundles the project anew and some
// thirty of them took one test past its limit on a busy machine (#824).
async function channelProject(t) {
  const root = await mkdtemp(join(tmpdir(), 'channel-boundary-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const write = (file, source) => writeFile(join(root, file), source)
  const check = options => checkRendererBoundary({ root, ...options })
  await mkdir(join(root, 'renderer')); await mkdir(join(root, 'content-channel'))
  await write('renderer/index.js', "export * from '../content-channel/index.js'")
  await write('content-channel/index.js', "export * from './protocol.js'")
  await write('content-channel/protocol.js', 'export const protocol=1')
  return { root, write, check }
}
const importing = dependency => `import ${JSON.stringify(dependency)}`

test('共用通道内部不得反向依赖旧界面、渲染、编辑、Node 或 React', async t => {
  const { write, check } = await channelProject(t)
  await check()
  for (const dependency of ['../src/filmPlayback.js', '../renderer/index.js', '../engine/index.js', 'node:fs', 'react',
    'tldraw', 'html2canvas/dist/lib/index.js', 'mediabunny']) {
    await write('content-channel/protocol.js', importing(dependency))
    await assert.rejects(check(), /内容通道越界/, dependency)
  }
})

test('共用通道转出、按需载入和拼出来的引用也拦得住，子文件夹里的也算', async t => {
  const { root, write, check } = await channelProject(t)
  for (const source of ["export { x } from 'react'", "const load=()=>import('react')", 'const load=name=>import(name)']) {
    await write('content-channel/protocol.js', source)
    await assert.rejects(check(), /内容通道越界/, source)
  }
  await write('content-channel/protocol.js', 'export const protocol=1')
  await mkdir(join(root, 'content-channel/nested'))
  await write('content-channel/nested/hidden.js', "import 'react'")
  await assert.rejects(check(), /内容通道越界/)
  await write('content-channel/nested/hidden.js', "export * from '../protocol.js'")
  await check()
})

test('共用通道的例外只认登记的文件和登记的路径，不认整个包', async t => {
  const { write, check } = await channelProject(t)
  // Filename- and exact-path-specific, never a package prefix that could later admit unrelated internals.
  for (const [file, dependencies] of [
    ['capture-clip-fix.js', ['html2canvas', 'html2canvas/dist/lib/other.js', 'react', 'node:fs', 'tldraw']],
    ['film-video-frames.js', ['mediabunny/internal', 'node:fs', 'react', 'tldraw']],
  ]) {
    for (const dependency of dependencies) {
      await write(`content-channel/${file}`, importing(dependency))
      await assert.rejects(check(), /内容通道越界/, `${file} ${dependency}`)
    }
    await write(`content-channel/${file}`, 'export const clean=1')
  }
})

test('共用通道借用 html2canvas 的那几条路径，换个文件或换条路径就拦', async t => {
  const { write, check } = await channelProject(t)
  for (const [file, dependency] of [
    ['protocol.js', 'html2canvas/dist/lib/render/font-metrics.js'],
    ['capture-clip-fix.js', 'html2canvas/dist/lib/render/font-metrics.js'],
    ['capture-render.js', 'html2canvas/dist/lib/render/other.js'],
    ['capture-render.js', 'html2canvas/dist/lib/render/canvas/canvas-renderer.js'],
  ]) {
    await write(`content-channel/${file}`, importing(dependency))
    await assert.rejects(check(), /内容通道越界/, `${file} ${dependency}`)
    await write(`content-channel/${file}`, 'export const clean=1')
  }
  await write('content-channel/capture-render.js', "import 'html2canvas/dist/lib/render/font-metrics.js'")
  await check()
})

test('渲染只经共用通道的公开入口用它，几何入口不能带进网页对象', async t => {
  const { write, check } = await channelProject(t)
  await write('renderer/index.js', "export * from '../content-channel/protocol.js'")
  await assert.rejects(check(), /渲染层越界/)
  await write('renderer/geometry.js', "export * from '../content-channel/index.js'")
  await write('content-channel/protocol.js', 'export const doc=window.document')
  await assert.rejects(check({ geometry: true }), /几何/)
})

test('渲染经模型公开入口读取内部数据，模型不能反向导入渲染且渲染不能直达模型内部', async () => {
  const base = await mkdtemp(join(tmpdir(), 'renderer-model-boundary-'))
  const actual = join(base, 'actual'), root = join(base, 'linked-project')
  await mkdir(actual)
  await symlink(actual, root, process.platform === 'win32' ? 'junction' : 'dir')
  try {
    await mkdir(join(root, 'renderer')); await mkdir(join(root, 'model'))
    await writeFile(join(root, 'renderer/index.js'), "export * from '../model/index.js'\n")
    await writeFile(join(root, 'model/index.js'), "export * from './services.js'\n")
    await writeFile(join(root, 'model/services.js'), 'export const constraint = 200\n')
    const inputs = await checkRendererBoundary({ root })
    assert.ok(inputs.includes('model/services.js'))
    await writeFile(join(root, 'renderer/index.js'), "export * from '../model/services.js'\n")
    await assert.rejects(checkRendererBoundary({ root }), /越界/)
    await writeFile(join(root, 'renderer/index.js'), "export * from '../model/index.js'\n")
    await writeFile(join(root, 'renderer/drawing.js'), 'export const drawing = 1\n')
    await writeFile(join(root, 'model/services.js'), "export * from '../renderer/drawing.js'\n")
    await assert.rejects(checkRendererBoundary({ root }), /越界/)
    for (const specifier of ['react', 'unlisted-package']) {
      await writeFile(join(root, 'model/services.js'), `export * from '${specifier}'\n`)
      await assert.rejects(checkRendererBoundary({ root }), /未允许的依赖/)
    }
  } finally { await rm(base, { recursive: true, force: true }) }
})

test('临时插入直接与间接违规引用都报红，删除探针后恢复；拦截发生在读取受限包之前', async () => {
  const root = await mkdtemp(join(tmpdir(), 'renderer-boundary-'))
  try {
    await mkdir(join(root, 'renderer'))
    await writeFile(join(root, 'renderer/index.js'), "export * from './probe.js'\n")
    for (const source of ["import '../engine/index.js'", "export * from '../server/index.js'", "import '../src/App.jsx'", "import 'tldraw'", "import '@tldraw/editor'", "import '@tldraw/assets'", "import 'node:fs'", "import 'fs'"]) {
      await writeFile(join(root, 'renderer/probe.js'), source)
      await assert.rejects(checkRendererBoundary({ root }), undefined, source)
    }
    await writeFile(join(root, 'renderer/geometry.js'), "export * from './probe.js'\n")
    for (const source of ["import 'react'", "import 'react-dom/client'", 'export const x = document.body', "export const x = globalThis['document']", 'export const x = new DOMRect()', "export const x = new globalThis['DOMPoint']()", 'export const x = new CanvasRenderingContext2D()']) {
      await writeFile(join(root, 'renderer/probe.js'), source)
      await assert.rejects(checkRendererBoundary({ root, geometry: true }), /几何/, source)
    }
    await writeFile(join(root, 'renderer/geometry.js'), "export * from './dom.jsx'\n")
    await writeFile(join(root, 'renderer/dom.jsx'), 'export const x = <div>{document.title}</div>')
    await assert.rejects(checkRendererBoundary({ root, geometry: true }), /几何/)
    await writeFile(join(root, 'renderer/geometry.js'), "export * from './probe.js'\n")
    await writeFile(join(root, 'renderer/probe.js'), 'export const clean = 1')
    await checkRendererBoundary({ root })
    await checkRendererBoundary({ root, geometry: true })
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('仅认mediabunny已登记的禁用Node空模块，其他disabled路径仍越界',async()=>{
  const root=await mkdtemp(join(tmpdir(),'disabled-boundary-'))
  try{
    for(const directory of ['renderer','content-channel','node_modules/mediabunny'])await mkdir(join(root,directory),{recursive:true})
    await writeFile(join(root,'renderer/index.js'),"export * from '../content-channel/index.js'")
    await writeFile(join(root,'content-channel/index.js'),"export * from './film-video-frames.js'")
    await writeFile(join(root,'content-channel/film-video-frames.js'),"export * from 'mediabunny'")
    await writeFile(join(root,'node_modules/mediabunny/package.json'),JSON.stringify({name:'mediabunny',main:'index.js',browser:{'./other.js':false}}))
    await writeFile(join(root,'node_modules/mediabunny/index.js'),"import './other.js';export const sample=1")
    await writeFile(join(root,'node_modules/mediabunny/other.js'),'export const nodeAdapter=1')
    await assert.rejects(checkRendererBoundary({root}),/渲染依赖图越界：\(disabled\):node_modules\/mediabunny\/other\.js/)
  }finally{await rm(root,{recursive:true,force:true})}
})
