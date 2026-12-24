import { join } from 'node:path'

// The first lane's port, each next one's the next. Linux gives the connections a machine opens a port from 32768 up,
// and has given some before a check's machine is ours: one so taken kept a check from starting (#745, #906). There the
// lanes' lie below, where it gives none; a Mac gives its own from 49152 up.
export const firstPort = process.platform === 'linux' ? 23400 : 43400
// Where a preview may listen; on 0 the system finds it a port.
export const mayListen = port => port === 0 || Number.isInteger(port) && (port >= 43300 && port <= 65535 || port >= 23400 && port < 23500)

// Checks run at the same time on one machine (#321), each in a lane of its own with its
// own port. Each starts its own preview server, and one cache of prebundled dependencies
// shared by all would be rewritten by one while another reads it: each lane, and each
// kind of preview in it, keeps its own. Outside a lane Vite's usual one is kept.
export function previewCacheDir(root, kind) {
  const lane = process.env.HICANVAS_NATIVE_LANE
  return lane ? join(root, 'node_modules/.vite', `lane-${lane}-${kind}`) : undefined
}
