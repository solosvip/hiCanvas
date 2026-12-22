// The old editor's interface went with it (#587); its class names (tlui-…, .tl-…) match nothing
// now, and a check that still lists them reads as if that interface were there, and gets copied
// (#612). So no code may name them. Records are not checked: docs/, the version log and the old
// readings (*-readings.json) say what was.
const OLD = /tlui-|\.tl-[a-z]|["'`]tl-[a-z]/
const CODE = /\.(?:[cm]?[jt]sx?|css|html)$/

// The files that may name them, each with why. Whole paths only, no patterns.
export const ALLOWED = new Map([
  ['tools/ui-preview/generation-panel-scenario.mjs', '#716 正在改这个文件；它合并后删掉文件里的备选和这一项'],
  ['tools/check-old-classes.mjs', '规则本身要写出这些名字'],
  ['tools/check-old-classes.test.mjs', '它的用例要写出这些名字'],
  ['tools/check.test.mjs', '基础检查的用例要写出这些名字'],
])

// contents: path → text, as the basic check has read them.
export function checkOldClasses(contents) {
  return [...contents].flatMap(([path, content]) => {
    if (!CODE.test(path) || path.startsWith('docs/') || ALLOWED.has(path)) return []
    const at = content.split('\n').findIndex(line => OLD.test(line))
    return at === -1 ? [] : [`${path}:${at + 1}：写了旧编辑器界面的类名（tlui-…、.tl-…）；旧界面已经拿掉（#587），删掉它，只留新界面自己的选择器。`]
  })
}
