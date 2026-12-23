import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

// The notices page in each 界面语言; the packer writes one for each (tools/third-party-notices.mjs).
export const noticesPages = Object.freeze({ 'zh-cn': 'index.html', en: 'index-en.html' })
// The runtime license the notices link to: the app's Node (tools/third-party-notices.mjs RUNTIME).
const PAGES = [...Object.values(noticesPages), 'LICENSE.node.txt']

// Only the notices page and the runtime license it links to, nothing else on disk.
export function noticePage(value, directory) {
  let url
  try { url = new URL(value) } catch { return false }
  const base = new URL(pathToFileURL(directory).href.replace(/\/?$/, '/'))
  return url.protocol === 'file:' && !url.search && PAGES.some(name => url.pathname === base.pathname + name)
}
