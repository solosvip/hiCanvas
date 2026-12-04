import {
  handleCornerHitSize, handleEdgeHitSize, handleRotationOffset, handleRotationRadius, pointHitSize, touchHitSize, touchRotationOffset,
} from '../styles/tokens.js'

// How far from a selection handle a press still takes it, from the design tokens (the
// tokens give the full hit square; the interaction wants half of it).
export const canvasHandleMetrics = Object.freeze({
  cornerHit: handleCornerHitSize / 2, edgeHit: handleEdgeHitSize / 2, rotationOffset: handleRotationOffset,
  rotationRadius: handleRotationRadius, pointHit: pointHitSize / 2, touchHit: touchHitSize / 2, touchRotationOffset,
})
