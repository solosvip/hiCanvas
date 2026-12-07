import { Settings2 } from 'lucide-react'
import { TldrawUiButton, useEditor } from 'tldraw'
import { useModels } from './ModelContext.jsx'
import { SettingsDialog } from './SettingsDialog.jsx'
import { useAppWords } from '../app-language-react.js'

export function SettingsPanel() {
  useEditor()
  const { setOpen } = useModels()
  const settings = useAppWords().menu.settings
  return <>
    <TldrawUiButton aria-label={settings} className="hc-settings-button" data-testid="hicanvas.settings-button" onClick={() => setOpen(true)} title={settings}
      type="icon">
      <Settings2 aria-hidden="true" className="hc-settings-icon" />
    </TldrawUiButton>
    <SettingsDialog />
  </>
}
