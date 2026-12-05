import { findCanvasShortcut } from './shortcuts.js'
import { geometryVariants, creationToolIds, centredToolIds } from './creation-presets.js'

// Product choices stay in the interaction atom. They never become commands,
// preferences in a document record, or entries in an actor's undo history.
export function createCreationControls({ read, change, switchTool, canUseTool, setGeo }) {
  let generation = 0, toolbarTool = null
  change({ creation: Object.freeze({ geo: 'rectangle', toolLocked: false, dynamicSize: false, recentTool: null, dragFromToolbar: false }) })
  function endToolbar() {
    if (read().creation.dragFromToolbar) change({ creation: Object.freeze({ ...read().creation, dragFromToolbar: false }) })
  }
  function takeSource(id) {
    if (toolbarTool !== id) return 'canvas'
    toolbarTool = null
    change({ creation: Object.freeze({ ...read().creation, dragFromToolbar: true }) })
    return 'toolbar'
  }
  // A toolbar button's { toolId, geo? }: a tool `open` says may be used, a shape for the geometry tool alone.
  function checkButton(options, open = canUseTool, closed = '工具未向本产品开放。') {
    const shaped = options && typeof options === 'object' && !Array.isArray(options) && Object.keys(options).every(key => ['toolId', 'geo'].includes(key))
    if (!shaped) throw new Error('工具栏按钮需要工具及可选几何变体。')
    if (!open(options.toolId)) throw new Error(closed)
    if (Object.hasOwn(options, 'geo') && (options.toolId !== 'geo' || !geometryVariants.includes(options.geo))) throw new Error('未知或不适用的几何变体。')
  }
  // The button's tool, with its shape for the geometry tool, as the tool now in use.
  function takeButton(options, open, closed) {
    checkButton(options, open, closed)
    if (Object.hasOwn(options, 'geo')) setOptions({ geo: options.geo })
    return switchTool(options.toolId)
  }
  function beginToolDrag(options) {
    toolbarTool = options?.toolId
    try { takeButton(options, id => creationToolIds.includes(id) && canUseTool(id), '创建工具未向本产品开放。') } finally { toolbarTool = null }
  }
  // A toolbar button chosen without a pointer (#438): what a click on it does. The geometry tool
  // takes its shape; an AI frame tool makes its frame in the middle of the view (a click, which the
  // host starts as a drag, ends the same way); any other tool becomes the tool.
  function pickTool(options) {
    const tool = takeButton(options)
    return centredToolIds.includes(options.toolId) ? tool.activateAtCenter() : undefined
  }
  function toolChanged(id) {
    generation++
    // Native annotation entry explicitly unlocks the global creation lock.
    if (id === 'annotation') setOptions({ toolLocked: false })
    if (!creationToolIds.includes(id)) return
    const recentTool = Object.freeze({ toolId: id, ...(id === 'geo' && { geo: read().creation.geo }) })
    change({ creation: Object.freeze({ ...read().creation, recentTool }) })
  }
  function setOptions(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch) || Object.keys(patch).some(key => !['geo', 'toolLocked', 'dynamicSize'].includes(key))) throw new Error('创建选项需要已知的属性。')
    if (Object.hasOwn(patch, 'geo') && !geometryVariants.includes(patch.geo)) throw new Error('未知的几何变体。')
    for (const key of ['toolLocked', 'dynamicSize']) if (Object.hasOwn(patch, key) && typeof patch[key] !== 'boolean') throw new Error('工具锁和动态尺寸需要布尔值。')
    if (Object.hasOwn(patch, 'geo')) setGeo(patch.geo)
    change({ creation: Object.freeze({ ...read().creation, ...patch }) })
  }
  function useRecentTool() {
    const recent = read().creation.recentTool || { toolId: 'geo', geo: read().creation.geo }
    if (!canUseTool(recent.toolId)) throw new Error('工具未向本产品开放。')
    if (recent.geo) setOptions({ geo: recent.geo })
    switchTool(recent.toolId)
  }
  function handle(input) {
    const binding = findCanvasShortcut('creation', input)
    if (!binding) return { handled: false }
    if (binding.id === 'creation-lock' && creationToolIds.some(canUseTool)) { setOptions({ toolLocked: !read().creation.toolLocked }); return { handled: true } }
    if (!binding.tool || !canUseTool(binding.tool)) return { handled: false }
    if (binding.tool === 'ai-image') return { handled: true, result: switchTool(binding.tool).activateAtCenter() }
    if (binding.geo) setOptions({ geo: binding.geo })
    switchTool(binding.tool)
    return { handled: true }
  }
  return { setOptions, useRecentTool, beginToolDrag, pickTool, checkButton, takeSource, endToolbar, toolChanged, handle, generation: () => generation }
}
