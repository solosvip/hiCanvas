// 基于 Cowart 38bdafeff47374ddbc11b12bddbc4f1f4cf14587 的 App.jsx 按职责拆分；MIT，© 2026 Twox。
import { Box } from "tldraw"
import { renderCowartFilmMp4 } from "../filmExport.js"
import { getFilmOptions } from "../filmConfig.js"
import { filmAnalyticsContext, withFilmExportAnalytics } from "../filmAnalytics.js"
import { trackFilmExport } from "../analytics.js"
import { downloadCowartFile, hasCowartWidgetBridge } from "../cowartClient.js"
import { AI_SLIDES_LABEL, PAGE_ASSETS_ROUTE } from './configuration.jsx'
import { readFileAsDataUrl } from './readFileAsDataUrl.jsx'
import { cowartHtmlDraftAssetUrlFromVirtualUrl, hydrateCowartHtmlDraftLocalImages } from './assets.jsx'
import { isCowartFilmShape, isAiSlidesShape, isCowartHtmlDraftEmbedShape } from './holderMeta.jsx'
import { getAnnotationEditExportPixelRatio } from './annotationRequests.jsx'
import { renderCowartHtmlDraftCanvas, htmlDraftExportFileName, textDataUrl, readCowartHtmlDraftContent, readCowartImageDataUrl } from './htmlCapture.jsx'
import { getAiSlidesItems } from './slidesLayout.jsx'
import { cowartImageSlideHtml, cowartSlidesPlayerHtml, escapeHtmlText, slidesExportName } from '../slides-export-html.js'
function cowartSlidesExportName(slidesShape) {
  return slidesExportName(slidesShape, AI_SLIDES_LABEL)
}
function downloadDataUrl(dataUrl, fileName) {
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = fileName
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
}
async function downloadCowartImageShape(editor, imageShape) {
  const asset = imageShape?.props?.assetId ? editor.getAsset(imageShape.props.assetId) : null
  const sourceUrl = asset?.props?.src
  if (!asset || !sourceUrl) throw new Error('当前图片没有可下载的原始文件。')
  const fileName = asset.props.name || 'cowart-image.png'
  if (sourceUrl.startsWith(PAGE_ASSETS_ROUTE)) {
    return downloadCowartFile({ assetUrl: sourceUrl, fileName })
  }
  let dataUrl = sourceUrl
  if (!sourceUrl.startsWith('data:')) {
    const resolvedUrl = await editor.resolveAssetUrl(asset.id, { shouldResolveToOriginal: true })
    if (!resolvedUrl) throw new Error('无法读取当前图片的原始文件。')
    const response = await window.fetch(resolvedUrl)
    if (!response.ok) throw new Error(`读取当前图片失败：${response.status}`)
    dataUrl = await readFileAsDataUrl(await response.blob())
  }
  return downloadCowartFile({
    dataUrl,
    fileName,
    mimeType: asset.props.mimeType || undefined
  })
}
async function exportCowartHtmlDraft(editor, draftShapeId, format) {
  const shape = editor.getShape(draftShapeId)
  if (format === 'html') {
    const source = await readCowartHtmlDraftContent(shape)
    const htmlContent = await hydrateCowartHtmlDraftLocalImages(source)
    const fileName = htmlDraftExportFileName(shape, 'html')
    const dataUrl = textDataUrl(htmlContent, 'text/html')
    if (hasCowartWidgetBridge()) {
      return downloadCowartFile({ dataUrl, fileName, mimeType: 'text/html' })
    }
    downloadDataUrl(dataUrl, fileName)
    return { fileName }
  }
  const bounds = new Box(0, 0, Number(shape?.props?.w) || 1, Number(shape?.props?.h) || 1)
  const exportResult = await renderCowartHtmlDraftCanvas(
    shape,
    getAnnotationEditExportPixelRatio(bounds)
  )
  const fileName = htmlDraftExportFileName(shape, 'png')
  if (hasCowartWidgetBridge()) {
    return downloadCowartFile({
      dataUrl: exportResult.url,
      fileName,
      mimeType: 'image/png'
    })
  }
  downloadDataUrl(exportResult.url, fileName)
  return { fileName }
}
async function exportCowartFilm(editor, draftShapeId, onProgress, signal) {
  const shape = editor.getShape(draftShapeId)
  if (!isCowartFilmShape(shape)) throw new Error('请选择 AI 影片。')
  return withFilmExportAnalytics(async () => {
    // A separate iframe renders from zero without changing the preview or edits.
    const html = await hydrateCowartHtmlDraftLocalImages(await readCowartHtmlDraftContent(shape))
    const blob = await renderCowartFilmMp4({ html, width: Number(shape.props.w), height: Number(shape.props.h),
      duration: getFilmOptions(shape).duration, onProgress, signal, sourceUrl: shape.props.url })
    signal?.throwIfAborted()
    const fileName = htmlDraftExportFileName(shape, 'mp4')
    if (hasCowartWidgetBridge()) {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
      signal?.throwIfAborted()
      return downloadCowartFile({ dataUrl, fileName, mimeType: 'video/mp4' })
    }
    const url = URL.createObjectURL(blob)
    downloadDataUrl(url, fileName)
    window.setTimeout(() => URL.revokeObjectURL(url), 60000)
    return { fileName }
  }, filmAnalyticsContext(shape), trackFilmExport, signal)
}
async function exportCowartSlides(editor, slidesShapeId, format) {
  const slidesShape = editor.getShape(slidesShapeId)
  if (!isAiSlidesShape(slidesShape)) throw new Error('请选择一个 AI 幻灯片。')
  const items = getAiSlidesItems(editor, slidesShapeId)
  if (!items.length) throw new Error('当前 AI 幻灯片还没有可导出的页面。')
  let directoryName = cowartSlidesExportName(slidesShape)
  const results = []
  if (format === 'image') {
    for (const [index, item] of items.entries()) {
      let dataUrl
      if (isCowartHtmlDraftEmbedShape(item)) {
        const bounds = new Box(0, 0, Number(item.props?.w) || 1, Number(item.props?.h) || 1)
        dataUrl = (await renderCowartHtmlDraftCanvas(item, getAnnotationEditExportPixelRatio(bounds))).url
      } else {
        const exportResult = await editor.toImageDataUrl([item.id], {
          background: true,
          format: 'png',
          padding: 0,
          pixelRatio: 1
        })
        dataUrl = exportResult.url
      }
      const result = await downloadCowartFile({
        dataUrl,
        directoryName,
        fileName: `page-${String(index + 1).padStart(2, '0')}.png`,
        mimeType: 'image/png',
        overwrite: true,
        uniqueDirectory: index === 0
      })
      if (index === 0 && result.directoryName) directoryName = result.directoryName
      results.push(result)
    }
    return { directoryName, filePath: results[0]?.directoryPath, results }
  }
  let prepared
  {
    const pages=[]
    let bytes=0
    for (const [index,item] of items.entries()) {
      const html=isCowartHtmlDraftEmbedShape(item)?await readCowartHtmlDraftContent(item):cowartImageSlideHtml(await readCowartImageDataUrl(editor,item),`${directoryName} · ${index+1}`)
      bytes+=new TextEncoder().encode(html).length
      if(pages.length>=200||bytes>20*1024*1024)throw new Error('离线幻灯片超过200页或20 MiB原始HTML。')
      pages.push({html,sourceUrl:isCowartHtmlDraftEmbedShape(item)?cowartHtmlDraftAssetUrlFromVirtualUrl(item.meta?.cowartHtmlDraftAssetUrl)||cowartHtmlDraftAssetUrlFromVirtualUrl(item.props.url)||undefined:undefined})
    }
    const response=await window.fetch('/api/content-host/slides-export',{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',headers:{'content-type':'application/json','x-hicanvas-client':'1'},body:JSON.stringify({pages,conversationId:new URLSearchParams(location.search).get('conversation')||'legacy'})})
    prepared=await response.json()
    if(!response.ok)throw new Error(prepared.error||'离线幻灯片资源打包失败。')
  }
  const pageFiles = []
  for (const [index, item] of items.entries()) {
    const fileName = `page-${String(index + 1).padStart(2, '0')}.html`
    const htmlContent=prepared.pages[index]
    pageFiles.push(`pages/${fileName}`)
    const result = await downloadCowartFile({
      dataUrl: await readFileAsDataUrl(new Blob([htmlContent],{type:'text/html'})),
      directoryName,
      subdirectory: 'pages',
      fileName,
      mimeType: 'text/html',
      overwrite: true,
      uniqueDirectory: index === 0
    })
    if (index === 0 && result.directoryName) directoryName = result.directoryName
    results.push(result)
  }
  results.push(await downloadCowartFile({
    dataUrl: textDataUrl(cowartSlidesPlayerHtml(directoryName, pageFiles, prepared.playerScript), 'text/html'),
    directoryName,
    fileName: 'Play.html',
    mimeType: 'text/html',
    overwrite: true
  }))
  return { directoryName, filePath: results.at(-1)?.directoryPath, results, externalResources:prepared.externalResources }
}
export { cowartSlidesExportName, escapeHtmlText, cowartImageSlideHtml, cowartSlidesPlayerHtml, downloadDataUrl, downloadCowartImageShape, exportCowartHtmlDraft, exportCowartFilm, exportCowartSlides }
