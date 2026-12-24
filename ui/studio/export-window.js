import { createElement as h, useRef, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ImageDown } from 'lucide-react'
import { press } from '../after-close.js'
import { Segments, Switch } from './form-parts.js'
import { useStudioText } from './language.js'
import { Button } from './parts.js'
import { Window } from './window.js'

// The editing layer's action for what was picked: the chosen objects, or all on the board.
export const exportAction = (what, format) => `${what === 'chosen' ? 'export-as' : 'export-all-as'}-${format}`

// 导出 (#949), from the right-click menu and ⌘⇧E: the whole board or what is chosen, as PNG or SVG, with the board's
// colour behind it or not (the switch the menus' 透明 and 复制为图片 share). `what` is where it starts. The editing
// layer draws no picture while a window has the keys, so it is made once this one has shut.
export function ExportWindow({ interaction, what: asked, onClose, onError }) {
  const text = useStudioText().export
  const some = useValue('studio export chosen', () => interaction.state.get().selectedIds.length > 0, [interaction])
  const [picked, setPicked] = useState(asked), [format, setFormat] = useState('png')
  const [behind, setBehind] = useState(() => interaction.getOutputBackground() ?? true)
  const pending = useRef(null)
  const what = picked === 'chosen' && some ? 'chosen' : 'all'
  const go = () => {
    pending.current = () => {
      interaction.setOutputBackground(behind)
      return interaction.runAction(exportAction(what, format))
    }
    onClose()
  }
  const closed = () => {
    const act = pending.current
    pending.current = null
    if (act) press(act, onError)
  }
  const line = (label, control) => h('div', null, h('span', null, label), control)
  const choice = (label, options, value, onPick) => line(label, h(Segments, { label, options, value, onPick }))
  return h(Window, { title: text.title, className: 'st-small-dialog', first: '[data-tone="brand"]', onClose, onClosed: closed },
    h('div', { className: 'st-export' },
      some ? choice(text.what, [['all', text.all], ['chosen', text.chosen]], what, setPicked) : line(text.what, h('span', null, text.all)),
      choice(text.format, [['png', 'PNG'], ['svg', 'SVG']], format, setFormat),
      line(text.background, h(Switch, { label: text.background, on: behind, onTurn: setBehind }))),
    h('div', { className: 'st-dialog-foot' }, h(Button, { icon: ImageDown, label: text.go, tip: false, tone: 'brand', onClick: go }, text.go)))
}
