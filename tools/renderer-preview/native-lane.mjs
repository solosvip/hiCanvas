import { join } from 'node:path'

// Checks run at the same time on one machine (#321), each in a lane of its own with its
// own port. Each starts its own preview server, and one cache of prebundled dependencies
// shared by all would be rewritten by one while another reads it: each lane, and each
// kind of preview in it, keeps its own. Outside a lane Vite's usual one is kept.
export function previewCacheDir(root, kind) {
  const lane = process.env.HICANVAS_NATIVE_LANE
  return lane ? join(root, 'node_modules/.vite', `lane-${lane}-${kind}`) : undefined
}
