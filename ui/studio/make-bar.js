import { createElement as h, Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useValue } from '@tldraw/state-react'
import { Spark } from '../../renderer/icons.js'
import { press } from '../after-close.js'
import { sends, useGenerationRequest } from '../generation-request.js'
import { useStudioText } from './language.js'
import { AddPicture, FilmLength, FilmStyle, FrameSize, Model, Pages, Pictures } from './make-parts.js'
import { Button } from './parts.js'

// Over a chosen AI frame (#963): one line that says what to fill it with, and 生成. How it is asked for
// and how that went are the default panel's (generation-request.js).

const manyPages = 5
// What stands round a new frame on the screen: seen whole between the first, it stays where it is; else the view draws
// back until it lies between the second, with room for its line over it and the tools under it.
const room = { seen: { top: 56, right: 24, bottom: 76, left: 24 }, fit: { top: 146, right: 48, bottom: 96, left: 48 } }
// How long after the bar has come its line takes the keys.
const settles = 60
const undoes = event => (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'z'

// What is being asked for, kept while the bar comes and goes: it is away while its frame is dragged.
export function useMake({ interaction, generation }) {
  const shown = useValue('studio make', () => {
    const panel = generation ? interaction.getGenerationPanel() : null
    return panel && JSON.stringify({ ...panel, bounds: null })
  }, [interaction, generation])
  useEffect(() => interaction.roomForMade(room), [interaction])
  const panel = useMemo(() => shown ? JSON.parse(shown) : null, [shown]), id = panel?.id
  const request = useGenerationRequest({ panel, generation })
  const [pages, setPages] = useState({ of: null, count: manyPages })
  // The frame whose line has had the keys: it takes them once for a choosing, so that ⌘Z after a drag is the board's.
  const asked = useRef(null), wrote = useRef(false)
  useEffect(() => { asked.current = null; wrote.current = false }, [id])
  return { panel, request, asked, wrote, pages: pages.of === id ? pages.count : manyPages, setPages: count => setPages({ of: id, count }) }
}

export function Make({ interaction, generation, make, onSettings, onLeave, onError }) {
  const text = useStudioText().make
  const { panel, request, asked, wrote, pages, setPages } = make
  const { form, prompt, write, references, status, sending, canSend, send, said } = request
  const known = useSyncExternalStore(generation.models.subscribe, generation.models.get, generation.models.get)
  const line = useRef(null), wraps = useWraps(line, prompt)
  // Empty it is there to be written in; filled it is one more thing on the board, and the board keeps the keys.
  useEffect(() => {
    if (!panel || panel.filled || sending || asked.current === panel.id) return undefined
    const timer = setTimeout(() => {
      asked.current = panel.id
      form.current?.querySelector('textarea').focus({ preventScroll: true })
    }, settles)
    return () => clearTimeout(timer)
  }, [panel?.id])
  if (!panel) return null
  const { id, kind, film } = panel, failed = status === 'error', image = kind === 'image'
  const tall = wraps || references.files.length > 0 || Boolean(said)
  const options = { interaction, id, film, disabled: sending, onError }
  const submit = event => {
    event.preventDefault()
    send(pages)
  }
  const waits = text.states[panel.generation]
  return h('form', {
    ref: form, className: 'st-make', 'data-tall': tall || undefined, 'data-status': status, 'aria-label': text.names[kind], onSubmit: submit,
    onKeyDown: event => {
      // What has opened from it has an Esc of its own.
      if (!event.currentTarget.contains(event.target) || event.nativeEvent.isComposing) return
      // Nothing written yet, there is nothing of the line's to take back: ⌘Z is the board's, which takes back the frame
      // just put there.
      const back = undoes(event) && !wrote.current && !references.files.length
      if (event.key !== 'Escape' && !back) return
      event.preventDefault()
      onLeave()
      if (back) press(() => interaction.undo(), onError)
    },
  },
  references.previews.length > 0 && h(Pictures, { references, failed, disabled: sending }),
  h('div', { className: 'st-make-line', 'data-value': prompt },
    h('span', { ref: line, className: 'st-make-measure', 'aria-hidden': true }, prompt),
    h('textarea', {
      className: 'st-field', rows: 1, value: prompt, disabled: sending, 'aria-label': text.hints[kind], 'data-testid': 'make.prompt',
      placeholder: sending ? waits ?? text.sending : panel.filled ? text.change : text.hints[kind],
      onChange: event => { wrote.current = true; write(event.target.value) }, onPaste: references.pasted,
      onKeyDown: event => { if (sends(event.nativeEvent)) submit(event) },
    })),
  h('div', { className: 'st-make-foot' },
    h(AddPicture, { references, disabled: sending }),
    image && h(Model, { models: generation.models, disabled: sending, onSettings }),
    film && h(Fragment, null, h(FilmStyle, options), h(FilmLength, options)),
    kind === 'slides' ? h(Pages, { pages, onPick: setPages, disabled: sending }) : h(FrameSize, { interaction, disabled: sending, onError }),
    h(Button, {
      type: 'submit', icon: Spark, tone: 'brand', tip: false, busy: sending, label: panel.filled ? text.again : text.make, 'data-testid': 'make.send',
      disabled: !canSend || sending || (image && (known.loading || !known.activeModelId)),
    }, panel.filled ? text.again : text.make)),
  h('p', { className: 'st-make-said', role: 'alert' }, said))
}

// Whether what is written is longer than the one line, or has lines of its own.
function useWraps(line, prompt) {
  const [wraps, setWraps] = useState(false)
  useLayoutEffect(() => {
    const node = line.current
    if (!node) return
    const room = Number.parseFloat(node.ownerDocument.defaultView.getComputedStyle(node).getPropertyValue('--spacing-ui-studio-prompt-room'))
    setWraps(prompt.includes('\n') || node.offsetWidth > room)
  }, [prompt])
  return wraps
}
