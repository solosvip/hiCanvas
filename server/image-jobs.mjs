import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { readdir } from 'node:fs/promises'
import { readJsonFile, writeJsonAtomic } from './storage.mjs'
import { CanvasEditError } from '../engine/index.js'
import { createCanvasMedia } from './canvas-media.mjs'
import { createImageResults } from './image-results.mjs'
import { requestImages, decodeReference } from './image-provider.mjs'
import { getCanvasEvents } from './events.mjs'
import { singlePageId } from './single-canvas.mjs'
import { describeService, serviceError, serviceSaid } from './words.mjs'
import { saidOf } from '../engine/words.js'
import { aspectRatioPrompt } from './fixed-words.mjs'

// Translate edit errors at the host boundary so the existing image HTTP/MCP
// contract keeps its status codes and messages without coupling engine to HTTP;
// how to say them goes along, said in the language the answer is written in.
async function commitCommands(workspace, id, revision, createCommands) {
  try { return await workspace.submitCommands(id, revision, 'image-jobs', createCommands) }
  catch (error) {
    if (!(error instanceof CanvasEditError)) throw error
    const status = error.code === 'conflict' ? 409 : 400
    throw Object.assign(new Error(error.message), { status }, error.wording && { wording: error.wording })
  }
}

export function createImageJobs(workspace, models, { generate = requestImages, concurrency = 3 } = {}) {
  const directory = join(workspace.root, 'image-jobs')
  const media = createCanvasMedia(workspace)
  const events = getCanvasEvents(workspace)
  const jobs = new Map(), queue = []
  const canvasWrites = new Map()
  const running = new Set()
  let active = 0
  let writing = Promise.resolve()
  const persist = job => {
    const pending = writing.then(() => writeJsonAtomic(join(directory, `${job.id}.json`), job))
    writing = pending.catch(() => {})
    return pending
  }
  function writeCanvas(id, operation) {
    // 只排队画板读改写；生图请求继续并发，避免同批任务耗尽彼此的版本重试。
    const pending = (canvasWrites.get(id) ?? Promise.resolve()).then(operation)
    const settled = pending.catch(() => {})
    canvasWrites.set(id, settled)
    settled.then(() => { if (canvasWrites.get(id) === settled) canvasWrites.delete(id) })
    return pending
  }
  async function alter(id, createCommands) {
    return writeCanvas(id, async () => {
      for (let i = 0; i < 8; i++) {
        const current = await workspace.read(id)
        try { const result = await commitCommands(workspace, id, current.revision, createCommands); events.broadcast(result); return result }
        catch (e) { if (e.storage !== 'revision-conflict') throw e }
      }
      throw serviceError('images.keptBusy', [], 409)
    })
  }
  // `said`: why, kept as its message and how to say it (said when the job is read).
  async function mark(job, item, status, said) {
    const error = said?.message
    item.status = status
    if (said) {
      item.error = error
      if (said.wording) item.errorWording = said.wording
      else delete item.errorWording
    }
    await persist(job)
    await alter(job.conversationId, snapshot => {
      const shape = snapshot.store[item.holderId]
      // Why it failed stays on the frame as its 简体中文 sentence, for the old app and MCP, and as how to
      // say it, for the new editor to say in its 界面语言 (#547).
      const why = error ? { error, ...said.wording && { errorWording: said.wording } } : {}
      if (shape?.meta?.hicanvasGeneration?.itemId === item.id) {
        return [{ type: 'update', id: item.holderId, changes: { meta: { hicanvasGeneration: { jobId: job.id, itemId: item.id, status, ...why } } } }]
      }
      // 目标已换掉时不改内容，仍完成原有的无变化事务，保留版本与收尾顺序。
      return [{ type: 'update', id: singlePageId(snapshot), changes: {} }]
    }).catch(() => {})
  }
  async function execute(job, item) {
    try {
      await mark(job, item, 'running')
      const assetsDir = await workspace.assetsDir(job.conversationId)
      const references = []
      for (const src of item.references || []) {
        if (src.startsWith('data:')) { decodeReference(src); references.push(src) }
        else { const asset = await media.readAsset(job.conversationId, src); references.push(`data:${asset.mimeType};base64,${asset.bytes.toString('base64')}`) }
      }
      // 只调用一次供应商。文件和状态先落盘，再尝试写回目标框。
      const model = await models.get(job.modelId)
      await workspace.requireConversation(job.conversationId)
      const prompt = item.prompt + (item.aspectRatio ? aspectRatioPrompt(item.aspectRatio) : '')
      const output = await generate(model, { prompt, references, size: item.size, aspectRatio: item.aspectRatio })
      const results = createImageResults(assetsDir, `/c/${job.conversationId}/assets/`)
      item.images = await results.save(output)
      await persist(job)
      const inserted = await writeCanvas(job.conversationId, async () => {
        for (const [index, image] of item.images.entries()) {
          for (let attempt = 0; attempt < 8; attempt++) {
            const current = await workspace.read(job.conversationId)
            const target = current.snapshot.store[index === 0 ? item.holderId : item.shapeId]
            if (!target || (index === 0 && target.meta?.hicanvasGeneration?.itemId !== item.id)) return false
            try {
              const result = await media.insertImage(job.conversationId, { expectedRevision: current.revision, assetUrl: image.src, anchorShapeId: index === 0 ? item.holderId : item.shapeId, matchAnchor: index === 0, replaceAiImageHolder: true }, 'image-jobs')
              item.shapeId = result.shapeId; events.broadcast(result); break
            } catch (e) { if (e.storage !== 'revision-conflict' || attempt === 7) throw e }
          }
        }
        return true
      })
      item.inserted = inserted
      await mark(job, item, inserted ? 'succeeded' : 'saved', inserted ? undefined : serviceSaid('images.targetGone'))
    } catch (error) {
      const ended = item.images?.length ? 'saved' : error.status === 410 ? 'cancelled' : 'failed'
      await mark(job, item, ended, error.status ? saidOf(error) : serviceSaid('images.failed'))
    }
  }
  function pump() {
    while (active < concurrency && queue.length) {
      const { job, item } = queue.shift()
      active++
      const pending = execute(job, item).finally(() => { running.delete(pending); active--; pump() }).catch(() => {})
      running.add(pending)
    }
  }
  const ready = (async () => {
    let files
    try { files = await readdir(directory) } catch (e) { if (e.code !== 'ENOENT') throw e; return }
    for (const name of files.filter(n => /^[a-f0-9-]{36}\.json$/.test(n))) {
      const job = await readJsonFile(join(directory, name))
      jobs.set(job.id, job)
      for (const item of job.items) {
        if (item.status === 'running') await mark(job, item, item.images?.length ? 'saved' : 'interrupted', serviceSaid('images.interrupted'))
        if (item.status === 'queued') queue.push({ job, item })
      }
    }
    pump()
  })()
  // The frames it reserves are named in `language` (#573: the page's last, when AI asks through MCP).
  async function submit(id, args, language = 'zh-cn') {
    await ready
    if (!Array.isArray(args.requests) || !args.requests.length || args.requests.length > 64) throw serviceError('images.batchSize')
    const selectedModel = await models.get(args.modelId)
    for (const item of args.requests) {
      if (typeof item.prompt !== 'string' || !item.prompt.trim() || item.prompt.length > 32000) throw serviceError('images.promptNeeded')
      if (item.aspectRatio && (!/^\d{1,4}:\d{1,4}$/.test(item.aspectRatio) || item.aspectRatio.split(':').some(n => Number(n) <= 0))) {
        throw serviceError('images.ratioFormat')
      }
      if (item.references && (!Array.isArray(item.references) || item.references.length > 10)) throw serviceError('images.referenceCount')
      for (const src of item.references || []) {
        if (typeof src !== 'string') throw serviceError('images.referenceInvalid')
        if (src.startsWith('data:')) decodeReference(src)
        else await media.readAsset(id, src)
      }
    }
    const job = { id: randomUUID(), conversationId: id, modelId: selectedModel.id, createdAt: new Date().toISOString(), items: args.requests.map(r => ({ ...r, id: randomUUID(), holderId: r.anchorShapeId || `shape:${randomUUID()}`, status: 'queued' })) }
    const reserve = { type: 'reserve_image_batch', jobId: job.id, items: job.items, args, language }
    const reserved = await writeCanvas(id, () => commitCommands(workspace, id, args.expectedRevision, () => [reserve]))
    const holderIds = reserved.results[0].holderIds
    // Apply the receipt only after the complete reservation was saved. A failed
    // transaction cannot leak partially resolved holder IDs into persisted jobs.
    job.items.forEach((item, index) => { item.holderId = holderIds[index] })
    await persist(job)
    jobs.set(job.id, job)
    events.broadcast(reserved)
    // 先将全部占位和任务持久化；HTTP/MCP 返回后由画板服务继续执行。
    queue.push(...job.items.map(item => ({ job, item })))
    setImmediate(pump)
    return { jobId: job.id, conversationId: id, revision: reserved.revision, actor: reserved.actor, items: job.items.map(({ references: _refs, ...item }) => item) }
  }
  // A job as it is answered, why an image failed said in `language` (the request that asks reads it).
  async function get(id, jobId, language = 'zh-cn') {
    await ready
    await workspace.requireConversation(id)
    const job = jobs.get(jobId)
    if (!job || job.conversationId !== id) throw serviceError('images.jobMissing', [], 404)
    const told = ({ references: _refs, errorWording, ...item }) => item.error === undefined ? item
      : { ...item, error: describeService({ message: item.error, wording: errorWording }, language) }
    return { ...job, items: job.items.map(told), finished: job.items.every(item => !['queued', 'running'].includes(item.status)) }
  }
  async function waitForIdle() {
    await ready
    // 完成状态可能先于落盘可见；执行中的任务还会继续追加持久化和画板写入。
    // concurrency 为 0 时只等已经开始的工作，不启动刻意暂停的队列。
    while (true) {
      pump()
      const persisted = writing
      await Promise.all([persisted, ...canvasWrites.values(), ...running])
      if (!running.size && !canvasWrites.size && writing === persisted) return
    }
  }
  return { submit, get, waitForIdle }
}
