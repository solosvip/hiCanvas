// Which local native checks a changed file needs, before what the checks ran is looked at
// (#322). The first rule a path matches decides; a path no rule matches is decided by the
// records of what each check ran (tools/native-coverage.mjs): a script by the lines the
// change touches, anything else by whether a check loaded it, and otherwise all.
// 'all' runs every local check, 'none' runs none. The reason is printed with the choice.
export const selectRules = [
  [/^package(-lock)?\.json$/, 'all', '依赖变了'],
  [/^tools\/(run-native-checks|native-coverage|native-select|native-select-rules|electron-launch|test-sandbox)\.mjs$/, 'all', '跑真机检查的工具本身'],
  [/^tools\/renderer-preview\/(coverage-main|coverage-helper|native-part|native-lane|smoke-sections)\.mjs$/, 'all', '跑真机检查的工具本身'],
  [/^tools\/native-local-times\.json$/, 'none', '只影响怎么分路'],
  [/^tools\/native-check-times\.json$/, 'none', '云端检查的用时表'],
  [/(^|\/)[^/]+\.md$/, 'none', '文档'],
  [/^(docs|licenses|skills)\//, 'none', '文档与许可'],
  [/^(LICENSE|\.gitignore|\.gitattributes)$/, 'none', '仓库设置'],
  [/^\.github\//, 'none', '云端检查的设置'],
  [/^\.githooks\//, 'none', '提交前检查'],
  [/^(tools|server)\/[^/]+\.test\.mjs$/, 'none', '单元测试'],
  [/^tools\/upstream-styles\.json$/, 'none', '样式检查的基线'],
]

// Files whose lines the records hold. Anything else a check loads as a module (styles,
// data) is recorded as a whole; what it fetches some other way (fonts, pictures, pages) is
// not recorded at all, so a change to it runs every check unless a rule above says not.
// Workers would not be recorded either: there are none; one that comes needs a rule here.
export const scriptPattern = /\.(m?js|cjs|jsx)$/
