// The Swift shell while developing (ADR 0025, #617): `node tools/swift-shell.mjs build` builds it
// (desktop/mac) into an app bundle of its own, build/swift-shell.noindex/hiCanvas.app; `open` builds
// it and starts it in the background. The bundle runs the helper with this Node and this repository,
// always on folders and a port of its own under .scratch/swift-shell (never the person's boards,
// settings or background service), names no hicanvas: links (so it never takes the person's), and
// sits in a .noindex folder (so Spotlight and Launchpad do not offer it in place of the real app).
// The board needs the page built first (npm run build); the notices window needs npm run desktop:bundle.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const packageDirectory = join(root, 'desktop', 'mac')
export const devApp = join(root, 'build', 'swift-shell.noindex', 'hiCanvas.app')
export const devBundleId = 'com.suxingxing.hicanvas.swift-dev'

// The folders and port the developing shell keeps to (`HICANVAS_SWIFT_SHELL_PORT` for another port);
// its Skill goes only under its own home, never into the person's AI tools.
export function devEnvironment(base = join(root, '.scratch', 'swift-shell'), port = process.env.HICANVAS_SWIFT_SHELL_PORT || '43238') {
  const project = join(base, 'project')
  return {
    HICANVAS_DESKTOP_CONFIG_DIR: join(base, 'config'), HICANVAS_PROJECT_DIR: project, HICANVAS_CANVAS_DIR: join(project, 'canvas'),
    HICANVAS_SETTINGS_DIR: join(project, 'settings'), HICANVAS_URL: `http://127.0.0.1:${port}`, HICANVAS_SKILL_HOME: join(base, 'skill-home'),
  }
}

