// The page a check opens, bundled as the check starts (#883). Vite hands a page its several hundred modules one
// by one, and in a check each request passes through Node on its way, to turn away what goes outside
// (renderer-preview/webkit-suite.mjs, ui-preview/webkit-driver.mjs): opening a page took a cloud Linux machine 1 to
// 2 s and a cloud Mac 6 to 8, and one check opens up to forty. Bundled by esbuild, in under a second, a page is some
// thirty files, much as in the app that ships. A person's preview (`watch`) still gets the modules themselves.
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// What is loaded by its address once a page is open: by a check's steps (`import('/renderer/index.js')`), and by the
// code itself (a worker; the frame a page is captured in). In one bundle with the page's own script, so that each
// module is there once, as when Vite serves them. A script asked for that is not here is refused, naming this list.
export const loadedByAddress = Object.freeze([
  'renderer/index.js', 'renderer/graphics-worker.js', 'renderer/picture-worker.js', 'model/index.js', 'content-channel/index.js',
  'content-channel/capture.js',
  'src/new-editor/print.js', 'src/new-editor/save-file.js', 'src/filmExport.js', 'src/filmExportSession.js', 'tools/content-host/probe.js',
  ...['theme-fixture', 'details-fixture', 'opaque-edge-candidates', 'clip-pixel-mask', 'frame-title-zoom', 'probe', 'arrow-probe',
    'bookmark-probe', 'embed-probe', 'external-probe', 'font-probe', 'geo-probe', 'hand-drawn-probe', 'image-probe', 'note-probe', 'picture-canvas',
    'rich-text-probe', 'scale-render-probe', 'snapping-probe', 'stroke-probe', 'text-layout-probe', 'text-lifecycle-probe', 'text-probe', 'url-wrap-probe',
  ].map(name => `tools/renderer-preview/${name}.js`),
])

// As the app ships, or as it is developed: then React looks over what it is given and says on the console what is wrong with it,
// which fails a check, and takes a tenth longer over all of them (#918). checks.yml has them so after a merge.
const mode = () => process.env.HICANVAS_PAGES === 'shipped' ? 'production' : 'development'

const slashed = path => path.split(sep).join('/')
const packageLater = /\bimport\((['"])[^./'"][^'"]*\1\)/g
const options = root => ({
  absWorkingDir: root, bundle: true, write: false, metafile: true, target: 'esnext', conditions: ['module', mode()],
  charset: 'utf8', legalComments: 'none', logLevel: 'error',
})

// What Vite does to a module and esbuild does not. `sources`: the files behind a stylesheet, by the stylesheet.
const asVite = (build, root, change, sources) => ({
  name: 'as-vite',
  setup(bundler) {
    bundler.onResolve({ filter: /^\// }, ({ path, kind }) => kind === 'entry-point' ? null : { path: join(root, path) })
    // A module still finds the files beside it (fonts, its worker) from its own address, not from its bundle's; and a
    // CommonJS package loaded later has its names (react-dom/server.browser's renderToStaticMarkup), not just `default`.
    bundler.onLoad({ filter: /\.(m?js|jsx)$/ }, async ({ path }) => {
      const name = slashed(relative(root, path))
      if (name.startsWith('..') || name.includes('node_modules/')) return null
      const text = await readFile(path, 'utf8'), changed = change[name]?.(text) ?? text
      const contents = changed.replaceAll('import.meta.url', `new URL(${JSON.stringify(`/${name}`)}, import.meta.url).href`)
        .replace(packageLater, '$&.then(found => ({ ...found.default, ...found }))')
      return contents === text ? null : { contents, loader: name.endsWith('x') ? 'jsx' : 'js' }
    })
    // A stylesheet goes into the page when the module that asks for it runs, in that order.
    bundler.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const { outputFiles: [{ text }], metafile } = await build({ ...options(root), entryPoints: [path], outdir: root })
      sources.set(slashed(relative(root, path)), Object.keys(metafile.inputs))
      return { contents: `document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(text)} }))`, loader: 'js' }
    })
  },
})

// The files of a page's bundle by address, each with its text and the project's files in it. `change` gives a
// module another text, by its path; `define`, what the page's Vite settings define.
export async function bundlePage(root, page, { change = {}, define = {}, also = loadedByAddress } = {}) {
  const { build } = await import('esbuild')
  const html = await readFile(join(root, page), 'utf8'), script = /<script type="module" src="([^"]+)"/.exec(html)?.[1]
  if (!script) throw new Error(`${page} 里没有页面自己的脚本，打不了包。`)
  const entry = slashed(relative(root, script.startsWith('/') ? join(root, script) : join(root, dirname(page), script)))
  const outdir = join(root, '.bundle'), sheets = new Map()
  const { outputFiles, metafile } = await build({
    ...options(root), entryPoints: [entry, ...also], outbase: root, outdir, splitting: true, format: 'esm', jsx: 'automatic',
    chunkNames: '@bundle/[name]-[hash]', define: { 'process.env.NODE_ENV': JSON.stringify(mode()), ...define }, plugins: [asVite(build, root, change, sheets)],
  })
  // By its full address, wherever the page itself is opened at.
  const files = new Map([[`/${page}`, { text: html.replace(`src="${script}"`, `src="/${entry}"`), type: 'text/html', sources: [] }]])
  for (const { path, text } of outputFiles) {
    const { entryPoint, inputs } = metafile.outputs[slashed(relative(root, path))], address = `/${slashed(relative(outdir, path))}`
    const file = { text, type: 'text/javascript', sources: Object.keys(inputs).flatMap(name => sheets.get(name) ?? [name]) }
    files.set(address, file)
    // An entry is asked for by its own name (main.jsx), which esbuild's differs from.
    if (entryPoint) files.set(`/${entryPoint}`, file)
  }
  return files
}

