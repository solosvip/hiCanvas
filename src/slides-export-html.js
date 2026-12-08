// 基于 Cowart 38bdafeff47374ddbc11b12bddbc4f1f4cf14587 的 App.jsx 按职责拆分；MIT，© 2026 Twox。
// What a slide set exported as HTML is made of (C36, #443): the old app's (src/editor/exports.jsx) and the
// new editor's host (src/new-editor/slides-export.js) write the same files from here. What a person
// reads in them is in the 界面语言 at the moment of the export (`language`, #547); the old app's in
// 简体中文, as they were.
import { appFault, appWords } from './app-language.js'

// The folder a slide set is exported into: its name, or what a new set is called.
export function slidesExportName(slidesShape, fallback = appWords('zh-cn').slidesExport.untitled) {
  const name = String(slidesShape?.props?.name || '').trim()
  return name || fallback
}
export function escapeHtmlText(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}
// A picture page as a page of its own, filling the window on black.
export function cowartImageSlideHtml(dataUrl, title, language = 'zh-cn') {
  const safeDataUrl = JSON.stringify(dataUrl).replaceAll('<', '\\u003c')
  const safeTitle = JSON.stringify(title).replaceAll('<', '\\u003c')
  return `<!doctype html>
<html lang="${appWords(language).slidesExport.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtmlText(title)}</title>
  <style>
    *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000}
    body{display:grid;place-items:center}img{display:block;width:100%;height:100%;object-fit:contain}
  </style>
</head>
<body><img id="cowart-slide-image" alt=""></body>
<script>
  document.title=${safeTitle};
  document.getElementById('cowart-slide-image').src=${safeDataUrl};
</script>
</html>`
}
// The player's longer lines, written in pieces (the file's own lines are kept short).
const playerStyle = Object.freeze({
  page: '    *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#000;color:#fff;'
    + 'font-family:Inter,system-ui,sans-serif}',
  controls: '    .controls{position:fixed;z-index:2;top:16px;left:50%;display:flex;align-items:center;gap:2px;padding:4px;color:#fff;'
    + 'background:#0009;border-radius:9px;transform:translateX(-50%);backdrop-filter:blur(14px)}',
  button: '    button{display:grid;width:26px;height:26px;padding:0;place-items:center;color:#fff;background:transparent;border:0;'
    + 'border-radius:8px;cursor:pointer;font:18px/1 system-ui,sans-serif}',
  states: '    button:hover{background:#ffffff26}button:disabled{opacity:.35;cursor:default}'
    + '.count{min-width:42px;text-align:center;font-size:12px;font-variant-numeric:tabular-nums}',
})
const playerControls = ({ pages, previous, next }) => `  <nav class="controls" id="controls" aria-label="${pages}">`
  + `<button id="prev" aria-label="${previous}">‹</button><span class="count" id="count"></span><button id="next" aria-label="${next}">›</button></nav>`
const playerLayout = "    function layout(){const scale=Math.min(innerWidth/1024,innerHeight/576);canvas.style.left=(innerWidth-1024*scale)/2+'px';"
  + "canvas.style.top=(innerHeight-576*scale)/2+'px';canvas.style.transform='scale('+scale+')'}"

// Play.html beside the pages, which turns them with the keys and the pointer.
export function cowartSlidesPlayerHtml(slidesName, pageFiles, isolatedScript, language = 'zh-cn') {
  if (!isolatedScript) throw appFault('slides-player', 'The offline slides player script is not ready.')
  const words = appWords(language).slidesExport
  const safeTitle = JSON.stringify(slidesName).replaceAll('<', '\\u003c')
  const safePages = JSON.stringify(pageFiles).replaceAll('<', '\\u003c')
  return `<!doctype html>
<html lang="${words.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtmlText(slidesName)} · Play</title>
  <style>
${playerStyle.page}
    .stage{position:fixed;inset:0;overflow:hidden;background:#000;cursor:pointer}
    .canvas{position:absolute;width:1024px;height:576px;overflow:hidden;transform-origin:top left;background:#000}
    iframe{display:block;width:1024px;height:576px;border:0;background:#fff}
${playerStyle.controls}
${playerStyle.button}
${playerStyle.states}
  </style>
</head>
<body>
  <main class="stage" id="stage"><div class="canvas" id="canvas"><iframe id="slide" title="Slides player"></iframe></div></main>
${playerControls(words)}
  <script>${(isolatedScript + `
    document.title=${safeTitle}+' · Play';
    const canvas=document.getElementById('canvas');
${playerLayout}
    addEventListener('resize',layout);layout();
    hiCanvasOfflineSlides({pages:${safePages}});
  `).replaceAll('</script','<\\/script')}</script>
</body>
</html>`
}
