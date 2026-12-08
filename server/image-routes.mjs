import { conversations } from './conversations.mjs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createModelStore } from './image-models.mjs'
import { requestImages } from './image-provider.mjs'
import { createImageResults } from './image-results.mjs'
import { readRequestBody, sendJson } from './protocol.mjs'
import { createImageJobs } from './image-jobs.mjs'
import { imageSettingsDirectory } from './image-settings-path.mjs'
import { describeService, requestLanguage, serviceError, serviceWords } from './words.mjs'
import { pageLanguageOf } from './page-language.mjs'

export function createImageMiddleware({ settingsDir, assetsDir, workspace = conversations } = {}) {
  if (process.env.NODE_TEST_CONTEXT && workspace === conversations) {
    throw new Error('Automated tests must pass an isolated workspace; reading or restoring the real data folder is not allowed.')
  }
  const projectDir = process.env.HICANVAS_PROJECT_DIR || join(homedir(), 'Documents', 'hiCanvas')
  const models = createModelStore(settingsDir || imageSettingsDirectory())
  const jobs = createImageJobs(workspace, models)
  const pageLanguage = pageLanguageOf(workspace)
  const legacyResults = createImageResults(assetsDir || join(process.env.HICANVAS_CANVAS_DIR || join(projectDir, 'canvas'), 'assets'))
  // waitForIdle: background jobs go on after a request is answered; whoever closes the
  // service and removes its folder waits for them first (#354).
  return Object.assign(async (req, res, next) => {
    const url = new URL(req.url, 'http://localhost')
    const pathname = url.pathname
    if (!pathname.startsWith('/api/image-models') && !pathname.startsWith('/api/images')) return next()
    pageLanguage.hear(req)
    res.setHeader('cache-control', 'no-store')
    try {
      const host = req.headers.host || ''
      const foreign = req.headers.origin && req.headers.origin !== `http://${host}`
      if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) || req.headers['x-hicanvas-client'] !== '1' || foreign) {
        throw serviceError('request.localInterface', [], 403)
      }
      let results = legacyResults
      if (pathname.startsWith('/api/images') && !assetsDir) {
        const id = url.searchParams.get('conversation')
        results = createImageResults(await workspace.assetsDir(id), `/c/${id}/assets/`)
      }
      let body
      if (['POST', 'PUT'].includes(req.method)) {
        if (!req.headers['content-type']?.startsWith('application/json')) throw serviceError('request.jsonNeeded', [], 415)
        try { body = JSON.parse(await readRequestBody(req)) } catch { throw serviceError('request.jsonInvalid') }
        if (!body || typeof body !== 'object' || Array.isArray(body)) throw serviceError('request.objectNeeded')
      }
      if (pathname === '/api/images/results' && req.method === 'GET') return sendJson(res, 200, { images: await results.list() })
      if (pathname === '/api/images/jobs' && req.method === 'POST') {
        return sendJson(res, 202, await jobs.submit(url.searchParams.get('conversation'), body, pageLanguage.namesFor(req)))
      }
      const jobMatch = pathname.match(/^\/api\/images\/jobs\/([a-f0-9-]{36})$/)
      if (jobMatch && req.method === 'GET') return sendJson(res, 200, await jobs.get(url.searchParams.get('conversation'), jobMatch[1], requestLanguage(req)))
      if (pathname === '/api/images' && req.method === 'POST') {
        const images = await requestImages(await models.get(body.modelId), body)
        return sendJson(res, 200, { images: await results.save(images) })
      }
      if (pathname === '/api/image-models') {
        if (req.method === 'GET') return sendJson(res, 200, await models.list())
        if (req.method === 'POST') return sendJson(res, 200, await models.save(body))
      }
      if (pathname === '/api/image-models/active' && req.method === 'PUT') return sendJson(res, 200, await models.activate(body.modelId))
      const match = pathname.match(/^\/api\/image-models\/([\w-]+)$/)
      if (match) {
        if (req.method === 'PUT') return sendJson(res, 200, await models.save(body, match[1]))
        if (req.method === 'DELETE') return sendJson(res, 200, await models.remove(match[1]))
      }
      throw serviceError('request.unknown', [], 404)
    } catch (error) {
      // What went wrong in the language the request reads (words.mjs); an unexpected failure says no more than the fixed sentence.
      const language = requestLanguage(req), said = error.status ? describeService(error, language) : serviceWords(language).failed.images
      sendJson(res, error.status || 500, { error: said, storage: error.storage, revision: error.revision })
    }
  }, { waitForIdle: jobs.waitForIdle })
}

export function imageToolsPlugin(options = {}) {
  const configure = server => { server.middlewares.use(createImageMiddleware(options)) }
  return { name: 'hicanvas-images', configureServer: configure, configurePreviewServer: configure }
}
