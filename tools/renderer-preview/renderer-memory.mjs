// A page process gives back the shared memory of the pages it showed before only when it
// collects its garbage, which it seldom does: every load of the preview fetches some
// 400 modules, each through shared memory. After some twenty loads in one window
// GitHub's Linux machines have /dev/shm nearly full and the next page stops loading
// its modules ("预览未就绪", #316). Collecting once after each load keeps it under
// 100 MB. --expose-gc only adds a gc() function to the pages; call before app is ready.
export function collectAfterEachLoad(app) {
  app.commandLine.appendSwitch('js-flags', '--expose-gc')
  app.on('web-contents-created', (_event, contents) => contents.on('did-finish-load', () => {
    contents.executeJavaScript('typeof gc === "function" && gc()').catch(() => {})
  }))
}
