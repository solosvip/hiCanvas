// Node 24.22.1 的 --test-force-exit 会在异步 stdout 管道排空前退出子进程，
// 丢掉已执行的测试结果：https://github.com/nodejs/node/issues/67149
// 只在测试子进程里生效：node --test 自己的进程不加载 --import，那边由 tools/test-reporter.mjs 同步（#419）。
// 测试进程专用；不改业务环境。setBlocking 是 Node 内部接口，升级运行时后须重跑 run-tests.test.mjs 的长报告回归。
for (const stream of [process.stdout, process.stderr]) stream._handle?.setBlocking?.(true)
