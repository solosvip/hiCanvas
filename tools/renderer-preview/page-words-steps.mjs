import assert from 'node:assert/strict'
import { createContentHost } from '../../server/content-host.mjs'

// #876: 编辑文本 on many small pages, each as the content host shows it, in WebKit and without the board: what is written
// goes into the author's file where those words are, and all else in it stays, letter for letter. `page` is the file,
// `edit` what a person does, `file` what is then to be saved (nothing: the file as it was); `refused` is said when the
// words pressed or taken out are the page's own. The pages go several at a time; the clipboard they have in common, and
// those that use it (`clipboard`) go one after another.
const cases = [
  {
    name: '缩进换行的长段落：在末尾打字，缩进不动',
    page: '<p id=x>\n    很长的一段\n    分两行写\n  </p>',
    edit: async on => { await on.click('#x'); await on.caret('写|'); await on.type('改') },
    file: '<p id=x>\n    很长的一段\n    分两行写改\n  </p>',
  },
  {
    name: '紧挨着源码换行的地方打字，前后都行',
    page: '<p id=x>\n    很长的一段\n    分两行写\n  </p>',
    edit: async on => { await on.click('#x'); await on.caret('段|'); await on.type('改'); await on.caret('|分'); await on.type('也改') },
    file: '<p id=x>\n    很长的一段改\n    也改分两行写\n  </p>',
  },
  {
    name: '紧挨着源码换行的地方删字、再打字，换行和缩进不动',
    page: '<p id=x>\n    很长的一段\n    分两行写\n  </p>',
    edit: async on => {
      await on.click('#x'); await on.caret('段|'); await on.press('Backspace'); await on.type('句')
      await on.caret('|分'); await on.press('Delete'); await on.type('占')
    },
    file: '<p id=x>\n    很长的一句\n    占两行写\n  </p>',
  },
  {
    name: '一行两头作者写的 &nbsp; 是看得见的空格，删了就从文件里去掉',
    page: '<p id=x>&nbsp;&nbsp;甲&nbsp;\n</p>',
    edit: async on => { await on.click('#x'); await on.caret('|甲'); await on.press('Backspace'); await on.caret('甲\u00a0|'); await on.press('Backspace') },
    file: '<p id=x>&nbsp;甲\n</p>',
  },
  {
    name: '英文段落在源码里折了行，每行头尾各加一个词：换行和缩进都不动',
    page: '<p id=x>\n    Hello there, my\n    good friend.\n  </p>',
    edit: async on => {
      await on.click('#x'); await on.caret('my|'); await on.type(' dear'); await on.caret('|good'); await on.type('very ')
      await on.caret('friend.|'); await on.type(' Bye.'); await on.caret('|Hello'); await on.type('Well. ')
    },
    file: '<p id=x>\n    Well. Hello there, my dear\n    very good friend. Bye.\n  </p>',
  },
  {
    name: '英文段落在源码里折了行，删掉行尾、行头的词：换行和缩进都不动',
    page: '<p id=x>\n    Hello there, my dear\n    very good friend.\n  </p>',
    edit: async on => {
      await on.click('#x'); await on.select('my| dear', 'dear|'); await on.press('Backspace')
      await on.select('|very ', 'very |'); await on.press('Backspace')
    },
    file: '<p id=x>\n    Hello there, my\n    good friend.\n  </p>',
  },
  {
    name: '在缩进的段落开头打字，换行标签前后的缩进也不动',
    page: '<p id=x>\n    第一行\n    <br>\n    第二行\n  </p>',
    edit: async on => {
      await on.click('#x', { x: 9, y: 9 }); await on.caret('|第一'); await on.type('改'); await on.caret('一行|'); await on.type('一')
      await on.caret('|第二'); await on.type('二')
    },
    file: '<p id=x>\n    改第一行一\n    <br>\n    二第二行\n  </p>',
  },
  {
    name: '删掉源码里那处换行，两行并成一行',
    page: '<p id=x>\n    很长的一段\n    分两行写\n  </p>',
    edit: async on => { await on.click('#x'); await on.caret('|分'); await on.press('Backspace') },
    file: '<p id=x>\n    很长的一段分两行写\n  </p>',
  },
  {
    name: '打空格：单个照写，挨着作者的空格再打一个也看得见',
    page: '<p id=x>甲乙 丙丁</p>',
    edit: async on => { await on.click('#x'); await on.caret('甲|'); await on.type(' '); await on.caret('|丙'); await on.type(' ') },
    file: /^<p id=x>甲 乙(?: &nbsp;|&nbsp; )丙丁<\/p>$/,
  },
  {
    name: '一段里改两处，中间的写法一字不差',
    page: '<p id=x>甲 &copy; 2026&nbsp;年 &mdash; <b>粗</b> &lt;标签&gt; A & B，末</p>',
    edit: async on => { await on.click('#x'); await on.caret('甲|'); await on.type('一'); await on.caret('末|'); await on.type('二') },
    file: '<p id=x>甲一 &copy; 2026&nbsp;年 &mdash; <b>粗</b> &lt;标签&gt; A & B，末二</p>',
  },
  {
    name: '打进去的尖括号和 & 是字，不是标签',
    page: '<p id=x>甲</p>',
    edit: async on => { await on.click('#x'); await on.caret('甲|'); await on.type('<b>&amp;') },
    file: '<p id=x>甲&lt;b&gt;&amp;amp;</p>',
  },
  {
    name: '挨着作者没转义的 & 打字，不会拼成别的字',
    page: '<p id=x>A &B</p>',
    edit: async on => { await on.click('#x'); await on.caret('&|'); await on.type('lt;') },
    file: '<p id=x>A &amp;lt;B</p>',
  },
  {
    name: '作者没转义的 < 后面删掉空格，不会变成标签',
    page: '<p id=x>a < b，c</p>',
    edit: async on => { await on.click('#x'); await on.caret('|b'); await on.press('Backspace') },
    file: '<p id=x>a &lt;b，c</p>',
  },
  {
    name: '跨过加粗的字一起删',
    page: '<p id=x>甲一<b class=k>乙</b>二丙</p>',
    edit: async on => { await on.click('#x'); await on.select('甲|', '|丙'); await on.press('Backspace') },
    file: '<p id=x>甲丙</p>',
  },
  {
    name: '删了又撤销，和没动过一样',
    page: '<p id=x>甲 &copy;一<b class=k>乙 &mdash;</b><!-- 记 -->二丙</p>',
    edit: async on => { await on.click('#x'); await on.select('甲|', '|丙'); await on.press('Backspace'); await on.press('ControlOrMeta+z') },
  },
  {
    name: '删了又撤销，再在两头各改一处，中间照旧',
    page: '<p id=x>甲 &copy;一<b class=k>乙 &mdash;</b><!-- 记 -->二丙</p>',
    edit: async on => {
      await on.click('#x'); await on.select('甲|', '|丙'); await on.press('Backspace'); await on.press('ControlOrMeta+z')
      await on.caret('甲|'); await on.type('头'); await on.caret('|丙'); await on.type('尾')
    },
    file: '<p id=x>甲头 &copy;一<b class=k>乙 &mdash;</b><!-- 记 -->二尾丙</p>',
  },
  {
    name: '全选重写，注释留着',
    page: '<p id=x>原来<!-- 记 -->的话</p>',
    edit: async on => { await on.click('#x'); await on.press('ControlOrMeta+a'); await on.type('新的话') },
    file: '<p id=x>新<!-- 记 -->的话</p>',
  },
  {
    name: '在缩进的段落开头、换行标签后面打空格：看得见的，存回去也看得见',
    page: '<p id=x>\n    甲<br>\n    乙</p>',
    edit: async on => {
      await on.click('#x', { x: 9, y: 9 }); await on.caret('|甲'); await on.type('  ')
      await on.caret('|乙'); await on.type(' ')
    },
    file: '<p id=x>\n    &nbsp;&nbsp;甲<br>\n    &nbsp;乙</p>',
  },
  {
    name: '段落里回车是换行标签，代码块里回车照文件的换行写',
    page: '<p id=x>甲乙</p>\r\n<pre id=y>一二</pre>',
    edit: async on => {
      await on.click('#x'); await on.caret('甲|'); await on.press('Enter')
      await on.click('#y'); await on.caret('一|'); await on.press('Enter')
    },
    file: '<p id=x>甲<br>乙</p>\r\n<pre id=y>一\r\n二</pre>',
  },
  {
    name: '贴进好几行',
    page: '<p id=x>甲乙</p>',
    edit: async on => { await on.click('#x'); await on.caret('甲|'); await on.paste('一\n二\n\n三') },
    file: '<p id=x>甲一<br>二<br><br>三乙</p>',
  },
  {
    name: '从别处复制几行，用键盘贴进来', clipboard: true,
    page: '<pre id=from>一\n二\n\n三</pre><p id=x>甲乙</p>',
    edit: async on => {
      await on.click('#x'); await on.select('|一', '三|'); await on.press('ControlOrMeta+c')
      await on.click('#x'); await on.caret('甲|'); await on.press('ControlOrMeta+v')
    },
    file: '<pre id=from>一\n二\n\n三</pre><p id=x>甲一<br>二<br><br>三乙</p>',
  },
  {
    name: '先回车，再贴进两行：不多出空行',
    page: '<p id=x>甲</p>',
    edit: async on => { await on.click('#x'); await on.caret('甲|'); await on.press('Enter'); await on.paste('一\n二') },
    file: '<p id=x>甲<br>一<br>二</p>',
  },
  {
    name: '全删了再贴进两行',
    page: '<p id=x>原来的话</p>',
    edit: async on => { await on.click('#x'); await on.press('ControlOrMeta+a'); await on.press('Backspace'); await on.paste('一\n二') },
    file: '<p id=x>一<br>二</p>',
  },
  {
    name: '贴进换行，后面只剩一张图：图还在',
    page: '<p id=x>甲<img id=i alt="" width=10 height=10></p>',
    edit: async on => { await on.click('#x', { x: 5, y: 9 }); await on.caret('甲|'); await on.paste('一\n') },
    file: '<p id=x>甲一<br><img id=i alt="" width=10 height=10></p>',
  },
  {
    name: '连着列表一起改的一段，在一项里贴进两行：多出一项',
    page: '<div id=x>前言<ul><li class=k>一</li><li>二</li></ul></div>',
    edit: async on => { await on.click('#x', { x: 5, y: 9 }); await on.caret('一|'); await on.paste('甲\n乙') },
    file: '<div id=x>前言<ul><li class=k>一甲</li><li class="k">乙</li><li>二</li></ul></div>',
  },
  {
    name: '在句子里的链接中间贴进两行：断成两行，原来的字都还是链接',
    page: '<ul><li id=x>甲 <a href="#">乙丙</a></li></ul>',
    edit: async on => { await on.click('#x', { x: 5, y: 9 }); await on.caret('乙|'); await on.paste('一\n二') },
    file: '<ul><li id=x>甲 <a href="#">乙一</a><br>二<a href="#">丙</a></li></ul>',
  },
  {
    name: '贴进几行把标题断成两块，再把后一块删掉：和只在标题里打字一样',
    page: '<div id=x>前言<h3 class=k>甲乙</h3></div>',
    edit: async on => {
      await on.click('#x', { x: 5, y: 9 }); await on.caret('甲|'); await on.paste('一\n二')
      await on.select('|二', '乙|'); await on.press('Backspace'); await on.press('Backspace')
    },
    file: '<div id=x>前言<h3 class=k>甲一</h3></div>',
  },
  {
    name: '代码块里在换行后面贴进两行：不多出空行，也照文件的换行写',
    page: '<pre id=x>一\n二</pre>',
    edit: async on => { await on.click('#x'); await on.caret('|二'); await on.paste('甲\n乙') },
    file: '<pre id=x>一\n甲\n乙二</pre>',
  },
  {
    name: '代码块最前面回车、删掉第一行的字：空出来的那行还在',
    page: '<pre id=x>一</pre><pre id=y>甲\n乙</pre>',
    edit: async on => {
      await on.click('#x'); await on.caret('|一'); await on.press('Enter')
      await on.click('#y'); await on.select('|甲', '甲|'); await on.press('Backspace')
    },
    file: '<pre id=x>\n\n一</pre><pre id=y>\n\n乙</pre>',
  },
  {
    name: '一段字全换成一个空格：那一行还空着',
    page: '<p id=x>\n  甲乙\n</p>',
    edit: async on => { await on.click('#x'); await on.press('ControlOrMeta+a'); await on.type(' ') },
    file: /^<p id=x>\n {2}(?:&nbsp;)+\n<\/p>$/,
  },
  {
    name: '句子里夹着输入框',
    page: '<p id=x>姓名 <input type=number step=1 size=3> 请填</p>',
    edit: async on => { await on.click('#x', { x: 5, y: 9 }); await on.caret('填|'); await on.type('写') },
    file: '<p id=x>姓名 <input type=number step=1 size=3> 请填写</p>',
  },
  {
    name: '按钮里删字、打字，两头的缩进不动',
    page: '<button id=x>\n    新建订单\n  </button>',
    edit: async on => {
      await on.click('#x'); await on.caret('单|'); await on.press('Backspace'); await on.type('子')
      await on.caret('|新'); await on.type('再')
    },
    file: '<button id=x>\n    再新建订子\n  </button>',
  },
  {
    name: '先改句子里的粗体，再改句子',
    page: '<p id=x>甲<b id=b>乙</b>丙</p>',
    edit: async on => {
      await on.click('#b'); await on.caret('乙|'); await on.type('一')
      await on.click('#x', { x: 3, y: 8 }); await on.caret('丙|'); await on.type('二')
    },
    file: '<p id=x>甲<b id=b>乙一</b>丙二</p>',
  },
  {
    name: '省了结尾标签，文件最后也没有换行',
    page: '<ul><li id=a>一<li id=b>二</ul><p id=c>三<p id=d>四',
    edit: async on => {
      for (const [id, words] of [['a', '一'], ['b', '二'], ['c', '三'], ['d', '四']]) { await on.click(`#${id}`); await on.caret(`${words}|`); await on.type('改') }
    },
    file: '<ul><li id=a>一改<li id=b>二改</ul><p id=c>三改<p id=d>四改',
  },
  {
    name: '文件开头的记号留着',
    page: '\uFEFF<!DOCTYPE html>\n<p id=x>甲</p>\n', whole: true,
    edit: async on => { await on.click('#x'); await on.caret('甲|'); await on.type('改') },
    file: '\uFEFF<!DOCTYPE html>\n<p id=x>甲改</p>\n',
  },
  {
    name: '两段一样的字，脚本拿掉了前一段：改的是后一段',
    page: '<p class=a>同样的字</p><p class=b>同样的字</p><script>document.querySelector(".a").remove()</script>',
    edit: async on => { await on.click('.b'); await on.caret('字|'); await on.type('改') },
    file: '<p class=a>同样的字</p><p class=b>同样的字改</p><script>document.querySelector(".a").remove()</script>',
  },
  {
    name: '脚本照作者的一段又抄了一份：原件能改，抄的那份说改不了',
    page: '<p id=x>甲</p><script>const copy=x.cloneNode(true);copy.id="y";copy.textContent="甲";x.after(copy)</script>',
    edit: async on => { await on.click('#x'); await on.caret('甲|'); await on.type('改'); await on.click('#y'); await on.type('坏') },
    file: '<p id=x>甲改</p><script>const copy=x.cloneNode(true);copy.id="y";copy.textContent="甲";x.after(copy)</script>', refused: true,
  },
  {
    name: '脚本把作者写的元素整个重做了一遍：说改不了，不猜',
    page: '<div id=x><p>甲</p></div><script>x.innerHTML+="<p>乙</p>"</script>',
    edit: async on => { await on.click('#x p'); await on.type('坏') }, refused: true,
  },
  {
    name: '两种语言写在属性里，由脚本填：说改不了',
    page: '<p id=x data-zh="你好" data-en="Hello">你好</p><script>x.textContent=x.dataset.zh</script>',
    edit: async on => { await on.click('#x'); await on.type('坏') }, refused: true,
  },
  {
    name: '逐字打出来的标题，打完了能改',
    page: '<h1 id=x>开场标题</h1><script>const all=x.textContent;x.textContent="";let n=0\n'
      + 'const step=()=>{x.textContent=all.slice(0,++n);if(n<all.length)setTimeout(step,5)};step()</script>',
    edit: async on => {
      await on.until(() => document.querySelector('#x').textContent === '开场标题')
      await on.click('#x'); await on.caret('题|'); await on.type('改')
    },
    file: page => page.replace('开场标题', '开场标题改'),
  },
  {
    name: '改着改着网页自己又换了字：不再收新的字，已经改好的还在',
    page: '<p id=x>甲</p><script>addEventListener("swap",()=>{x.textContent="别的"})</script>',
    edit: async on => {
      await on.click('#x'); await on.caret('甲|'); await on.type('改')
      await on.run(() => dispatchEvent(new Event('swap'))); await on.caret('的|'); await on.type('坏')
    },
    file: page => page.replace('甲', '甲改'), refused: true,
  },
  {
    name: '句子里夹着网页算的数：两边能改，挨着它退格、剪切、全选删都动不了它', clipboard: true,
    page: '<p id=x>共 <b id=n>0</b> 单，发货</p><script>n.textContent=12</script>',
    edit: async on => {
      await on.click('#x', { x: 4, y: 8 }); await on.caret('共|'); await on.type('有'); await on.caret('| 单'); await on.press('Backspace')
      assert.equal(await on.words('#x'), '共有 12 单，发货')
      await on.press('ControlOrMeta+a'); await on.press('ControlOrMeta+x'); await on.press('ControlOrMeta+a'); await on.type('坏')
    },
    file: page => page.replace('共 ', '共有 '), refused: true,
  },
  {
    name: '作者自己写成能编辑的地方：加粗、分段照存，属性不动',
    page: '<div id=x contenteditable=true spellcheck=true>甲乙</div>',
    edit: async on => { await on.click('#x'); await on.select('甲|', '乙|'); await on.run(() => document.execCommand('bold')) },
    file: '<div id=x contenteditable=true spellcheck=true>甲<b>乙</b></div>',
  },
  {
    name: '表格里的字能改；写在表格缝里、被浏览器挪走的字不改',
    page: '<div id=o><table><tr><td id=x>格<td>二</table></div><div id=y><table>缝里的字<tr><td>三</table></div>',
    edit: async on => { await on.click('#x'); await on.caret('格|'); await on.type('改'); await on.click('#y', { x: 5, y: 8 }); await on.type('坏') },
    file: '<div id=o><table><tr><td id=x>格改<td>二</table></div><div id=y><table>缝里的字<tr><td>三</table></div>', refused: true,
  },
  {
    name: '标签交叉写乱了的字，说改不了；旁边写对的照改',
    page: '<p id=a>一<b>二<p id=c>三</b>四</p><p id=x>五</p>',
    edit: async on => { await on.click('#x'); await on.caret('五|'); await on.type('改') },
    file: '<p id=a>一<b>二<p id=c>三</b>四</p><p id=x>五改</p>',
  },
  {
    name: '图表里脚本画的字说改不了，作者画的图不出声',
    page: '<svg id=g width=200 height=40><text id=t x=5 y=20>轴</text></svg><svg id=h width=200 height=40></svg>'
      + '<script>h.innerHTML="<text id=s x=5 y=20>12%</text>"</script>',
    edit: async on => { await on.click('#t'); assert.equal(await on.refused(), false); await on.click('#s') }, refused: true,
  },
  {
    name: '换行分开的标题被脚本拆成几行：照样改对',
    page: '<h1 id=x>第一行<br>第二行</h1><script>'
      + 'x.innerHTML=x.innerHTML.split("<br>").map(line=>`<span class=line>${line}</span>`).join("<br>")</script>',
    edit: async on => { await on.click('#x span'); await on.caret('二行|'); await on.type('改') },
    file: page => page.replace('第二行</h1>', '第二行改</h1>'),
  },
  {
    name: '表情和写成代码的表情',
    page: '<p id=x>好😀的 &#128512; 末</p>',
    edit: async on => { await on.click('#x'); await on.select('好|', '|的'); await on.type('😁'); await on.caret('末|'); await on.type('🎉') },
    file: '<p id=x>好😁的 &#128512; 末🎉</p>',
  },
  {
    name: '图标换成了画：图标前后都能改，图标还在原处',
    page: '<button id=x>新建 <i data-icon=plus></i> 订单</button><script>document.querySelector("i").outerHTML="<svg width=12 height=12></svg>"</script>',
    edit: async on => { await on.click('#x', { x: 12, y: 10 }); await on.caret('建|'); await on.type('一'); await on.caret('|订'); await on.type('张') },
    file: page => page.replace('新建', '新建一').replace('> 订单', '> 张订单'),
  },
  {
    name: '保留空格的一段，空格照打的写',
    page: '<div id=x style="white-space:pre-wrap">甲  乙\n  丙</div>',
    edit: async on => { await on.click('#x'); await on.caret('|丙'); await on.type('  丁') },
    file: '<div id=x style="white-space:pre-wrap">甲  乙\n    丁丙</div>',
  },
  {
    name: '段落里写了一小段脚本，填上今年：说改不了',
    page: '<p id=x>今年是 <script>document.write(2026)</script> 年</p>',
    edit: async on => { await on.click('#x'); await on.type('坏') }, refused: true,
  },
  {
    name: '表单里的框是给人试着填的，不算网页的字',
    page: '<p id=x>甲</p><textarea id=t>默认</textarea>',
    edit: async on => {
      await on.click('#t'); await on.type('填'); assert.equal(await on.refused(), false)
      await on.click('#x'); await on.caret('甲|'); await on.type('改')
    },
    file: '<p id=x>甲改</p><textarea id=t>默认</textarea>',
  },
]

