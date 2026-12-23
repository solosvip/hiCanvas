// Bundles the pages this machine's checks open while the rest of the machine is being set up (#906): the first check to
// open one kept the others waiting some two seconds for it. They take them from the folder named here, as they
// take one another's (page-bundle.mjs); the steps after this one are told where it is.
//   node tools/bundle-ahead.mjs <folder>
import { appendFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sharedBundle } from './page-bundle.mjs'
import { geometryFixture } from './renderer-preview/geometry-fixture.mjs'

const preview = 'tools/renderer-preview/index.html'
// Where most of a kind of machine's checks begin; one that is not here is bundled by the first that opens it.
export const pagesAhead = Object.freeze({
  linux: [[preview], [preview, { change: geometryFixture }], ['index.html']],
  darwin: [[preview], ['tools/content-host/film.html']],
})

export async function bundleAhead(root, folder, pages = pagesAhead[process.platform], { told = process.env.GITHUB_ENV } = {}) {
  mkdirSync(folder, { recursive: true })
  await Promise.all(pages.map(([page, given]) => sharedBundle(root, page, given, { folder })))
  if (told) appendFileSync(told, `HICANVAS_PAGE_BUNDLES=${folder}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2), start = performance.now()
  if (!folder) { console.error('用法：node tools/bundle-ahead.mjs <文件夹>'); process.exit(2) }
  await bundleAhead(fileURLToPath(new URL('../', import.meta.url)), resolve(folder))
  console.log(`页面打好包了：${Math.round(performance.now() - start)} 毫秒`)
}
