// Draws the app icon pictures for tools/app-icon.mjs (#603), in Electron. Each job's SVG is drawn
// onto a canvas of exactly its size in a hidden page; the PNGs go back as base64 in `result`.
import { app, BrowserWindow } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'

const manifest = JSON.parse(await readFile(process.argv.at(-1), 'utf8'))
app.setPath('userData', manifest.profile)
app.setPath('sessionData', manifest.profile)
app.dock?.hide()

// Runs in the page: the SVG gets the target size as its own width and height, so it is drawn at
// that size from the vector, not scaled from another picture.
function draw(svg, size) {
  const sized = svg.replace('<svg ', `<svg width="${size}" height="${size}" `)
  const image = new Image()
  image.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(sized)))}`
  return image.decode().then(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d').drawImage(image, 0, 0, size, size)
    return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length)
  })
}

// Not awaited at the top: Electron holds back `ready` until the entry's top-level awaits are done.
app.whenReady().then(async () => {
  try {
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
    await window.loadURL('about:blank')
    const pictures = {}
    for (const job of manifest.jobs) {
      pictures[job.file] = await window.webContents.executeJavaScript(`(${draw})(${JSON.stringify(job.svg)}, ${job.size})`)
    }
    await writeFile(manifest.result, JSON.stringify(pictures))
    app.exit(0)
  } catch (error) {
    console.error(error)
    app.exit(1)
  }
})
