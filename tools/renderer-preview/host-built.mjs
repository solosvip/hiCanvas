import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'

// A part of the window check (./host-check.mjs) that opens no page: the app built as it ships has the editor in a piece
// of its own, loaded only when a board opens.
export async function built({ root, output }) {
  // Built as `npm run build` does, in a process of its own: the development server of the other parts has
  // already put this one in development mode, and a build here would be a development one.
  const dist = join(output, 'dist'), assets = join(dist, 'app-assets'), { NODE_ENV, ...env } = process.env
  const vite = join(root, 'node_modules/vite/bin/vite.js')
  try {
    await promisify(execFile)(process.execPath, [vite, 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, env })
    const files = (await readdir(assets)).filter(name => /\.(js|css)$/.test(name))
    const shipped = (await Promise.all(files.map(name => readFile(join(assets, name), 'utf8')))).join('\n')
    assert.ok(shipped.includes('hc-board-home'), '正式构建里找不到起始页：查的不是这份构建')
    // The editor's own class, its records' and its channel's own header, only in its own piece, not
    // in what the start page loads; its words are no mark, the host sharing its table of them (src/text.js, #540).
    const own = name => name.startsWith('NewEditor-'), read = names => Promise.all(names.map(name => readFile(join(assets, name), 'utf8')))
    assert.equal(files.filter(name => own(name) && name.endsWith('.js')).length, 1, '正式构建里编辑器没有单独成一块')
    // The studio interface (#946) is a piece of the editor's own, read only when the address asks for it.
    const studio = name => name.startsWith('studio-')
    assert.equal(files.filter(name => studio(name) && name.endsWith('.js')).length, 1, '正式构建里工作室界面没有单独成一块')
    const piece = (await read(files.filter(own))).join('\n'), entry = (await read(files.filter(name => !own(name) && !studio(name)))).join('\n')
    for (const mark of ['hicanvas-new-editor', 'hicanvas:actor:', 'x-hicanvas-history']) {
      assert.ok(piece.includes(mark), `编辑器那一块里没有：${mark}`)
      assert.ok(!entry.includes(mark), `编辑器的东西混进了起始页也载入的部分：${mark}`)
    }
  } finally { await rm(dist, { recursive: true, force: true }) }
}
