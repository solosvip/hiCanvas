// Which scripts a check's page loads are the project's own, as the preview servers serve them,
// and which come from the content host (#322). Shared by the recorder of Electron's pages
// (coverage-helper.mjs) and of WebKit's (tools/webkit-page.mjs, #618), so both count the same.
export const ownScript = url => /^http:\/\/127\.0\.0\.1:\d+\//.test(url) && !/\/(node_modules|@vite|@id|@react-refresh)\//.test(url)
export const contentScript = url => /^https?:\/\/[^/]+\.localhost[:/]/.test(url)
