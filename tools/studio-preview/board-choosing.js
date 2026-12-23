import { canvasToScreen, getShapeBounds, pageToShapePoint, shapeToPagePoint } from '../../renderer/geometry.js'

// Choosing something by its id, and making something at a point, by the same presses a hand would do.
export function createChoosing({ store, snapshot, interaction, input, layers, makeAi }) {
  // One click of the select tool at a point of the board, by itself: neither the one before nor the one after
  // makes it a double click.
  function clickAt(page) {
    const point = canvasToScreen(page, interaction.state.get().camera),
      press = {
        point,
        time: performance.now(),
        pointerId: 97,
        pointerType: 'mouse',
        button: 0,
        pressure: 0.5,
        shiftKey: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
      }
    for (const type of ['pointer_leave', 'pointer_move', 'pointer_down', 'pointer_up', 'pointer_leave'])
      input.dispatch({ type, ...press, ...(type === 'pointer_move' && { button: -1 }), buttons: type === 'pointer_down' ? 1 : 0 })
  }
  function clickOn(id) {
    if (interaction.state.get().selectedIds.join() === id) return true
    const all = layers.get(),
      round = new Set(),
      box = getShapeBounds(store.get(id), snapshot)
    for (let at = store.get(id); at?.typeName === 'shape'; at = store.get(at.parentId)) round.add(at.id)
    const above = all
      .slice(
        0,
        all.findIndex(one => one.id === id),
      )
      .filter(one => !round.has(one.id) && !one.hidden)
      .map(one => store.get(one.id))
    const holds = (shape, page) => {
      const at = pageToShapePoint(snapshot, shape.id, page),
        own = getShapeBounds(shape, snapshot)
      return own && at.x >= own.x && at.y >= own.y && at.x <= own.x + own.w && at.y <= own.y + own.h
    }
    for (const part of [0.5, 0.2, 0.8, 0.08, 0.92, 0.35, 0.65])
      for (const across of [0.5, 0.2, 0.8, 0.08, 0.92]) {
        const page = shapeToPagePoint(snapshot, id, { x: box.x + box.w * across, y: box.y + box.h * part })
        if (above.some(shape => holds(shape, page))) continue
        clickAt(page)
        if (interaction.state.get().selectedIds.join() === id) return true
      }
    return false
  }
  // Made at a point of the board as with its tool and a click there.
  function makeAt(tool, page) {
    if (tool.startsWith('ai-')) return makeAi(tool, page)
    const point = canvasToScreen(page, interaction.state.get().camera),
      press = { point, pointerId: 97, pointerType: 'mouse', button: 0, pressure: 0.5, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }
    interaction.setTool(tool)
    for (const type of ['pointer_move', 'pointer_down', 'pointer_up'])
      input.dispatch({
        type,
        time: performance.now(),
        ...press,
        ...(type === 'pointer_move' && { button: -1 }),
        buttons: type === 'pointer_down' ? 1 : 0,
      })
  }
  // Chosen by its id. The editing layer chooses by id on the board itself only: inside a group by going in and
  // along, inside a frame by a click where nothing else covers it.
  function choose(id) {
    const path = []
    for (let at = store.get(id); at?.typeName === 'shape'; at = store.get(at.parentId)) path.unshift(at.id)
    if (interaction.state.get().toolId !== 'select') interaction.setTool('select')
    if (!path.length || !interaction.select({ ids: [path[0]] })) return false
    const camera = interaction.state.get().camera
    for (const next of path.slice(1)) {
      if (store.get(store.get(next).parentId).type === 'frame') {
        if (!clickOn(next)) return false
        continue
      }
      if (!interaction.select('child')) return false
      for (let guard = 0; interaction.state.get().selectedIds[0] !== next && guard < 500; guard++) if (!interaction.select('next')) return false
    }
    if (interaction.state.get().camera !== camera) interaction.setCamera(camera)
    return interaction.state.get().selectedIds[0] === id
  }
  return { choose, makeAt }
}
