// A file handed to the browser to save (or to the desktop app, which asks where), under `name`: the
// board's pictures (导出为), a picture's or video's own file (下载原图), a page or film (#443 导出).
export async function saveFile(document, blob, name, signal) {
  signal?.throwIfAborted()
  const view = document.defaultView, url = view.URL.createObjectURL(blob), link = document.createElement('a')
  try {
    link.href = url
    link.download = name
    document.body.append(link)
    signal?.throwIfAborted()
    link.click()
    // The click starts the download on a later turn; the address stays until then.
    await new Promise(resolve => view.setTimeout(resolve, 0))
  } finally {
    link.remove()
    view.URL.revokeObjectURL(url)
  }
}
