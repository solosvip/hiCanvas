import { createElement as h } from 'react'
import { useValue } from '@tldraw/state-react'
import { press } from './row-button.js'
import { useUiText } from './language.js'


// What only the keys and a screen reader meet (#498), as the old interface's on 2026-12-06.

// 将焦点移至画布 (I01): the first stop of Tab from the board, out of sight until the focus is on it.
// Pressed, the first object in reading order is chosen and brought into view, and the keys go back
// to the board.
export function SkipToContent({ interaction, onError }) {
  const text = useUiText().screenReader
  return h('button', {
    type: 'button', draggable: false, className: 'ui-button ui-text-button ui-skip', onClick: () => press(() => interaction.skipToContent(), onError),
  }, text.skip)
}

// What the selection is, said each time it changes to something (I07) and again on ⌥R (I08): in a
// status region out of sight, there from the first time something is chosen. Said again, the region
// is made anew, for a screen reader to read words it has read already.
export function SelectionAnnouncer({ interaction }) {
  const text = useUiText().screenReader
  const said = useValue('announcement', () => interaction.state.get().announcement, [interaction])
  if (!said) return null
  const words = said.count > 1 ? text.many(said.count) : text.one({ ...said, name: text.kinds[said.kind] ?? said.kind })
  return h('div', { key: said.repeats, className: 'ui-announcer', role: 'status', 'aria-live': 'assertive', 'aria-label': text.region, 'aria-hidden': false },
    words)
}
