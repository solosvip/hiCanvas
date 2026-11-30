// What editing formatted text does, as read from the running old editor on
// 2026-11-29/30 (synthetic board, offscreen native keys and typing, synthetic
// paste events). Node runs the cases against the editor without a window, the
// native check with real keys, so both must reproduce the same readings.
export const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks: marks.map(mark => typeof mark === 'string' ? { type: mark } : mark) }) })
export const p = (...content) => ({ type: 'paragraph', ...(content.length && { content }) })
export const h = (level, ...content) => ({ type: 'heading', attrs: { level }, content })
export const li = (...content) => ({ type: 'listItem', content })
export const ul = (...content) => ({ type: 'bulletList', content })
export const ol = (...content) => ({ type: 'orderedList', content })
export const doc = (...content) => ({ type: 'doc', content })
export const link = (href = 'https://example.invalid/a') => ({ type: 'link', attrs: { href } })

const letters = { bold: 'B', italic: 'I', code: 'C', highlight: 'H', strike: 'S', underline: 'U' }
const names = { paragraph: 'p', bulletList: 'ul', orderedList: 'ol', listItem: 'li', hardBreak: 'br' }
// p("plain " "bold":B "site":L(https://…)), ol4(li(p("numbered from 4")))
export function show(node) {
  if (node.type === 'text') {
    const marks = (node.marks || []).map(mark => letters[mark.type] || `L(${mark.attrs.href})`).sort().join('')
    return JSON.stringify(node.text) + (marks && `:${marks}`)
  }
  const inner = (node.content || []).map(show).join(' ')
  if (node.type === 'doc') return inner
  const { start, level, dir } = node.attrs || {}
  return `${names[node.type] || (node.type === 'heading' ? `h${level}` : node.type)}${start === undefined || start === 1 ? '' : start}${dir && dir !== 'auto' ? `[${dir}]` : ''}(${inner})`
}

