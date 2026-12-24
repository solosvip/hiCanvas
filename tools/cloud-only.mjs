// Tests and checks run on GitHub's machines only (the person's order of 2026-12-23, #882): one started on their own computer
// stops here, before it opens or reads anything. tools/test-sandbox.mjs imports it first, so no test file and no check in the
// real browser gets past it; the programs that start many of them import it too, to say it once.
// What stays on that computer: the few seconds at a commit, and the data check before an install (tools/data-compat-check.mjs):
// the person's data is not sent anywhere.
if (process.env.GITHUB_ACTIONS !== 'true') {
  console.error(`停：测试和检查一条都不在这台电脑上跑，单条也不行（用户 2026-12-23 定，#882）。推一条试跑分支，在 GitHub 上跑：
  git push origin HEAD:refs/heads/try/<名字>
  改动碰得到的全跑，一分钟上下：gh workflow run checks.yml --ref try/<名字> -f mode=select
  只跑点名的几项：gh workflow run checks.yml --ref try/<名字> -f try=<名字,名字> -f runner=ubuntu-latest
有哪些名字：npm run check:native -- --list（只列不跑）`)
  process.exit(1)
}
