import { setTimeout as delay } from 'node:timers/promises'

// For checks that look at a preview board while someone else, an Agent say, changes it: saved at the service there,
// then heard by the page.
export const asset = (id, type, props) => ({ type: 'put', record: { id: `asset:${id}`, typeName: 'asset', type, meta: {}, props } })
export const shape = (id, shapeType, x, y, more) => ({ type: 'create_shape', id: `shape:${id}`, shapeType, x, y, ...more })

export async function otherHand(window, gallery) {
  const wc = window.webContents, evaluate = code => wc.executeJavaScript(code), origin = new URL(wc.getURL()).origin
  const board = await (await fetch(`${origin}/__renderer_fixture?gallery=${gallery}`)).json()
  const headers = { 'x-hicanvas-client': '1', 'content-type': 'application/json', 'x-hicanvas-actor': `native-${gallery}:other` }
  const until = async (predicate, label, most = 20000) => {
    const end = Date.now() + most
    while (Date.now() < end) { const value = await predicate(); if (value) return value; await delay(30) }
    throw new Error(`检查超时：${label}`)
  }
  const api = async (path, body) => {
    const post = body && { method: 'POST', body: JSON.stringify(body) }
    const response = await fetch(`${origin}${path}?conversation=${board.conversationId}`, { headers, ...post })
    const value = await response.json()
    if (!response.ok) throw new Error(`${path} ${JSON.stringify(value)}`)
    return value
  }
  const revision = () => evaluate('window.__HICANVAS_RENDERER_PREVIEW__.getState().revision')
  return {
    wc, evaluate, until,
    // Without a purpose the service takes videos and the three still formats an Agent may refer to, no GIF.
    upload: async (dataUrl, purpose) => (await api('/api/canvas/reference', { dataUrl, ...(purpose && { purpose }) })).assetUrl,
    change: async operations => {
      const saved = await api('/api/canvas/operations', { expectedRevision: (await api('/api/canvas')).revision, operations })
      await until(async () => await revision() === saved.revision, '别人的改动传到页面')
    },
    // The board from there, and drawn so: a picture taken of the page at once would show it as it was.
    look: camera => evaluate(`window.__HICANVAS_RENDERER_PREVIEW__.resetCamera(${JSON.stringify(camera)})
      new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))`),
  }
}
