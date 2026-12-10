// The canvas has one icon family, Lucide (DESIGN.md「图标」): the interface draws it with
// lucide-react, the renderer and the cursors take the same icons as data from lucide (so
// does the interface where it needs single parts).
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

// Icons drawn by hand. An icon is Lucide's or one of renderer/icons.js: no SVG files, no
// pictures of SVG in code or style sheets, no vector parts written out in the interface. In
// the renderer only the files listed here draw parts, for shapes, text, overlays and exports.
// renderer/icons.js imports nothing, so the interface may use it (AGENTS.md H段).
const tag = `['"](?:path|circle|rect|ellipse|line|polyline|polygon)['"]`
const drawnPart = new RegExp([
  `\\bh\\(\\s*${tag}`, `createElement\\(\\s*${tag}`, `createElementNS\\([^,()]*,\\s*${tag}`, `\\[\\s*${tag}\\s*,\\s*\\{`,
  '<(?:path|circle|rect|ellipse|line|polyline|polygon)[\\s/>]',
].join('|'))
const svgFile = /(?:\bfrom|\bimport|\bimport\(|\brequire\(|\bglob\(|\bnew URL\(|\burl\(|\bsrc=)\s*['"]?[^'"()\s]*\.svg(?:\?[^'"()\s]*)?['")]/
const svgPicture = /data:image\/svg/
const drawings = new Set([
  'renderer/card-shadow.js', 'renderer/connection.js', 'renderer/export-bookmark.js', 'renderer/export-frame-title.js', 'renderer/export-scene.js',
  'renderer/export-shapes.js', 'renderer/note-shadow.js',
  'renderer/frame-body.js', 'renderer/geo.js', 'renderer/grid.js', 'renderer/group-frame.js', 'renderer/icons.js', 'renderer/media-placeholder.js',
  'renderer/scribble-overlay.js', 'renderer/stroke.js', 'renderer/text-format.js', 'renderer/text-svg.js', 'renderer/trail-overlay.js',
])
const scope = /^(?:src|renderer)\//
const advice = '图标用 Lucide，缺的按它的规范画在 renderer/icons.js（DESIGN.md「图标」）'

export function checkIconSources(files, contents) {
  const errors = []
  for (const path of files) if (scope.test(path) && /\.svg$/i.test(path)) errors.push(`${path}：不放 SVG 图标文件；${advice}。`)
  for (const [path, text] of contents) {
    if (!scope.test(path)) continue
    if (svgFile.test(text)) errors.push(`${path}：不引用 SVG 文件当图标；${advice}。`)
    if (path !== 'renderer/icons.js' && svgPicture.test(text)) errors.push(`${path}：不写 SVG 图；${advice}。`)
    if (!/\.css$/.test(path) && drawnPart.test(text) && !drawings.has(path)) {
      errors.push(`${path}：不手画图标；${advice}。画形状、文字或导出的渲染层文件，先登记进 tools/check-icon-library.mjs。`)
    }
    if (path === 'renderer/icons.js' && /^\s*(?:import|export\s[^\n]*\sfrom\s)/m.test(text)) errors.push(`${path}：图标入口不引用任何东西，界面也直接用它。`)
  }
  return errors
}
