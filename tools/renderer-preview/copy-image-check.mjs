import '../test-sandbox.mjs'
import { runOutputCheck } from './output-check.mjs'

// In WebKit (#622): its page reaches the clipboard only through the private one in the page.
const port = Number(process.env.HICANVAS_COPY_IMAGE_PORT || 43397)
await runOutputCheck({ name: 'copy-image', label: '图片复制', flag: 'copyImageOnly', sample: 'copyImage', port, minStages: 12, webkit: true })
