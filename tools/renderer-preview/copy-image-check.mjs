import '../test-sandbox.mjs'
import { runOutputCheck } from './output-check.mjs'

await runOutputCheck({ name: 'copy-image', label: '图片复制', flag: 'copyImageOnly', sample: 'copyImage', port: Number(process.env.HICANVAS_COPY_IMAGE_PORT || 43397), minStages: 12 })
