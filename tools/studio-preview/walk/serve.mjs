// The studio preview built into still files and served from this computer only, for the walks: the dev server of
// studio-preview.mjs builds as it is asked, which a walk would wait for.
import { cpSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const kinds = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}

export async function serve(folder) {
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    plugins: [react()],
    // The page's own files stay out of `/assets/`, which the real service keeps for the boards' files; the sample pictures
    // are such files, and only from there does an export take them.
    build: {
      outDir: folder,
      emptyOutDir: true,
      assetsDir: 'app-assets',
      minify: false,
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 9000,
      rollupOptions: { output: { assetFileNames: ({ names }) => `${/\.jpg$/.test(names[0]) ? 'assets' : 'app-assets'}/[name]-[hash][extname]` } },
    },
  })
  cpSync(join(root, 'assets'), join(folder, 'assets'), { recursive: true })
  const server = createServer(async (request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)),
      file = join(folder, path.endsWith('/') ? `${path}index.html` : path)
    try {
      if (!file.startsWith(folder) || !(await stat(file)).isFile()) throw new Error('no such file')
      response.writeHead(200, { 'Content-Type': kinds[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' })
      response.end(await readFile(file))
    } catch {
      response.writeHead(404)
      response.end()
    }
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}
