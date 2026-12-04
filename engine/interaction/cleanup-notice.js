// What happened, then that the temporary files were not all cleared: one sentence, the first
// part's own full stop giving way to the semicolon (#410, #416).
export function withCleanupFailed(before) {
  return `${String(before).replace(/[。.]$/, '')}；本次临时文件未完全清理，请稍后重试。`
}