// The languages the Electron app came in (its .lproj folders): the system's own menu items (dictation,
// emoji, autofill, the option-key items) and buttons follow the computer's language among these.
export const shellLocalizations = Object.freeze(['af', 'am', 'ar', 'bg', 'bn', 'ca', 'cs', 'da', 'de', 'el', 'en_GB', 'en', 'es_419', 'es',
  'et', 'fa', 'fi', 'fil', 'fr', 'gu', 'he', 'hi', 'hr', 'hu', 'id', 'it', 'ja', 'kn', 'ko', 'lt', 'lv', 'ml', 'mr', 'ms', 'nb', 'nl', 'pl',
  'pt_BR', 'pt_PT', 'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'sw', 'ta', 'te', 'th', 'tr', 'uk', 'ur', 'vi', 'zh_CN', 'zh_TW'])

// The bundle's Info.plist: the app's name and version and, while developing, its own identity and no
// URL types. Packed (tools/pack-swift.mjs), it is the app's identity and it takes the hicanvas: links.
export function infoPlist({ version, bundleId = devBundleId, links = false }) {
  const entries = {
    CFBundleName: 'hiCanvas', CFBundleDisplayName: 'hiCanvas', CFBundleIdentifier: bundleId, CFBundleExecutable: 'hiCanvas',
    CFBundlePackageType: 'APPL', CFBundleShortVersionString: version, CFBundleVersion: version, CFBundleIconFile: 'hiCanvas',
    LSMinimumSystemVersion: '26.0', NSPrincipalClass: 'NSApplication', NSHighResolutionCapable: true,
    LSApplicationCategoryType: 'public.app-category.graphics-design', CFBundleDevelopmentRegion: 'en', CFBundleLocalizations: shellLocalizations,
    // App Transport Security lets the app's WebKit load plain http from IP addresses and localhost alone;
    // the content pages' own origins, <id>.localhost:<port> (server/content-host.mjs), are refused
    // without this exception, and no web frame, film or slide loads (#654). *.localhost is loopback only.
    NSAppTransportSecurity: { NSExceptionDomains: { localhost: { NSIncludesSubdomains: true, NSExceptionAllowsInsecureHTTPLoads: true } } },
    ...links ? { CFBundleURLTypes: [{ CFBundleURLName: 'hiCanvas canvas', CFBundleURLSchemes: ['hicanvas'] }] } : {},
  }
  const text = item => `<string>${String(item).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</string>`
  const value = item => item === true ? '<true/>' : Array.isArray(item) ? `<array>${item.map(value).join('')}</array>`
    : typeof item === 'object' ? `<dict>${Object.entries(item).map(([key, inner]) => `<key>${key}</key>${value(inner)}`).join('')}</dict>` : text(item)
  const body = Object.entries(entries).map(([key, item]) => `  <key>${key}</key>${value(item)}`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
${body}
</dict></plist>
`
}

// Signed as the packed app is when its Developer ID is on this Mac: the system then knows the bundle
// from one build to the next, and asks once (the repository is in Documents) rather than after every
// build, as it does for a bundle signed for this Mac only ('-'), which is what is used without it.
function signingIdentity() {
  const identity = process.env.HICANVAS_SIGN_IDENTITY || 'Developer ID Application: Feng Shu (5QS2RDW5AK)'
  const known = execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' })
  return known.includes(`"${identity}"`) ? identity : '-'
}

// The built program. A cloud machine names a place to keep it (checks.yml, #883) and takes the one an earlier round built of
// the same sources: to SwiftPM every file of a fresh checkout is new, and building took each of them its first 50 s.
export function shellBinary(kept = process.env.HICANVAS_SHELL_BINARY, build = buildShell) {
  if (kept && existsSync(kept)) return kept
  const built = build()
  if (!kept) return built
  mkdirSync(dirname(kept), { recursive: true })
  copyFileSync(built, kept)
  return kept
}
function buildShell() {
  execFileSync('swift', ['build', '--package-path', packageDirectory], { stdio: 'inherit' })
  return join(execFileSync('swift', ['build', '--package-path', packageDirectory, '--show-bin-path'], { encoding: 'utf8' }).trim(), 'hiCanvas')
}

// `app` and `environment` are a check's own (tools/shell-control.mjs, #621): a bundle where it says, on its
// folders and port; else the one above, on .scratch/swift-shell.
export function buildDevApp({ app = devApp, environment = devEnvironment() } = {}) {
  if (process.platform !== 'darwin') throw new Error('Swift 外壳只在 Mac 上构建。')
  const binary = shellBinary(), { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  rmSync(app, { recursive: true, force: true })
  const contents = join(app, 'Contents')
  mkdirSync(join(contents, 'MacOS'), { recursive: true })
  mkdirSync(join(contents, 'Resources'), { recursive: true })
  copyFileSync(binary, join(contents, 'MacOS', 'hiCanvas'))
  writeFileSync(join(contents, 'Info.plist'), infoPlist({ version }))
  const shell = { node: process.env.HICANVAS_SHELL_NODE || process.execPath, appRoot: root, environment }
  writeFileSync(join(contents, 'Resources', 'shell.json'), JSON.stringify(shell, null, 2) + '\n')
  const icon = join(root, 'build', 'hiCanvas.icns')
  if (existsSync(icon)) copyFileSync(icon, join(contents, 'Resources', 'hiCanvas.icns'))
  else console.log('没有 build/hiCanvas.icns（npm run desktop:icon 用 brand/ 里的固定图片打出它），这一版先用系统的默认图标。')
  execFileSync('/usr/bin/codesign', ['--force', '--sign', signingIdentity(), app])
  if (!existsSync(join(root, 'dist', 'index.html'))) console.log('页面还没构建：先运行 npm run build，画板才打得开。')
  if (!existsSync(join(root, 'build', 'third-party-licenses', 'index.html'))) console.log('许可声明还没生成：运行 npm run desktop:bundle 后许可窗口才打得开。')
  return app
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command] = process.argv.slice(2)
  if (!['build', 'open'].includes(command)) throw new Error('用法：node tools/swift-shell.mjs build|open [--behind]')
  const app = buildDevApp()
  console.log(app)
  // In the background, as the person's work goes on: the shell shows its window without taking the
  // front; with --behind, behind every other window (for checks run while the person works).
  const behind = process.argv.includes('--behind') ? ['--env', 'HICANVAS_SHELL_BEHIND=1'] : []
  if (command === 'open') execFileSync('/usr/bin/open', ['-g', ...behind, app, '--args', '-ApplePersistenceIgnoreState', 'YES'])
}
