// The file chooser an act in a page opens, intercepted (Page.fileChooserOpened): the node of its input. One that
// never comes fails saying what was waited for and what was there to press (#840): without a limit a check
// hangs till it is killed and says nothing.
export async function chooserOpenedBy(debug, act, { what, seen = async () => '', limit = 20000 }) {
  let listener, timer
  const opened = new Promise(resolve => {
    listener = (_event, method, params) => { if (method === 'Page.fileChooserOpened') resolve(params.backendNodeId) }
    debug.on('message', listener)
  })
  try {
    await act()
    const node = await Promise.race([opened, new Promise(resolve => { timer = setTimeout(resolve, limit, null) })])
    if (node === null) throw new Error(`${what}：等了 ${limit / 1000} 秒没打开选文件窗口。${await seen()}`)
    return node
  } finally {
    clearTimeout(timer)
    debug.removeListener('message', listener)
  }
}
