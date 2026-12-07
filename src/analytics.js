import { appError } from './app-language.js'
// 独立画板只处理本地作品，不启用上游的遥测。
export function trackCanvasOpened() {}
export function trackAnnotationCreated() {}
export function trackFilmFrameCreated() {}
export function trackFilmPlaybackAction() {}
export function trackFilmExport() {}

export async function sendTrackedWidgetMessage(sendMessage, message) {
  if (typeof sendMessage !== 'function') {
    throw appError('notYetAvailable')
  }
  return sendMessage(message)
}
