import { editSaid } from '../words.js'

// What happened (something said, or its message), then that the temporary files were not all
// cleared: one sentence, the first part's own full stop giving way to the semicolon (#410, #416).
export const withCleanupFailed = before => editSaid('cleanupFailed', [before])
