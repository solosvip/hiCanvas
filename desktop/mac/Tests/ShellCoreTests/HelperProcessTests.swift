import Foundation
import Synchronization
import Testing

@testable import ShellCore

// The real helper (desktop/helper.mjs) with the computer's Node, as the shell runs it, on folders of
// the test's own: what the Swift side reads of it is what it sends.
@Suite struct HelperProcessTests {
  static let repository = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../..").standardizedFileURL
  static let node: URL? = (ProcessInfo.processInfo.environment["PATH"] ?? "").split(separator: ":")
    .map { URL(filePath: String($0)).appending(path: "node") }.first { FileManager.default.isExecutableFile(atPath: $0.path) }

  @Test(.enabled(if: node != nil, "Node is not on PATH")) func theHelperSaysTheMenuTheRulesAndEndsWithItsInput() async throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: "hicanvas-helper-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: folder) }
    let environment = [
      "HICANVAS_DESKTOP_CONFIG_DIR": folder.appending(path: "config").path, "HICANVAS_PROJECT_DIR": folder.appending(path: "project").path,
      "HICANVAS_CANVAS_DIR": folder.appending(path: "project/canvas").path, "HICANVAS_SETTINGS_DIR": folder.appending(path: "project/settings").path,
      "HICANVAS_PORT": "1", "HICANVAS_SKILL_HOME": folder.appending(path: "skill-home").path,
    ]
    let places = ShellPlaces(node: Self.node!, appRoot: Self.repository, environment: environment, packed: false)
    let ended = Mutex<Int32?>(nil)
    let helper = try HelperProcess(places: places, environment: environment, onEvent: { _, _ in }, onExit: { code in ended.withLock { $0 = code } })
    let start = try await helper.connection.request("start", StartParams(systemLanguages: ["zh-Hans-CN"], resourcesPath: nil), as: ShellStart.self)
    #expect(start.configDirectory == folder.appending(path: "config").path)
    #expect(start.baseUrl == "http://127.0.0.1:1")
    #expect(start.licenses.directory == Self.repository.appending(path: "build/third-party-licenses").path)
    #expect(start.words.language == "zh-cn")
    #expect(start.words.dialog == DialogWords(ok: "好", cancel: "取消"))
    #expect(start.words.notAllowed == "不允许此页面操作 Skill。")
    // The Electron shell's menu, every role one the shell knows, every command one it has or will.
    let menu = start.words.menu
    #expect(menu.map(\.label) == ["hiCanvas", "编辑", "视图", "窗口"])
    let items = menu.flatMap { $0.submenu ?? [] }
    #expect(items.compactMap(\.role).allSatisfy { MenuRole.named($0) != nil })
    #expect(items.compactMap(\.click) == ["connection", "licenses"])
    #expect(items.filter(\.separator).count == 4)
    #expect(items.first?.label == "关于 hiCanvas")
    let board = try await helper.connection.request("navigation", NavigationParams(url: "http://127.0.0.1:1/?conversation=a",
      origin: "http://127.0.0.1:1/?conversation=b"), as: NavigationVerdict.self)
    #expect(board == NavigationVerdict(canvas: true, notice: false, external: true))
    let away = try await helper.connection.request("navigation", NavigationParams(url: "https://example.com/", origin: "about:blank"),
      as: NavigationVerdict.self)
    #expect(away == NavigationVerdict(canvas: false, notice: false, external: true))
    let notice = Self.repository.appending(path: "build/third-party-licenses/index-en.html").absoluteString
    #expect(try await helper.connection.request("navigation", NavigationParams(url: notice, origin: nil), as: NavigationVerdict.self).notice)
    await #expect(throws: HelperError("这一步没做成（helper）。")) { try await helper.connection.answer("nothing") }
    helper.stop()
    try await waitFor { ended.withLock { $0 } != nil }
    #expect(ended.withLock { $0 } == 0)
  }
}