// The same, bundled once for all the checks of one run (#883): the first to need a page writes its bundle in `folder`,
// which the runner empties before it starts any (run-native-checks.mjs), and the others take it from there. A cloud machine
// has the ones most checks open written there before (bundle-ahead.mjs, #906).
export async function sharedBundle(root, page, given = {}, { folder = process.env.HICANVAS_PAGE_BUNDLES, wait = 30000 } = {}) {
  if (!folder) return bundlePage(root, page, given)
  const name = join(folder, [page, ...Object.keys(given.change ?? {}), mode()].join('+').replaceAll('/', '~')), written = `${name}.json`
  const take = () => readFile(written, 'utf8').then(text => new Map(JSON.parse(text)), error => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  const first = await mkdir(`${name}.making`).then(() => true, error => {
    if (error.code === 'EEXIST') return false
    throw error
  })
  // Whoever was first may have died over it: then each makes its own.
  for (const end = performance.now() + wait; !first && performance.now() < end; await delay(50)) {
    const files = await take()
    if (files) return files
  }
  const files = await bundlePage(root, page, given)
  if (first) {
    await writeFile(`${written}.part`, JSON.stringify([...files]))
    await rename(`${written}.part`, written)
  }
  return files
}

// Which of the project's files the page got, for choosing checks by the change (tools/native-coverage.mjs): written
// as this process ends, since the browser sees only the bundle's (renderer-preview/page-scripts.mjs passes them over).
let served = 0
function recorder(folder = process.env.HICANVAS_NATIVE_COVERAGE) {
  if (!folder) return () => {}
  const id = `${process.pid}b${++served}`, whole = new Set()
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, `started-${id}`), `${process.argv[1]}\n`)
  process.once('exit', () => {
    const record = { scripts: [], lost: [], failures: [], content: 0, whole: [...whole] }
    writeFileSync(join(folder, `page-${id}-0.json`), JSON.stringify(record))
  })
  return file => { for (const name of file.sources) whole.add(name) }
}

// Answers a request for the page or one of its files; passes on every other but a script's.
export function serveBundle(files, page, { note = recorder() } = {}) {
  return (request, response, next) => {
    const path = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname), file = files.get(path === '/' ? `/${page}` : path)
    if (file) {
      note(file)
      // The pieces are named by what is in them, so one kept is never out of date.
      const keep = path.startsWith('/@bundle/') ? 'max-age=31536000, immutable' : 'no-cache'
      response.writeHead(200, { 'content-type': `${file.type}; charset=utf-8`, 'cache-control': keep })
      return response.end(file.text)
    }
    if (!/\.(m?js|jsx)$/.test(path)) return next()
    const why = `页面要 ${path}，打包里没有：按地址取的模块要写进 tools/page-bundle.mjs 的 loadedByAddress。`
    console.error(why)
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    response.end(why)
  }
}

// As a plugin of the Vite server a check starts: it answers for the page, Vite and its other plugins for the rest.
export function bundledPage(root, page = 'index.html', given = {}) {
  return {
    name: 'hicanvas-bundled-page', enforce: 'post',
    // Nothing is left for Vite to find and bundle ahead.
    config(config) { config.optimizeDeps = { ...config.optimizeDeps, noDiscovery: true, include: [] } },
    async configureServer(server) {
      const define = Object.fromEntries(Object.entries(server.config.define ?? {}).map(([name, value]) => [name, String(value)]))
      server.middlewares.use(serveBundle(await bundlePage(root, page, { define, ...given }), page))
    },
  }
}