const list = doc(ul(li(p(t('one'))), li(p(t('two'))), li(p(t('three')))))
const nested = doc(ul(li(p(t('a')), ul(li(p(t('b'))), li(p(t('c'))))), li(p(t('d')))))
const LINK = 'L(https://example.invalid/a)'
// [name, content, selection ('all', 'end' or a document position), step, reading, step, reading …]
export const formatCases = [
  ...[['B', 'Mod+B'], ['B', 'Mod+Shift+B'], ['I', 'Mod+I'], ['C', 'Mod+E'], ['U', 'Mod+U'], ['H', 'Mod+Shift+H'], ['S', 'Mod+Shift+S']]
    .map(([mark, keys]) => [`${keys} 切换`, doc(p(t('Alpha'))), 'all', keys, `p("Alpha":${mark})`, keys, 'p("Alpha")']),
  ['七种标记互不取代', doc(p(t('Alpha', link()))), 'all', 'Mod+B', `p("Alpha":B${LINK})`, 'Mod+I', `p("Alpha":BI${LINK})`, 'Mod+E', `p("Alpha":BCI${LINK})`,
    'Mod+U', `p("Alpha":BCI${LINK}U)`, 'Mod+Shift+S', `p("Alpha":BCI${LINK}SU)`, 'Mod+Shift+H', `p("Alpha":BCHI${LINK}SU)`],
  ...[1, 2, 3, 4, 5, 6].map(level => [`Mod+Alt+${level} 标题`, doc(p(t('Alpha'))), 'all', `Mod+Alt+${level}`, `h${level}("Alpha")`, `Mod+Alt+${level}`, 'p("Alpha")']),
  ['Mod+Alt+0 变回段落', doc(h(2, t('Alpha'))), 'all', 'Mod+Alt+0', 'p("Alpha")'],
  ['无选区时格式用于接着输入的字', doc(p(t('ab'))), 'end', 'Mod+B', 'p("ab")', 'type X', 'p("ab" "X":B)', 'Mod+B', 'p("ab" "X":B)', 'type Y', 'p("ab" "X":B "Y")',
    'Mod+E', 'p("ab" "X":B "Y")', 'type Z', 'p("ab" "X":B "Y" "Z":C)', 'ArrowRight', 'p("ab" "X":B "Y" "Z":C " ")', 'type W', 'p("ab" "X":B "Y" "Z":C " W")'],
  ['代码末尾接着输入仍是代码，右箭头跳出', doc(p(t('ab', 'code'))), 'end', 'type X', 'p("abX":C)', 'ArrowRight', 'p("abX":C " ")', 'type Y', 'p("abX":C " Y")'],
  ['链接末尾接着输入属于链接', doc(p(t('ab', link()))), 'end', 'type X', `p("abX":${LINK})`],
  ['整段切换列表', list, 'all', 'Mod+Shift+7', 'ol(li(p("one")) li(p("two")) li(p("three")))', 'Mod+Shift+8', 'ul(li(p("one")) li(p("two")) li(p("three")))', 'Mod+Shift+8', 'p("one") p("two") p("three")', 'Mod+Shift+8', 'ul(li(p("one")) li(p("two")) li(p("three")))'],
  ['一项切回段落只提出这一项', list, 'end', 'Mod+Shift+8', 'ul(li(p("one")) li(p("two"))) p("three")'],
  ['换列表种类换整个列表', list, 'end', 'Mod+Shift+7', 'ol(li(p("one")) li(p("two")) li(p("three")))'],
  ['列表缩进与提升', list, 'end', 'Tab', 'ul(li(p("one")) li(p("two") ul(li(p("three")))))', 'Tab', 'ul(li(p("one")) li(p("two") ul(li(p("three")))))',
    'Shift+Tab', 'ul(li(p("one")) li(p("two")) li(p("three")))', 'Shift+Tab', 'ul(li(p("one")) li(p("two"))) p("three")', 'Shift+Tab', 'ul(li(p("one")) li(p("two"))) p("three")'],
  ['第一项不能缩进，可以提出', list, 3, 'Tab', 'ul(li(p("one")) li(p("two")) li(p("three")))', 'Shift+Tab', 'p("one") ul(li(p("two")) li(p("three")))'],
  ['提升带走后面的同级项', nested, 8, 'Shift+Tab', 'ul(li(p("a")) li(p("b") ul(li(p("c")))) li(p("d")))', 'Shift+Tab', 'ul(li(p("a"))) p("b") ul(li(p("c"))) ul(li(p("d")))'],
  ['编号列表缩进后从一开始', doc({ type: 'orderedList', attrs: { start: 4 }, content: [li(p(t('one'))), li(p(t('two')))] }), 'end', 'Tab', 'ol4(li(p("one") ol(li(p("two")))))', 'type x', 'ol4(li(p("one") ol(li(p("twox")))))'],
  ['回车续建，空项回车退出', list, 'end', 'Enter', 'ul(li(p("one")) li(p("two")) li(p("three")) li(p()))', 'Enter', 'ul(li(p("one")) li(p("two")) li(p("three"))) p()', 'type out', 'ul(li(p("one")) li(p("two")) li(p("three"))) p("out")'],
  ['嵌套空项回车逐级退出', doc(ul(li(p(t('a')), ul(li(p(t('b'))))))), 'end', 'Enter', 'ul(li(p("a") ul(li(p("b")) li(p()))))', 'Enter', 'ul(li(p("a") ul(li(p("b")))) li(p()))', 'Enter', 'ul(li(p("a") ul(li(p("b"))))) p()'],
  ['列表里 Shift+Enter 就是回车', list, 'end', 'Shift+Enter', 'ul(li(p("one")) li(p("two")) li(p("three")) li(p()))', 'type x', 'ul(li(p("one")) li(p("two")) li(p("three")) li(p("x")))'],
  ['段落里 Shift+Enter 就是回车', doc(p(t('ab'))), 'end', 'Shift+Enter', 'p("ab") p()', 'type x', 'p("ab") p("x")'],
  ['项首退格先提出再并入上一项', list, 17, 'Backspace', 'ul(li(p("one")) li(p("two"))) p("three")', 'Backspace', 'ul(li(p("one")) li(p("twothree")))'],
  ['第一项项首退格', list, 3, 'Backspace', 'p("one") ul(li(p("two")) li(p("three")))'],
  ['项尾删除并入下一项', list, 6, 'Delete', 'ul(li(p("onetwo")) li(p("three")))'],
  ['空列表退格变回段落', doc(ul(li(p()))), 'end', 'Backspace', 'p()', 'Backspace', 'p()'],
  ['Tab 在段首加制表符，Shift+Tab 去掉一个', doc(p(t('abcd'))), 3, 'Tab', 'p("\\tabcd")', 'type x', 'p("\\tabxcd")', 'Shift+Tab', 'p("abxcd")', 'Shift+Tab', 'p("abxcd")'],
  ['Tab 只管光标所在的段', doc(p(t('ab')), p(t('cd'))), 'end', 'Tab', 'p("ab") p("\\tcd")', 'Tab', 'p("ab") p("\\t\\tcd")', 'type x', 'p("ab") p("\\t\\tcdx")'],
  ['全选时 Tab 与 Shift+Tab 不动', doc(p(t('\tab'))), 'all', 'Tab', 'p("\\tab")', 'Shift+Tab', 'p("\\tab")'],
  ['全选列表时 Tab 与 Shift+Tab 不动', list, 'all', 'Tab', 'ul(li(p("one")) li(p("two")) li(p("three")))', 'Shift+Tab', 'ul(li(p("one")) li(p("two")) li(p("three")))'],
  ['选中几个字时 Tab 仍加在段首', doc(p(t('abcd'))), { from: 2, to: 4 }, 'Tab', 'p("\\tabcd")', 'Shift+Tab', 'p("abcd")'],
  ['跨段选中时每段都加', doc(p(t('abcd')), p(t('efgh'))), { from: 2, to: 9 }, 'Tab', 'p("\\tabcd") p("\\tefgh")', 'Shift+Tab', 'p("abcd") p("efgh")'],
  ['跨项选中时一起缩进与提升', list, { from: 11, to: 19 }, 'Tab', 'ul(li(p("one") ul(li(p("two")) li(p("three")))))', 'Shift+Tab', 'ul(li(p("one")) li(p("two")) li(p("three")))', 'Shift+Tab', 'ul(li(p("one"))) p("two") p("three")'],
  ['项里选中几个字时缩进这一项', list, { from: 11, to: 12 }, 'Tab', 'ul(li(p("one") ul(li(p("two")))) li(p("three")))', 'Shift+Tab', 'ul(li(p("one")) li(p("two")) li(p("three")))'],
  ['从段落选到列表时不动', doc(p(t('abcd')), ul(li(p(t('one'))), li(p(t('two'))))), { from: 2, to: 15 }, 'Tab', 'p("abcd") ul(li(p("one")) li(p("two")))', 'Shift+Tab', 'p("abcd") ul(li(p("one")) li(p("two")))'],
  ['标题里的 Tab', doc(h(2, t('head'))), 'end', 'Tab', 'h2("\\thead")'],
  ['标题回车另起段落', doc(h(1, t('head'))), 'end', 'Enter', 'h1("head") p()', 'type x', 'h1("head") p("x")'],
  ['编辑内撤销重做', doc(p(t('ab'))), 'end', 'type cd', 'p("abcd")', 'Mod+Z', 'p("ab")', 'Mod+Shift+Z', 'p("abcd")'],
  ...[['- ', 'ul(li(p("x")))'], ['* ', 'ul(li(p("x")))'], ['+ ', 'ul(li(p("x")))'], ['1. ', 'ol(li(p("x")))'], ['3. ', 'ol3(li(p("x")))'],
    ...[1, 2, 3, 4, 5, 6].map(level => [`${'#'.repeat(level)} `, `h${level}("x")`]),
    ...['####### ', '> ', '``` ', '[ ] '].map(text => [text, `p(${JSON.stringify(`${text}x`)})`])]
    .map(([text, result]) => [`行首输入 ${text}`, doc(p()), 'end', `type ${text}x`, result]),
  ...[['**b** c', 'p("b":B " c")'], ['__b__ c', 'p("b":B " c")'], ['*i* c', 'p("i":I " c")'], ['_i_ c', 'p("i":I " c")'], ['`c` d', 'p("c":C " d")'], ['~~s~~ d', 'p("s":S " d")'], ['==h== d', 'p("h":H " d")'],
    ['https://example.invalid/x ', 'p("https://example.invalid/x":L(https://example.invalid/x) " ")'], ['example.com ', 'p("example.com":L(http://example.com) " ")'], ['www.example.com ', 'p("www.example.com":L(http://www.example.com) " ")'],
    ['a@example.com ', 'p("a@example.com":L(mailto:a@example.com) " ")'], ['http://localhost:1234/x ', 'p("http://localhost:1234/x":L(http://localhost:1234/x) " ")'], ['ftp://example.invalid/x ', 'p("ftp://example.invalid/x":L(ftp://example.invalid/x) " ")'],
    ...['--- ', '-- ', '... ', '(c) ', '-> ', '1/2 ', '[a](https://example.invalid/) '].map(text => [text, `p(${JSON.stringify(text)})`])]
    .map(([text, result]) => [`输入 ${text}`, doc(p()), 'end', `type ${text}`, result]),
]

