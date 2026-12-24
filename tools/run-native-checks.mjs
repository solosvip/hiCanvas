#!/usr/bin/env node
// Native checks: pages in WebKit, and the Swift shell itself, driven with real input events.
// Most run on GitHub's Linux machines and a few on its Macs (#369), split over several with
// --where linux --shard 2/4 and balanced by the times measured there in
// tools/native-check-times.json; the rest pass on neither and run on the Mac that does the
// work (#316, #368), several at once, longest first by tools/native-local-times.json.
// While working, --only runs the few a change touches. Each check's output and evidence stay under
// .scratch/native-checks and its own .scratch folder; only the results are printed.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { appendFileSync, createWriteStream, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { basename, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { retriesFile } from './cloud-records.mjs'
import { holdMachine, localConfig, whileLocked } from './native-lease.mjs'
import { keepBrowser, mayAsk } from './native-browser.mjs'
import { coverageStore, fingerprint, keepRecord, markFull, readCoverage, recordingEnv, recordPath } from './native-coverage.mjs'
import { recordSlot, saveRecord, snapshot } from './native-coverage.mjs'
import { selectChecks } from './native-select.mjs'
import { selectLater } from './native-later.mjs'
import { cloudRules } from './native-select-rules.mjs'
import { haveCommits } from './record-commits.mjs'
import { firstPort } from './renderer-preview/native-lane.mjs'
import { sectionsOf, shareSeconds } from './renderer-preview/smoke-sections.mjs'
import { runQueue } from './work-queue.mjs'
import { joinRound } from './round-list.mjs'
import { testShares, testTimes } from './run-test-shard.mjs'
import { portVariable, readingParts } from './ui-preview/readings-parts.mjs'
import { englishShare } from './ui-preview/english-parts.mjs'
import { due, mainScratch } from './scratch-prune.mjs'
import { keepFailure } from './native-failures.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

// One long check in shares, which can run on several machines at once (#321, #328).
function shares(name, count, file = name, args = []) {
  return Array.from({ length: count }, (_, i) => [`${name}-${i + 1}`, file, args, `${i + 1}/${count}`])
}

// [id, check file in tools/renderer-preview, arguments, which share of it]; renderer-smoke
// is the browser regression. Where each runs: on GitHub's Linux machines unless named here.
// On GitHub's Macs those that need a Mac's WebKit (#368, #369) and, after a merge, those that lay words out with its
// fonts (`onMacToo`; the machine made to be in Chinese and to have the PingFang every Mac installs with its system,
// #754). None is left for the Mac that does the work; a check that passes nowhere in the cloud goes in `local`.
// What takes long goes in shares of about 20 s (#883), so that the machines end together.
// The interface in English with nothing cut off or sticking out (#539), every part walked by its
// own steps, in shares as long as its longest part; in WebKit (#622).
const english = shares('english-layout', 50)
// The interface's parts, each compared with readings of the old one taken on this Mac, text widths included (#437, #438,
// #442, #439, #457, #458, #459, #440, #441, #443, #510, #447, #498, #446). What WebKit reads otherwise is listed path by
// path in tools/ui-preview/webkit-differences/ (#716), and what Linux reads otherwise again in linux-differences/ (#886).
const readingNames = ['ui-kit', 'toolbar', 'navigation', 'quick-actions', 'main-menu', 'preferences', 'shortcuts-dialog', 'context-menu',
  'style-panel', 'image-toolbar', 'video-toolbar', 'page-toolbar', 'slides-toolbar', 'link-dialog', 'film-bar', 'generation-panel',
  'screen-reader', 'host-menu', 'slides-show', 'draft-panel', 'film-panel', 'slides-panel', 'embed-dialog']
const reading = name => ['ui-kit', 'toolbar'].includes(name) ? [name] : [name, 'readings', [name]]
// The longest are read in stages (tools/ui-preview/stages.mjs), the others one theme in each share, the shortest whole.
const readingShares = { 'ui-kit': 1, 'main-menu': 8, preferences: 6, 'shortcuts-dialog': 1, 'context-menu': 6, 'style-panel': 4,
  'image-toolbar': 4, 'page-toolbar': 6, 'slides-toolbar': 3, 'host-menu': 1 }
