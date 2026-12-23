// What a message asks for, read by rule: it stands in for the model behind the conversation. A message is
// a list of parts, words and references ({ text }, { mark }, { picture }); what comes out is what to do to
// which picture, each change with the words it is told in.
const colours = Object.freeze({
  朱砂: '#d63f2a',
  朱红: '#d8432f',
  大红: '#d0342c',
  红: '#d8432f',
  橙: '#ee7d2b',
  金: '#dfa32c',
  黄: '#f2c230',
  墨绿: '#1f5a45',
  绿: '#2f8f5b',
  青: '#1f9a98',
  天蓝: '#5aa9e6',
  蓝: '#2f6fdb',
  紫: '#7a54c7',
  粉: '#f08fa8',
  白: '#fbf7ec',
  黑: '#1b1d22',
  灰: '#8a9199',
})
const colourPattern = new RegExp(`(${Object.keys(colours).join('|')})色?`)
const numbers = Object.freeze({ 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 几: 3 })
const whole = [
  [/夜景|夜晚|晚上|夜里|入夜|黑夜|天黑|半夜/, { time: 'night' }, '换成夜里'],
  [/白天|日景|大白天/, { time: 'day' }, '换成白天'],
  [/天晴|放晴/, { weather: null }, '天气放晴'],
  [/下[点场]?雪|加[点场]?雪|飘雪|雪花|来场雪/, { weather: 'snow' }, '下起雪'],
  [/下[点场]?雨|加[点场]?雨|雨天|小雨|雨丝/, { weather: 'rain' }, '下起雨'],
  [/起雾|薄雾|加[点层]?雾|雾气|雾蒙蒙/, { weather: 'fog' }, '加一层薄雾'],
  [/暖[一些点色]|更暖|偏暖|暖调/, { tone: 1 }, '色调往暖调一点'],
  [/冷[一些点色]|更冷|偏冷|冷调/, { tone: -1 }, '色调往冷调一点'],
  [/黑白|单色/, { mono: true }, '换成黑白'],
  [/提亮|更亮|明亮|亮[一些点]/, { adjust: { light: 20 } }, '整体提亮'],
  [/压暗|更暗|暗[一些点]/, { adjust: { light: -22 } }, '整体压暗'],
  [/鲜艳|饱和/, { adjust: { color: 34 } }, '颜色更鲜一点'],
  [/柔和|素[一些点]|淡[一些点]/, { adjust: { color: -30, contrast: -12 } }, '颜色收得柔和'],
  [/对比/, { adjust: { contrast: 26 } }, '对比拉开'],
  [/变清晰|高清|更清楚|画质/, { sharp: true }, '重画成两倍大'],
  [/去背景|抠图|抠出来|透明背景/, { cutout: true }, '去掉背景'],
]
const seasons = [
  ['daxue', /大雪|冬|雪/],
  ['lichun', /立春|春|桃花|柳/],
  ['dashu', /大暑|夏|荷|热/],
  ['bailu', /白露|秋|芦苇|月/],
  ['photo', /照片|山|雾|森林/],
  ['app', /界面|日历|应用/],
]
const alias = Object.freeze({ 大字: '标题', 主标题: '标题', 背景: '天空', 柳树: '柳枝', 房子: '小屋', 按钮: '添加提醒按钮' })
// Called by one character, every part of that kind is meant: 把山换成蓝色 is for all the hills of a picture.
const kinds = [
  [/山/, /山|峰/],
  [/雾/, /雾/],
  [/水/, /水/],
  [/花/, /花/],
  [/叶/, /叶/],
  [/树/, /松|柳/],
  [/月/, /月亮/],
  [/鸟/, /燕|雁/],
  [/雁/, /雁/],
  [/燕/, /燕/],
  [/船/, /船/],
  [/伞/, /伞/],
  [/屋/, /屋/],
  [/(?<![春夏秋冬今明白])天(?![气晴黑])/, /天空/],
]
const clearing = /(?:去掉|去除|删掉|拿掉|不要|别有)(?:那?些|点)?(?:薄?雾气?|雪花?|雨丝?)|(?:薄?雾气?|雪花?|雨丝?)(?:去掉|停|散|不要)/
const circled = n => (n <= 20 ? String.fromCodePoint(0x2460 + n - 1) : `(${n})`)

