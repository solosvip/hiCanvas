import { useState } from 'react'
import { Images } from 'lucide-react'
import { TldrawUiButton, useEditor } from 'tldraw'
import { insertGeneratedImages } from '../image-models/canvasImages.js'
import { ImageResultsDialog } from './ImageResultsDialog.jsx'
import { useAppWords } from '../app-language-react.js'

export function ImageResults() {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  const words = useAppWords().menu
  return <>
    <TldrawUiButton aria-label={words.results} title={words.resultsHint} type="icon" data-testid="hicanvas.results-button" onClick={() => setOpen(true)}>
      <Images className="hc-settings-icon" aria-hidden="true" />
    </TldrawUiButton>
    <ImageResultsDialog open={open} onClose={() => setOpen(false)} insert={image => insertGeneratedImages(editor, [image])} />
  </>
}
