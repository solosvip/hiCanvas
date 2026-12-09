// The new editor's stroke fixture turns snapping on itself (#128); this only reads that it did. The
// old editor, whose preferences menu was clicked through here, is gone (#587).
export async function enableStrokeSnapping(contents) {
  const on = await contents.executeJavaScript('Boolean(window.__HICANVAS_STROKE_PREVIEW__.getState().snappingPreferences.enabled)')
  if (!on) throw new Error('新版性能夹具没有开启吸附。')
  return true
}
