import { createElement as h, Fragment, useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, Copy, FolderOpen } from 'lucide-react'
import { useDescribe } from '../language.js'
import { useStudioText } from './language.js'
import { Button, glyph } from './parts.js'

// How often what the desktop app has put in place is asked for again: the first time it takes a moment.
const again = 1000

// How an AI outside comes to the boards (#947): the desktop app puts a skill where that AI looks for its skills, and has
// the words to send it. `connection` is the desktop app ({ skillStatus, copySkillPrompt, chooseSkillDirectory }), null in
// a browser, which can do neither; what the app says itself (a message, what was copied) it says in its own words.
export function Connection({ connection }) {
  const text = useStudioText().connection, say = useDescribe()
  const [state, setState] = useState({ status: 'checking' }), [busy, setBusy] = useState(false), [said, setSaid] = useState(null)
  useEffect(() => {
    if (!connection) return undefined
    let live = true
    const read = quiet => connection.skillStatus().then(value => { if (live) setState(value) }, error => {
      if (live && !quiet) setState({ status: 'error', message: error.message })
    })
    void read(false)
    const timer = setInterval(() => read(true), again)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [connection])
  const run = async act => {
    setBusy(true)
    setSaid(null)
    try { await act() } catch (error) { setSaid(error) } finally { setBusy(false) }
  }
  const good = state.status === 'installed', where = state.destination || state.directory
  const does = (icon, label, tone, act, off = false) =>
    h(Button, { icon, label, tip: false, tone, disabled: busy || off, onClick: () => run(act) }, label)
  return h(Fragment, null,
    h('p', { className: 'st-read' }, text.help),
    connection ? h('div', { className: 'st-connection' },
      h('div', { className: 'st-connection-state', 'data-good': good || undefined }, glyph(good ? CircleCheck : CircleAlert, 18),
        h('div', { className: 'st-cut' }, text.states[state.status] ?? text.states.missing,
          state.directory && h('small', { className: 'st-cut', title: where }, where))),
      state.message && (state.status === 'error' ? h('p', { className: 'st-wrong', role: 'alert' }, state.message) : h('p', { role: 'status' }, state.message)),
      h('div', { className: 'st-connection-does' },
        does(Copy, text.copy, 'brand', async () => setSaid(await connection.copySkillPrompt()), !good),
        does(FolderOpen, state.directory ? text.change : text.choose, 'line', async () => setState(await connection.chooseSkillDirectory()))),
      said && h('p', { role: 'status' }, say(said))) : h('p', { className: 'st-read' }, text.desktopOnly),
    h('small', { className: 'st-settings-foot' }, text.foot))
}
