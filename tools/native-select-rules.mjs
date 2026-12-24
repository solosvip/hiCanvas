// Which local native checks a changed file needs, when no check's record of what it ran
// holds the file (#322; tools/native-select.mjs). The first rule a path matches decides;
// 'all' runs every local check, 'none' runs none, and the reason is printed with the
// choice. A path no rule matches runs all unless it is code (scriptPattern), which runs
// only through a change to code a check ran.
// The dependencies: a change to them runs all, except one only to the version, which
// every piece of work moves (版本管理.md).
export const packageFiles = /^package(-lock)?\.json$/
export const selectRules = [
  [packageFiles, 'all', '依赖变了'],
  [/^tools\/(run-native-checks|native-browser|native-coverage|native-select|native-select-rules|test-sandbox|scratch-prune)\.mjs$/, 'all', '跑真机检查的工具本身'],
  [/^tools\/(webkit-page|webkit-on-linux|webkit-requests|page-record|stuck-videos|png-pixels)\.mjs$/, 'all', '跑真机检查的工具本身'],
  // What a check does in a browser its lane shares is in no record: those are made of checks that open their own.
  [/^tools\/renderer-preview\/(coverage-node|page-scripts|native-part|native-lane|smoke-sections|webkit-lane|webkit-process)\.mjs$/, 'all', '跑真机检查的工具本身'],
  [/^tools\/native-local-times\.json$/, 'none', '只影响怎么分路'],
  [/^tools\/(native-check|test-file)-times\.json$/, 'none', '云端检查的用时表'],
  [/(^|\/)[^/]+\.md$/, 'none', '文档'],
  [/^(docs|licenses|skills)\//, 'none', '文档与许可'],
  [/^(LICENSE|\.gitignore|\.gitattributes)$/, 'none', '仓库设置'],
  [/^\.github\//, 'none', '云端检查的设置'],
  [/^desktop\/mac\//, 'none', 'Swift 外壳（云端另有它自己的检查）'],
  [/^\.githooks\//, 'none', '提交前检查'],
  [/^\.claude\//, 'none', 'AI 会话设置'],
  [/^(tools|server)\/[^/]+\.test\.mjs$/, 'none', '单元测试'],
  [/^tools\/upstream-styles\.json$/, 'none', '样式检查的基线'],
]

// Files whose lines the records hold. Anything else a check loads as a module (styles,
// data) is recorded as a whole; what it reads some other way (fonts, pictures, pages,
// data from disk) is not recorded at all, so a change to it runs every check unless a rule
// above says not.
export const scriptPattern = /\.(m?js|cjs|jsx)$/

// On the cloud the workflow decides how the checks run, so a change to it runs them all
// there (#329); everything else as on the Mac.
export const cloudRules = [[/^\.github\//, 'all', '云端检查的设置'], ...selectRules]
