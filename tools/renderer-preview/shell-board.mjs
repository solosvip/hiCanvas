import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { previewCacheDir } from './native-lane.mjs'
import { bundledPage } from '../page-bundle.mjs'
import { openShell, shellRecord } from '../shell-control.mjs'
import { canvasDeepLink } from '../../mcp/connection.mjs'
import { workspaceIdentity } from '../../server/workspace-identity.mjs'

// What the checks on the Swift shell itself (#621) stand on: a synthetic board in the test sandbox with
// two squares on it, a (100, 100) and b (400, 120), each 100 by 80, served as `npm run dev` serves it on
// a port of its own, and the development shell opened on its hicanvas: link as the system hands one to
// the app, in 简体中文 whatever the computer's language (#548). `name` is the check's folder in .scratch
// and the run's own folder in it is emptied each time; `plugins` go to the board's server.
export async function shellBoard({ name, port, title, plugins = [] }) {
  if (process.platform !== 'darwin') throw new Error('外壳检查只在 Mac 上跑（Swift 外壳只有 Mac 版）。')
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const lane = process.env.HICANVAS_NATIVE_LANE, output = join(root, '.scratch', name, lane ? `lane-${lane}` : 'run')
  rmSync(output, { recursive: true, force: true })
  mkdirSync(output, { recursive: true })
  const server = await createServer({
    root, configFile: join(root, 'vite.config.js'), cacheDir: previewCacheDir(root, name), logLevel: 'warn',
    server: { port, strictPort: true, hmr: false, watch: null }, plugins: [bundledPage(root), ...plugins],
  })
  const record = shellRecord(), loaded = new Set(), app = join(output, 'hiCanvas.app')
  const it = { output, shell: null }
  it.finish = async () => {
    it.shell?.kill()
    await server.close()
    if (record) { record.write([...loaded]); await record.settled() }
    rmSync(app, { recursive: true, force: true })
  }
  try {
    await server.listen()
    const url = `http://127.0.0.1:${port}`
    it.api = async (path, method = 'GET', body) => (await fetch(url + path, {
      method, headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' }, body: body && JSON.stringify(body),
    })).json()
    const { conversation } = await it.api('/api/conversations/open', 'POST', { createNew: true, title })
    const board = `?conversation=${conversation.id}`, { revision } = await it.api(`/api/canvas${board}`)
    const geo = (id, x, y) => ({ type: 'create_shape', id: `shape:${id}`, shapeType: 'geo', x, y, props: { w: 100, h: 80 } })
    const drawn = await it.api(`/api/canvas/operations${board}`, 'POST', { expectedRevision: revision, operations: [geo('a', 100, 100), geo('b', 400, 120)] })
    if (!drawn.revision) throw new Error(`合成画板没画上：${JSON.stringify(drawn)}`)
    it.url = url
    it.board = board
    // The board as the service has it, saved.
    it.store = async () => (await it.api(`/api/canvas${board}`)).snapshot.store
    it.saved = async id => (shape => shape && [Math.round(shape.x), Math.round(shape.y)])((await it.store())[id])
    // One AI tool's Skill folder in the sandbox's home: the shell puts the Skill there as it opens, asking nothing.
    const skillHome = join(process.env.HOME, 'skill-home')
    it.skills = join(skillHome, '.claude', 'skills')
    mkdirSync(it.skills, { recursive: true })
    const { HICANVAS_DESKTOP_CONFIG_DIR, HICANVAS_PROJECT_DIR, HICANVAS_CANVAS_DIR, HICANVAS_SETTINGS_DIR } = process.env
    const environment = {
      HICANVAS_DESKTOP_CONFIG_DIR, HICANVAS_PROJECT_DIR, HICANVAS_CANVAS_DIR, HICANVAS_SETTINGS_DIR, HICANVAS_URL: url, HICANVAS_SKILL_HOME: skillHome,
    }
    const link = canvasDeepLink(`${url}/${board}&lang=zh-cn`, workspaceIdentity(HICANVAS_CANVAS_DIR))
    // Opened by the link, once the page has drawn both squares.
    it.open = async () => {
      it.shell = await openShell({ app, environment, args: [link] })
      await it.until(it.shapes, n => n === 2, '外壳按链接打开画板、画出两个形状', 60000)
      return it.shell
    }
  } catch (error) {
    await it.finish()
    throw error
  }
  it.shapes = () => it.shell.evaluate(`return document.querySelectorAll('.hicanvas-new-editor [data-shape-id]').length`)
  // Where a shape is drawn in the page: its left, top and width.
  it.drawn = id => it.shell.evaluate(`const r = document.querySelector('[data-shape-id="' + id + '"]').getBoundingClientRect()
    return [r.left, r.top, r.width]`, { id })
  it.canvasWindow = async () => (await it.shell.windows()).find(window => window.kind === 'canvas')
  it.until = async (read, done, what, ms = 30000) => {
    const end = Date.now() + ms
    for (;;) {
      const value = await read().catch(error => error)
      if (!(value instanceof Error) && done(value)) return value
      if (Date.now() <= end) { await new Promise(resolve => setTimeout(resolve, 150)); continue }
      const last = value instanceof Error ? value.message : JSON.stringify(value)
      throw new Error(`等不到：${what}（最后读到 ${last}）\n${JSON.stringify(it.shell?.events)}\n${it.shell?.said() ?? ''}`)
    }
  }
  // The scripts the page loaded (the styles Vite serves as modules among them), for the record
  // (tools/shell-control.mjs shellRecord).
  it.noteScripts = async () => {
    const urls = await it.shell.evaluate(`return performance.getEntriesByType('resource')
      .filter(entry => entry.initiatorType === 'script').map(entry => entry.name)`)
    for (const url of urls) loaded.add(url)
  }
  return it
}
