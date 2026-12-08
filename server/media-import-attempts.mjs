import { randomUUID } from 'node:crypto'
import { join, resolve, basename, relative, sep } from 'node:path'
import { realpath, lstat } from 'node:fs/promises'
import { withFileLock } from './file-lock.mjs'
import { createAttemptFiles } from './asset-attempt-files.mjs'
import { serviceError } from './words.mjs'

// Lock order: 上传队列 → 画板锁. Save checks/protection run inside the board
// lock and never wait for an upload queue: reversing this order deadlocks a
// cancellation waiting for a save that is itself waiting for that cancellation.
export const mediaImportLimits = Object.freeze({ leaseMs: 300000, perBoard: 8, perWorkspace: 32, files: 100, retries: 2, retryMs: 1000 })
const managers = new Map()
const boardDir = (root, id) => id === 'legacy' ? root : join(root, 'conversations', id)
const boardLock = (root, id, operation) => withFileLock(join(root, 'conversations', `${id}.lock`), operation)
// A guarded token re-checks this intent's record basis before every file write.
// The set is closed: each intent has its own dependency rule in the engine.
function intentValid(intent) {
  if (!intent || typeof intent !== 'object') return false
  const only = keys => Object.keys(intent).every(key => ['type', ...keys].includes(key))
  if (intent.type === 'media_import_target') return only(['pageId', 'replaceId']) && typeof intent.pageId === 'string' && (intent.replaceId === undefined || typeof intent.replaceId === 'string')
  if (intent.type === 'flatten_target') return only(['ids']) && Array.isArray(intent.ids) && intent.ids.length > 0 && intent.ids.every(id => typeof id === 'string')
  return false
}
function resourceUrls(snapshot, id) {
  const urls = new Set()
  function add(value) {
    if (typeof value !== 'string') return
    let url
    try { url = new URL(value, 'http://hicanvas.local') } catch { return }
    if (!['hicanvas.local', 'localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return
    const path = /^\/assets\//.test(url.pathname) ? `/c/${id}${url.pathname}` : url.pathname
    const prefix = `/c/${id}/assets/`
    if (!path.startsWith(prefix)) return
    let name
    try { name = decodeURIComponent(path.slice(prefix.length)) } catch { return }
    if (!name.includes('-media-import-')) return
    if (!name || basename(name) !== name || /[\\/]/.test(name)) throw serviceError('imports.pathInvalid')
    urls.add(prefix + encodeURIComponent(name))
  }
  for (const record of Object.values(snapshot.store)) {
    if (record.typeName === 'asset') for (const key of ['src', 'image', 'favicon']) add(record.props?.[key])
    if (record.typeName === 'shape') { add(record.props?.url); add(record.meta?.cowartHtmlDraftAssetUrl) }
    if (record.typeName === 'user') add(record.imageUrl)
  }
  return urls
}
async function existingFile(root, id, url) {
  const base = await realpath(boardDir(root, id)), dir = await realpath(join(boardDir(root, id), 'assets')), delta = relative(base, dir)
  if (delta === '..' || delta.startsWith('..' + sep) || delta.startsWith(sep)) throw serviceError('imports.folderInvalid', [], 403)
  const file = await lstat(join(dir, decodeURIComponent(url.split('/').at(-1))))
  if (!file.isFile()) throw serviceError('imports.expired', [], 409)
}

// The two hooks are the only integration into the common save path. Checking
// only newly introduced import URLs preserves legacy missing-asset semantics.
export async function checkMediaImportFiles(root, id, before, after) {
  const previous = resourceUrls(before, id), manager = managers.get(resolve(root))
  for (const url of resourceUrls(after, id)) {
    if (previous.has(url)) continue
    if (manager?.owners.get(url)?.state === 'closing') throw serviceError('imports.cancelled', [], 409)
    try { await existingFile(root, id, url) } catch (error) {
      if (error.status) throw error
      throw serviceError('imports.expiredAgain', [], 409)
    }
  }
}
export function protectMediaImportFiles(root, id, snapshot) {
  const manager = managers.get(resolve(root))
  if (!manager) return
  for (const url of resourceUrls(snapshot, id)) {
    const attempt = manager.owners.get(url)
    if (!attempt) continue
    attempt.files.protect(new Set([url])); manager.owners.delete(url)
    // An earlier item may be saved by another actor while the next upload is
    // queued. Retain the credential and lease until the entire batch arrived.
    if (!attempt.files.size && attempt.state === 'active' && attempt.count === attempt.expectedFiles) manager.finish(attempt)
  }
}

export function createMediaImportAttempts(workspace) {
  const root = resolve(workspace.root)
  if (managers.has(root)) return managers.get(root).api
  const attempts = new Map(), owners = new Map(), ended = new Map()
  const actorValid = actor => { if (typeof actor !== 'string' || !actor.trim() || actor.length > 300) throw serviceError('imports.actorNeeded') }
  function finish(attempt) {
    clearTimeout(attempt.timer); attempts.delete(attempt.token)
    ended.set(attempt.token, { id: attempt.id, actor: attempt.actor, until: Date.now() + mediaImportLimits.leaseMs })
    while (ended.size > mediaImportLimits.perWorkspace) ended.delete(ended.keys().next().value)
  }
  function serial(attempt, operation) {
    const pending = attempt.queue.then(operation)
    attempt.queue = pending.catch(() => {})
    return pending
  }
  function lookup(id, token, actor) {
    actorValid(actor)
    const attempt = attempts.get(token)
    if (!attempt || attempt.id !== id || attempt.actor !== actor) throw serviceError('imports.tokenInvalid', [], 403)
    return attempt
  }
  async function cleanup(attempt) {
    return serial(attempt, async () => {
      let result
      try {
        // Never recreate a removed workspace merely to acquire its lock.
        await lstat(boardDir(root, attempt.id))
        result = await boardLock(root, attempt.id, async () => {
          attempt.state = 'closing'
          return attempt.files.rollback()
        })
      } catch (error) {
        result = error.code === 'ENOENT' ? await attempt.files.rollback() : { removed: 0, remaining: attempt.files.size, failures: [error] }
      }
      for (const [url, owner] of owners) if (owner === attempt && !attempt.files.has(url)) owners.delete(url)
      if (!result.remaining) finish(attempt)
      else if (attempt.retries++ < mediaImportLimits.retries) {
        attempt.timer = setTimeout(() => { void cleanup(attempt).catch(() => {}) }, mediaImportLimits.retryMs); attempt.timer.unref?.()
      }
      return { removed: result.removed, remaining: result.remaining, cleanupFailed: result.failures.length }
    })
  }
  function close(attempt) { attempt.stopping = true; clearTimeout(attempt.timer); return cleanup(attempt) }
  const api = {
    async begin(id, actor, expectedFiles = mediaImportLimits.files, guard) {
      actorValid(actor); await workspace.requireConversation(id)
      if (!Number.isInteger(expectedFiles) || expectedFiles < 1 || expectedFiles > mediaImportLimits.files) throw serviceError('imports.fileCount')
      if (guard !== undefined) {
        const complete = guard && Object.keys(guard).length === 3 && ['expectedRevision', 'recordBasis', 'intent'].every(key => Object.hasOwn(guard, key))
        if (!complete || !guard.recordBasis || !intentValid(guard.intent)) {
          throw serviceError('imports.guardInvalid')
        }
        guard = structuredClone(guard)
      }
      const begin = () => {
        if (attempts.size >= mediaImportLimits.perWorkspace || [...attempts.values()].filter(a => a.id === id).length >= mediaImportLimits.perBoard) {
          throw serviceError('imports.tooMany', [], 429)
        }
        const attempt = { id, actor, guard, token: randomUUID(), state: 'active', files: createAttemptFiles(boardDir(root, id)), queue: Promise.resolve(), retries: 0, count: 0, expectedFiles }
        attempt.timer = setTimeout(() => { void close(attempt).catch(() => {}) }, mediaImportLimits.leaseMs); attempt.timer.unref?.()
        attempts.set(attempt.token, attempt)
        return { importToken: attempt.token, expiresInMs: mediaImportLimits.leaseMs }
      }
      return guard ? workspace.inspectCommands(id, guard.expectedRevision, () => [guard.intent], begin, { recordBasis: guard.recordBasis }) : begin()
    },
    async upload(id, token, actor, bytes, extension) {
      const attempt = lookup(id, token, actor)
      const upload = async () => {
        await workspace.requireConversation(id)
        if (attempt.stopping || attempt.state !== 'active') throw serviceError('imports.ended', [], 409)
        if (attempt.count >= attempt.expectedFiles) throw serviceError('imports.tooManyFiles', [], 413)
        attempt.count++
        const fileName = `${randomUUID()}-media-import-${randomUUID()}.${extension}`
        const saved = { fileName, assetPath: join(boardDir(root, id), 'assets', fileName), assetUrl: `/c/${id}/assets/${encodeURIComponent(fileName)}` }
        // Register before writing so a partial write is owned too. The ledger
        // only records after wx; an EEXIST target is never ours to remove.
        owners.set(saved.assetUrl, attempt)
        try { await attempt.files.write(saved, bytes) } catch (error) { if (!attempt.files.has(saved.assetUrl)) owners.delete(saved.assetUrl); throw error }
        if (attempt.stopping) throw serviceError('imports.cancelled', [], 409)
        return saved
      }
      // Guarded inspection owns this same board lock; never nest boardLock.
      return serial(attempt, () => attempt.guard
        ? workspace.inspectCommands(id, attempt.guard.expectedRevision, () => [attempt.guard.intent], upload, { recordBasis: attempt.guard.recordBasis })
        : boardLock(root, id, upload))
    },
    abort(id, token, actor) {
      const receipt = ended.get(token)
      if (receipt?.id === id && receipt.actor === actor && receipt.until > Date.now()) return { removed: 0, remaining: 0, cleanupFailed: 0 }
      return close(lookup(id, token, actor))
    },
  }
  managers.set(root, { api, owners, finish })
  return api
}
