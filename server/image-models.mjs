import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { serviceError, serviceSaid } from './words.mjs'

export function validateBaseUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) throw serviceError('models.addressFormat')
  let url
  try { url = new URL(value) } catch { throw serviceError('models.addressInvalid') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw serviceError('models.httpsNeeded')
  if (url.username || url.password || url.search || url.hash) throw serviceError('models.addressParts')
  return url.href.replace(/\/+$/, '')
}

// `field`: which, as the service says it (models.fields).
function textField(value, field, max = 256) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw serviceError('models.fieldLength', [field, max])
  return value.trim()
}

export function createModelStore(settingsDir) {
  const path = join(settingsDir, 'image-models.json')
  let queue = Promise.resolve()
  async function read() {
    try {
      const state = JSON.parse(await readFile(path, 'utf8'))
      if (state.version !== 1 || !Array.isArray(state.models) || state.models.some(model => !model.id || !model.model)) throw new Error()
      return state
    } catch (error) {
      if (error.code === 'ENOENT') return { version: 1, models: [], activeModelId: null }
      throw serviceError('models.settingsUnreadable', [], 500)
    }
  }
  function publicState(state) {
    return { activeModelId: state.activeModelId, models: state.models.map(({ apiKey, ...model }) => ({ ...model, hasApiKey: Boolean(apiKey) })) }
  }
  function mutate(change) {
    const result = queue.then(async () => {
      const state = await read()
      change(state)
      await mkdir(settingsDir, { recursive: true, mode: 0o700 })
      const temporary = `${path}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, JSON.stringify(state), { mode: 0o600, flag: 'wx' })
        await rename(temporary, path)
      } finally { await rm(temporary, { force: true }) }
      return publicState(state)
    })
    queue = result.catch(() => {})
    return result
  }
  return {
    async list() { await queue; return publicState(await read()) },
    async get(id) {
      await queue
      const state = await read()
      const model = state.models.find(model => model.id === (id || state.activeModelId))
      if (!model) throw serviceError('models.chooseFirst')
      return model
    },
    save(body, id) {
      return mutate(state => {
        const previous = id ? state.models.find(model => model.id === id) : null
        if (id && !previous) throw serviceError('models.removed', [], 404)
        if (body.clearApiKey !== undefined && typeof body.clearApiKey !== 'boolean') throw serviceError('models.clearKeyChoice')
        const baseUrl = validateBaseUrl(body.baseUrl)
        const protocol = body.protocol
        if (!['openai-images', 'gemini'].includes(protocol)) throw serviceError('models.protocolUnsupported')
        if (body.apiKey !== undefined && typeof body.apiKey !== 'string') throw serviceError('models.keyText')
        const newKey = body.apiKey?.trim()
        if (newKey?.length > 8192 || /[\r\n]/.test(newKey || '')) throw serviceError('models.keyFormat')
        if (previous?.apiKey && (baseUrl !== previous.baseUrl || protocol !== previous.protocol) && !newKey && !body.clearApiKey) {
          throw serviceError('models.keyAgain')
        }
        const model = {
          id: previous?.id || randomUUID(), name: textField(body.name, serviceSaid('models.fields.name'), 80), protocol, baseUrl,
          model: textField(body.model, serviceSaid('models.fields.model')),
          apiKey: body.clearApiKey ? '' : (newKey || previous?.apiKey || '')
        }
        if (previous) state.models[state.models.indexOf(previous)] = model
        else state.models.push(model)
        state.activeModelId ||= model.id
      })
    },
    remove(id) { return mutate(state => {
      if (!state.models.some(model => model.id === id)) throw serviceError('models.missing', [], 404)
      state.models = state.models.filter(model => model.id !== id)
      if (state.activeModelId === id) state.activeModelId = state.models[0]?.id || null
    }) },
    activate(id) { return mutate(state => {
      if (!state.models.some(model => model.id === id)) throw serviceError('models.missing', [], 404)
      state.activeModelId = id
    }) }
  }
}
