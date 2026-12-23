// Which scripts a check's page loads are the project's own, as the preview servers serve them,
// and which come from the content host (#322), for the record of what the page ran (tools/webkit-page.mjs). A bundle's
// pieces (tools/page-bundle.mjs) are recorded where they are served.
export const ownScript = url => /^http:\/\/127\.0\.0\.1:\d+\//.test(url) && !/\/(node_modules|@vite|@id|@react-refresh|@bundle)\//.test(url)
export const contentScript = url => /^https?:\/\/[^/]+\.localhost[:/]/.test(url)