const readings = readingNames.flatMap(name => {
  const [id, file = id, args = []] = reading(name), count = readingShares[name] ?? 2
  return count === 1 ? [reading(name)] : shares(id, count, file, args)
})
// Those named `shell…` start the Swift shell itself (#621), which only a Mac runs: on one of GitHub's by
// themselves, one after the other, its screen made big enough for the window (tools/cloud-screen.swift, #733). They time
// frames and clicks, and beside another check on that machine they fail now and then.
// video-frames runs on the Macs: the first frame is missing only in a Mac's WebKit (#661); video too, as it
// clicks the video's own controls where WebKit puts them on the Mac (#622). film-export too: only a Mac's WebKit
// has the H.264 and AAC encoders the export needs, as the app's (#728); film-failures, where an export is stopped or
// runs out of time, runs on Linux (#884).
const places = {
  mac: ['video', 'video-frames', 'film-export'],
  local: [],
  shell: ['shell', 'shell-keys', 'shell-video', 'shell-saving'],
}
const placeOf = id => Object.keys(places).find(where => places[where].includes(id)) ?? 'linux'
// What each opens: a page in Playwright's WebKit (#618, ADR 0025), or the Swift shell itself (#621), which
// needs no browser. The cloud installs only what a machine's checks need (--list tells its step).
const swift = places.shell
// Of those on Linux, these run on a Mac as well, under a name of their own, once a change is merged (#883): they lay
// words out, and only there with the fonts people see, or hold pixels to a Mac's (outlines, details, #893; controls, how
// WebKit draws a control nobody styled, #772). Main's round sees to it; no pull request waits for a Mac's time. Of them
// it runs those the change reaches, all once a day (--later, #906). In fewer shares where they can be: two run at a time
// there, and each takes its time to start.
const onMacToo = checks => [
  ...checks.filter(([id]) => id === 'controls'), ...readingNames.map(reading), ...shares('english-layout', 14), ...shares('renderer-smoke', 6),
  ...shares('text', 2), ...shares('outlines', 3), ...shares('details', 2), ...shares('export', 2), ...shares('flatten', 2),
]
const listed = [
  ...shares('selection-semantics', 6), ...shares('outlines', 12), ...shares('details', 9), ...shares('theme', 5), ...shares('image', 2, 'image', ['--port']),
  ...shares('text', 7), ...shares('text-format', 4, 'text', ['--format']), ...shares('typing', 25, 'text', ['--typing']),
  ...shares('command', 14, 'text', ['--command']), ...shares('note', 2), ['minimap'], ...shares('frame', 4), ...shares('embeds', 5),
  ['bookmark-media'], ...shares('shape-links', 3), ...shares('connection', 9), ['eraser'], ...shares('laser', 3), ...shares('snapping', 3), ['draw'],
  ['video', 'video', ['--port']], ['video-frames', 'video', ['--port', '--frames']], ['video-board', 'video', ['--port', '--board']],
  ['film-export', 'film-export', ['--export']], ['film-failures', 'film-export', ['--failures']],
  ...shares('content-channel', 3), ['handles'], ['controls'], ...shares('dark-windows', 2), ...shares('sharp-pages', 3),
  ['copy-image'], ['print'], ...shares('annotation', 3), ['recorder'],
  ['slides'], ...shares('actions', 2), ...shares('focus', 8), ...shares('export', 5), ...shares('flatten', 3),
  // The app itself opened, by what is done there (#884).
  ['host', 'host', ['opening', 'clipboard']], ['host-saving', 'host', ['saving', 'requests']],
  ['host-hands', 'host', ['hands']], ['host-built', 'host', ['built']],
  // The studio interface behind `?ui=studio` (#946), its parts about as long together.
  ['studio', 'studio', ['shapes', 'pens']], ['studio-view', 'studio', ['view', 'keys']], ['studio-looks', 'studio', ['looks', 'off']],
  ['studio-corner', 'studio', ['menu', 'settings', 'library']], ['studio-boards', 'studio', ['boards']],
  ['studio-menus', 'studio', ['right', 'right-out', 'notices']], ['studio-make', 'studio', ['create', 'export']],
  ['studio-bar', 'studio', ['bar-shapes', 'bar-words', 'bar-pictures', 'bar-things', 'bar-media']],
  ['studio-ai', 'studio', ['make-image', 'make-agent']],
  ['studio-over', 'studio', ['hints', 'show']],
  ['studio-compare'],
  ...shares('clipboard', 3), ...shares('control-clipboard', 4), ['record-conflicts'], ...shares('resource-conflicts', 3), ...readings,
  // One for each of the shell's machines, their parts about as long together (NATIVE-CASE shell in the logs): the app is
  // opened once for all of a machine's, which takes some seven seconds with the board's server (#884).
  ['shell', 'shell', ['window', 'exporting', 'unsaved']], ['shell-keys', 'shell', ['panels', 'keys', 'sharp']],
  ['shell-video', 'shell', ['frames', 'paused', 'playing']], ['shell-saving', 'shell', ['paste', 'late', 'saving']],
  ...shares('renderer-smoke', 14), ...english,
]
const native = ([id, file = id, args = [], part]) => ({ id, file, args, part, where: placeOf(id), browser: swift.includes(id) ? 'swift' : 'webkit' })
const later = check => ({ ...check, id: `${check.id}-mac`, where: 'mac', merged: true })
export const nativeChecks = [...listed.map(native), ...onMacToo(listed).map(native).map(later)]
// The browsers some checks need, for the cloud to install only then.
export const browsersFor = checks => ['webkit'].filter(browser => checks.some(check => check.browser === browser))

