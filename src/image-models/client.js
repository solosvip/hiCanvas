import { canvasApiUrl } from '../conversations/client.js'
import { serviceJson } from '../local-service.js'

// The image models' and results' requests; those of the open board's own say which board.
export const imageApi = (path, method, body) =>
  serviceJson(path.startsWith('/api/images') || path.startsWith('/api/canvas') ? canvasApiUrl(path) : path, method, body, 'failed')
