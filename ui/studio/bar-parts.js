import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { MessageCircle } from 'lucide-react'
import { Button } from './parts.js'
import { words } from './words.js'

// What the bars over what is chosen have in common.
const said = words.bar
export const line = key => h('i', { key, className: 'st-line-y' })
export const useBusy = (studio, id) => useValue('picture busy', () => studio.ui.busy.get()[id] ?? null, [studio, id])
export const act = (studio, id) => () => {
  void studio.act(id)
}
export const Ask = ({ studio, ids }) => h(Button, { icon: MessageCircle, label: said.ask, onClick: () => studio.askAbout(ids) }, said.ask)