// One port for all the checks of a lane: they run one after another in it. The parts compared
// with the old interface's readings are told theirs by name, every part on the list (#457).
const ports = ['SELECTION', 'DETAILS', 'OUTLINES', 'THEME', 'BOOKMARK_MEDIA', 'ACTION', 'ANNOTATION', 'CLIPBOARD', 'CONNECTION',
  'EMBED', 'COPY_IMAGE', 'DRAW', 'ERASER', 'EXPORT', 'FLATTEN', 'SHAPE_LINK', 'LASER', 'PRINT', 'FRAME', 'MINIMAP', 'SLIDES', 'FOCUS',
  'SNAPPING', 'NOTE', 'TEXT', 'CONTROL_CLIPBOARD', 'RECORD_CONFLICTS', 'RESOURCE_CONFLICTS', 'HOST', 'UI_KIT', 'TOOLBAR', 'SHELL', 'SHELL_INPUT', 'SHELL_SHARP',
  'FILM', 'CHANNEL', 'HANDLES', 'CONTROLS', 'STUDIO']
  .map(name => `HICANVAS_${name}_PORT`).concat(Object.keys(readingParts).map(portVariable))
const system = process.platform === 'darwin' ? 'mac' : 'linux'
// Which work copy, branch and commit a run was on, for the evidence a failure keeps.
const source = () => {
  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  return `工作区 ${basename(root)}，分支 ${git(['rev-parse', '--abbrev-ref', 'HEAD'])}，提交 ${git(['rev-parse', '--short', 'HEAD'])}`
}
const logs = join(root, '.scratch/native-checks')
// The pages the checks open, each bundled by the first that opens it (page-bundle.mjs); made anew by every run, but for
// those a cloud machine made of this very code while it was being set up (bundle-ahead.mjs, #906).
const ahead = process.env.HICANVAS_PAGE_BUNDLES, bundles = ahead || join(logs, 'bundles')
// The last lines of a failed check's output, without terminal colours.
const tail = id => readFileSync(join(logs, `${id}.log`), 'utf8').replace(/\x1b\[[0-9;]*m/g, '').trimEnd().split('\n').slice(-12).map(line => `    ${line.slice(0, 300)}`).join('\n')

function option(name) {
  const at = process.argv.indexOf(name)
  return at === -1 ? null : process.argv[at + 1]
}

// What the runner takes. Anything else stops it before it starts a check (#622): it used to pass
// over what it did not know, so `--help` set off the whole local run.
const valued = {
  '--where': 'linux、mac、shell 或 local：只跑在那里跑的检查（本机默认 local，按改动挑）',
  '--only': '名字,名字：只跑这几项（不按改动挑）',
  '--shard': '第几份/共几份：云端分机器时跑自己那份',
  '--lanes': '几路：同时跑几项',
  '--port': `端口：各路从这个端口往上用（默认 ${firstPort}）`,
  '--select': '记录的文件夹：云端按 main 的执行记录挑检查',
  '--record': '记录的文件夹：边跑边记执行了哪些代码，存到这里',
  '--later': '记录的文件夹：合并后在 GitHub 的 Mac 上再看一遍的，只跑改动碰得到的和一天没跑过的',
}
const flags = {
  '--all': '本机不按改动挑，全跑',
  '--apart': '每项自己开浏览器，不和同一路的别的检查共用（查一项没过是不是共用惹的）',
  '--together': '云端一轮的机器从同一张单子上领，谁空了谁领下一件；单元测试分成小份也在单子上（--shard 说这是第几台）',
  '--list': '只列出要跑哪几项，不跑；在云端的步骤里，名字和要开的浏览器也记成那一步的输出 ids、browsers',
  '--help': '打印这段用法',
}
export const usage = ['用法：node tools/run-native-checks.mjs [选项]（npm run check:native -- [选项]）',
  ...Object.entries(valued).map(([name, what]) => `  ${name} ${what}`), ...Object.entries(flags).map(([name, what]) => `  ${name}：${what}`)].join('\n')
// 'help' when the run is only to say how to use it; an error naming what it does not take.
export function readArguments(args) {
  for (let i = 0; i < args.length; i++) {
    const name = args[i]
    if (Object.hasOwn(valued, name)) {
      if (args[i + 1] === undefined || args[i + 1].startsWith('--')) throw new Error(`${name} 后面要写${valued[name].split('：')[0]}。`)
      i++
    } else if (!Object.hasOwn(flags, name)) throw new Error(`不认识的参数：${name}`)
  }
  return args.includes('--help') ? 'help' : null
}

// On this Mac, off the cloud, a run told neither --where, --only nor --shard is the local one, chosen by the
// change on as many lanes as the cores allow (#597): before, it took every check, the cloud's too, on one lane.
export const whereFor = ({ where, only, shard, mac = system === 'mac', cloud = Boolean(process.env.CI) }) =>
  where ?? (mac && !cloud && !only && !shard ? 'local' : null)
const whereGiven = () => whereFor({ where: option('--where'), only: option('--only'), shard: option('--shard') })

// Longest first, each to the machine with the least so far.
export function shard(checks, times, index, count) {
  const loads = Array.from({ length: count }, () => ({ total: 0, ids: [] }))
  const cost = check => times[check.id] ?? 60
  for (const check of [...checks].sort((a, b) => cost(b) - cost(a) || a.id.localeCompare(b.id))) {
    const least = loads.reduce((best, load) => load.total < best.total ? load : best)
    least.total += cost(check); least.ids.push(check.id)
  }
  return checks.filter(check => loads[index - 1].ids.includes(check.id))
}

// On the Mac several run at once (#321), each lane with a port of its own counted up from
// --port and its own prebundled dependencies, taking the next check when it is free (#368). As many lanes
// as the machine has cores, less two for the system and the rest: 8 on an M1 Max, where
// the whole lot then took 143 s and checks timed by frames still passed. Only the local ones
// were proven side by side; the cloud ones keep one lane unless --lanes says otherwise.
export function laneCount(checks, { lanes, shard } = {}, cores = availableParallelism()) {
  if (lanes) return Number(lanes)
  return !shard && checks.every(check => check.where === 'local') ? Math.max(1, cores - 2) : 1
}
// Longest first (#368): the lanes take the next from here as each comes free, so one that
// finishes early is not left idle while another still has two to run.
export function queueOrder(checks, times) {
  return [...checks].sort((a, b) => (times[b.id] ?? 60) - (times[a.id] ?? 60) || a.id.localeCompare(b.id))
}
// The order the machines of a round take them in from their list (#918): longest first too, but what each takes at the
// start, one for every lane, is one from each part of them, or the first machine there would have the longest at once.
export function dealt(order, machines, lanes) {
  const first = order.slice(0, machines * lanes)
  return [...Array.from({ length: machines }, (_, i) => first.filter((_, at) => at % machines === i)).flat(), ...order.slice(first.length)]
}
// The checks shared out piece by piece, each share taking what its pieces take (#368, #539): the
// browser regression's sections and the English layout's parts, each share's and its seconds.
export const timedShares = Object.freeze({
  'renderer-smoke': { pieces: (part, parts) => [...sectionsOf(part, parts)], seconds: shareSeconds },
  'english-layout': { pieces: (part, parts) => englishShare(part, parts).ids, seconds: (part, parts) => englishShare(part, parts).seconds },
})
// Seconds each took: the cloud ones on the GitHub machine each runs on, the rest on the Mac.
const shareTimes = () => Object.fromEntries(nativeChecks.filter(check => Object.hasOwn(timedShares, check.file))
  .map(check => [check.id, timedShares[check.file].seconds(...check.part.split('/').map(Number))]))
export const checkTimes = () => ({
  ...JSON.parse(readFileSync(join(root, 'tools/native-check-times.json'), 'utf8')),
  ...JSON.parse(readFileSync(join(root, 'tools/native-local-times.json'), 'utf8')),
  ...shareTimes(),
  ...testTimes(),
})

const everything = [...nativeChecks, ...testShares], together = () => process.argv.includes('--together')
function machineShare(checks) {
  const [index, count] = option('--shard').split('/').map(Number)
  if (!(count >= 1 && index >= 1 && index <= count)) throw new Error('--shard 写成「第几份/共几份」，比如 2/4。')
  return shard(checks, checkTimes(), index, count)
}

function chosen() {
  const only = option('--only'), where = whereGiven()
  if (where && !['linux', 'mac', 'shell', 'local'].includes(where)) throw new Error('--where 只能是 linux、mac、shell 或 local。')
  if (only) {
    const ids = only.split(','), unknown = ids.filter(id => !everything.some(check => check.id === id))
    if (unknown.length) throw new Error(`没有这些真机检查：${unknown.join('、')}`)
    return everything.filter(check => ids.includes(check.id))
  }
  // Those that wait for the merge are none of a pull request's, which chooses by its change.
  const checks = (together() ? everything : nativeChecks).filter(check => (!where || check.where === where) && !(check.merged && option('--select')))
  return option('--shard') && !together() ? machineShare(checks) : checks
}

// What this machine is to run, handed out by the list its round shares (#918, tools/round-list.mjs), or null where there
// is none to be had. Nothing this starts is told what GitHub gives for asking.
async function fromRound(order, lanes) {
  const { HICANVAS_ROUND_URL: url, HICANVAS_ROUND_TOKEN: token, GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt } = process.env
  for (const name of ['HICANVAS_ROUND_URL', 'HICANVAS_ROUND_TOKEN']) delete process.env[name]
  const [part, machines] = option('--shard').split('/').map(Number), items = dealt(order, machines, lanes).map(check => check.id)
  const round = url && token || attempt > 1 ? await joinRound({ url, token, run, attempt: Number(attempt), part, items }) : null
  return round && (async function* () { for await (const id of round.mine) yield everything.find(check => check.id === id) })()
}

// What a local check runs on the Mac is recorded every time it runs, for choosing by the
// change (#322): a check runs only when something it ran has changed, and its record then
// moves on to the code it has now passed on; on this Mac each branch keeps its own (`slot`,
// #557), main's cloud run one per check. Recording slows a check by about half. A record is
// kept when its check passes; if what it ran cannot be read, this branch's record of it is
// dropped, and it runs next time unless another branch's record shows it need not.
async function record(check, folder, store, before, slot) {
  try {
    saveRecord(store, check.id, root, await readCoverage(root, folder), before, { slot })
  } catch (error) {
    try { rmSync(recordPath(store, check.id, slot), { force: true }) } catch { /* nothing more to drop: the check runs */ }
    console.log(`    ${check.id} 的执行记录没存下（${error.message}），本分支这项的记录删了；下次按改动挑时，别的分支没有对得上的记录就会跑它。`)
  } finally { rmSync(folder, { recursive: true, force: true }) }
}

// A check left out because another branch's record shows it passed on code that is the same
// where the check reaches keeps that record under this branch too, so that a later run on the
// other branch cannot take it away (#557). Choosing alone (--list, the merge command) keeps
// nothing.
function keepHeld(store, slot, held) {
  const kept = held.filter(({ id, record }) => {
    try { keepRecord(store, id, record, slot); return true } catch (error) { console.log(`  ${id} 沿用的记录没存下（${error.message}）`); return false }
  })
  if (kept.length) console.log(`本分支（${slot}）沿用别的分支对得上的记录：${kept.map(({ id, record }) => `${id}（${record.slot ?? '旧记录'}）`).join('、')}\n`)
}

// A check run while recording what it runs is slowed by about half, and one that hangs on
// timing can then fail where it passes unrecorded (#329). So a recorded check that fails is
// run once more, recording again, and that run decides; the first one's output is kept
// beside (<id>-recorded.log). A check that needs it often is caught over main's runs
// (tools/cloud-records.mjs); one that is broken fails twice. Some cannot pass recorded at
// all: how fast the pointer came and how long it rested decide where a connection holds,
// and recording stretches both. On main's cloud run (fallback) one that failed twice so
// runs a third time unrecorded, as a pull request runs it, and that decides: no record is
// kept, so pull requests always run it. Not on the Mac, whose merges want a record.
export async function attempt(check, env, recording, { fallback = false, start = run, read = id => readFileSync(join(logs, `${id}.log`), 'utf8'), aside = (id, name) => renameSync(join(logs, `${id}.log`), join(logs, `${id}-${name}.log`)), clear = folder => rmSync(folder, { recursive: true, force: true }) } = {}) {
  // Emptied first too: a run stopped halfway leaves its processes' marks there with no record
  // beside them, which would read as this run's process not writing its own (#486).
  if (recording) clear(recording)
  const first = await start(check, env, recording), output = read(check.id)
  if (!recording || first.code === 0) return { result: first, output }
  aside(check.id, 'recorded'); clear(recording)
  const second = await start(check, env, recording), again = read(check.id)
  if (second.code === 0 || !fallback) return { result: { ...second, seconds: first.seconds + second.seconds, rerun: true }, output: again }
  aside(check.id, 'recorded-again'); clear(recording)
  const third = await start(check, env, null), last = read(check.id)
  return { result: { ...third, seconds: first.seconds + second.seconds + third.seconds, rerun: true, unrecorded: true }, output: last }
}

// Its output goes to its own file: some checks print what cuts GitHub's log short. The Swift shell's
// checks first wait while the screen is locked (#690): its window takes no focus then. Once one has
// waited in vain, the others of the run (and its reruns) fail at once, for the same reason.
let locked = null
async function run(check, env, recording, browser = null) {
  if (check.browser === 'swift') {
    try {
      if (locked) throw locked
      await whileLocked()
    } catch (error) {
      locked = error
      writeFileSync(join(logs, `${check.id}.log`), `${error.message}\n`)
      return { id: check.id, code: 1, seconds: 0 }
    }
  }
  const script = check.tests ? 'tools/run-test-shard.mjs'
    : check.file === 'renderer-smoke' ? 'tools/renderer-smoke.mjs' : `tools/renderer-preview/${check.file}-check.mjs`
  const args = check.args.flatMap(arg => arg === '--port' ? [arg, env.HICANVAS_NATIVE_PORT] : [arg])
  const started = performance.now()
  return new Promise(resolve => {
    const log = createWriteStream(join(logs, `${check.id}.log`))
    const recorded = recording ? recordingEnv(recording, env) : {}
    const own = { ...env, ...recorded, ...check.part && { HICANVAS_NATIVE_PART: check.part }, ...browser && mayAsk }
    const child = spawn(process.execPath, [script, ...args], { cwd: root, env: own, stdio: ['ignore', 'pipe', 'pipe', ...browser ? ['ipc'] : []] })
    child.stdout.pipe(log, { end: false }); child.stderr.pipe(log, { end: false })
    browser?.serve(child, said => log.write(said))
    // A check that hangs is a failure, not a stuck machine.
    const timer = setTimeout(() => child.kill('SIGKILL'), 10 * 60 * 1000)
    const done = code => { clearTimeout(timer); log.end(() => resolve({ id: check.id, code, seconds: Math.round((performance.now() - started) / 1000) })) }
    child.once('error', error => { log.write(`${error.stack}\n`); done(1) })
    child.once('close', code => done(code ?? 1))
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    if (readArguments(process.argv.slice(2)) === 'help') { console.log(usage); process.exit(0) }
  } catch (error) { console.error(`${error.message}\n\n${usage}`); process.exit(2) }
  if (!process.argv.includes('--list')) await import('./cloud-only.mjs')
  let checks = chosen()
  // On the Mac the local ones run as the change needs, unless --all (#322); on the cloud a
  // pull request's run so by the records main's run left there (--select, #329). Records
  // are kept by the Mac for its local ones, and by main's run on the cloud for all it ran
  // (--record).
  const store = system === 'mac' && !process.env.CI ? coverageStore(root) : null, localChecks = nativeChecks.filter(check => check.where === 'local')
  const cloud = option('--select'), keep = option('--record') ?? store, slot = store && keep === store ? recordSlot(root) : null
  const listing = process.argv.includes('--list')
  // Nothing is left that only this Mac can run (#716): say so and end well, the main checkout's
  // .scratch still cleared once a day (#325). merge-pr.mjs reads the line printed for --list.
  if (!localChecks.length && whereGiven() === 'local' && !option('--only')) {
    const prune = [join(root, 'tools/scratch-prune.mjs'), '--daily']
    if (!listing && store && due(mainScratch(root))) spawnSync(process.execPath, prune, { cwd: root, stdio: 'inherit' })
    console.log(listing ? '要跑：不用跑\n' : '没有要在本机跑的。')
    process.exit(0)
  }
  if (!option('--where') && whereGiven() === 'local') console.log('本机默认只跑上不了云端的几项，按改动挑（全跑加 --all）。')
  if ((cloud || store && whereGiven() === 'local' && !option('--shard')) && !option('--only') && !process.argv.includes('--all')) {
    const natives = checks.filter(check => !check.tests)
    if (cloud) await haveCommits(root, cloud, natives.map(check => check.id))
    const { ids, lines, held } = selectChecks(root, cloud ?? store, natives, cloud ? { rules: cloudRules } : {})
    console.log(`按改动挑${cloud ? '云端' : '本机'}真机检查（--all 全跑）：\n${lines.map(line => `  ${line}`).join('\n')}\n要跑：${ids.length ? ids.join('、') : '不用跑'}\n`)
    checks = checks.filter(check => check.tests || ids.includes(check.id))
    if (!cloud && slot && !listing) keepHeld(store, slot, held)
  }
  // After a merge, of those a Mac goes through a second time (#906).
  if (option('--later')) {
    const pieces = check => timedShares[check.file]?.pieces(...check.part.split('/').map(Number)) ?? null, later = checks.filter(check => check.merged)
    await haveCommits(root, option('--later'), nativeChecks.filter(check => !check.merged).map(check => check.id))
    const { ids, lines } = selectLater(root, option('--later'), later, nativeChecks, { rules: cloudRules, pieces })
    console.log(`合并后在 GitHub 的 Mac 上再看一遍的：\n${lines.map(line => `  ${line}`).join('\n')}\n`)
    checks = checks.filter(check => !check.merged || ids.includes(check.id))
  }
  // Of a round that shares a list, the machine's own share is what it runs without one: of all there is, and then of what
  // was chosen, so that machines choosing by different records leave nothing out. One with none is not needed, unless it is
  // run again: then it may have taken something the time before.
  const own = together() ? machineShare(everything.filter(check => check.where === checks[0]?.where)).filter(check => checks.includes(check)) : checks
  if (listing && !own.length && !(process.env.GITHUB_RUN_ATTEMPT > 1)) checks = own
  const names = checks.map(check => check.id), told = listing && process.env.GITHUB_OUTPUT
  if (told) appendFileSync(told, `ids=${names.join(',')}\nbrowsers=${browsersFor(checks).join(' ')}\n`)
  if (listing || !checks.length) { console.log(names.join(' ')); process.exit(0) }
  const full = localChecks.length > 0 && localChecks.every(check => checks.includes(check))
  const base = Number(option('--port') || firstPort), count = laneCount(checks, { lanes: option('--lanes'), shard: option('--shard') })
  if (!(Number.isInteger(count) && count >= 1)) throw new Error('--lanes 写成同时跑几路，比如 4。')
  const times = checkTimes(), round = together() ? await fromRound(queueOrder(checks, times), count) : null
  if (together() && !round) console.log('::warning::领不到这一轮共用的单子，这一台照事先分好的跑。')
  if (!round) checks = own
  const order = queueOrder(checks, times), used = round ? count : Math.min(count, checks.length)
  // Off the cloud the run queues on this machine's whiteboard first and lets it go however
  // it ends (#335, tools/native-lease.mjs).
  const config = process.env.CI ? null : localConfig(mainScratch(root)), seconds = order.map(check => times[check.id] ?? 60)
  const longest = Math.max(...seconds, seconds.reduce((sum, value) => sum + value, 0) / used)
  // With the shell's checks, a locked screen is waited for before the machine is taken (#690): waiting holds nothing.
  if (order.some(check => check.browser === 'swift')) {
    try { await whileLocked() } catch (error) {
      console.error(error.message)
      process.exit(1)
    }
  }
  const release = config && await holdMachine({
    config, name: `hiCanvas 检查 ${basename(root).replace(/-{2,}/g, '-')}`, resources: ['hiCanvas 全量检查', `hiCanvas 端口 ${base}-${base + used - 1}`],
    ports: Array.from({ length: used }, (_, i) => base + i), minutes: Math.min(60, Math.max(10, Math.ceil(longest * 2 / 60))),
    note: `真机检查 ${checks.length} 项，${used} 路`,
  })
  if (release) { process.once('exit', release); for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, () => { release(); process.exit(130) }) }
  const before = keep && snapshot(root)
  // Once a day the main checkout's .scratch is cleared by its rules (#325), beside the checks.
  const pruned = store && due(mainScratch(root)) ? new Promise(resolve => {
    const child = spawn(process.execPath, [join(root, 'tools/scratch-prune.mjs'), '--daily'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }), out = []
    child.stdout.on('data', part => out.push(part)); child.stderr.on('data', part => out.push(part))
    child.once('error', error => resolve(`清理主目录 .scratch 没跑成：${error.message}`)); child.once('close', code => resolve(`${Buffer.concat(out).toString().trim()}${code ? `\n清理主目录 .scratch 出错（退出码 ${code}），这次没清完。` : ''}`))
  }) : null
  const started = performance.now(), results = []
  if (!ahead) rmSync(bundles, { recursive: true, force: true })
  mkdirSync(bundles, { recursive: true })
  // The unit tests are told of no lane, port or page of the checks beside them, and run one file at a time.
  const testEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(HICANVAS|NATIVE)_/.test(name))), HICANVAS_TESTS_AT_ONCE: '1' }
  const laneEnv = i => ({
    ...process.env, HICANVAS_NATIVE_PORT: String(base + i), HICANVAS_PAGE_BUNDLES: bundles, ...used > 1 && { HICANVAS_NATIVE_LANE: String(i + 1) },
    ...Object.fromEntries(ports.map(variable => [variable, String(base + i)])),
  })
  // On the cloud's Linux the checks of a lane share a browser, open before the first asks for it (#918). Not while they
  // are recorded: what a process ran is told by its own coverage.
  const sharing = system === 'linux' && !keep && !process.argv.includes('--apart') && browsersFor(checks).length > 0
  const browsers = Array.from({ length: sharing ? used : 0 }, (_, i) => keepBrowser(laneEnv(i)))
  const broken = await runQueue(round ?? order, used, async (check, i) => {
    const env = check.tests ? testEnv : laneEnv(i)
    // No pull request chooses by what those waiting for the merge ran: no record of it. Nor are the unit tests chosen.
    const recorded = keep && !check.merged && !check.tests && (option('--record') || check.where === 'local')
    const recording = recorded ? join(root, '.scratch/native-coverage-run', check.id) : null
    const { result, output } = await attempt(check, env, recording, {
      fallback: Boolean(option('--record')), start: (...given) => run(...given, check.tests ? null : browsers[i]),
    })
    if (recording && result.code === 0 && !result.unrecorded) await record(check, recording, keep, before, slot)
    else if (recording) rmSync(recording, { recursive: true, force: true })
    results.push(result)
    const passed = result.code === 0, logged = `.scratch/native-checks/${result.id}-recorded`
    if (result.unrecorded) {
      console.log(`  ${result.id} 边记录边跑两次都没过，不记录跑${passed ? '通过：跟时机有关，这次没存它的记录，PR 上照跑它' : '也没过'}（记录时的输出在 ${logged}*.log）`)
    } else if (result.rerun) console.log(`  ${result.id} 边记录边跑没过，又跑了一次${passed ? '，通过' : '，还是没过'}（第一次的输出在 ${logged}.log）`)
    // On the cloud machines how long each case took (#328).
    const cases = process.env.CI ? output.split('\n').filter(line => /^(NATIVE-CASE |看门狗：最慢|其余两秒以上的)/.test(line)) : []
    for (const line of cases) console.log(`  ${result.id} ${line.replace(/^NATIVE-CASE /, '')}`)
    writeFileSync(join(logs, 'results.json'), JSON.stringify({ system, results }, null, 2))
    console.log(`NATIVE ${result.id} ${result.code === 0 ? '通过' : '失败'} ${result.seconds} 秒${used > 1 ? `（第 ${i + 1} 路）` : ''}`)
    // Off the cloud a failure, or a pass only on its second run, keeps its evidence in the main
    // checkout, where neither running it again nor merging takes it (#474).
    if (!process.env.CI && (!passed || result.rerun)) {
      const kept = keepFailure({ root, id: result.id, scratch: mainScratch(root), note: source() })
      console.log(`    （这次的输出和它提到的截图另存在主目录 .scratch/${relative(mainScratch(root), kept)}，14 天后自动清）`)
    }
    const told = check.tests ? output.split('\n').filter(line => !line.startsWith('✔ ')).join('\n') : tail(result.id)
    if (result.code !== 0) console.log(`${told}\n    （全部输出：.scratch/native-checks/${result.id}.log）`)
  }).then(() => null, error => error)
  for (const browser of browsers) browser.stop()
  const failed = results.filter(result => result.code !== 0), total = results.reduce((sum, result) => sum + result.seconds, 0)
  const abreast = used > 1 ? `，分 ${used} 路同时跑，实际 ${Math.round((performance.now() - started) / 1000)} 秒` : ''
  console.log(`\n真机检查 ${results.length} 项，失败 ${failed.length} 项，共 ${total} 秒${abreast}。`)
  if (broken) console.error(`\n没有跑完：${broken.stack}`)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `| 检查 | 结果 | 秒 |\n| --- | --- | --- |\n${results.map(r => `| ${r.id} | ${r.code === 0 ? '通过' : '**失败**'} | ${r.seconds} |`).join('\n')}\n`)
  // All the local ones passed in one go: the next 24 hours choose by the change.
  if (store && full && !failed.length && !broken) { const code = fingerprint(before); markFull(store, code === fingerprint(snapshot(root)) ? code : null) }
  // Which ran again, for main's run to count over its last runs (#337, tools/cloud-records.mjs).
  if (option('--record')) {
    const retried = Object.fromEntries(results.map(result => [result.id, result.rerun && !result.unrecorded ? 1 : 0]))
    mkdirSync(keep, { recursive: true })
    writeFileSync(join(keep, retriesFile(checks, option('--shard') ?? undefined)), JSON.stringify(retried))
  }
  const cleared = await pruned
  if (cleared) console.log(`\n${cleared}`)
  process.exitCode = failed.length || broken ? 1 : 0
}
