import '../test-sandbox.mjs'
import assert from 'node:assert/strict'
import { shellBoard } from './shell-board.mjs'
import { awkwardSaves } from './shell-saves.mjs'
import { windowSteps } from './shell-window-steps.mjs'
import { panelSteps } from './shell-panel-steps.mjs'
import { keySteps } from './shell-key-steps.mjs'
import { frameSteps } from './shell-over-frames.mjs'
import { pasteSteps } from './shell-paste-steps.mjs'
import { checkLateCopy } from './shell-late-copy.mjs'
import { handsOn } from './shell-hands.mjs'
import { videoSteps } from './shell-video-seek.mjs'
import { sharpSteps } from './shell-sharp-steps.mjs'
import { savingSteps } from './shell-saving-steps.mjs'
import { unsavedSteps } from './shell-unsaved.mjs'
import { heldExports, exportSteps } from './shell-export-steps.mjs'

// #621: the Swift shell itself (desktop/mac), started as the person starts it and worked as they work
// it, under its control port (tools/shell-control.mjs), on synthetic boards (./shell-board.mjs); the
// shell keeps out of the person's way (its windows clear and letting clicks through, the app never the
// active one, a crash ending it quietly). In parts (#884): `node shell-check.mjs window saving` goes through those
// two, one after the other in one app, each on a board of its own; without a name, through all of them.
const parts = {
  // The window as it opens, and the first thing selected in it, are about an app just opened: `anew`, it is opened
  // for them.
  window: { steps: windowSteps, anew: true },
  panels: { steps: panelSteps },
  keys: { steps: keySteps },
  frames: { steps: frameSteps },
  paste: { steps: pasteSteps },
  late: { steps: it => checkLateCopy(it, handsOn(it)) },
  paused: { steps: videoSteps('paused') },
  playing: { steps: videoSteps('playing') },
  // Its window has to be seen: in the cloud only, never over what someone is doing.
  sharp: { steps: sharpSteps, seen: true },
  exporting: { steps: it => exportSteps(held)(it) },
  // The last two leave the app with no window, and ended.
  unsaved: { steps: unsavedSteps },
  saving: { steps: savingSteps, anew: true },
}
const asked = process.argv.slice(2), unknown = asked.filter(name => !Object.hasOwn(parts, name))
if (unknown.length) throw new Error(`外壳检查没有这一段：${unknown.join('、')}（有：${Object.keys(parts).join('、')}）。`)
const chosen = Object.keys(parts).filter(name => !asked.length || asked.includes(name))
if (!process.env.GITHUB_ACTIONS && chosen.some(name => parts[name].seen)) {
  console.error('外壳检查的 sharp 一段（放大后清不清、画面盖没盖住工具条）要开一个看得见的窗口，只在云端做：本机不跑，没验。')
  process.exit(1)
}

// How the page stands with its frames: whether it counts as seen, and how long the next one takes, a second at most.
const drawing = async it => {
  const page = await it.shell.evaluate(`const from = performance.now()
    const frame = await Promise.race([new Promise(done => requestAnimationFrame(() => done(performance.now() - from))),
      new Promise(done => setTimeout(done, 1000, null))])
    return { page: document.visibilityState, frame }`)
  return JSON.stringify({ ...page, windows: await it.shell.windows() })
}

const seconds = since => Math.round((performance.now() - since) / 100) / 10
const held = heldExports(), saves = awkwardSaves(), port = Number(process.env.HICANVAS_SHELL_PORT || 43472), report = {}
// What the board's server asks first: the saves' trouble, then the exports held.
const first = (request, response, next) => saves.first(request, response, () => held.first(request, response, next))
const it = await shellBoard({ name: 'shell-check', run: chosen.join('-'), port, title: '合成外壳检查', first })
console.log(`NATIVE-CASE shell 服务和画板备好 ${seconds(0)} 秒`)
try {
  for (const name of chosen) {
    const started = performance.now(), { steps, anew } = parts[name]
    if (!it.shell || anew) {
      if (it.shell) {
        await it.noteScripts()
        assert.equal(await it.shell.quit(), 0, '外壳没有好好退出')
        await it.newBoard()
      }
      await it.open()
    } else await it.next()
    const opened = seconds(started)
    // What fails for want of a drawn frame fails anywhere: with it, whether the page still gets its frames (#948).
    report[name] = await steps(it, saves).catch(async error => {
      throw new Error(`${error.message}\n画面：${await drawing(it).catch(other => other.message)}`, { cause: error })
    })
    console.log(`NATIVE-CASE shell ${name} ${seconds(started)} 秒，其中打开 ${opened} 秒`)
  }
  if (await it.shell.ended(0) === null) {
    if (await it.canvasWindow()) await it.noteScripts()
    assert.equal(await it.shell.quit(), 0, '外壳没有好好退出')
  }
} finally {
  await it.finish()
}
console.log(JSON.stringify({ output: it.output, ...report }))
