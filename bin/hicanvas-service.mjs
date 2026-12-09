#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadConnection } from '../mcp/connection.mjs'
import { createHiCanvasService, retireService } from '../server/local-service.mjs'
const connection = loadConnection()
const appRoot = process.env.HICANVAS_APP_ROOT || fileURLToPath(new URL('../', import.meta.url))
const { version } = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf8'))
const server = createHiCanvasService({ ...connection, distDir: join(appRoot, 'dist'), version })
server.listen(Number(new URL(connection.baseUrl).port || 80), '127.0.0.1')
server.on('error', error => { process.stderr.write(`hiCanvas: ${error.message}\n`); process.exit(1) })
// 换了版本的应用请它退出时（#601），它先做完手上的生图再退；再来一次信号也不另起一轮。
let stopping = false
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
  if (stopping) return
  stopping = true
  retireService(server).finally(() => process.exit(0))
})
