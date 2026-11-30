// 只由 tools/run-tests.mjs 预加载：登记测试进程的开始与「已进入退出阶段」，供看门狗判断。
// exit 监听先于测试文件的代码注册，因此在其他退出处理和 Node 的线程收尾之前写出标记。
import { renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const directory = process.env.HICANVAS_TEST_WATCH
// 变量名不能以 _DIR 结尾：测试隔离模块会把这类变量改指到各进程自己的临时目录。
// 测试自己启动的普通子进程不经 --import 预加载；目录被测试带进其他运行器时由各自入口覆盖。
if (directory) {
  const path = suffix => join(directory, `${process.pid}.${suffix}`)
  // 先写临时名再改名：看门狗只会看到写完整的登记。
  try { writeFileSync(path('pending'), process.argv[1] || ''); renameSync(path('pending'), path('start')) } catch {}
  process.once('exit', () => { try { writeFileSync(path('exit'), '') } catch {} })
}