// [name, content, selection, pasted types, reading]
export const pasteCases = [
  ['多行纯文本成段', { 'text/plain': 'one\ntwo\n\nthree' }, 'p("XYone") p("two") p("three")'],
  ['制表符与空格', { 'text/plain': 'a\tb  c' }, 'p("XYa\\tb  c")'],
  ['网址成链接', { 'text/plain': 'https://example.invalid/p' }, 'p("XY" "https://example.invalid/p":L(https://example.invalid/p))'],
  ['文字里的网址成链接', { 'text/plain': 'see https://example.invalid/p now' }, 'p("XYsee " "https://example.invalid/p":L(https://example.invalid/p) " now")'],
  ['Markdown 行内规则', { 'text/plain': '# h\n- a\n- b\n**b**' }, 'p("XY# h") p("- a") p("- b") p("b":B)'],
  ['七种格式', { 'text/html': '<p>a <b>b</b> <i>i</i> <code>c</code> <mark>m</mark> <s>s</s> <u>u</u> <a href="https://example.invalid/l">l</a></p>', 'text/plain': 'a b i c m s u l' }, 'p("XYa " "b":B " " "i":I " " "c":C " " "m":H " " "s":S " " "u":U " " "l":L(https://example.invalid/l))'],
  ['标题、列表、引用、代码块、分隔线', { 'text/html': '<h1>h1</h1><h6>h6</h6><ul><li>x<ul><li>y</li></ul></li></ul><ol start="4"><li>z</li></ol><blockquote>q</blockquote><pre><code>p\n q</code></pre><hr><p>end</p>' }, 'p("XYh1") h6("h6") ul(li(p("x") ul(li(p("y"))))) ol4(li(p("z"))) p("q") p("p":C br() " q":C) p("end")'],
  ['行内样式只认粗斜和线条', { 'text/html': '<p style="text-align:center;color:red;font-size:40px;font-family:serif">a<span style="font-weight:700">b</span><span style="font-style:italic">c</span><span style="text-decoration:underline">d</span><span style="text-decoration:line-through">e</span><span style="background:yellow">f</span></p>' }, 'p("XYa" "b":B "c":I "d":U "e":S "f")'],
  ['块与换行', { 'text/html': '<div>one</div><div>two<br>three</div><div><br></div><div>four</div>' }, 'p("XYone") p("two" br() "three") p("four")'],
  ['表格取文字', { 'text/html': '<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>' }, 'p("XYabcd")'],
  ['图片、脚本、样式不进来', { 'text/html': '<p>x<img src="https://example.invalid/i.png" alt="alt">y</p><script>window.__pwned=1</script><style>p{color:red}</style>' }, 'p("XYxy")'],
  ['危险链接去掉，其余保留', { 'text/html': '<a href="javascript:alert(1)">j</a> <a href="data:text/html,x">d</a> <a href="mailto:a@example.invalid">m</a> <a href="/rel">r</a> <a href="file:///etc/x">f</a> <a href="tel:123">t</a> <a href="http://example.invalid/h" target="_self" rel="x" class="c">h</a>' }, 'p("XYj d " "m":L(mailto:a@example.invalid) " r f " "t":L(tel:123) " " "h":L(http://example.invalid/h))'],
  ['写明的方向保留', { 'text/html': '<p dir="rtl">abc</p><p dir="ltr">שלום</p>' }, 'p("XYabc") p[ltr]("שלום")'],
  ['高亮不带颜色', { 'text/html': '<p><mark style="background-color:#ff0000" data-color="#ff0000">c</mark></p>' }, 'p("XY" "c":H)'],
  ['任务列表取文字', { 'text/html': '<ul data-type="taskList"><li data-type="taskItem" data-checked="true">x</li></ul>' }, 'p("XYx")'],
  ['Google 文档外壳', { 'text/html': '<meta charset="utf-8"><b style="font-weight:normal" id="docs-internal-guid-x"><p dir="ltr"><span style="font-weight:700">B</span><span style="font-weight:400">n</span></p></b>' }, 'p("XY" "B":B "n")'],
  ['空格合并，不断行空格保留', { 'text/html': '<p>  a   b&nbsp;&nbsp;c  </p>' }, `p("XYa b${String.fromCharCode(160, 160)}c")`],
  ['网址贴在选中文字上成链接', { 'text/plain': 'https://example.invalid/over' }, 'p("Alpha":L(https://example.invalid/over))', doc(p(t('Alpha'))), 'all'],
  ['贴进列表', { 'text/html': '<p>a</p><p><b>b</b></p>', 'text/plain': 'a\nb' }, 'ul(li(p("XYa") p("b":B)))', doc(ul(li(p(t('XY')))))],
].map(([name, types, result, content = doc(p(t('XY'))), selection = 'end']) => [name, content, selection, types, result])
