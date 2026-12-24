import { appendFileSync } from 'node:fs'
const { GITHUB_OUTPUT, ACTIONS_RESULTS_URL: url, ACTIONS_RUNTIME_TOKEN: token } = process.env
console.log(`::add-mask::${token}`)
appendFileSync(GITHUB_OUTPUT, `url=${url}\ntoken=${token}\n`)
