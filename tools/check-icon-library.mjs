// The canvas has one icon family, Lucide (DESIGN.md「图标」): the interface draws it with
// lucide-react, the renderer and the cursors take the same icons as data from lucide.
// Both are pinned to one exact version so the two never drift apart, and any other icon
// package is refused: a missing icon is drawn to Lucide's rules in renderer/icons.js.
const iconPackage = /(?:^|[-/@])(?:icons?|lucide|phosphor|feather|heroicons|remixicon|material-symbols|fontawesome|octicons|ionicons)(?:$|[-/])/i
const fields = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']

export function checkIconLibrary(manifest) {
  const errors = [], found = {}
  for (const field of fields) for (const [name, version] of Object.entries(manifest[field] || {})) if (iconPackage.test(name)) found[name] = version
  for (const name of Object.keys(found)) if (name !== 'lucide' && name !== 'lucide-react') errors.push(`package.json：画板的图标只用 Lucide，不能引入 ${name}；缺的图标按它的规范画在 renderer/icons.js（DESIGN.md「图标」）。`)
  const data = found.lucide, react = found['lucide-react']
  if (!data !== !react) errors.push('package.json：lucide 和 lucide-react 要一起用，渲染层和界面用同一套图标。')
  else if (data && (!/^\d+\.\d+\.\d+$/.test(data) || data !== react)) errors.push(`package.json：lucide（${data}）和 lucide-react（${react}）要锁定同一个确切版本。`)
  return errors
}
