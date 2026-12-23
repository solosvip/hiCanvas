// The product's local service on folders of its own, with the pages of a built folder: says where it is.
//   node tools/studio-preview/walk/real-service.mjs <页面文件夹> <资料文件夹>
import '../../test-sandbox.mjs'
import { join } from 'node:path'
import { createHiCanvasService } from '../../../server/local-service.mjs'

const [distDir, kept] = process.argv.slice(2)
const service = createHiCanvasService({ distDir, canvasDir: join(kept, 'canvas'), settingsDir: join(kept, 'settings') })
service.listen(0, '127.0.0.1', () => console.log(`http://127.0.0.1:${service.address().port}/`))
