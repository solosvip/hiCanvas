import { createCanvasSnapshot } from '../model/index.js'
import { CanvasEditError, executeCanvasCommands, getRecordDependencies, assertRecordBasis } from '../engine/index.js'
import { isEqual } from '@tldraw/utils'
import { documentRecordTypes } from './canvas-documents.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { createCanvasStorage, canvasDir as defaultRoot, readJsonFile, writeJsonAtomic } from './storage.mjs'
import { boardLook } from './board-look.mjs'
import { withFileLock } from './file-lock.mjs'
import { mergeLegacyPages, restoreSingleCanvasView, singlePageId } from './single-canvas.mjs'
import { createCanvasHistory } from './canvas-history.mjs'
import { prepareNodeTextLayout } from './text-layout.mjs'
import { checkMediaImportFiles, protectMediaImportFiles } from './media-import-attempts.mjs'
import { serviceError, serviceFailure, serviceSaid, serviceWords } from './words.mjs'
import { internalPageName } from './fixed-words.mjs'

function readOnly(value) {
  for (const child of Object.values(value)) if (child && typeof child === 'object') readOnly(child)
  return Object.freeze(value)
}

// A guarded write may only touch existing records the server itself compared
// in full. If a command's collector misses a side effect, fail closed instead
// of overwriting someone else's change. Membership lists and extra entries in
// the client's basis grant nothing; records created by this write are free.
function assertDependencyCoverage(snapshot, changes, { ids }) {
  const covered = new Set(ids), kinds = new Set()
  for (const id of [...Object.keys(changes.updated), ...Object.keys(changes.removed)]) {
    if (Object.hasOwn(snapshot.store, id) && !covered.has(id)) kinds.add(snapshot.store[id].typeName)
  }
  if (!kinds.size) return
  const { message, wording } = serviceSaid('boards.dependencies', [[...kinds].sort()])
  throw new CanvasEditError(message, 'conflict', { wording })
}

