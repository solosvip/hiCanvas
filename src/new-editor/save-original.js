// 下载原图 (#443, F22): the picture's own file, read from where the board keeps it and handed to the
// browser to save (or the desktop app asks where), under the name it was put on the board with; if it
// cannot be read, its address opened in a window of its own instead. As the old app does.
export async function saveOriginal(document, { src, name }) {
  const view = document.defaultView
  let file
  try {
    const response = await view.fetch(src)
    if (!response.ok) throw new Error(`读取原图失败：${response.status}`)
    file = await response.blob()
  } catch {
    view.open(src, '_blank', 'noopener,noreferrer')
    return
  }
  const url = view.URL.createObjectURL(file), link = document.createElement('a')
  try {
    link.href = url
    link.download = name
    document.body.append(link)
    link.click()
    // The click starts the download on a later turn; the address stays until then.
    await new Promise(resolve => view.setTimeout(resolve, 0))
  } finally {
    link.remove()
    view.URL.revokeObjectURL(url)
  }
}
