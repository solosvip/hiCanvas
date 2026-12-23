// The preview's first board put into the product's own local service, on empty folders made for the walk: for seeing the
// interface on a board that is really kept, and today's interface on the same one.
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('real-service.mjs', import.meta.url))

export function keepBoards() {
  const folder = mkdtempSync(resolve('.scratch/studio-kept-'))
  let service = null,
    at = null
  const stop = () => {
    const last = service
    service = null
    if (last?.exitCode !== null) return
    return new Promise(over => last.once('exit', over).kill())
  }
  process.on('exit', () => service?.kill())
  const kept = {
    // The service with the pages of this folder; one at a time, all on the same boards.
    async open(pages) {
      await stop()
      service = spawn(process.execPath, [script, pages, folder], { stdio: ['ignore', 'pipe', 'inherit'] })
      at = await new Promise((found, failed) => {
        service.stdout.once('data', line => found(String(line).trim()))
        service.once('exit', code => failed(new Error(`本机服务没起来：${code}`)))
      })
      return at
    },
    stop,
    async ask(path, method = 'GET', body) {
      const answer = await fetch(new URL(kept.id ? `${path}?conversation=${kept.id}` : path, at), {
          method,
          headers: { 'x-hicanvas-client': '1', 'content-type': 'application/json' },
          body: body && JSON.stringify(body),
        }),
        said = await answer.json()
      if (!answer.ok) throw new Error(`${path} ${answer.status} ${JSON.stringify(said).slice(0, 200)}`)
      return said
    },
    async all() {
      const { snapshot } = await kept.ask('/api/canvas')
      return Object.values(snapshot.document?.store ?? snapshot.store)
    },
    one: async id => (await kept.all()).find(record => record.id === id),
    async change(operations) {
      const { revision } = await kept.ask('/api/canvas')
      return kept.ask('/api/canvas/operations', 'POST', { expectedRevision: revision, operations })
    },
    // A new board with everything that lies on this one: pictures as files of the service, the rest record by record.
    async take({ title, records, files, camera }) {
      const { conversation } = await kept.ask('/api/conversations/open', 'POST', { title })
      kept.id = conversation.id
      const page = (await kept.all()).find(record => record.typeName === 'page').id,
        before = records.find(record => record.typeName === 'page').id,
        put = []
      for (const record of records.filter(({ typeName }) => typeName === 'asset')) {
        const { src } = await kept.ask('/api/canvas/reference', 'POST', { dataUrl: files[record.id], purpose: 'file-import' })
        put.push({ ...record, props: { ...record.props, src } })
      }
      const shapes = records.filter(({ typeName }) => typeName === 'shape')
      put.push(...shapes.filter(shape => shape.parentId === before).map(shape => ({ ...shape, parentId: page })))
      put.push(...shapes.filter(shape => shape.parentId !== before))
      await kept.change(put.map(record => ({ type: 'put', record })))
      await kept.ask('/api/view-state', 'PUT', { version: 1, currentPageId: page, camera })
    },
  }
  return kept
}

// Everything on the board that is open in the preview, its pictures as data.
export const everythingOn = page =>
  page.evaluate(async () => {
    const { session, interaction } = window.studio.current.get(),
      records = JSON.parse(JSON.stringify(Object.values(session.store.getStoreSnapshot('document').store))),
      files = {}
    for (const { id, typeName, props } of records) {
      if (typeName !== 'asset') continue
      const blob = await (await fetch(props.src)).blob()
      files[id] = await new Promise(done => {
        const reader = new FileReader()
        reader.onload = () => done(reader.result)
        reader.readAsDataURL(blob)
      })
    }
    const { x, y, z } = interaction.state.get().camera
    return { records, files, camera: { x, y, z } }
  })
