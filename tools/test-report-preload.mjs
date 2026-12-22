import { AsyncResource } from 'node:async_hooks'
import { after } from 'node:test'
import { isMainThread } from 'node:worker_threads'

// Node 24.22.1 的 --test-force-exit 会在异步 stdout 管道排空前退出子进程，
// 丢掉已执行的测试结果：https://github.com/nodejs/node/issues/67149
// 只在测试子进程里生效：node --test 自己的进程不加载 --import，那边由 tools/test-reporter.mjs 同步（#419）。
// 测试进程专用；不改业务环境。setBlocking 是 Node 内部接口，升级运行时后须重跑 run-tests.test.mjs 的长报告回归。
for (const stream of [process.stdout, process.stderr]) stream._handle?.setBlocking?.(true)

// #756：强制退出在最后一条测试报完时就结束进程，测试结束后才冒出来的错（没等结果的异步断言、到点才抛错
// 的定时器）没人听见，整轮照样绿。所以全部测试和收尾钩子跑完后，给还挂着的定时器和读写最多 1 秒，再走
// 几圈事件循环：这时运行器还在，会把它记成这个文件的失败。超过 1 秒才抛的仍听不见。
// 真的定时器和时钟在这里先留一份：测试换成假时钟后不还原，这里也不会等不到头。
const soon = setImmediate, later = setTimeout, clock = performance.now.bind(performance)
const pending = () => process.getActiveResourcesInfo().some(kind => kind === 'Timeout' || kind === 'Immediate' || kind.startsWith('FSReq'))
async function settle() {
  const end = clock() + 1000
  while (pending() && clock() < end) await new Promise(done => later(done, 10))
  for (let turn = 0; turn < 3; turn++) await new Promise(done => soon(done))
}
// 运行器只说「某个文件失败了」，是什么错写在它的诊断里、项目的报告器不打印，这里自己说一遍。
// 监听的比运行器和自己这两个多，说明测试自己在接，不说。
function say(event) {
  process.on(event, error => {
    if (process.listenerCount(event) <= 2) console.error(`没人接住的错误（没等结果的那一步多半在测试结束以后才报）：${error?.stack || error}`)
  })
}
// 收尾钩子按登记先后跑，要排在测试文件自己的后面。运行器是测试文件第一次用到它时才建的，建时往进程上
// 挂错误监听；看到了，等这个文件当下这段代码跑完再登记。AsyncResource.bind 让登记落在最外层。
// 不在这里直接调 node:test：那样空文件也有了运行器，「没有测试」就看不出来了。
const register = AsyncResource.bind(() => {
  after(settle)
  say('unhandledRejection')
  say('uncaughtException')
})
// 只装在运行器起的测试进程里：测试自己起的线程和子进程也会带上 --import。
if (isMainThread && process.env.NODE_TEST_CONTEXT && !process.send) {
  const watch = event => {
    if (event !== 'unhandledRejection') return
    process.off('newListener', watch)
    queueMicrotask(register)
  }
  process.on('newListener', watch)
}
