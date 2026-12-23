import { createServer } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'

// The studio interface (ui/studio/) over a board kept in memory: no local service, no user files.
// `node tools/studio-preview.mjs --port 43290`, then http://127.0.0.1:43290/
const root = fileURLToPath(new URL('./studio-preview/', import.meta.url))
const project = fileURLToPath(new URL('../', import.meta.url))

export async function startStudioPreview({ port = 43290 } = {}) {
  const server = await createServer({
    root,
    configFile: false,
    cacheDir: resolve(project, '.scratch/studio-preview-cache'),
    logLevel: 'error',
    plugins: [react()],
    server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [project, resolve(project, 'node_modules')] } },
  })
  await server.listen()
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--port')
  const server = await startStudioPreview({ port: at > 0 ? Number(process.argv[at + 1]) : 43290 })
  console.log(server.url)
}
