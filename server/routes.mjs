import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { workspaceIdentity } from './workspace-identity.mjs'
import { imageSettingsDirectory } from './image-settings-path.mjs'
import { sendJson, isSelectionState, isViewState } from './protocol.mjs'
import { createConversations, conversations } from './conversations.mjs'
import { getCanvasEvents } from './events.mjs'
import { requireLocalRequest, requireLocalRead, jsonBody } from './local-request.mjs'
import { CanvasEditError } from '../engine/index.js'
import { createCanvasMedia } from './canvas-media.mjs'
import { createAgentRequests, requestIn } from './agent-requests.mjs'
import { saveExport } from './exports.mjs'
import { createContentRoutes } from './content-routes.mjs'
import { unembedPictures } from './embedded-pictures.mjs'
import { createClipboardAssets } from './clipboard-assets.mjs'
import { createBookmarkRoutes } from './bookmark-routes.mjs'
import { describeService, notesIn, requestLanguage, serviceError, serviceWords } from './words.mjs'
import { pageLanguageOf } from './page-language.mjs'

export function createCanvasMiddleware({ root, workspace = root ? createConversations(root) : conversations, agentOptions, settingsDir, bookmarkOptions } = {}) {
  const events = getCanvasEvents(workspace)
  const media = createCanvasMedia(workspace)
  const requests = createAgentRequests(workspace, agentOptions)
  const content = createContentRoutes(workspace)
  const clipboard = createClipboardAssets(workspace)
  const bookmarks = createBookmarkRoutes(bookmarkOptions)
  const pageLanguage = pageLanguageOf(workspace)
  const middleware = async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost')
    const path = url.pathname
    // A generated page may navigate its own frame. The canvas must never
    // become a framed same-origin document, even after an HTTP redirect.
    res.setHeader('content-security-policy',"frame-ancestors 'none'")
    res.setHeader('x-frame-options','DENY')
    const actor = req.headers['x-hicanvas-actor'] || 'http'
    // The language the answer is in: the one the request reads (only the new editor says one).
    const language = requestLanguage(req)
    // The names it gives a board it opens unnamed: what the page last said, when AI asks through MCP (#573).
    pageLanguage.hear(req)
    const names = pageLanguage.namesFor(req)
    // An editor that asks for it (the new editor's channel does, by x-hicanvas-history) gets back
    // besides whether it has anything left to undo and to redo (#439): only in the answer to it,
    // not in what goes to the other windows, nor to MCP, which names itself but has no buttons.
    const withHistory = (id, result, who = actor) => req.headers['x-hicanvas-history'] && typeof who === 'string'
      ? { ...result, history: workspace.historyLeft(id, who) } : result
    if (!path.startsWith('/api/') && !/^\/c\//.test(path) && !/^\/(?:page-assets|assets)\//.test(path)) return next()
    if (path.startsWith('/api/image')) return next()
    try {
      requireLocalRead(req)
      if (path === '/api/health' && req.method === 'GET') return sendJson(res, 200, { name: 'hiCanvas', protocol: 2, canvasMode: 'single', workspace: createHash('sha256').update(workspace.root).digest('hex'), settingsWorkspace: workspaceIdentity(settingsDir || imageSettingsDirectory()), contentHost: await content.info() })
      const scopedAsset = path.match(/^\/c\/([^/]+)\/(assets|page-assets)\//)
      if (scopedAsset || /^\/(?:page-assets|assets)\//.test(path)) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw serviceError('request.methodUnsupported', [], 405)
        const id = scopedAsset ? scopedAsset[1] : 'legacy'
        const storage = await workspace.storageFor(id)
        const original = req.url
        req.url = scopedAsset ? req.url.slice(`/c/${id}`.length) : req.url
        try { return await storage.serveCanvasAsset(req, res, next) } finally { req.url = original }
      }
      // EventSource 不允许自定义请求头；仍须检查本机 Host / Origin。
      if (path === '/api/canvas-events' && req.method === 'GET') {
        const id = url.searchParams.get('conversation')
        await workspace.requireConversation(id)
        return events.subscribe(id, req, res)
      }
      requireLocalRequest(req)
      if (path === '/api/bookmark/metadata') return await bookmarks.handle(req,res)
      if (path === '/api/bookmark/preview') return await bookmarks.handle(req,res,{preview:true})
      if (['/api/content-host/instances','/api/content-host/slides-export'].includes(path)) return await content.handle(req, res)
      if (path === '/api/conversations' && req.method === 'GET') return sendJson(res, 200, { conversations: await workspace.list({ language: names }) })
      if (path === '/api/conversations/recent' && req.method === 'GET') {
        return sendJson(res, 200, { conversations: await workspace.recent({ language: names }) })
      }
      const small = path.match(/^\/api\/conversations\/([^/]+)\/look$/)
      if (small && req.method === 'GET') return sendJson(res, 200, { look: await workspace.look(small[1]) })
      if (path === '/api/conversations/open' && req.method === 'POST') {
        const conversation = await workspace.open(await jsonBody(req), { language: names })
        await workspace.read(conversation.id)
        return sendJson(res, 200, { conversation, url: `/?conversation=${conversation.id}` })
      }
      const rename = path.match(/^\/api\/conversations\/([^/]+)$/)
      if (rename && req.method === 'PUT') return sendJson(res, 200, { conversation: await workspace.rename(rename[1], (await jsonBody(req)).title) })
      if (rename && req.method === 'DELETE') {
        const result = await workspace.remove(rename[1], (await jsonBody(req)).expectedRevision)
        events.deleted(result)
        return sendJson(res, 200, result)
      }
      const id = url.searchParams.get('conversation')
      await workspace.requireConversation(id)
      if (['/api/canvas/clipboard/copy', '/api/canvas/clipboard/paste'].includes(path) && req.method === 'POST') {
        const body = { ...await jsonBody(req), parentOrigin: `http://${req.headers.host}` }
        const result = await (path.endsWith('/copy') ? clipboard.copy(id, body) : clipboard.paste(id, body, actor))
        if (path.endsWith('/paste')) events.broadcast(result)
        return sendJson(res, 200, path.endsWith('/paste') ? withHistory(id, result) : result)
      }
      if (path === '/api/exports/file' && req.method === 'POST') return sendJson(res, 200, await saveExport(join(workspace.root, 'conversations', id), await jsonBody(req)))
      if (path === '/api/agent/connect' && req.method === 'POST') return sendJson(res, 200, await requests.connect(id, (await jsonBody(req)).receiver))
      if (path === '/api/agent/requests' && req.method === 'POST') {
        return sendJson(res, 202, { request: requestIn(await requests.submit(id, await jsonBody(req)), language) })
      }
      if (path === '/api/agent/requests' && req.method === 'GET') {
        const latest = (await requests.list(id, { includeFinished: true })).slice(-20).map(request => requestIn(request, language))
        return sendJson(res, 200, { requests: latest.map(({ id, status, delivery, message }) => ({ id, status, delivery, message })) })
      }
      if (path === '/api/agent/requests/claim' && req.method === 'POST') {
        return sendJson(res, 200, { requests: (await requests.list(id, await jsonBody(req))).map(request => requestIn(request, language)) })
      }
      const completion = path.match(/^\/api\/agent\/requests\/([a-f0-9-]{36})$/)
      if (completion && req.method === 'PUT') {
        return sendJson(res, 200, { request: requestIn(await requests.complete(id, completion[1], await jsonBody(req)), language) })
      }
      // What an SVG lost on its way in, said in the request's language.
      if (path === '/api/canvas/reference' && req.method === 'POST') {
        return sendJson(res, 200, notesIn(await media.reference(id, await jsonBody(req), actor), language))
      }
      if (path === '/api/canvas/asset/read' && req.method === 'POST') {
        const result = await media.readAsset(id, (await jsonBody(req)).assetUrl)
        return sendJson(res, 200, { dataBase64: result.bytes.toString('base64'), mimeType: result.mimeType, assetPath: result.assetPath })
      }
      if (['/api/canvas/html', '/api/canvas/image'].includes(path) && req.method === 'POST') {
        const result = await (path.endsWith('/html') ? media.insertHtml : media.insertImage)(id, await jsonBody(req), actor)
        if (!result.dryRun) events.broadcast(result)
        return sendJson(res, 200, result)
      }
      if (path === '/api/canvas' && req.method === 'GET') return sendJson(res, 200, withHistory(id, await workspace.read(id)))
      if (['/api/canvas/undo', '/api/canvas/redo'].includes(path) && req.method === 'POST') {
        const body = await jsonBody(req)
        // 本机接口不验证身份；会话应使用随机生成的标识，且必须显式提供。
        const undoActor = Object.hasOwn(body, 'actor') ? body.actor : req.headers['x-hicanvas-actor']
        const result = await workspace[path.endsWith('/undo') ? 'undo' : 'redo'](id, body.expectedRevision, undoActor)
        events.broadcast(result)
        return sendJson(res, 200, withHistory(id, result, undoActor))
      }
      if (path === '/api/canvas/history' && req.method === 'DELETE') {
        workspace.forgetHistory(id, req.headers['x-hicanvas-actor'])
        return sendJson(res, 200, { ok: true })
      }
      if ((path === '/api/canvas' && req.method === 'PUT') || (path === '/api/canvas/operations' && req.method === 'POST')) {
        const body = await jsonBody(req)
        const { results, ...result } = path === '/api/canvas'
          ? await workspace.replaceLegacySnapshot(id, body.expectedRevision, body.snapshot)
          : await workspace.submitCommands(id, body.expectedRevision, actor, () => body.operations, { recordBasis: body.recordBasis })
        events.broadcast(result)
        return sendJson(res, 200, withHistory(id, body.recordBasis === undefined ? result : { ...result, results }))
      }
      if (path === '/api/html-draft' && req.method === 'PUT') {
        const body = await jsonBody(req)
        const htmlContent = await unembedPictures(workspace, id, body.htmlContent)
        const result = await media.insertHtml(id, { ...body, htmlContent, updateExistingDraft: true }, actor)
        events.broadcast(result)
        return sendJson(res, 200, result)
      }
      for (const [route, type, valid, key] of [['/api/selection', 'selection', isSelectionState, 'selection'], ['/api/view-state', 'view', isViewState, 'viewState']]) {
        if (path !== route) continue
        if (req.method === 'GET') return sendJson(res, 200, { [key]: await workspace.sidecar(id, type) })
        if (req.method === 'PUT') {
          const body = await jsonBody(req)
          if (!valid(body)) throw serviceError('request.sideStateInvalid')
          await workspace.sidecar(id, type, body)
          return sendJson(res, 200, { ok: true })
        }
      }
      throw serviceError('request.unknown', [], 405)
    } catch (error) {
      // Nothing left to undo is a state of the board too; its code tells it from a conflict (#415).
      const status = error instanceof CanvasEditError ? (['conflict', 'history-empty'].includes(error.code) ? 409 : 400) : error.status
      // In the language the request reads (words.mjs), its code as it is; an unexpected failure says no more than the fixed sentence.
      const said = status ? describeService(error, language) : serviceWords(language).failed.canvas
      const code = error instanceof CanvasEditError && { code: error.code }
      sendJson(res, status || 500, { error: said, storage: error.storage, revision: error.revision, ...code })
    }
  }
  middleware.close = () => { bookmarks.close(); return content.close() }
  return middleware
}

export function canvasStoragePlugin(options = {}) {
  const configure = server => {
    const middleware = createCanvasMiddleware(options)
    server.middlewares.use(middleware)
    server.httpServer?.once('close', () => middleware.close())
  }
  return { name: 'hicanvas-storage', configureServer: configure, configurePreviewServer: configure }
}
