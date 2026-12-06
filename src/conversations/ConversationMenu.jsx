import { useState } from 'react'
import { ChevronDown, LayoutDashboard } from 'lucide-react'
import { TldrawUiButton, useEditor } from 'tldraw'
import { prepareCanvasNavigation } from '../canvasNavigation.js'
import { useBoardName } from './boardName.js'
import { BoardPopover } from './BoardPopover.jsx'

export function ConversationMenu() {
  const editor = useEditor()
  const [anchor, setAnchor] = useState(null)
  const { id, name, rename } = useBoardName()
  return <>
    <TldrawUiButton aria-label={`画板：${name}`} aria-expanded={!!anchor} aria-haspopup="dialog" className="hc-conversation-trigger" title="切换画板" type="normal"
      onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <LayoutDashboard className="hc-settings-icon" aria-hidden="true" /><span>{name}</span><ChevronDown className="hc-settings-icon" aria-hidden="true" />
    </TldrawUiButton>
    {anchor && <BoardPopover anchor={anchor} currentId={id} onClose={() => setAnchor(null)} beforeNavigate={() => prepareCanvasNavigation(editor)}
      onRename={rename} />}
  </>
}
