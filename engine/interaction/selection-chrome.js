import { describeSelection, fitSelection, fittedHandles } from './selection-handles.js'
import { isGeneratedHtmlEmbed } from '../generated-html.js'
import { isSlidesContainer } from '../slides-layout.js'

// What is drawn around selected and hovered objects in each state. 2026-11-30,
// isolated legacy with native input, its overlay canvas read back after every
// step (D22–D26):
// - resting, pressed on an object, panning by any means: outlines, box, handles;
// - pressed on a handle of the box, marquee, scribble: outlines and box;
// - moving, resizing, turning, dragging the points of a connection, any other
//   tool, the held zoom tool: nothing, although the selection stays;
// - what is locked, chosen by the right press for the menu (#482): outlines, no box; a locked slide
//   set keeps a box nobody sees for its toolbar to stand on, the old one's showing over it (#443);
// - typing: the outline of the edited object only. A text object has none, an
//   arrow only the box of its label; hovering another object still shows that;
// - playing a video or using an embed: outlines, no box; a page hiCanvas made whose words are edited
//   in place keeps a box nobody sees (no edges, no handles) for its toolbar to stand on (#443);
// - one connection: its outline and points, no box. One group: handles, no box,
//   the dashed frame is its box. Hovered or among others it is dashed too.
// Cropping draws its own frame and nothing else.
const none = Object.freeze({ outlines: false, hover: false, box: false, handles: false })
const all = Object.freeze({ outlines: true, hover: true, box: true, handles: true })
const pressedHandle = Object.freeze({ ...all, hover: false, handles: false }), drawing = pressedHandle
const typing = Object.freeze({ ...none, outlines: true, hover: true })
const using = typing
const resting = new Set(['idle', 'pointing', 'panning', 'pinching', 'minimap-panning'])

export function selectionChrome(state, handlePressed = false) {
  if (state.toolId !== 'select' || state.temporaryTool === 'zoom' || state.croppingId) return none
  if (state.textEditing) return typing
  if (['marquee', 'scribble'].includes(state.mode)) return drawing
  if (!resting.has(state.mode)) return none
  if (handlePressed) return pressedHandle
  return state.interactingVideoId || state.interactingEmbedId || state.selectionLocked ? using : all
}

const empty = Object.freeze([])
export function createSelectionChrome({ index, selection }) {
  // Camera and pointer steps leave both the selection and the document as they
  // are; with thousands selected, describing them again is what would cost.
  const kept = { described: null, selection: null, outline: null }
  const keep = (slot, key, describe) => {
    const before = kept[slot]
    if (before && key.length === before.key.length && key.every((value, i) => value === before.key[i])) return before.value
    return (kept[slot] = { key, value: describe() }).value
  }
  const type = id => index.getRecord(id)?.type
  const frozen = item => item && Object.freeze({ ...item, bounds: Object.freeze({ ...item.bounds }), handles: Object.freeze(item.handles.map(handle => Object.freeze(handle))) })
  // A connection is turned and stretched by its points, and is never in a box
  // of its own; a group is boxed by its dashes.
  const boxless = ids => ids.length === 1 && ['arrow', 'line', 'group'].includes(type(ids[0]))
  // Where a box nobody sees is kept, only for a toolbar to stand on.
  const pageEdited = (state, chrome) => chrome === using && Boolean(state.interactingEmbedId) && isGeneratedHtmlEmbed(index.getRecord(state.interactingEmbedId))
  const lockedSlides = (state, chrome) => chrome === using && state.selectionLocked && !state.interactingEmbedId && !state.interactingVideoId
    && state.selectedIds.length === 1 && isSlidesContainer(index.getRecord(state.selectedIds[0]))
  function box(state, chrome, version) {
    const edited = pageEdited(state, chrome) || lockedSlides(state, chrome)
    if (!chrome.box && !edited) return null
    const { selectedIds, selectionRotation } = state, only = selectedIds.length === 1 ? type(selectedIds[0]) : null
    const described = keep('described', [selectedIds, selectionRotation, version, chrome.handles, edited], () => {
      const overlay = describeSelection(selection, selectedIds, selectionRotation)
      return overlay && frozen({ ...overlay, ...(!chrome.handles && { handles: [] }), ...((boxless(selectedIds) || edited) && { edges: false }) })
    })
    if (!described) return null
    // A connection is turned by its points, by a finger too.
    const { corners, rotate, bars } = fitSelection(described, state.camera.z, state.isCoarsePointer && !['line', 'arrow'].includes(only) ? only || 'several' : null)
    return keep('selection', [described, corners, rotate, bars], () => corners === 4 && !rotate && !bars ? described : frozen({ ...described, handles: fittedHandles(described, { corners, rotate, bars }) }))
  }
  function outline(state, chrome, version) {
    if (!chrome.outlines) return null
    const { textEditing: editing, selectedIds } = state
    const hovered = chrome.hover && state.hoveredId !== editing?.id && !selectedIds.includes(state.hoveredId) ? state.hoveredId : null
    return keep('outline', [editing ? editing.id : selectedIds, hovered, version], () => {
      const ids = !editing ? selectedIds : editing.kind === 'text' || editing.kind === 'arrow' ? empty : Object.freeze([editing.id])
      const labelIds = editing?.kind === 'arrow' ? Object.freeze([editing.id]) : empty
      const groups = [...ids, ...(hovered ? [hovered] : [])].filter(id => type(id) === 'group').map(id => selection.get([id])).filter(Boolean)
      if (!ids.length && !labelIds.length && !hovered) return null
      return Object.freeze({ kind: 'outline', ids, labelIds, hoveredId: hovered, groups: Object.freeze(groups.map(({ x, y, w, h, rotation }) => Object.freeze({ x, y, w, h, rotation }))) })
    })
  }
  return { box, outline }
}
