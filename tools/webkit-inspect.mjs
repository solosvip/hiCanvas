// What the checks ask of WebKit's own inspector about a page of webkit-page.mjs (#718): the layers it
// composites and what its timeline records.
import { pageInside } from './webkit-page.mjs'
import { counted } from './webkit-layouts.mjs'

// The layers WebKit composites the page into, each with the board shape it belongs to, if any (#718):
// what the Chromium checks asked of its LayerTree, asked of WebKit's inspector. `tag` is the element the layer
// is for, `world` says it is a drawing of the board that carries the camera's scale, and `mixed` that such a
// drawing holds more than videos and framed pages (#836).
export async function compositedLayers(page) {
  const session = pageInside(page).delegate._session
  await session.send('LayerTree.enable')
  try {
    // The list is asked for first and each layer of it then. Where the page painted in between, a layer of the list, or
    // the node it was for, may be gone: the list is old by then, and the whole of it is asked again (#921).
    for (let again = TRIES; ;) {
      try { return await layersNow(session) } catch (error) {
        if (!GONE.test(error.message)) throw error
        if (!--again) throw new Error(`图层一直在变，连着问了 ${TRIES} 次都没问齐。${error.message}`)
      }
    }
  } finally { await session.send('LayerTree.disable') }
}

const TRIES = 5
// What WebKit answers about a layer, or a node, that is no more.
const GONE = /Missing (render layer|node) for given/

async function layersNow(session) {
  const { root } = await session.send('DOM.getDocument')
  const { layers } = await session.send('LayerTree.layersForNode', { nodeId: root.nodeId })
  // Every answer is waited for, so that nothing of one round is still being asked when the next begins.
  const answers = await Promise.allSettled(layers.map(async ({ layerId, nodeId }) => {
    const { object } = await session.send('DOM.resolveNode', { nodeId })
    const { result } = await session.send('Runtime.callFunctionOn', {
      objectId: object.objectId, returnByValue: true,
      functionDeclaration: 'function () { const element = this.nodeType === 1 ? this : this.parentElement; ' +
        'return { shape: element?.closest("[data-shape-id]")?.getAttribute("data-shape-id") ?? null, ' +
        'tag: element?.tagName ?? null, world: Boolean(element?.hasAttribute("data-renderer-world")), ' +
        // A drawing of the board that holds anything but videos and framed pages.
        'mixed: Boolean(element?.hasAttribute("data-renderer-world") && element.querySelector(' +
        '"[data-shape-id]:not([data-shape-type=video]):not([data-shape-type=embed])")) } }',
    })
    const { compositingReasons } = await session.send('LayerTree.reasonsForCompositingLayer', { layerId })
    return { layerId, ...result.value, reasons: compositingReasons }
  }))
  const failed = answers.filter(answer => answer.status === 'rejected').map(answer => answer.reason)
  // An error of another kind is told before a layer that is gone: asking again would not help it.
  if (failed.length) throw failed.find(error => !GONE.test(error.message)) ?? failed[0]
  return answers.map(answer => answer.value)
}

// What WebKit's timeline records while `work` runs (#718): every record, flattened. A layout's record
// says where it began, as a quad (`data.root`), where Chromium's trace named the nodes.
export async function timelineDuring(page, work) {
  const session = pageInside(page).delegate._session, records = []
  const walk = record => { records.push(record); for (const child of record.children ?? []) walk(child) }
  const recorded = ({ record }) => walk(record)
  session.on('Timeline.eventRecorded', recorded)
  // Where layouts are being counted (webkit-layouts.mjs) the timeline is on already: that recording is
  // not stopped here, or the count would stand still and every later check of it would pass.
  let ours = false
  try {
    ours = await session.send('Timeline.enable').then(() => true, error => {
      if (!/already enabled/.test(error.message)) throw error
      return false
    })
    await session.send('Timeline.setInstruments', { instruments: ['Timeline'] })
    await session.send('Timeline.start', {})
    await work()
    await counted(page, () => records.filter(record => record.type === 'Layout').length)
  } finally {
    session.off('Timeline.eventRecorded', recorded)
    if (ours) {
      await session.send('Timeline.stop', {})
      await session.send('Timeline.disable')
    }
  }
  return records
}
