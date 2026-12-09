// The data check before the switch (#583): does the new version open every board of a copy of the
// person's data folder, keep every file, save without changing anything, and can the old app they
// use now (0.0.16) still open what the new version saved, so the trial can always go back?
//
//   node tools/data-compat-check.mjs --copy <copy of the data folder, inside the main .scratch>
//   node tools/data-compat-check.mjs --synthetic [--break]   (a made-up folder; --break loses one file)
//
// Options: --old <0.0.16 zip or .app> (default build/hiCanvas-0.0.16-mac-arm64.zip of the main
// checkout), --skip-old, --report <file> (default <main .scratch>/data-compat-report.json), --keep.
// It writes into the copy (the round trip, the old app opening it) and nowhere else: both services
// run with their own home, settings and connection folders in a run folder that goes at the end,
// each on a free port, and each must name the copy as the folder it serves before anything is read.
// The report holds counts, kinds, ids and field names only. The copy itself is left for the person
// who made it to delete.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { createServer as listenOnce } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkCopyFolder } from './data-compat/guard.mjs'
import { mainScratch } from './scratch-prune.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const argv = process.argv.slice(2), option = name => { const i = argv.indexOf(name); return i < 0 ? undefined : argv[i + 1] }
const flag = name => argv.includes(name)
const scratch = mainScratch(root), mainRoot = dirname(scratch)
const executable = process.env.HICANVAS_TEST_ELECTRON || join(root, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron')
const oldPath = resolve(option('--old') ?? join(mainRoot, 'build/hiCanvas-0.0.16-mac-arm64.zip'))
const reportPath = resolve(option('--report') ?? join(scratch, 'data-compat-report.json'))
if (!flag('--synthetic') && !option('--copy')) throw new Error('用法：--copy <资料副本> 或 --synthetic，见文件开头。')
await mkdir(scratch, { recursive: true })

const synthetic = flag('--synthetic') ? await mkdtemp(join(scratch, 'data-compat-synthetic-')) : null
if (synthetic) await mkdir(join(synthetic, 'canvas'), { recursive: true })
const copy = await checkCopyFolder(synthetic ?? option('--copy'), { scratch })
const run = await mkdtemp(join(scratch, 'data-compat-run-'))
const workspace = createHash('sha256').update(resolve(copy.canvas)).digest('hex')

// Before any module of the app is loaded: it reads these folders when it is loaded.
Object.assign(process.env, {
  HOME: join(run, 'home'), HICANVAS_PROJECT_DIR: copy.root, HICANVAS_CANVAS_DIR: copy.canvas,
  HICANVAS_SETTINGS_DIR: join(run, 'settings'), HICANVAS_DESKTOP_CONFIG_DIR: join(run, 'desktop-config'),
})
for (const name of Object.keys(process.env)) if (/^COWART_.+_DIR$/.test(name) || ['HICANVAS_URL', 'HICANVAS_PORT'].includes(name)) delete process.env[name]
for (const folder of ['home', 'settings', 'desktop-config']) await mkdir(join(run, folder), { recursive: true })

const { runElectron } = await import('./electron-launch.mjs')
const { launchDesktopProcess } = await import('./content-host/desktop-process.mjs')
const { checkBoardFiles } = await import('./data-compat/fetch-files.mjs')
const { countDifference, recordCounts, snapshotDifference } = await import('./data-compat/inspect.mjs')
const { report } = await import('./data-compat/report.mjs')

const freePort = () => new Promise((yes, no) => {
  const server = listenOnce().once('error', no).listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => yes(port)) })
})
const api = base => async path => {
  const response = await fetch(`${base}${path}`, { headers: { 'x-hicanvas-client': '1' } })
  if (!response.ok) throw new Error(`${path.split('?')[0]}：HTTP ${response.status}`)
  return response.json()
}
// The service on `base` must say it serves the copy before anything of it is read.
async function servesCopy(base, alive = () => {}) {
  for (let i = 0; i < 120; i++) {
    alive()
    const health = await api(base)('/api/health').catch(() => null)
    if (health) {
      if (health.workspace !== workspace) throw new Error('拒绝：这个服务用的不是资料副本，停止检查。')
      return
    }
    await new Promise(done => setTimeout(done, 250))
  }
  throw new Error('服务没有启动起来。')
}
async function windows(mode, base, boards) {
  const manifest = join(run, `${mode}.json`), result = join(run, `${mode}-result.json`)
  await writeFile(manifest, JSON.stringify({ mode, base, boards, profile: join(run, `profile-${mode}`), result }))
  await runElectron(executable, [join(root, 'tools/data-compat/electron.mjs'), manifest], { cwd: root, timeout: 120000 + boards.length * 90000,
    late: `${mode === 'new' ? '新版' : '旧版'}窗口检查超时。` })
  return JSON.parse(await readFile(result, 'utf8')).boards
}

