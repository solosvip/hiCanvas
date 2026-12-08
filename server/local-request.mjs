import { readRequestBody } from './protocol.mjs'
import { serviceError } from './words.mjs'

export function requireLocalRequest(req) {
  const host = req.headers.host || ''
  const foreign = req.headers.origin && req.headers.origin !== `http://${host}`
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) || req.headers['x-hicanvas-client'] !== '1' || foreign) {
    throw serviceError('request.localClient', [], 403)
  }
}
export function requireLocalRead(req) {
  const host = req.headers.host || ''
  const foreign = (req.headers.origin && req.headers.origin !== `http://${host}`) || req.headers['sec-fetch-site'] === 'cross-site'
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) || foreign) {
    throw serviceError('request.sameOrigin', [], 403)
  }
}
export async function jsonBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw serviceError('request.jsonNeeded', [], 415)
  let body
  try { body = JSON.parse(await readRequestBody(req)) } catch { throw serviceError('request.jsonInvalid') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw serviceError('request.objectNeeded')
  return body
}
