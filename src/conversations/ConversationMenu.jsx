import { useState } from 'react'
import { ChevronDown, LayoutDashboard } from 'lucide-react'
import { TldrawUiButton, useEditor } from 'tldraw'
import { prepareCanvasNavigation } from '../canvasNavigation.js'
import { useBoardName } from './boardName.js'
import { BoardPopover } from './BoardPopover.jsx'
import { useAppWords } from '../app-language-react.js'

export function ConversationMenu() {
  const editor = useEditor()
  const [anchor, setAnchor] = useState(null)
  const words = useAppWords()
  const { id, name, rename } = useBoardName(words.boards.unnamed)
  return <>
    <TldrawUiButton aria-label={words.menu.board(name)} aria-expanded={!!anchor} aria-haspopup="dialog" className="hc-conversation-trigger"
      title={words.menu.switchBoard} type="normal"
      onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <LayoutDashboard className="hc-settings-icon" aria-hidden="true" /><span>{name}</span><ChevronDown className="hc-settings-icon" aria-hidden="true" />
    </TldrawUiButton>
    {anchor && <BoardPopover anchor={anchor} currentId={id} onClose={() => setAnchor(null)} beforeNavigate={() => prepareCanvasNavigation(editor)}
      onRename={rename} />}
  </>
}
