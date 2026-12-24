import { createSelectionTool } from './select.js'
import { createHandTool } from './camera-pan.js'
import { createDrawTool, createHighlightTool } from './draw.js'
import { createEraserTool } from './eraser.js'
import { createLaserTool } from './laser.js'
import { createGeoTool } from './create-geo.js'
import { createFrameTool } from './create-frame.js'
import { createAiImageTool } from './create-ai-image.js'
import { createAiDraftTool } from './create-ai-draft.js'
import { createAiFilmTool } from './create-ai-film.js'
import { createAiSlidesTool } from './create-ai-slides.js'
import { createTextTool } from './create-text.js'
import { createAnnotationTool } from './create-annotation.js'
import { createArrowTool, createLineTool } from './create-connection.js'
import { createNoteTool } from './create-note.js'

// Products choose allowed tools from this registry; tool state never enters the
// document Store. Future tools get the same normalized input and context.
export const canvasToolRegistry = Object.freeze({
  select: createSelectionTool, hand: createHandTool, text: createTextTool, annotation: createAnnotationTool, note: createNoteTool,
  line: createLineTool, arrow: createArrowTool, draw: createDrawTool, highlight: createHighlightTool, eraser: createEraserTool,
  laser: createLaserTool, geo: createGeoTool, frame: createFrameTool,
  'ai-image': createAiImageTool, 'ai-draft': createAiDraftTool, 'ai-film': createAiFilmTool, 'ai-slides': createAiSlidesTool,
})
