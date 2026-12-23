// What the stand-in for the agent makes of a sentence. No page: the rules by themselves.
import { readWishes } from '../../wishes.js'

const parts = { photo: ['天空', '太阳', '群山', '云雾', '松林'], bailu: ['天空', '月亮', '大雁', '远山', '近山', '水面', '小船', '标题'] }
const names = Object.keys(parts).map(id => ({ id, name: { photo: '晨雾山林', bailu: '白露' }[id] }))
const read = (line, chosen) =>
  readWishes([{ text: line }], { chosen: [chosen], names, partsOf: async id => parts[id].map(name => ({ id: name, name })) })
let bad = 0
for (const [chosen, line, want] of [
  ['photo', '把山换成蓝色', ['群山换成蓝色']],
  ['photo', '去掉雾', ['云雾去掉']],
  ['photo', '去掉雾气', ['云雾去掉']],
  ['bailu', '去掉雾气', ['天气放晴']],
  ['photo', '加一层薄雾', ['加一层薄雾']],
  ['bailu', '把山换成绿色', ['远山换成绿色', '近山换成绿色']],
  ['bailu', '把近山换成绿色', ['近山换成绿色']],
  ['bailu', '把船放大一点', ['小船放大到 130%']],
  ['bailu', '换成夜景，下点雪', ['换成夜里', '下起雪']],
  ['bailu', '雪停', ['天气放晴']],
  ['bailu', '换成冬天', []],
  ['bailu', '标题放大 20%', ['标题放大到 120%']],
  ['bailu', '能不能换成夜景？', ['换成夜里']],
  ['bailu', '这几张海报的标题用的是什么字体？', []],
]) {
  const { tasks } = await read(line, chosen),
    got = JSON.stringify(tasks.flatMap(one => one.says)),
    ok = got === JSON.stringify(want)
  if (!ok) bad++
  console.log(ok ? '✓' : '✗', `${chosen}：${line}`, ok ? '' : `得到 ${got}，应该是 ${JSON.stringify(want)}`)
}
console.log(bad ? `${bad} 处不对` : '都对')
process.exitCode = bad ? 1 : 0
