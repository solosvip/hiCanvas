import { createCanvasStore } from '../../model/index.js'
import { mountCanvasRenderer } from '../../renderer/index.js'
import { createFrameTitleFixture } from './frame-title-fixture.js'

let workload
const settle = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))

// 50 titles among 450 other shapes. What is held here is which records are read and which elements written, the same on
// any board; with 5000 shapes laying it out alone took 15 s of the stage (#918).
export async function mountTitleWorkload() {
  const fixture = await (await fetch('/__renderer_fixture?count=500')).json()
  const store = createCanvasStore(), { snapshot } = createFrameTitleFixture(fixture, true, 500)
  const reads = new Set()
  const tracked = new Proxy(store, { get(target, key) {
    if (key === 'get') return id => { reads.add(id); return target.get(id) }
    const value = Reflect.get(target, key, target)
    return typeof value === 'function' ? value.bind(target) : value
  } })
  store.loadStoreSnapshot(snapshot)
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;inset:0;overflow:hidden'
  const preview = document.querySelector('#canvas'), previousDisplay = preview.style.display
  preview.style.display = 'none'; document.body.append(host)
  const view = mountCanvasRenderer(host, { store: tracked, camera: { x: 20, y: 60, z: .25 } })
  await Promise.all([...host.querySelectorAll('img')].map(image => image.decode()))
  const titles = [...host.querySelectorAll('[data-frame-title]')]
  if (titles.length !== 50 || host.querySelectorAll('[data-shape-id]').length !== 500) throw new Error('标题缩放合成规模不符')
  await settle(); reads.clear()
  workload = { host, view, store, reads, snapshot: JSON.stringify(store.getStoreSnapshot()), preview, previousDisplay }
  return { shapes: 500, titles: titles.length, ordinaryShapes: 450 }
}

const home = async () => { workload.view.setCamera({ x: 20, y: 60, z: .25 }); await settle() }

// The camera moves and zooms a little on every frame, and goes back where it was.
export async function zoomTitles(frames = 24) {
  const { view, reads } = workload
  let titleWidthWrites = 0
  const changes = new Set(), observer = new MutationObserver(records => records.forEach(record => {
    const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement
    if (element.matches('[data-frame-title]') && record.attributeName === 'style') titleWidthWrites++
    // A frame's line is one screen pixel at any zoom; it follows by its style alone.
    const line = record.type === 'attributes' && record.attributeName === 'style' && element.matches('[data-frame-line]')
    // The outline canvas is an overlay too: once a page, at rest, it is shown and hidden again (outline-warm-up.js), which
    // on a small board can fall among these frames.
    const moved = element.matches('[data-renderer-carrier], [data-renderer-world], [data-canvas-overlays], [data-canvas-outlines]')
    if (!line && !moved && !element.closest('[data-frame-title-root]')) {
      changes.add(element.closest('[data-shape-id]')?.dataset.shapeId || element.tagName)
    }
  }))
  reads.clear()
  observer.observe(workload.host, { attributes: true, childList: true, characterData: true, subtree: true })
  try {
    for (let step = 1; step <= frames; step++) {
      await new Promise(requestAnimationFrame)
      view.setCamera({ x: 20 + Math.sin(step / 12) * 5, y: 60, z: .25 * Math.exp(Math.sin(step / 20) * .15) })
    }
    await settle()
    if (reads.size || changes.size) throw new Error(`标题缩放触及普通记录/DOM：${[...reads]} / ${[...changes]}`)
    if (titleWidthWrites < frames) throw new Error(`缩放了 ${frames} 帧，标题只跟着改了 ${titleWidthWrites} 次宽度`)
    return { frames, titleWidthWrites }
  } finally {
    observer.disconnect()
    await home()
  }
}

export function unmountTitleWorkload() {
  if (!workload) return
  const { view, host, store, snapshot, preview, previousDisplay } = workload
  view.unmount(); host.remove(); preview.style.display = previousDisplay; workload = undefined
  if (JSON.stringify(store.getStoreSnapshot()) !== snapshot) throw new Error('标题缩放的合成画板被改写了')
}
