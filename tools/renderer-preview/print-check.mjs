import '../test-sandbox.mjs'
import { runOutputCheck } from './output-check.mjs'

// In WebKit (#622): the print frame's recorder stands in for the system's print, as in Electron.
const port = Number(process.env.HICANVAS_PRINT_PORT || 43397)
await runOutputCheck({ name: 'print', label: '打印', flag: 'printOnly', sample: 'print', port, minStages: 12, webkit: true })
