// First, for the parts of the interface read their words as they load.
import './words.js'
import { atom, react } from '@tldraw/state'
import { prepareCanvasFonts } from '../../renderer/index.js'
import { saveFile } from '../../src/new-editor/save-file.js'
import { mountStudioUi } from '../../ui/studio/index.js'
import { createAgent } from './agent.js'
import { mountBoard } from './board.js'
import { createBoards } from './boards.js'
import { bytesOf, fileName, pdf, zip } from './files.js'
import { createPictures } from './pictures.js'
import { serviceBoard } from './service-board.js'
import logo from '../../brand/favicon.svg'
import '../../src/styles/tokens.css'
import '../../src/styles/ui-tokens.css'
import '../../src/styles/fonts.css'
import '../../ui/kit/kit.css'
import './studio.css'
import './preview.css'

// The studio interface on real boards, all in memory: nothing is read from or written to the local service,
// and no model is asked. `?quick` has the stand-in agent answer at once, for checks, and `?slow` has it take three
// times as long; `?service=<id>` opens a board of the service instead, for a walk only.
const options = new URLSearchParams(location.search),
  app = document.querySelector('#app'),
  slot = document.createElement('div')
slot.className = 'st-board'
app.append(slot)
await prepareCanvasFonts(document)
const dark = matchMedia('(prefers-color-scheme: dark)'),
  still = matchMedia('(prefers-reduced-motion: reduce)').matches
app.toggleAttribute('data-calm', still)
const memory = {
  read: (name, or) => {
    try {
      return JSON.parse(localStorage.getItem(`studio:${name}`)) ?? or
    } catch {
      return or
    }
  },
  keep: (name, value) => {
    try {
      localStorage.setItem(`studio:${name}`, JSON.stringify(value))
    } catch {
      /* 存不下就只在这次有效。 */
    }
  },
}
const pictures = createPictures(),
  boards = createBoards({ pictures }),
  current = atom('studio board', null)
const kept = atom(
  'studio library',
  Object.values(pictures.starting()).map((picture, i) => ({
    ...picture,
    id: `kept-${i}`,
    note: '一开始就有',
    at: Date.now() - (i + 1) * 36e5,
    mine: true,
  })),
)
const library = {
  list: kept,
  add: one => kept.set([{ ...one, id: `kept-${kept.get().length}-${Date.now()}`, at: Date.now(), mine: false }, ...kept.get()]),
  remove: id => kept.set(kept.get().filter(one => one.id !== id)),
  restore: list => kept.set(list),
}
const agent = createAgent({ pictures, library, board: () => current.get(), speed: options.has('quick') ? 0.04 : options.has('slow') ? 3 : 1 })
let ui = null,
  opening = 0,
  stopKeeping = null
const theme = () => ({ preference: memory.read('theme', 'system'), system: dark.matches ? 'dark' : 'light' })
const keep = (blob, name) => saveFile(document, blob, fileName(name), new AbortController().signal)
const say = (error, tone = 'warn') => {
  if (!error) return
  if (tone === 'warn') console.warn(error)
  ui?.toast({ tone, text: error.message ?? String(error) })
}

async function open(id) {
  const turn = ++opening,
    board = boards.get(id)
  if (!board || current.get()?.id === id) return
  agent.stop()
  stopKeeping?.()
  current.get()?.dispose()
  current.set(null)
  const mounted = await mountBoard(slot, {
    board,
    pictures,
    theme: theme(),
    reduceMotion: still,
    sandbox: Boolean(navigator.webdriver),
    takesKey: event => ui?.takesKey(event) ?? false,
    onError: say,
    onWarn: say,
  })
  if (turn !== opening) return mounted.dispose()
  const preferences = memory.read('preferences', {})
  if (Object.keys(preferences).length) mounted.interaction.setPreferences(preferences)
  ui?.room(mounted)
  if (!board.camera) {
    const all = mounted.everything()
    mounted.interaction.setCamera(all ? mounted.fitted(all, { max: 1 }) : { x: 0, y: 0, z: 1 })
  }
  current.set(mounted)
  // Set by a button here or by one of the editing layer's keys, they are the same for every board and next time.
  stopKeeping = react('studio preferences kept', () => {
    const { snapMode, grid, inputDevice, reduceMotion } = mounted.interaction.getPreferences()
    memory.keep('preferences', { snapMode, grid, inputDevice, ...(reduceMotion !== still && { reduceMotion }) })
    memory.keep('theme', mounted.interaction.state.get().themePreference)
  })
  mounted.focus()
}
dark.addEventListener('change', () => current.get()?.interaction.setTheme({ system: dark.matches ? 'dark' : 'light' }))

const host = {
  board: current,
  boards: { ...boards, open, start: () => boards.create() },
  agent,
  pictures,
  library,
  memory,
  setTheme: preference => current.get()?.interaction.setTheme({ preference }),
  setPreferences: patch => current.get()?.interaction.setPreferences(patch),
  download: async (src, name) => keep(await (await fetch(src)).blob(), name),
  saveDrawing: ({ bytes, mime }, name) => keep(new Blob([bytes], { type: mime }), name),
  // Several files as one: a zip of them, or pictures as the pages of a PDF.
  saveZip: (files, name) => keep(zip(files.map(file => ({ ...file, name: fileName(file.name) }))), `${name}.zip`),
  savePages: async (pages, name) =>
    keep(
      pdf(
        await Promise.all(
          pages.map(async page => {
            const { w, h } = await pictures.meet(page.src, page.name)
            return { bytes: await bytesOf(page.src), w, h }
          }),
        ),
      ),
      `${name}.pdf`,
    ),
}
ui = mountStudioUi(app, { host, slot, logo })
agent.seed([
  { id: 'chat-now', title: '新对话', at: Date.now(), messages: [] },
  {
    id: 'chat-colour',
    title: '四张海报的配色',
    at: Date.now() - 27 * 36e5,
    messages: [
      { id: 'c1', from: 'user', parts: [{ text: '四张海报放一起会不会太花？' }], at: Date.now() - 27 * 36e5 },
      {
        id: 'c2',
        from: 'agent',
        state: 'done',
        steps: [],
        results: [],
        next: [],
        at: Date.now() - 27 * 36e5,
        text: '不会，它们靠三样东西连成一套：标题都在左下同一个位置，都是一轮圆日或圆月压着远山，底部都收在一块深色里。\n四季各占一个主色：青绿、橙红、灰紫、雪蓝，并排看正好走完一年。',
      },
    ],
  },
])
const real = options.get('service')
if (real) boards.putBack(serviceBoard(real))
await open(real ?? 'jieqi')
window.studio = { host, current, agent, pictures, ui }
document.body.dataset.ready = '1'