export function createConversations(root = defaultRoot) {
  prepareNodeTextLayout()
  const history = createCanvasHistory()
  root = resolve(root)
  const directory = join(root, 'conversations')
  const indexFile = join(directory, 'index.json')
  const storageFor = id => createCanvasStorage(id === 'legacy' ? root : join(directory, id))
  const lock = (id, fn) => withFileLock(join(directory, `${id}.lock`), fn)
  const stateFile = id => join(directory, id, 'state.json')
  const now = () => new Date().toISOString()
  function validId(id) {
    if (typeof id !== 'string' || !/^(legacy|[a-f0-9-]{36})$/.test(id)) throw serviceError('boards.invalidId')
    return id
  }
  // The boards there are. With none kept yet, the first one, named in `language`: the one the request
  // that asks reads; for AI through MCP the page's last (#573, page-language.mjs); the old app's 简体中文.
  async function index(language = 'zh-cn') {
    try {
      const data = await readJsonFile(indexFile)
      if (data.version !== 1 || !Array.isArray(data.conversations) || !data.bindings) throw new Error('Invalid conversation index')
      return data
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return { version: 1, conversations: [{ id: 'legacy', title: serviceWords(language).boards.firstName, createdAt: now() }], bindings: {} }
    }
  }
  async function requireConversation(id) {
    validId(id)
    const conversation = (await index()).conversations.find(c => c.id === id)
    if (!conversation) throw serviceError('boards.missing', [], 404)
    if (conversation.deletedAt) throw serviceError('boards.deleted', [], 410, { storage: 'conversation-deleted' })
    return conversation
  }
  // A new board's name; without one given, the default in `language`.
  function title(value, language) {
    if (value === undefined) return serviceWords(language).boards.untitled
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) throw serviceError('boards.nameLength')
    return value.trim()
  }
  async function open({ conversationId, bindingKey, title: name, createNew = false } = {}, { language } = {}) {
    if (createNew && conversationId) throw serviceError('boards.newWithId')
    if (bindingKey !== undefined && (typeof bindingKey !== 'string' || !bindingKey.trim() || bindingKey.length > 500)) throw serviceError('boards.bindingKey')
    const key = bindingKey === undefined ? null : createHash('sha256').update(bindingKey).digest('hex')
    return lock('index', async () => {
      const data = await index(language)
      const boundId = key && data.bindings[key]
      if (boundId && !createNew && conversationId && conversationId !== boundId) throw serviceError('boards.bindingTaken', [], 409)
      const id = createNew ? undefined : conversationId || boundId
      let conversation
      if (id) {
        validId(id)
        conversation = data.conversations.find(c => c.id === id)
        if (!conversation) throw serviceError('boards.missingChosen', [], 404)
        if (conversation.deletedAt) throw serviceError('boards.deleted', [], 410, { storage: 'conversation-deleted' })
      } else {
        conversation = { id: randomUUID(), title: title(name, language), createdAt: now() }
        data.conversations.push(conversation)
      }
      if (key) data.bindings[key] = conversation.id
      await writeJsonAtomic(indexFile, data)
      return conversation
    })
  }
  async function qualify(snapshot, id) {
    if (!snapshot) return snapshot
    function resource(value) {
      if (typeof value !== 'string') return value
      let parsed
      try { parsed = new URL(value, 'http://hicanvas.local') } catch { return value }
      const local = ['hicanvas.local', 'localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
      if (!local || !/^\/(?:assets|page-assets|c)\//.test(parsed.pathname)) return value
      const normalized = /^\/(assets|page-assets)\//.test(parsed.pathname) ? `/c/${id}${parsed.pathname}` : parsed.pathname
      // URL 会折叠普通及百分号编码的 ..；只比较原始前缀会漏过跨画板地址。
      if (!normalized.startsWith(`/c/${id}/assets/`) && !normalized.startsWith(`/c/${id}/page-assets/`)) throw serviceError('boards.otherBoardAsset')
      return `${normalized}${parsed.search}${parsed.hash}`
    }
    const entries = Object.entries(snapshot.store).map(([key, record]) => {
      if (record.typeName === 'asset' && record.props) {
        return [key, { ...record, props: Object.fromEntries(Object.entries(record.props).map(([field, value]) => [field, ['src', 'favicon', 'image'].includes(field) ? resource(value) : value])) }]
      }
      if (record.typeName === 'shape' && record.props && 'url' in record.props) return [key, { ...record, props: { ...record.props, url: resource(record.props.url) } }]
      if (record.typeName === 'user') return [key, { ...record, imageUrl: resource(record.imageUrl) }]
      return [key, record]
    })
    return { ...snapshot, store: Object.fromEntries(entries) }
  }
  async function checked(snapshot) {
    const { sanitizeCanvasSnapshotForServer } = storageFor('legacy')
    if (!snapshot?.store || Object.entries(snapshot.store).some(([key, record]) => record?.id !== key || !documentRecordTypes.has(record?.typeName))) {
      throw serviceError('boards.recordsInvalid')
    }
    const result = await sanitizeCanvasSnapshotForServer(snapshot)
    const store = result.snapshot?.store
    const misnamed = store && Object.keys(store).some(k => store[k]?.id !== k), pageless = store && !Object.values(store).some(r => r.typeName === 'page')
    if (!result.snapshot || result.skippedRecords.length || misnamed || pageless) {
      throw serviceError('boards.recordsRefused')
    }
    const records = result.snapshot.store
    for (const record of Object.values(records)) {
      if (record.typeName !== 'shape') continue
      let parent = records[record.parentId]
      const visited = new Set([record.id])
      while (parent?.typeName === 'shape') {
        if (visited.has(parent.id)) throw serviceError('boards.parentLoop')
        visited.add(parent.id)
        parent = records[parent.parentId]
      }
      if (parent?.typeName !== 'page') throw serviceError('boards.pageNeeded')
    }
    return result.snapshot
  }
  async function readState(id) {
    let state
    try { state = await readJsonFile(stateFile(id)) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      const legacy = id === 'legacy' ? (await storageFor(id).loadCanvasSnapshot()).snapshot : null
      let initial = legacy ?? createCanvasSnapshot()
      if (!legacy) initial = executeCanvasCommands(initial, [{ type: 'update', id: singlePageId(initial), changes: { name: internalPageName } }]).snapshot
      state = { revision: randomUUID(), snapshot: await checked(initial) }
      state.snapshot = await qualify(state.snapshot, id)
      await writeJsonAtomic(stateFile(id), state)
    }
    if (typeof state.revision !== 'string' || !state.snapshot) throw serviceFailure('boards.damaged')
    await checked(state.snapshot)
    const migration = mergeLegacyPages(state.snapshot)
    if (migration) {
      const archive = join(directory, id, 'before-single-canvas.json')
      try { await readJsonFile(archive) } catch (error) {
        if (error.code !== 'ENOENT') throw error
        await writeJsonAtomic(archive, state)
      }
      state = { ...state, snapshot: await checked(migration.snapshot), revision: randomUUID(), singleCanvasMigration: migration.migration }
      await writeJsonAtomic(stateFile(id), state)
    }
    return { ...state, conversationId: id, storage: 'conversation' }
  }
  async function read(id) {
    validId(id)
    return lock(id, async () => { await requireConversation(id); return readState(id) })
  }
  async function prepareCommands(snapshot, revision, expectedRevision, createCommands, recordBasis) {
    if (typeof expectedRevision !== 'string' || !expectedRevision) throw serviceError('boards.readFirst', [], 428)
    if (recordBasis === undefined && expectedRevision !== revision) throw serviceError('boards.changed', [], 409, { storage: 'revision-conflict', revision })
    const commands = structuredClone(await createCommands(snapshot))
    const dependencies = recordBasis === undefined ? null : getRecordDependencies(snapshot, commands)
    if (dependencies) assertRecordBasis(snapshot, recordBasis, dependencies)
    return { commands, dependencies }
  }
  async function inspectCommands(id, expectedRevision, createCommands, inspect, { recordBasis } = {}) {
    validId(id)
    const basis = recordBasis === undefined ? undefined : structuredClone(recordBasis)
    return lock(id, async () => {
      await requireConversation(id)
      const current = await readState(id), snapshot = readOnly(structuredClone(current.snapshot))
      const { commands } = await prepareCommands(snapshot, current.revision, expectedRevision, createCommands, basis)
      return inspect(snapshot, commands, current.revision)
    })
  }
  async function commit(id, expectedRevision, actor, prepare, checkCurrent) {
    validId(id)
    return lock(id, async () => {
      await requireConversation(id)
      const current = await readState(id)
      if (typeof expectedRevision !== 'string' || !expectedRevision) throw serviceError('boards.readFirst', [], 428)
      if (!checkCurrent && expectedRevision !== current.revision) {
        throw serviceError('boards.changed', [], 409, { storage: 'revision-conflict', revision: current.revision })
      }
      if (typeof actor !== 'string' || !actor.trim()) throw serviceError('boards.writerNeeded')
      const before = readOnly(structuredClone(current.snapshot))
      await checkCurrent?.(before, current.revision)
      const edit = await prepare(before)
      const snapshot = await qualify(await checked(edit.snapshot), id)
      if (singlePageId(snapshot) !== singlePageId(current.snapshot)) throw serviceError('boards.innerCanvas')
      const result = { snapshot, actor, revision: randomUUID(), updatedAt: now(), ...(current.singleCanvasMigration && { singleCanvasMigration: current.singleCanvasMigration }) }
      // 本机资源地址归一化后，变化中的新值必须与最终保存值一致。
      const changes = edit.changes && structuredClone({
        added: Object.fromEntries(Object.keys(edit.changes.added).map(key => [key, snapshot.store[key]])),
        updated: Object.fromEntries(Object.entries(edit.changes.updated).filter(([key, [before]]) => !isEqual(before, snapshot.store[key])).map(([key, [before]]) => [key, [before, snapshot.store[key]]])),
        removed: edit.changes.removed,
      })
      // 与版本检查共用画板锁；写盘失败时，不能提前记录或消耗历史。
      const acceptHistory = edit.acceptHistory || (changes && history.record(id, actor, changes))
      await checkMediaImportFiles(root, id, current.snapshot, snapshot)
      await writeJsonAtomic(stateFile(id), result)
      protectMediaImportFiles(root, id, snapshot)
      acceptHistory?.()
      return { ...result, ...(changes && { changes, results: edit.results }), previousRevision: current.revision, conversationId: id, storage: 'conversation', ok: true }
    })
  }
  // When a board was last written, in ms; null for one nobody has opened yet.
  async function writtenAt(id) {
    try { return (await stat(stateFile(id))).mtimeMs } catch (error) { if (error.code !== 'ENOENT') throw error }
    return null
  }
  // What a board looks like, small (board-look.mjs), as it was last written: only read, an old one is not brought up to
  // date for it, and worked out once for each time it is written.
  const looks = new Map()
  async function look(id) {
    await requireConversation(id)
    const at = await writtenAt(id), known = looks.get(id)
    if (known && known.at === at) return known.look
    const snapshot = at === null ? id === 'legacy' && (await storageFor(id).loadCanvasSnapshot()).snapshot : (await readJsonFile(stateFile(id))).snapshot
    const made = snapshot ? boardLook(mergeLegacyPages(snapshot)?.snapshot ?? snapshot) : { count: 0, things: [] }
    if (at !== null) looks.set(id, { at, look: made })
    return made
  }
  async function sidecar(id, type, value) {
    await requireConversation(id)
    const store = createCanvasStorage(join(directory, id))
    const path = type === 'view' ? store.viewStateFile : store.selectionFile
    const normalize = async data => type === 'view' ? restoreSingleCanvasView(data, (await read(id)).singleCanvasMigration) : data
    if (value !== undefined) {
      const normalized = await normalize(value)
      return lock(id, async () => { await requireConversation(id); await writeJsonAtomic(path, normalized); return normalized })
    }
    try { return await normalize(await readJsonFile(path)) } catch (error) { if (error.code !== 'ENOENT') throw error }
    if (id === 'legacy') {
      const original = storageFor(id)
      try { return await normalize(await readJsonFile(type === 'view' ? original.viewStateFile : original.selectionFile)) } catch (error) { if (error.code !== 'ENOENT') throw error }
    }
    return null
  }
  return {
    root, open, requireConversation, read, look, sidecar, inspectCommands,
    submitCommands(id, expectedRevision, actor, createCommands, { recordBasis, prepareResources } = {}) {
      let commands, edit
      const basis = recordBasis === undefined ? undefined : structuredClone(recordBasis)
      // Only semantic commands can opt in; arbitrary snapshot/history callbacks
      // never bypass the existing whole-board revision check.
      const checkCurrent = async (snapshot, revision) => {
        const prepared = await prepareCommands(snapshot, revision, expectedRevision, createCommands, basis)
        commands = prepared.commands
        if (prepared.dependencies) {
          // The checked execution is the one that is saved: generated ids stay
          // the same, and nothing is written before the coverage check passes.
          edit = executeCanvasCommands(snapshot, commands)
          assertDependencyCoverage(snapshot, edit.changes, prepared.dependencies)
        } else if (prepareResources) executeCanvasCommands(snapshot, commands)
        await prepareResources?.(snapshot, commands)
      }
      return commit(id, expectedRevision, actor, snapshot => edit ?? executeCanvasCommands(snapshot, commands), checkCurrent)
    },
    undo(id, expectedRevision, actor) { return commit(id, expectedRevision, actor, snapshot => history.undo(id, actor, snapshot)) },
    redo(id, expectedRevision, actor) { return commit(id, expectedRevision, actor, snapshot => history.redo(id, actor, snapshot)) },
    historyLeft: (id, actor) => history.left(id, actor),
    // Leaves the board as it is; only that editor's undo and redo go (#398).
    forgetHistory(id, actor) {
      if (typeof actor !== 'string' || !actor.trim()) throw serviceError('boards.actorNeeded')
      history.forgetActor(id, actor)
    },
    // ADR 0006：仅供 PUT /api/canvas，换上新编辑器后删除的临时例外。
    replaceLegacySnapshot(id, expectedRevision, snapshot) {
      return commit(id, expectedRevision, 'legacy-ui', () => ({ snapshot }))
    },
    withActiveConversation(id, operation) {
      validId(id)
      return lock(`lifecycle-${id}`, async () => { await requireConversation(id); return operation() })
    },
    storageFor: async id => { await requireConversation(id); return storageFor(id) },
    // A deleted board's files stay on the disk: what was copied from it before can still be pasted (#873).
    keptStorageFor: async id => { validId(id); return storageFor(id) },
    assetsDir: async id => { const s = await requireConversation(id); return join(s.id === 'legacy' ? root : join(directory, id), 'assets') },
    // The boards not deleted, newest first; the first one's name in `language` while none is kept yet (index).
    async list({ language } = {}) {
      return (await index(language)).conversations.filter(c => !c.deletedAt).toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
    },
    // The same boards, the one changed last first, each with when that was (`changedAt`).
    async recent({ language } = {}) {
      const boards = await Promise.all((await this.list({ language })).map(async board => {
        const at = await writtenAt(board.id)
        return { ...board, changedAt: at === null ? board.createdAt : new Date(at).toISOString() }
      }))
      return boards.sort((a, b) => b.changedAt.localeCompare(a.changedAt))
    },
    async remove(id, expectedRevision) {
      validId(id)
      if (!expectedRevision) throw serviceError('boards.readBeforeDelete', [], 428)
      // 与保存共用画板锁；索引仅追加删除标记，原文件与旧绑定保留，避免迟到写入或重连复活。
      return lock(`lifecycle-${id}`, () => lock(id, () => lock('index', async () => {
        const data = await index()
        const conversation = data.conversations.find(c => c.id === id)
        if (!conversation) throw serviceError('boards.gone', [], 404)
        if (!conversation.deletedAt) {
          const current = await readState(id)
          if (expectedRevision !== current.revision) {
            throw serviceError('boards.changedBeforeDelete', [], 409, { storage: 'revision-conflict', revision: current.revision })
          }
          conversation.deletedAt = now()
          await writeJsonAtomic(indexFile, data)
        }
        history.forget(id)
        looks.delete(id)
        const next = data.conversations.filter(c => !c.deletedAt).toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
        return { ok: true, conversationId: id, nextConversationId: next?.id || null }
      })))
    },
    async rename(id, name) {
      return lock('index', async () => {
        const data = await index()
        const conversation = data.conversations.find(c => c.id === validId(id))
        if (!conversation) throw serviceError('boards.gone', [], 404)
        if (conversation.deletedAt) throw serviceError('boards.alreadyDeleted', [], 410, { storage: 'conversation-deleted' })
        conversation.title = title(name)
        await writeJsonAtomic(indexFile, data)
        return conversation
      })
    }
  }
}

export const conversations = createConversations()
