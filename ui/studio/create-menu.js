import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Frame, ImageUp, StickyNote, Type } from 'lucide-react'
import { canvasShortcutFor } from '../../engine/index.js'
import { ContextMenu } from '../kit/index.js'
import { useUiText } from '../language.js'
import { press } from '../after-close.js'
import { toolbarItems } from '../toolbar-items.js'
import { AiImage } from '../../renderer/icons.js'
import { useStudioText } from './language.js'
import { Row, Rows } from './menu-parts.js'
import { keyText } from './parts.js'

const button = id => toolbarItems.find(item => item.id === id).button
// What the menu puts at the point, in its order: the kind the editing layer makes (createAt), its icon, its words and
// the toolbar item whose key does the same.
export const createRows = Object.freeze([
  ['text', Type, 'text', 'text'], ['picture', ImageUp, 'picture', 'asset'], ['ai-image', AiImage, 'ai', 'ai-image'],
  ['frame', Frame, 'frame', 'frame'], ['note', StickyNote, 'note', 'note'],
])

// 空处双击 (#949): a small menu where the default interface starts typing. The editing layer hands the press over;
// what is chosen is made there once the menu has shut and the board has the keys again.
export function CreateMenu({ interaction, onError }) {
  const text = useStudioText().create, words = useUiText().actions
  const [at, setAt] = useState(null)
  const next = useRef(null)
  useEffect(() => interaction.takeBlankDoubleClick(setAt), [interaction])
  const keys = shortcut => shortcut && keyText(shortcut)
  const row = (id, icon, label, shortcut, act) => h(Row, {
    key: id, icon, label, keys: keys(shortcut), 'data-testid': `create-menu.${id}`, onPick: () => { next.current = act },
  })
  return h(ContextMenu, {
    at, className: 'st-at-point', 'data-testid': 'create-menu',
    onOpenChange: open => { if (!open) setAt(null) },
    onCloseAutoFocus: () => {
      const act = next.current
      next.current = null
      if (act) press(act, onError)
    },
  }, at && h(Fragment, null,
  h(Rows, { title: text.label }, createRows.map(([kind, icon, word, item]) =>
    row(kind, icon, text[word], canvasShortcutFor(button(item)), () => interaction.createAt(kind, at)))),
  h(Rows, null, row('paste', ClipboardPaste, words.paste, canvasShortcutFor('action-paste'), () => interaction.runAction('paste')))))
}
