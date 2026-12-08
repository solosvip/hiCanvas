import { appError } from './app-language.js'
import { serviceLanguageHeader } from './service-language.js'

// The host's requests to the local service and their failures (#541). A failure the service
// explains is said as it said it, in the language the page asks it in (service-language.js, #544);
// one it does not is the app's sentence `failed` with `values`. Either keeps the answer's `status`
// and `storage`, which callers decide by.
export function serviceError(data, status, failed, values = []) {
  const error = data?.error ? new Error(data.error) : appError(failed, values)
  return Object.assign(error, { status, storage: data?.storage })
}

// A request to the local service, its answer read as JSON. Failing, why in the app's words: it
// cannot be reached, its answer cannot be read (without a status: a page that is not the
// service's is not its answer), or serviceError with `failed`.
export async function serviceJson(path, method = 'GET', body, failed) {
  let response
  try {
    const headers = { 'content-type': 'application/json', 'x-hicanvas-client': '1', ...serviceLanguageHeader() }
    response = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch (cause) {
    throw appError('serviceUnreachable', [], { cause })
  }
  let data
  try {
    data = await response.json()
  } catch (cause) {
    throw appError('serviceGarbled', [], { cause })
  }
  if (!response.ok) throw serviceError(data, response.status, failed)
  return data
}
