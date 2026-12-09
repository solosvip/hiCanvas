// The English layout check's window (#539): each part of its share walked in English on its own
// board (english-walk.mjs) in its theme, a narrow window at its width; every part read for words a
// person could not read in full, the scanner first shown words it must find.
import { app, nativeTheme } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { installCaptureRetry } from './capture-retry.mjs'
import { openDriver } from '../ui-preview/driver.mjs'
import { englishParts, englishTheme } from '../ui-preview/english-parts.mjs'
import { englishWalk } from '../ui-preview/english-walk.mjs'

installCaptureRetry(app)
const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)

async function walkOne(id, open, walkIt) {
  const started = performance.now()
  const driver = await open()
  try {
    const walk = englishWalk(driver, { name: id, shots: manifest.shots })
    await walk.probe()
    await walkIt(walk, driver)
    // Turned away as they always are; a part that makes an outside service's embed names those.
    const refused = driver.refused.filter(url => !englishParts[id]?.refuses?.includes(url))
    return { ...walk.result(), refused, seconds: Math.round((performance.now() - started) / 1000) }
  } finally { driver.close() }
}

app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  const result = { parts: {} }
  nativeTheme.themeSource = 'light'
  const url = board => `${manifest.base}/?conversation=${board}&editor=new&lang=en`
  for (const [id, board] of Object.entries(manifest.boards)) {
    const part = englishParts[id], theme = englishTheme(id)
    const ready = `!!document.querySelector(${JSON.stringify(part.ready)})`
    const size = part.width ? { width: part.width, height: 800 } : {}
    try {
      result.parts[id] = await walkOne(id, () => openDriver({ url: url(board), base: manifest.base, ready, ...size,
        partition: `english-${id}-${process.pid}`, pages: Boolean(part.pages || part.content), desktop: Boolean(part.desktop) }),
      (walk, driver) => part.walk ? part.walk(walk, driver, { theme }) : part.read(walk.driver, { theme }))
      result.parts[id].theme = theme
    } catch (error) { result.parts[id] = { error: String(error?.stack || error), theme } }
  }
  result.ok = Object.values(result.parts).every(walk => !walk.error && !walk.findings.some(f => f.kind !== 'pending') && !walk.refused.length)
  await writeFile(manifest.result, JSON.stringify(result, null, 2))
  app.exit(result.ok ? 0 : 1)
})
