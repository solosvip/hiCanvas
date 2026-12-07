import { canvasApiUrl, serviceJson } from '../conversations/client.js'

// The image models' and results' requests; those of the open board's own say which board.
export const imageApi = (path, method, body) =>
  serviceJson(path.startsWith('/api/images') || path.startsWith('/api/canvas') ? canvasApiUrl(path) : path, method, body, 'failed')