const boards = [], finalSnapshots = new Map()
let oldVersion = '0.0.16', skippedOld = flag('--skip-old') ? '用了 --skip-old' : null, problems = []
try {
  // The new version: the app as `npm run dev` serves it, on the copy.
  const { createServer } = await import('vite')
  const vite = await createServer({ root, configFile: join(root, 'vite.config.js'), cacheDir: join(root, 'node_modules/.vite/data-compat'),
    logLevel: 'error', server: { port: await freePort(), strictPort: true, hmr: false, watch: null } })
  try {
    await vite.listen()
    const base = `http://127.0.0.1:${vite.config.server.port}`, read = api(base)
    await servesCopy(base)
    if (synthetic) {
      const { makeSyntheticData } = await import('./data-compat/synthetic.mjs')
      const made = await makeSyntheticData(base, copy.canvas)
      if (flag('--break')) await unlink(join(copy.canvas, 'conversations', made.full, 'assets', 'synthetic-media-import-preview.png'))
    }
    const { conversations } = await read('/api/conversations')
    for (const [i, { id }] of conversations.entries()) {
      const { snapshot } = await read(`/api/canvas?conversation=${encodeURIComponent(id)}`)
      boards.push({ n: i + 1, id, counts: recordCounts(snapshot), files: await checkBoardFiles(base, id, snapshot) })
    }
    const opened = await windows('new', base, boards.map(({ n, id }) => ({ n, id })))
    for (const board of boards) {
      const found = opened.find(item => item.id === board.id) ?? { error: '没有结果' }
      board.current = found.error ? { error: found.error } : found
      finalSnapshots.set(board.id, (await read(`/api/canvas?conversation=${encodeURIComponent(board.id)}`)).snapshot)
    }
  } finally { await vite.close() }

  // The old app: its own service from the package, on the same copy, never at the same time.
  if (!skippedOld && !existsSync(oldPath)) skippedOld = `找不到 ${oldPath}`
  if (!skippedOld) {
    let app = oldPath
    if (oldPath.endsWith('.zip')) {
      const unpacked = join(scratch, 'data-compat-old-app')
      if (!existsSync(join(unpacked, 'hiCanvas.app'))) execFileSync('/usr/bin/ditto', ['-x', '-k', oldPath, unpacked])
      app = join(unpacked, 'hiCanvas.app')
    }
    const plist = join(app, 'Contents/Info.plist')
    oldVersion = execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist], { encoding: 'utf8' }).trim()
    const appRoot = join(app, 'Contents/Resources/app.asar'), port = await freePort(), base = `http://127.0.0.1:${port}`
    const service = launchDesktopProcess(join(app, 'Contents/MacOS/hiCanvas'), [join(appRoot, 'runtime/service.mjs')],
      { env: { ...process.env, HICANVAS_PORT: String(port), HICANVAS_APP_ROOT: appRoot, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['ignore', 'ignore', 'ignore'] })
    try {
      await servesCopy(base, () => service.check())
      const read = api(base)
      for (const board of boards) {
        const served = await read(`/api/canvas?conversation=${encodeURIComponent(board.id)}`).catch(error => ({ error: error.message }))
        board.old = served.error ? { error: served.error }
          : { read: snapshotDifference(finalSnapshots.get(board.id), served.snapshot), files: await checkBoardFiles(base, board.id, served.snapshot) }
      }
      const opened = await windows('old', base, boards.filter(board => !board.old.error).map(({ n, id }) => ({ n, id })))
      for (const found of opened) {
        const board = boards.find(item => item.id === found.id)
        board.old = found.error ? { error: found.error } : { ...board.old, ready: found.ready,
          counts: countDifference(found.want, found.editorCounts ?? {}), openWrites: found.openWrites, seen: found.seen }
      }
    } finally { await service.stop() }
  }

  const result = report({ boards, oldVersion, skippedOld })
  problems = result.problems
  const title = `资料兼容检查（${synthetic ? '合成资料' : '资料副本'}，只报数量）`
  const text = [title, ...result.lines, ...problems.map(line => `✖ ${line}`)].join('\n')
  if (synthetic) {
    const { secrets } = await import('./data-compat/synthetic.mjs')
    const leaked = Object.values(secrets).filter(secret => text.includes(secret) || JSON.stringify(boards).includes(secret))
    if (leaked.length) throw new Error('报告里出现了画板内容，检查本身有问题。')
  }
  await writeFile(reportPath, JSON.stringify({ boards, oldVersion, skippedOld, problems }, null, 2))
  console.log(`${text}\n${problems.length ? '有问题' : '全部通过'}；明细：${reportPath}`)
} finally {
  await rm(run, { recursive: true, force: true })
  if (synthetic && !flag('--keep')) await rm(synthetic, { recursive: true, force: true })
}
process.exitCode = problems.length ? 1 : 0
