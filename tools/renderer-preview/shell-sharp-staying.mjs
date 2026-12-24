import assert from 'node:assert/strict'
import { zoomIn } from './shell-sharp-film.mjs'

// #930: a page with a header fixed to its window and a bar that sticks is as sharp zoomed in as at 100%, though something
// moves in it, and stays so while the page goes on changing: on a board of its own, placed as the film is. The page is
// striped all over, scrolled so far that the bar sticks, and counts in its header.
const wide = 160, high = 90, at = [100, 80]
const stripes = colour => `repeating-linear-gradient(90deg,${colour} 0 2px,#fff 2px 4px)`
const page = `<!doctype html><meta charset="utf-8"><style>html{overflow:hidden}body{margin:0;height:300px;background:${stripes('#000')}}
header{position:fixed;top:0;left:0;right:0;height:14px;font:10px monospace;background:${stripes('#00c')}}
h2{position:sticky;top:14px;margin:60px 0 0;height:10px;background:${stripes('#060')}}
i{display:block;width:20px;height:6px;background:#ef3800;animation:go 1s linear infinite alternate}
@keyframes go{to{transform:translateX(30px)}}</style>
<header><b>0</b></header><h2></h2><i></i>
<script>scrollTo(0,80);const b=document.querySelector('b');setInterval(()=>{b.textContent=+b.textContent+1},200)</script>`

export async function stayingSharp(it, { zoom, shootUntil, steepest }) {
  await it.next()
  const [width, height] = await it.shell.evaluate('return [innerWidth, innerHeight]')
  const [x, y] = [width, height].map((whole, i) => whole / 2 + (at[i] - whole / 2) / zoom)
  const { revision } = await it.api(`/api/canvas${it.board}`)
  const { shapeId } = await it.api(`/api/canvas/html${it.board}`, 'POST', { expectedRevision: revision, htmlContent: page,
    fileName: 'staying.html', x, y, displayWidth: wide, displayHeight: high, avoidOverlap: false })
  assert.ok(shapeId, '带固定页头的网页没放上')
  await it.until(() => it.shell.evaluate(`return Boolean(document.querySelector('iframe[data-embed-content]'))`), Boolean, '带固定页头的网页出来', 60000)
  await zoomIn(it)
  // Several counts later: what is written another way is looked over at each.
  await new Promise(done => setTimeout(done, 2500))
  const frame = await shootUntil(it, 'staying', shot => steepest(it, shot, shapeId, [wide * zoom, high * zoom]), read => read > 100)
  assert.ok(frame > 100, `带固定页头和吸顶栏的网页放大到 ${zoom} 倍后是糊的，边缘最陡处只有 ${frame}`)
  return frame
}
