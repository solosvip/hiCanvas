// Pages with something that stays in its place while they scroll, as the pages an AI makes have them, for
// sharp-pages-check.mjs (#930): each a page, `before` run in it once it is there, `steps` run in it while it is drawn
// without layers, and `pinned` how many are written another way (content-channel/scrolling.js) at first and after each.
// None where the page is to be left as it is.
const bar = 'background:#246;color:#fff;box-shadow:0 2px 8px #0006'
const head = `header{position:fixed;top:0;left:0;right:0;height:36px;${bar}}`
// Something moves in each, so that it has a way of moving to be said flat too.
const base = 'p{margin:0 0 6px}.m{position:static;width:40px;height:12px;background:#e33;animation:go 1s infinite alternate}'
  + '@keyframes go{from{transform:translateX(9px)}to{transform:translateX(120px)}}'
const moving = '<div class="m"></div>'
const lines = Array.from({ length: 40 }, (_, i) => `<p>正文第 ${i + 1} 行，一二三四五六七八九十</p>`).join('')
const rows = Array.from({ length: 30 }, (_, i) => `<tr><td>第 ${i + 1} 项</td><td>${i * 7}</td><td>备注</td></tr>`).join('')
const down = 'scrollTo(0, 300)'
const page = (css, body, pinned, more) => ({ css: base + css, body, pinned, before: down, ...more })
const add = (name, text) => `document.body.insertAdjacentHTML('beforeend', '<div class="${name}">${text}</div>')`
const shown = value => `document.querySelector('.modal').style.display = '${value}'`

export const staying = {
  固定页头: page(head, `<header>页头 <b>标题</b></header>${moving}${lines}`, [1]),
  '固定页头、没滚': page(head, `<header>页头</header>${moving}${lines}`, [1], { before: '' }),
  固定底栏和左右侧栏: page(
    `footer{position:fixed;bottom:0;left:0;width:100%;height:30px;${bar}}aside{position:fixed;top:0;bottom:30px;width:60px;${bar}}`
    + '.l{left:0}.r{right:0}main{margin:0 70px}',
    `<aside class="l">左</aside><aside class="r">右</aside><footer>底栏</footer><main>${moving}${lines}</main>`, [3]),
  靠变形和靠平移居中的小条: page(
    `.a,.b{position:fixed;left:50%;padding:6px 14px;${bar}}.a{bottom:12px;transform:translateX(-50%)}.b{top:12px;translate:-50% 0}`,
    `<div class="a">靠变形居中的一条</div><div class="b">靠平移居中的一条</div>${moving}${lines}`, [2]),
  '吸顶在一段里、还有吸底': page(
    `section{margin:0 0 20px}h2{position:sticky;top:0;margin:0;height:24px;${bar}}h3{position:sticky;top:24px;margin:0;height:18px;background:#683}`
    + `footer{position:sticky;bottom:0;height:24px;${bar}}`,
    `${moving}<section><h2>第一段</h2><h3>小节</h3>${lines}</section><section><h2>第二段</h2>${lines}</section><footer>吸底</footer>`, [4]),
  套了两层的吸顶: page(
    `.s{position:sticky;top:6px;height:80px;${bar}}.s b{display:block;position:sticky;top:20px;height:20px;background:#a52}`,
    `<div>${'<p>上面</p>'.repeat(4)}<div class="s"><b>里面一层</b></div>${moving}${lines}</div>`, [2]),
  左侧吸顶栏: page(`.row{display:flex;align-items:flex-start}aside{position:sticky;top:0;width:70px;height:340px;${bar}}main{flex:1}`,
    `<div class="row"><aside>栏</aside><main>${moving}${lines}</main></div>`, [1]),
  表头吸顶: page(`th{position:sticky;top:0;${bar}}td{border-bottom:1px solid #999;padding:4px 12px}`,
    `${moving}<table><thead><tr><th>名称</th><th>数量</th><th>备注</th></tr></thead><tbody>${rows}</tbody></table>`, [3]),
  定位的盒子里的固定页头: page(`.page{position:relative;max-width:420px;margin:0 auto}${head}`,
    `<div class="page"><header>页头</header>${moving}${lines}</div>`, [1]),
  占满整页的定位盒子里的固定页头: page(`.page{position:relative;overflow:hidden}${head}`,
    `<div class="page"><header>页头</header>${moving}${lines}</div>`, [1]),
  固定的里面还套着固定的: page(
    `aside{position:fixed;top:10px;left:10px;width:140px;height:200px;${bar}}`
    + 'aside div{position:fixed;top:220px;left:30px;width:80px;height:30px;background:#a52}',
    `<aside>外<div>里</div></aside>${moving}${lines}`, [2]),
  '页头写了 transition: all': page(`${head}header{transition:all 30s linear}`, `<header>页头</header>${moving}${lines}`, [1]),
  屏外的抽屉不去动它: page(`${head}nav{position:fixed;top:0;right:0;width:120px;height:100%;transform:translateX(100%);${bar}}`,
    `<header>页头</header><nav>抽屉</nav>${moving}${lines}`, [1]),
  外层会裁掉它的整页不换: page(`.page{position:relative;overflow:hidden;width:300px;margin:40px}${head}`,
    `<div class="page"><header>页头</header>${moving}${lines}</div>`, [0]),
  毛玻璃页头整页照旧不换: page(`header{position:fixed;top:0;left:0;right:0;height:36px;backdrop-filter:blur(8px);background:#fff8}`,
    `<header>页头</header>${moving}${lines}`, [0]),
  变形的盒子里的固定不去动它: page(`.t{transform:translate(0px,0px)}${head}`,
    `<div class="t"><header>页头</header>${moving}${lines}</div>`, [0]),
  '新冒出来的提示条要补上、收掉要收干净': page(`${head}.toast{position:fixed;right:12px;bottom:12px;padding:8px;${bar}}`,
    `<header>页头</header>${moving}${lines}`, [1, 2, 1], { steps: [add('toast', '新提示'), "document.querySelector('.toast').remove()"] }),
  '靠改 style 显出来的弹窗': page(`.modal{display:none;position:fixed;left:200px;top:100px;width:240px;height:120px;${bar}}`,
    `<div class="modal">弹窗</div>${moving}${lines}`, [0, 1, 0], { steps: [shown('block'), shown('none')] }),
  脚本又滚了一段: page(`${head}h2{position:sticky;top:36px;margin:0;height:24px;background:#683}`,
    `<header>页头</header>${moving}<div>${lines}<h2>小标题</h2>${lines}</div>`, [2, 2], { steps: ['scrollTo(0, 900)'] }),
}
