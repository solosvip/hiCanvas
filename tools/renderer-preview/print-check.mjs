import '../test-sandbox.mjs'
import { runOutputCheck } from './output-check.mjs'

await runOutputCheck({ name: 'print', label: '打印', flag: 'printOnly', sample: 'print', port: Number(process.env.HICANVAS_PRINT_PORT || 43397), minStages: 12 })
