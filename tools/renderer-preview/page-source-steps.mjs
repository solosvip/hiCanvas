import assert from 'node:assert/strict'
import { newWebKitPage } from '../webkit-page.mjs'

// #876: 编辑文本 on pages whose own scripts change them, in WebKit, on the board content-channel-check.mjs serves. What is
// saved is the author's file, letter for letter, with the words that were edited and nothing the scripts did: no item
// they added, no class or style they set, no part they moved, copied or drew. Words the page made itself cannot be
// edited, and pressing on them says so at once. A web page, a slide and a film are saved the same way.
const size = { width: 520, height: 640 }

// Written as people write: capitals, unquoted attributes, entities, a comment, CRLF, tags left open.
const authored = [
  '<!DOCTYPE HTML>', '<!-- 作者的话 -->', '<html lang=zh-CN>', "<head><META charset='utf-8'><title>订单 &amp; 库存</title>",
  '<style>body{margin:16px;font:20px sans-serif}h1,h2,p,ul{margin:0 0 12px}.on{color:#c00}</style></head>', "<body class='page'>",
  '<h1 id=title>今日订单</h1>', '<p id=first>甲段落 &copy; 2026&nbsp;年 &mdash; 末</p>', '<p id="second" >乙段落</p>',
  '<ul id=list><li>作者写的一项<li>作者写的二项</ul>',
  '<p id=sum>共 <b id=count>0</b> 单，明早发货<!-- 时间待定 --><br/>请核对</p>',
  '<div id=cards></div><template id=card><section><h3>卡片标题</h3></section></template>',
  '<button id=add><i data-icon=plus></i> 新建订单</button>', '<h2 id=split>\t逐字 标题\n</h2>', '<p id=said>你好</p><pre id=code>\n第一行\n第二行</pre>',
  '<SCRIPT>', 'const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text })',
  "for (const name of ['苹果', '香蕉', '橙子']) list.append(make('li', name))",
  "title.className = 'on'; title.style.opacity = '0.9'; first.before(second); count.textContent = '12'",
  'for (let n = 0; n < 3; n++) cards.append(card.content.cloneNode(true))',
  "add.querySelector('i').outerHTML = '<svg width=\"12\" height=\"12\"><circle cx=\"6\" cy=\"6\" r=\"5\"/></svg>'",
  "split.innerHTML = [...split.textContent.trim()].map(char => char === ' ' ? '&nbsp;' : `<span>${char}</span>`).join('')",
  "said.textContent = { hello: '你好' }.hello", '</SCRIPT></body>', '</html>', '',
].join('\r\n')
// Pressed on, and what is then typed at its end; where that goes in the file.
const edits = [
  ['#title', '今日订单', '今日订单'], ['#first', '&mdash; 末', '&mdash; 末'], ['#second', '乙段落', '乙段落'],
  ['#list li:nth-child(2)', '作者写的二项', '作者写的二项'], ['#sum', '请核对', '请核对'], ['#add', '新建订单', '新建订单'],
  ['#split span', '逐字 标题', '逐字 标题'], ['#code', '第二行', '第二行'],
]
const made = [['脚本加的列表项', '#list li:last-child'], ['脚本算的数', '#count'], ['从模板克隆的卡片', '#cards h3'], ['脚本换上的字', '#said']]
const withWords = (source, words) => edits.reduce((text, [, before, after]) => text.replace(before, after + words), source)

const film = `<!doctype html><meta charset="utf-8"><h1 id="title" style="opacity:0">片头</h1><p id="time"></p><script>
let time=0,playing=false
const draw=()=>{title.style.opacity=String(Math.min(1,time+.5));title.className='at-'+time;document.querySelector('#time').textContent=time.toFixed(1)}
window.CowartFilm={duration:3,getState:()=>({duration:3,currentTime:time,playing,muted:false}),seek(value){time=value;draw()},
play(){playing=true},pause(){playing=false},setMuted(){}};draw()</script>`

