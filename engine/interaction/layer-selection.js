import { liesBetween, unionBounds } from './camera-math.js'

// The room the studio leaves free round the board: the top bar, the dock at the foot, both sides.
const room = Object.freeze({ top: 72, right: 48, bottom: 96, left: 48 })
const farthestZoom = 1.2

// Choosing rows in the layer list (#979): things inside frames and groups, and locked things that show,
// can be chosen; hidden things are not chosen, only brought into view. The view moves only when what
// was asked for does not lie inside the free room, then fits it there at up to 120%.
export function createLayerSelection({ index, targets, read, change, navigation }) {
  function selectLayers(ids) {
    const wanted = [...new Set(Array.isArray(ids) ? ids : [ids])]
      .filter(id => typeof id === 'string' && index.getRecord(id)?.typeName === 'shape')
    if (!wanted.length) return false
    // As a click or a box does: what is in something chosen too is left out, and the selection is
    // entered where all of it is (a group, or the board).
    const shown = targets.roots(wanted.filter(id => targets.isShownTarget(id)))
    if (shown.length) change({ selectedIds: shown, focusedGroupId: targets.commonScope(shown), layerChoice: true })
    const box = unionBounds(wanted.map(id => index.getBounds(id)).filter(Boolean))
    const { camera, viewport } = read()
    if (box && !liesBetween(box, camera, viewport, room)) navigation.showBox(box, room, farthestZoom)
    return shown.length > 0
  }
  return { selectLayers }
}
