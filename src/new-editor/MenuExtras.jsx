import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Images, LayoutDashboard, Settings2 } from 'lucide-react'
import { IconButton } from '../../ui/kit/index.js'
import { BoardPopover } from '../conversations/BoardPopover.jsx'
import { useBoardName } from '../conversations/boardName.js'
import { ImageResultsDialog } from '../conversations/ImageResultsDialog.jsx'
import { ModelProvider, useModels } from '../image-models/ModelContext.jsx'
import { SettingsDialog } from '../image-models/SettingsDialog.jsx'
import { followSettingsModels } from './image-generation.js'

// hiCanvas's own buttons in the row at the top left, after the main menu (#446), as the old editor's on
// 2026-12-06: 设置, the board's name (画板菜单: switch, new, rename, delete) and 图片结果, each with the
// old one's icon and title, opening the same panels the old one does. `prepareNavigation()` waits for
// the board to be saved before another is opened, and refuses when it cannot be; `insertImage(image)`
// puts a generated picture on the board; `onModelsChanged()` is told when the settings change the image
// models, for the generation panel to read them again.
export function MenuExtras({ prepareNavigation, insertImage, onModelsChanged }) {
  return <ModelProvider>
    <ModelsFollow onModelsChanged={onModelsChanged} />
    <SettingsButton />
    <BoardButton prepareNavigation={prepareNavigation} />
    <ResultsButton insertImage={insertImage} />
  </ModelProvider>
}

function ModelsFollow({ onModelsChanged }) {
  const { models, activeModelId, loading } = useModels()
  const follow = useMemo(() => onModelsChanged ? followSettingsModels(onModelsChanged) : null, [onModelsChanged])
  useEffect(() => { follow?.({ models, activeModelId, loading }) }, [follow, models, activeModelId, loading])
  return null
}

function SettingsButton() {
  const { setOpen } = useModels()
  return <>
    <IconButton label="设置" tooltip={false} className="hc-settings-button" data-testid="hicanvas.settings-button" onClick={() => setOpen(true)}>
      <Settings2 aria-hidden="true" className="hc-settings-icon" />
    </IconButton>
    <SettingsDialog />
  </>
}

function BoardButton({ prepareNavigation }) {
  const [anchor, setAnchor] = useState(null)
  const { id, name, rename } = useBoardName()
  return <>
    <IconButton label={`画板：${name}`} title="切换画板" tooltip={false} className="ui-text-button hc-conversation-trigger" aria-expanded={!!anchor}
      aria-haspopup="dialog" onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <LayoutDashboard className="hc-settings-icon" aria-hidden="true" /><span className="ui-button-label">{name}</span>
      <ChevronDown className="hc-settings-icon" aria-hidden="true" />
    </IconButton>
    {anchor && <BoardPopover anchor={anchor} currentId={id} onClose={() => setAnchor(null)} beforeNavigate={prepareNavigation} onRename={rename} />}
  </>
}

function ResultsButton({ insertImage }) {
  const [open, setOpen] = useState(false)
  return <>
    <IconButton label="本画板的图片结果" title="图片结果" tooltip={false} onClick={() => setOpen(true)}>
      <Images className="hc-settings-icon" aria-hidden="true" />
    </IconButton>
    <ImageResultsDialog open={open} onClose={() => setOpen(false)} insert={insertImage} />
  </>
}
