import { createElement as h, useState } from 'react'
import { useValue } from '@tldraw/state-react'
import { ImageDown } from 'lucide-react'
import { Segments, Switch } from './form-parts.js'
import { useStudioText } from './language.js'
import { Button } from './parts.js'
import { Window } from './window.js'

// The editing layer's action for what was picked: the chosen objects, or all on the board.
export const exportAction = (what, format) => `${what === 'chosen' ? 'export-as' : 'export-all-as'}-${format}`

// 导出 (#949), from the right-click menu and ⌘⇧E: the whole board or what is chosen, as PNG or SVG, with the board's
// colour behind it or not (the switch the menus' 透明 and 复制为图片 share). `what` is where it starts.
export function ExportWindow({ interaction, what: asked, onClose, onError }) {
  const text = useStudioText().export
  const some = useValue('studio export chosen', () => interaction.state.get().selectedIds.length > 0, [interaction])
  const [picked, setPicked] = useState(asked), [format, setFormat] = useState('png')
  const [behind, setBehind] = useState(() => interaction.getOutputBackground() ?? true)
  const [busy, setBusy] = useState(false), [empty, setEmpty] = useState(false)
  const what = picked === 'chosen' && some ? 'chosen' : 'all'
  const go = async () => {
    setBusy(true)
    setEmpty(false)
    try {
      interaction.setOutputBackground(behind)
      const result = await interaction.runAction(exportAction(what, format))
      if (result?.status === 'complete') return onClose()
      setEmpty(result?.status === 'empty')
      setBusy(false)
    } catch (error) {
      setBusy(false)
      onError(error)
    }
  }
  const line = (label, control) => h('div', null, h('span', null, label), control)
  const choice = (label, options, value, onPick) => line(label, h(Segments, { label, options, value, onPick }))
  return h(Window, { title: text.title, className: 'st-small-dialog', first: '[data-tone="brand"]', onClose },
    h('div', { className: 'st-export' },
      some ? choice(text.what, [['all', text.all], ['chosen', text.chosen]], what, setPicked) : line(text.what, h('span', null, text.all)),
      choice(text.format, [['png', 'PNG'], ['svg', 'SVG']], format, setFormat),
      line(text.background, h(Switch, { label: text.background, on: behind, onTurn: setBehind }))),
    empty && h('p', { className: 'st-export-note', role: 'alert' }, text.none),
    h('div', { className: 'st-dialog-foot' },
      h(Button, { icon: ImageDown, label: text.go, tip: false, tone: 'brand', busy, onClick: go }, text.go)))
}
