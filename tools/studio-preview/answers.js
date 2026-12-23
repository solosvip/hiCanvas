// What the stand-in for the agent says when nothing is to be done: to a question, from what is known of the pictures;
// to a wish while it may only talk; to words it could not make out. With it goes what might be asked for next.
const topics = [
  [
    /字体|什么字|哪种字/,
    ({ parts }) =>
      parts.includes('标题')
        ? '标题是很粗的宋体，横细竖粗；旁边的小字和日期也是宋体，只有右上角的编号是黑体。'
        : '这里面没有大标题，看得见的小字是黑体。',
  ],
  [
    /尺寸|多大|大小|分辨率|像素|比例/,
    ({ sizes }) => (sizes.length > 1 ? `一共 ${sizes.length} 种大小：${sizes.join('、')} 像素。` : `原图是 ${sizes[0]} 像素。`),
  ],
  [/几张|多少张|有哪些图|有什么图/, ({ names }) => `一共 ${names.length} 张：${names.join('、')}。`],
]

export const suggestions = parts =>
  [
    parts.includes('标题') && '把标题放大 20%',
    parts.includes('太阳') ? '把太阳换成月亮' : parts.includes('月亮') && '把月亮换成太阳',
    '换成夜景',
    '下点雪',
    '来三个方向',
  ]
    .filter(Boolean)
    .slice(0, 3)

// `line` what was written, `targets` the pictures it is about, `wished` whether it asked for a change.
export async function answerTo({ line, targets, talkOnly, wished, marks, nameOf, partsOf, sizeOf }) {
  if (!targets.length)
    return { text: '画板上还没有图。放一张进来，或者直接告诉我想要什么样的画面，我来画第一张。', next: ['做一张冬天的海报', '画一张白露'] }
  const parts = [...new Set((await Promise.all(targets.map(partsOf))).flat().map(part => part.name))],
    names = targets.map(nameOf),
    sizes = [...new Set(targets.map(sizeOf))],
    one = targets.length === 1,
    next = one ? suggestions(parts) : []
  const topic = !wished && topics.find(([pattern]) => pattern.test(line))
  const text = topic
    ? topic[1]({ parts, names, sizes })
    : wished && talkOnly
      ? '现在是「只聊」，我不动画板。要改的话换成「智能体」，再说一遍。'
      : marks.length && !line.trim()
        ? `看到你标了 ${marks.map(mark => `${mark.n} ${mark.name}`).join('、')}。想怎么改？可以说放大、换颜色、去掉，或者改成别的。`
        : talkOnly || /[?？]\s*$/.test(line)
          ? one
            ? `「${names[0]}」里能认出 ${parts.length || 1} 处：${parts.join('、') || '整张图'}。想问哪一处，点上去再问。`
            : `画板上有 ${names.length} 张图：${names.join('、')}。想细问哪一张，选中它再问。`
          : '这句我没听出要改什么。可以点图上的某一处，再说「放大」「换成红色」「去掉」这类话。'
  return { text, next, about: one ? targets[0] : null }
}
