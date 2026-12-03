// Which cursor the canvas shows, as data: { kind, rotation }. The host turns it into
// CSS (renderer canvasCursorStyle). As the isolated legacy app has it (2026-12-03,
// C03, C10, C11, C17): every tool that makes something shows the cross, the hand
// shows the open hand and the closed one while it pans, the zoom shows the glass;
// with select, what is under the pointer decides (handleCursor), else the arrow.
// rotation is in radians on the screen; only a resize or turn cursor has one.
export function canvasCursor(state) {
  const kind = state.mode === 'panning' ? 'grabbing'
    : state.temporaryTool === 'zoom' ? 'zoom'
      : state.temporaryTool === 'hand' || state.toolId === 'hand' ? 'grab'
        : state.toolId !== 'select' ? 'cross'
          : state.handleCursor || 'default'
  return { kind, rotation: ['resize', 'rotate'].includes(kind) ? state.cursorRotation : 0 }
}
