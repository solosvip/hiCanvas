// Test-only geometry registration: proves that a geometry provider alone never opts a new type into
// drawing. Production modules remain untouched: what a page's bundle changes in them (page-bundle.mjs).
const anchor = 'const geometryByType = Object.freeze({'
export const geometryFixture = Object.freeze({
  'renderer/bounds.js': source => {
    if (!source.includes(anchor)) throw new Error('合成几何注册入口已变化，请更新绘制分派守卫。')
    return source.replace(anchor, `${anchor}\n  synthetic_geometry_only: boxType(stored),`)
  },
})
