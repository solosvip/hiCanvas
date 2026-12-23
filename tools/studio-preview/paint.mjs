import { writeFile } from 'node:fs/promises'
import { webkit } from 'playwright-core'

// `node tools/studio-preview/paint.mjs [http://127.0.0.1:43290/ [photo-still,photo-clear]]`: paints the starting
// pictures anew into assets/, all or the ones named, on the running preview, with the system's own fonts.
const url = new URL('paint.html', process.argv[2] ?? 'http://127.0.0.1:43290/'),
  only = process.argv[3]?.split(','),
  browser = await webkit.launch()
try {
  const page = await browser.newPage()
  await page.goto(url.href)
  await page.waitForFunction('window.ready')
  // All painted before any is written: a file changed has the preview load its page again.
  const painted = []
  for (const id of only ?? (await page.evaluate('window.ready'))) painted.push([id, await page.evaluate(name => window.paint(name), id)])
  for (const [id, data] of painted) await writeFile(new URL(`./assets/${id}.jpg`, import.meta.url), Buffer.from(data, 'base64'))
} finally {
  await browser.close()
}
