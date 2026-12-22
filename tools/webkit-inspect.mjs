// What the checks ask of WebKit's own inspector about a page of webkit-page.mjs (#718): the layers it
// composites and what its timeline records.
import { pageInside } from './webkit-page.mjs'

// The layers WebKit composites the page into, each with the board shape it belongs to, if any (#718):
// what the Chromium checks asked of its LayerTree, asked of WebKit's inspector.
export async function compositedLayers(page) {
  const session = pageInside(page).delegate._session
  await session.send('LayerTree.enable')
  try {
    const { root } = await session.send('DOM.getDocument')
    const { layers } = await session.send('LayerTree.layersForNode', { nodeId: root.nodeId })
    return await Promise.all(layers.map(async ({ layerId, nodeId }) => {
      const { object } = await session.send('DOM.resolveNode', { nodeId })
      const { result } = await session.send('Runtime.callFunctionOn', {
        objectId: object.objectId, returnByValue: true,
        functionDeclaration: 'function () { const element = this.nodeType === 1 ? this : this.parentElement; ' +
          'return element?.closest("[data-shape-id]")?.getAttribute("data-shape-id") ?? null }',
      })
      const { compositingReasons } = await session.send('LayerTree.reasonsForCompositingLayer', { layerId })
      return { layerId, shape: result.value, reasons: compositingReasons }
    }))
  } finally { await session.send('LayerTree.disable') }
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
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(done, 0))))
    await new Promise(done => setTimeout(done, 50))
  } finally {
    session.off('Timeline.eventRecorded', recorded)
    if (ours) {
      await session.send('Timeline.stop', {})
      await session.send('Timeline.disable')
    }
  }
  return records
}
