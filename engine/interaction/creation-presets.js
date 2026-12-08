import { editWords } from '../words.js'
// Native legacy shape-picker observations on 2026-11-26. These are document
// dimensions, not interface styles; star and cloud have distinct click sizes.
export const geometryVariants = Object.freeze(['rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'oval', 'rhombus', 'star', 'cloud', 'heart', 'x-box', 'check-box', 'arrow-left', 'arrow-right', 'arrow-up', 'arrow-down', 'pentagon', 'octagon', 'rhombus-2', 'trapezoid'])
export const creationToolIds = Object.freeze(['geo', 'frame', 'text', 'annotation', 'note', 'line', 'arrow', 'ai-image', 'ai-draft', 'ai-film', 'ai-slides'])

export function geometryPreset(geo) {
  const [w, h] = geo === 'star' ? [200, 190] : geo === 'cloud' ? [300, 180] : [200, 200]
  return { id: 'geo', shapeType: 'geo', w, h }
}

// hiCanvas's MIT holder records, independently read back through the running
// legacy toolbar. AI identity does not imply aspect locking: these are frames. A new one is named
// in the 界面语言 it is made in (the table's frames); its name then stays.
const aiFrames = {
  'ai-image': [512, 683, { cowartAiImageHolder: true, cowartAiImageHolderVersion: 1 }],
  'ai-draft': [1024, 576, { cowartAiDraftHolder: true, cowartAiDraftHolderVersion: 1 }],
  'ai-film': [1024, 576, {
    cowartAiDraftHolder: true,
    cowartAiDraftHolderVersion: 1,
    cowartAiFilmHolder: true,
    cowartFilmStyle: 'product-launch',
    cowartFilmDuration: 15,
    cowartFilmMuted: false,
  }],
  'ai-slides': [1048, 600, {
    cowartAiSlides: true,
    cowartAiSlidesVersion: 1,
    cowartAiSlidesFlow: 'horizontal',
    cowartAiSlidesGap: 32,
    cowartAiSlidesPadding: 12,
  }],
}
// Chosen with a click or a key rather than dragged out, these make their frame in the middle of the view.
export const centredToolIds = Object.freeze(Object.keys(aiFrames))
export function aiFramePreset(id, language = 'zh-cn') {
  const [w, h, meta] = aiFrames[id]
  return { id, shapeType: 'frame', w, h, props: { name: editWords(language).frames[id], color: 'blue' }, meta: { ...meta }, immediateAtCenter: true }
}
