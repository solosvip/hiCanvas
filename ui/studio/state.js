import { flushSync } from 'react-dom'
import { atom } from '@tldraw/state'
import { createMarks } from './marks-state.js'
import { words } from './words.js'

let made = 0
const endings = Object.freeze({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm' })
export const newId = kind => `${kind}-${Date.now().toString(36)}-${++made}`

// What the studio interface keeps for itself beside the board: which panels are open, what is pointed at,
// the quick edit, the notices. Whether a panel is open is remembered for the next time.
export function createStudio(host) {
  const { memory, agent } = host
  const kept = (name, value) => {
    const one = atom(`studio ui ${name}`, memory.read(name, value))
    return {
      get: () => one.get(),
      set: next => {
        one.set(next)
        memory.keep(name, next)
      },
      turn() {
        this.set(!one.get())
      },
    }
  }
  const ui = {
    layers: kept('layers', false),
    narrow: atom('studio narrow', false),
    agent: kept('agent', true),
    map: kept('map', false),
    tab: atom('studio drawer tab', 'layers'),
    finding: atom('studio finding', 0),
    entering: atom('studio layers opened by key', 0),
    renaming: atom('studio renaming', null),
    marking: atom('studio marking', false),
    active: atom('studio mark with its pill', null),
    lit: atom('studio mark pointed at', null),
    past: atom('studio sent mark', null),
    region: atom('studio outline', null),
    peek: atom('studio peek', null),
    quick: atom('studio quick edit', null),
    dialog: atom('studio dialog', null),
    create: atom('studio create menu', null),
    tuning: atom('studio tuning', null),
    show: atom('studio slide show', null),
    busy: atom('studio busy pictures', {}),
    toasts: atom('studio notices', []),
    draftText: atom('studio words to write', null),
  }
  const here = () => host.board.get()

  function dismiss(id) {
    if (!ui.toasts.get().some(one => one.id === id && !one.leaving)) return
    ui.toasts.set(ui.toasts.get().map(one => (one.id === id ? { ...one, leaving: true } : one)))
    setTimeout(() => ui.toasts.set(ui.toasts.get().filter(one => one.id !== id)), 220)
  }
  function toast({ text, tone = 'plain', label, action }) {
    const id = newId('notice'),
      same = ui.toasts.get().find(one => one.text === text && !one.leaving)
    if (same) dismiss(same.id)
    ui.toasts.set([...ui.toasts.get().slice(-2), { id, text, tone, label, action }])
    setTimeout(() => dismiss(id), action ? 6500 : 3400)
    return id
  }
  const marks = createMarks({ host, ui, toast })

  // Said to the agent, by the box at the right or the one of the quick edit: the marks it names are put away.
  async function send(parts, options) {
    await marks.settled()
    const now = new Map(marks.list.get().map(one => [one.id, one]))
    const said = parts.map(part => (part.mark && now.has(part.mark.id) ? { mark: { ...part.mark, ...plainMark(now.get(part.mark.id)) } } : part))
    void marks.remove(said.map(part => part.mark?.id).filter(Boolean), { sent: true })
    setMarking(false)
    return agent.send(said, options)
  }
  function setMarking(on) {
    if (ui.marking.get() === on) return
    const board = here()
    if (on) {
      closeQuick({ stay: true })
      if (board?.interaction.state.get().toolId !== 'select') board?.interaction.setTool('select')
    }
    ui.marking.set(on)
    if (!on) {
      ui.region.set(null)
      ui.active.set(null)
    }
    board?.focus()
  }

  // The quick edit: the picture brought near, with room under it to write; back where it was afterwards.
  function openQuick(shapeId, markId = null) {
    const board = here()
    if (!board?.picture(shapeId)) return
    const back = ui.quick.get()?.back ?? board.interaction.state.get().camera,
      { head, edge, foot, quick, part, far } = studio.sizes,
      near = board.fitted(board.box(shapeId), { top: head + edge, bottom: foot + quick + part, left: far, right: far, max: 2 })
    ui.marking.set(false)
    ui.region.set(null)
    ui.active.set(markId)
    ui.tuning.set(null)
    ui.quick.set({ shapeId, markId, back, near })
    void board.glide(near)
  }
  function closeQuick({ stay = false } = {}) {
    const quick = ui.quick.get(),
      board = here()
    if (!quick) return
    ui.quick.set(null)
    ui.active.set(null)
    const { camera } = board.interaction.state.get(),
      still = ['x', 'y', 'z'].every(key => Math.abs(camera[key] - quick.near[key]) < 0.5)
    if (!stay && still) void board.glide(quick.back)
    if (!stay) board.focus()
  }
  // A picture worked on straight from its bar (变清晰, 去背景…): one thing at a time on each.
  async function work(shapeId, label, run) {
    if (ui.busy.get()[shapeId]) return
    ui.busy.set({ ...ui.busy.get(), [shapeId]: label })
    try {
      return await run()
    } catch (error) {
      failed(error)
    } finally {
      const { [shapeId]: _, ...rest } = ui.busy.get()
      ui.busy.set(rest)
    }
  }
  // Less motion asked for, of the system or in the settings.
  const calm = () => here()?.interaction.state.get().reduceMotion ?? false
  // The conversation opened with the caret in its message at once: what is typed next must not fall on the board.
  function talk(end) {
    flushSync(() => ui.agent.set(true))
    studio.composer?.focus(end)
  }
  // Chosen pictures taken into the message box, to be written about.
  function askAbout(ids) {
    if (!ids.length) {
      toast({ text: words.agent.nonePicture })
      return
    }
    talk(true)
    for (const id of ids) {
      const { name, src } = here().picture(id)
      studio.composer?.insert(newId('ref'), { kind: 'picture', shapeId: id, name, src })
    }
  }
  const save = async (src, name) => {
    try {
      await host.download(src, `${name}.${endings[/^data:([^;,]+)/.exec(src)?.[1]] ?? 'jpg'}`)
    } catch (error) {
      failed(error)
    }
  }
  const failed = error => {
    console.error(error)
    toast({ tone: 'warn', text: words.failed })
  }
  // An action of the editing layer. Refused, it says so; a picture copied says so too, for nothing else shows it.
  // An edit that went wrong has told of it itself.
  async function act(id) {
    const output = /^(copy-as|print)/.test(id)
    try {
      const result = await here().interaction.runAction(id)
      if (result?.status === 'unavailable') toast({ text: words.notNow })
      else if (output && result?.status !== 'complete') toast({ tone: 'warn', text: words.failed })
      else if (id.startsWith('copy-as')) toast({ tone: 'good', text: words.copied })
    } catch (error) {
      if (output) failed(error)
    }
    here()?.focus()
  }
  const say = text => {
    ui.agent.set(true)
    ui.draftText.set({ text, at: Date.now() })
  }
  const studio = {
    host,
    ui,
    agent,
    marks,
    here,
    toast,
    dismiss,
    send,
    setMarking,
    openQuick,
    closeQuick,
    work,
    act,
    failed,
    say,
    save,
    calm,
    talk,
    askAbout,
    composer: null,
    sizes: null,
    openMarkMenu: () => {},
  }
  return studio
}
export const plainMark = ({ id, n, name, part, shapeId, x, y }) => ({ id, n, name, part, shapeId, x, y })