export async function pageSourceSteps({ api, url, browser }) {
  const { conversation } = await api('/api/conversations/open', { createNew: true, title: '脚本会改自己的网页' }), board = `?conversation=${conversation.id}`
  const put = async (htmlContent, x, shapeMeta) => {
    const { revision } = await api(`/api/canvas${board}`)
    return (await api(`/api/canvas/html${board}`, {
      expectedRevision: revision, htmlContent, fileName: 'scripted.html', x, y: 100, displayWidth: size.width, displayHeight: size.height,
      avoidOverlap: false, shapeMeta,
    })).shapeId
  }
  const file = async id => {
    const { meta } = (await api(`/api/canvas${board}`)).snapshot.store[id]
    return (await fetch(url + meta.cowartHtmlDraftAssetUrl.replace(/^https?:\/\/cowart\.local/, ''))).text()
  }
  const opened = await newWebKitPage(browser), view = opened.playwright, edit = view.locator('[data-testid="tool.cowart-html-draft-dom-edit"]')
  const notice = view.locator('.hicanvas-new-editor-notice')
  const until = async (done, what) => {
    for (const end = Date.now() + 15000; Date.now() < end; await view.waitForTimeout(100)) if (await done()) return
    throw new Error(`等不到：${what}`)
  }
  // The page is chosen by a press on its edge, where it has nothing of its own, once the view has come to rest.
  const begin = async id => {
    const element = view.locator(`iframe[data-embed-content="${id}"]`)
    let at
    await until(async () => { const before = at; at = await element.boundingBox(); return JSON.stringify(at) === JSON.stringify(before) }, '画面停稳')
    await view.mouse.click(at.x + at.width - 4, at.y + at.height - 4)
    await edit.click()
    return view.frameLocator(`iframe[data-embed-content="${id}"]`)
  }
  const type = async (frame, target, words) => {
    await frame.locator(target).first().click()
    await frame.locator('body').evaluate(() => {
      const element = document.querySelector('[data-cowart-dom-editor-editable]')
      if (element) { getSelection().selectAllChildren(element); getSelection().collapseToEnd() }
    })
    await view.keyboard.type(words)
  }
  const finish = async (id, before) => {
    await edit.click()
    await until(async () => await file(id) !== before, '改过的字存进网页文件')
    return file(id)
  }
  try {
    const page = await put(authored, 100), slide = await put(authored, 700, { cowartSlidePage: true })
    const moving = await put(film, 1300, { cowartFilm: true, cowartFilmDuration: 3 })
    await view.goto(`${url}/${board}&lang=zh-cn`)
    for (const id of [page, slide, moving]) await view.locator(`iframe[data-embed-content="${id}"]`).waitFor({ timeout: 90000 })
    await view.keyboard.press('Shift+1')
    let frame = await begin(page)
    await frame.locator('#cards h3').first().waitFor()
    for (const [target] of edits) await type(frame, target, '改')
    // What the page says of itself comes to the board a moment later.
    await view.waitForTimeout(300)
    assert.equal(await notice.count(), 0, '都是作者写的字，不该说改不了')
    for (const [what, target] of made) {
      const before = await frame.locator('body').innerText()
      await type(frame, target, '坏')
      assert.match(await notice.innerText({ timeout: 3000 }).catch(() => ''), /网页自己算出来的.*Agent/, `点到${what}，该当场说改不了`)
      assert.equal(await frame.locator('body').innerText(), before, `${what}不该能改`)
    }
    // In a sentence of the author's, the part the page works out stays: it can be neither changed nor taken out.
    await type(frame, '#sum', '')
    await until(async () => !await notice.count(), '回到作者写的字上，刚才那句话收起')
    await view.keyboard.press('ControlOrMeta+a')
    await view.keyboard.press('Backspace')
    assert.match(await frame.locator('#sum').innerText(), /共 12 单/, '网页算的数夹在句子里，不该连着删掉')
    // What is shown now says the same words as what will be shown from the file: a mark tells them apart.
    await frame.locator('body').evaluate(() => { window.shownBefore = true })
    const once = withWords(authored, '改')
    assert.equal(await finish(page, authored), once, '存回的该是作者的原文，只差改过的字')

    // Shown again from that file, the page adds its items to the author's two once more, and only once.
    const anew = () => frame.locator('body').evaluate(() => !window.shownBefore && document.readyState === 'complete').catch(() => false)
    await until(anew, '网页照新文件重新显示')
    assert.equal(await frame.locator('#title').innerText(), '今日订单改')
    assert.deepEqual(await frame.locator('#list li').allInnerTexts(), ['作者写的一项', '作者写的二项改', '苹果', '香蕉', '橙子'], '脚本加的列表项不该翻倍')
    assert.equal(await frame.locator('#split').innerText(), '逐字\u00a0标题改', '改过的字该照样被脚本拆开显示')
    frame = await begin(page)
    await type(frame, '#title', '又改')
    assert.equal(await finish(page, once), once.replace('今日订单改', '今日订单改又改'), '再改一次，还是只差改过的字')

    for (const [id, source, target, words] of [[slide, authored, '#title', '今日订单'], [moving, film, '#title', '片头']]) {
      frame = await begin(id)
      await type(frame, target, '改')
      assert.equal(await finish(id, source), source.replace(words, `${words}改`), '幻灯片和影片也一样，只差改过的字')
    }
  } finally { await opened.close() }
}
