import { Settings2 } from 'lucide-react'
import { TldrawUiButton, useEditor } from 'tldraw'
import { useModels } from './ModelContext.jsx'
import { SettingsDialog } from './SettingsDialog.jsx'

export function SettingsPanel() {
  useEditor()
  const { setOpen } = useModels()
  return <>
    <TldrawUiButton aria-label="设置" className="hc-settings-button" data-testid="hicanvas.settings-button" onClick={() => setOpen(true)} title="设置" type="icon">
      <Settings2 aria-hidden="true" className="hc-settings-icon" />
    </TldrawUiButton>
    <SettingsDialog />
  </>
}
