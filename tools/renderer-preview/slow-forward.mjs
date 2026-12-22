// Hands on what another local server answers, no faster than a set speed (#700). WebKit has no way
// to slow its network, so a video that must still be loading when it is sought is fetched through
// this: route.continue({ url: forwarder.url + path }). The request goes on as it came, so ranges
// and headers are the real server's; each connection is paced on its own.
import { createServer, request as ask } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { setTimeout as wait } from 'node:timers/promises'

const PART = 64 * 1024

// Each part waits its turn; a pause by the reader is not made up for by a burst after it.
async function* paced(source, bytesPerSecond) {
  let due = Date.now()
  for await (const chunk of source) {
    for (let at = 0; at < chunk.length; at += PART) {
      const part = chunk.subarray(at, at + PART)
      due = Math.max(due, Date.now() - 100) + part.length / bytesPerSecond * 1000
      await wait(Math.max(0, due - Date.now()))
      yield part
    }
  }
}

export async function startSlowForwarder(origin, bytesPerSecond) {
  const host = new URL(origin).host
  const server = createServer((request, response) => {
    const onward = ask(new URL(request.url, origin), { method: request.method, headers: { ...request.headers, host } }, answer => {
      response.writeHead(answer.statusCode, answer.headers)
      // A player drops a range it no longer wants: that ends this connection and nothing else.
      pipeline(answer, source => paced(source, bytesPerSecond), response).catch(() => {})
    })
    onward.on('error', () => response.destroy())
    request.pipe(onward)
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise(resolve => { server.closeAllConnections(); server.close(resolve) }),
  }
}
