// What a person's preview is served by: Vite, which hands its page the modules one by one and tells it what has changed,
// over `http`'s own connections. Imported only by a preview that is watched: loading Vite alone is most of a second (#883).
import { createServer } from 'vite'
import { captureLibraryImports } from '../check-renderer-boundary.mjs'
import { previewCacheDir } from './native-lane.mjs'

// Bundled ahead, so a page starts without a dependency scan; the interface's parts (#437) also need lucide-react and radix-ui.
const prebundled = [...captureLibraryImports, 'react', 'react-dom', 'react-dom/client', 'react-dom/server.browser', '@tldraw/state',
  '@tldraw/state-react', '@tldraw/store', '@tldraw/tlschema', '@tldraw/utils', 'fontkit/core', 'fontkit/formats/WOFF2Font',
  'fontkit/shapers/DefaultShaper', 'linebreak', 'unicode-segmenter/grapheme', 'unicode-segmenter/emoji', 'lucide', 'lucide-react', 'radix-ui']

export const liveModules = (root, http, kind) => createServer({
  root, cacheDir: previewCacheDir(root, kind), configFile: false, publicDir: false, appType: 'mpa',
  optimizeDeps: { entries: ['tools/renderer-preview/index.html'], noDiscovery: true, include: prebundled },
  server: { middlewareMode: true, hmr: { server: http, host: '127.0.0.1', clientPort: http.address().port } },
})