// As the page's own side of the channel starts it (content-channel/child.js).
const start = id => `import { createContentEditController } from '/.hicanvas-channel/${id}/edit.js'
const editor = await createContentEditController(window, {
  instanceId: '${id}', onChange({ refused }) { window.isRefused = refused }, onRequestExit() {}, signal: new AbortController().signal,
})
editor.command('edit-start')
window.editor = editor`
// Chooses from one mark to another: some words of the page, with | where the caret is to be.
const choose = marks => {
  const [start, end] = marks.map(mark => {
    const words = mark.replace('|', ''), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walk.nextNode()) {
      const found = walk.currentNode.parentElement.closest('script,style,textarea') ? -1 : walk.currentNode.data.lastIndexOf(words)
      if (found >= 0) return [walk.currentNode, found + mark.indexOf('|')]
    }
    throw new Error(`没有这几个字：${words}`)
  })
  getSelection().setBaseAndExtent(...start, ...end)
}

async function check(host, context, { page, whole, edit, file = page, refused = false }) {
  const source = whole ? page : `<!doctype html><style>body{font:20px sans-serif}</style>${page}`
  const shown = await host.register({ html: source, parentOrigin: 'http://127.0.0.1:43218' }), view = await context.newPage()
  try {
    await view.goto(shown.url)
    await view.addScriptTag({ type: 'module', content: start(shown.id) })
    await view.waitForFunction(() => window.editor)
    const isRefused = () => view.evaluate(() => window.isRefused === true)
    await edit({
      click: (target, position) => view.locator(target).first().click({ position }),
      caret: mark => view.evaluate(choose, [mark, mark]), select: (from, to) => view.evaluate(choose, [from, to]),
      type: words => view.keyboard.type(words), press: key => view.keyboard.press(key),
      paste: words => view.evaluate(text => { document.execCommand('insertText', false, text) }, words),
      words: async target => (await view.locator(target).innerText()).replaceAll('\u00a0', ' '),
      run: task => view.evaluate(task), until: test => view.waitForFunction(test), refused: isRefused,
    })
    const saved = await view.evaluate(() => window.editor.command('edit-snapshot').html), body = whole ? saved : saved.slice(source.length - page.length)
    const wanted = typeof file === 'function' ? file(page) : file, isAsWanted = wanted instanceof RegExp ? wanted.test(body) : body === wanted
    if (!isAsWanted) assert.fail(`\n  要 ${wanted}\n  存 ${body}\n  屏 ${await view.evaluate(() => document.body.innerHTML)}`)
    assert.equal(await isRefused(), refused, refused ? '该说改不了' : '不该说改不了')
  } finally { await view.close() }
}

export async function pageWordsSteps({ browser, only = '' }) {
  const host = createContentHost(), context = await browser.newContext({ viewport: { width: 600, height: 400 } })
  const all = cases.filter(({ name }) => name.includes(only)), failed = []
  const inTurn = async some => {
    for (let one; (one = some.shift());) await check(host, context, one).catch(error => { failed.push(`${one.name}：${error.message}`) })
  }
  const alone = all.filter(({ clipboard }) => clipboard), others = all.filter(({ clipboard }) => !clipboard)
  try {
    await Promise.all([inTurn(alone), ...Array.from({ length: 5 }, () => inTurn(others))])
  } finally {
    await context.close()
    await host.close()
  }
  assert.equal(failed.length, 0, `${failed.length} 种没过：\n${failed.join('\n\n')}`)
}
