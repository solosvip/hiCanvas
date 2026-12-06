import { useState } from 'react'
import { Images } from 'lucide-react'
import { TldrawUiButton, useEditor } from 'tldraw'
import { insertGeneratedImages } from '../image-models/canvasImages.js'
import { ImageResultsDialog } from './ImageResultsDialog.jsx'

export function ImageResults() {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  return <>
    <TldrawUiButton aria-label="本画板的图片结果" title="图片结果" type="icon" onClick={() => setOpen(true)}><Images className="hc-settings-icon" aria-hidden="true" /></TldrawUiButton>
    <ImageResultsDialog open={open} onClose={() => setOpen(false)} insert={image => insertGeneratedImages(editor, [image])} />
  </>
}