function local(text, size) {
  const found = [],
    percent = /(\d+(?:\.\d+)?)\s*(%|倍)/.exec(text),
    amount = percent && (percent[2] === '倍' ? Number(percent[1]) : 1 + Number(percent[1]) / 100)
  const written = /(?:改成|换成|写成|改为|写)\s*[「“"'『](.{1,8}?)[」”"'』]/.exec(text)
  if (written) return [[{ text: written[1] }, `改成「${written[1]}」`]]
  if (/去掉|删掉|删除|去除|移除|擦掉|不要|拿掉|删了/.test(text)) return [[{ hidden: true }, '去掉']]
  const swap = /(?:换成|改成|变成|换个)[^，]{0,3}(月亮|太阳)/.exec(text)
  if (swap) return [[{ swap: swap[1] === '月亮' ? 'moon' : 'sun', hidden: false }, `换成${swap[1]}`]]
  if (/放大|变大|加大|更大|大[一些点]/.test(text))
    found.push([{ scale: Math.min(2, amount ?? 1.3) }, `放大到 ${Math.round(Math.min(2, amount ?? 1.3) * 100)}%`])
  else if (/缩小|变小|更小|小[一些点]/.test(text)) {
    const to = amount ? Math.max(0.3, 2 - amount) : 0.75
    found.push([{ scale: to }, `缩小到 ${Math.round(to * 100)}%`])
  }
  if (/加粗|更粗|粗[一些点]/.test(text)) found.push([{ bold: true }, '加粗'])
  const move = /[往向靠]?(左|右|上|下)(?:边|方|面)?(?:移|挪|靠|放|去)|(?:移|挪|靠)(?:到|往|向)?(左|右|上|下)/.exec(text)
  if (move) {
    const way = move[1] ?? move[2],
      far = Math.round(size * 0.1)
    found.push([{ 左: { dx: -far }, 右: { dx: far }, 上: { dy: -far }, 下: { dy: far } }[way], `往${way}挪一点`])
  }
  const colour = colourPattern.exec(text)
  if (colour && !/黑白|白天|天黑|黑夜/.test(text)) found.push([{ tint: colours[colour[1]] }, `换成${colour[1]}色`])
  return found
}

// Asked, not told. A wish in the shape of a question (能不能换成夜景？) stays a wish.
const asking = /什么|为啥|哪[一张个里处种]|谁|多少|多大|几[张个种处]|怎么样|是不是|有没有|好看吗|合适吗/,
  wishing = /把|换[成个一]|改[成一下得]|去掉|加[点上个一层]|变[成得]|[做画出来][一两三四几]|生成|能不能|可不可以|帮我|给我/
const isQuestion = line => /[?？吗呢]\s*$/.test(line) && asking.test(line) && !wishing.test(line)

// `partsOf(shapeId)` gives a picture's parts by name; `chosen` the pictures the message goes with when it names none.
export async function readWishes(message, { partsOf, chosen, names }) {
  const refs = [],
    line = message.map(part => part.text ?? (refs.push(part), String.fromCharCode(0xe000 + refs.length - 1))).join('')
  const tasks = new Map(),
    pictures = [...new Set([...refs.map(ref => (ref.mark ?? ref.picture)?.shapeId).filter(Boolean)])]
  const named = names.filter(({ name }) => name && line.includes(name)).map(({ id }) => id)
  const targets = pictures.length ? pictures : named.length ? named : chosen
  if (isQuestion(line)) return { make: null, tasks: [], targets: targets.length ? targets : names.map(({ id }) => id) }
  const task = id => {
    if (!tasks.has(id)) tasks.set(id, { shapeId: id, wish: {}, says: [], count: 1 })
    return tasks.get(id)
  }
  const put = (id, part, change, say) => {
    const t = task(id)
    if (part === 'sky' && change.hidden) {
      t.wish.cutout = true
      t.says.push('去掉背景')
      return
    }
    t.wish.parts = { ...t.wish.parts, [part]: { ...t.wish.parts?.[part], ...change } }
    t.says.push(say)
  }
  let before = []
  for (const clause of line.split(/[，。；;,！!\n]|然后|并且|同时|接着/)) {
    const words = clause.replace(/[\ue000-\uf8ff]/g, ''),
      marks = [...clause]
        .filter(c => c >= '\ue000' && c <= '\uf8ff')
        .map(c => refs[c.charCodeAt(0) - 0xe000].mark)
        .filter(Boolean)
    if (!words.trim() && !marks.length) continue
    let rest = words
    const cleared = clearing.exec(rest)
    if (cleared) {
      // Mist that is a part of the picture goes as a part does; what falls or drifts over it is the weather's.
      for (const id of targets) {
        const mist = /雾/.test(cleared[0]) && (await partsOf(id)).find(({ name }) => /雾/.test(name))
        if (mist) put(id, mist.id, { hidden: true }, `${mist.name}去掉`)
        else {
          task(id).wish.weather = null
          task(id).says.push('天气放晴')
        }
      }
      rest = rest.replace(clearing, '')
    }
    for (const [pattern, wish, say] of whole)
      if (pattern.test(rest) && !(marks.length && /亮|暗|暖|冷|淡|素/.test(rest) && !/整|全/.test(rest) && wish.adjust)) {
        for (const id of targets) {
          const t = task(id),
            { sharp, ...change } = wish
          Object.assign(t.wish, change, change.adjust && { adjust: { ...t.wish.adjust, ...change.adjust } })
          if (sharp) t.scale = 2
          t.says.push(say)
        }
        rest = rest.replace(pattern, '')
      }
    const sides = /(\d+)\s*[:：]\s*(\d+)/.exec(rest),
      wide = sides
        ? Number(sides[1]) / Number(sides[2])
        : /横版|横幅|宽幅/.test(rest)
          ? 16 / 9
          : /方图|方形|1\s*[:：]\s*1/.test(rest)
            ? 1
            : /扩图|扩大画面|往外扩/.test(rest)
              ? 0
              : null
    if (wide !== null)
      for (const id of targets) {
        const t = task(id)
        t.expand = wide
        t.says.push(wide === 1 ? '补成方图' : wide > 1 ? '补成横版' : wide ? '补成竖版' : '往外补画面')
      }
    let on = marks.filter(mark => mark.part !== 'whole').map(mark => ({ id: mark.shapeId, part: mark.part, say: `${circled(mark.n)} ${mark.name}` }))
    if (!on.length)
      for (const id of targets) {
        const parts = await partsOf(id),
          called = ({ name }) =>
            rest.includes(name) ||
            Object.entries(alias).some(([word, means]) => means === name && rest.includes(word)) ||
            (name === '标题' && /字/.test(rest)),
          kind = ({ name }) => kinds.some(([word, means]) => word.test(rest) && means.test(name)),
          meant = parts.some(called) ? parts.filter(called) : parts.filter(kind)
        on.push(...meant.map(({ id: part, name }) => ({ id, part, say: name })))
      }
    const changes = local(rest, 1200)
    if (changes.length && !on.length) on = before
    // 换成月亮 is for a sun, whatever else is marked beside it.
    for (const target of on)
      for (const [change, say] of changes)
        if (target.part && (!change.swap || ['sun', 'moon'].includes(target.part))) put(target.id, target.part, change, `${target.say}${say}`)
    if (on.length) before = on
  }
  const count = /([一二两三四几]|[2-4])\s*(?:张|版|个方向|个版本|种|个不同)/.exec(line),
    many = Math.min(4, count ? (numbers[count[1]] ?? Number(count[1])) : /再来几|多来几|变体/.test(line) ? 3 : 1)
  const wantsNew =
    !targets.length ||
    (/(?:做|画|生成|来|出)(?:一|两|三|四|几|[1-4])?(?:张|幅|个|套)?[^，。]{0,16}(?:海报|插画|照片|配图|封面|图)/.test(line) &&
      !pictures.length &&
      !tasks.size)
  if (wantsNew && /做|画|生成|来|出|海报|插画|照片|封面|配图/.test(line))
    return { make: { scene: seasons.find(([, words]) => words.test(line))?.[0] ?? 'bailu', count: many, said: line.trim() }, tasks: [] }
  if (many > 1) for (const id of targets) task(id).count = many
  return { make: null, tasks: [...tasks.values()].filter(t => t.says.length || t.count > 1), targets }
}

// Several of one picture: each its own way.
export const variants = Object.freeze([
  [{}, '照你说的'],
  [{ time: 'night' }, '夜里'],
  [{ tone: 1 }, '暖一点'],
  [{ weather: 'fog' }, '起了薄雾'],
])
export const fresh = Object.freeze([
  [{ tone: 1 }, '暖一点'],
  [{ time: 'night' }, '夜里'],
  [{ weather: 'snow' }, '下着雪'],
  [{ weather: 'fog' }, '起了薄雾'],
])
