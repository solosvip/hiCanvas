import { imageApi } from './client.js'

// The image models set up on this computer, for an interface to show and change (#947): `get()` is what is
// known ({ models, activeModelId, loading, error }, the same object until it changes), `subscribe(listener)`
// hears it change, `refresh()` reads them again, `choose(id)` makes one the model that draws, `save(form, id)`
// changes one or, without an id, adds it, `remove(id)` takes it away. A reading that fails stays in `error`;
// anything else that goes wrong is thrown to whoever asked.
export function createImageModels({ api = imageApi } = {}) {
  let known = Object.freeze({ models: [], activeModelId: null, loading: true, error: null })
  const listeners = new Set()
  function tell(next) {
    known = Object.freeze(next)
    for (const listener of [...listeners]) listener()
  }
  const change = async (path, method, body) => tell({ ...await api(path, method, body), loading: false, error: null })
  return Object.freeze({
    get: () => known,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async refresh() {
      tell({ ...known, loading: true })
      try { await change('/api/image-models') } catch (error) { tell({ ...known, loading: false, error }) }
    },
    choose: id => change('/api/image-models/active', 'PUT', { modelId: id }),
    save: (form, id = null) => change(`/api/image-models${id ? `/${id}` : ''}`, id ? 'PUT' : 'POST', form),
    remove: id => change(`/api/image-models/${id}`, 'DELETE'),
  })
}
