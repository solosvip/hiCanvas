import AppKit
import ShellCore
import WebKit

/// The shell as the app: it starts its Node helper, keeps one shell for
/// each settings folder, opens the board's window and the boards `hicanvas:` links name, builds the
/// menu in the 界面语言, and lets the app end only once the board is saved. The business is the
/// helper's (desktop/helper-actions.mjs); the board's own background service runs on after it ends.
@MainActor final class Shell: NSObject, NSApplicationDelegate {
  private var helper: HelperProcess?
  private var start: ShellStart?
  private(set) var words: ShellWords?
  private var lock: InstanceLock?
  private var canvas: CanvasWindow?
  private var licenses: LicenseWindow?
  private var quitting = false
  // A link that came before the shell had started, and the boards being opened one after another.
  private var pendingLink: String?
  private var opening: Task<Void, Never>?
  /// Windows behind all others, for the checks that run the shell while the person works on
  /// (HICANVAS_SHELL_BEHIND=1): never in the person's way. WebKit paints nothing in a window that
  /// is wholly covered, so its screenshot and accessibility tree read blank until some of it shows
  /// (once taken for a blank notices page, #630): to look at one, move it where nothing covers it.
  static let behind = ProcessInfo.processInfo.environment["HICANVAS_SHELL_BEHIND"] == "1"

  func applicationWillFinishLaunching(_ notification: Notification) {
    // As Electron's windows: no tabs, so the system adds no tab items to the menu.
    NSWindow.allowsAutomaticWindowTabbing = false
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    #if DEBUG
    if ControlPort.enabled { ControlPort.start() }
    #endif
    Task { await open() }
  }

  private func open() async {
    do {
      guard let resources = Bundle.main.resourceURL else { throw HelperError("The shell has no resources folder.") }
      let places = try ShellPlaces.resolve(resources: resources)
      let helper = try HelperProcess(places: places, environment: places.environment,
        onEvent: { name, data in Task { @MainActor in self.heard(name, data) } },
        onRequest: { method, params in try await self.asked(method, params) },
        onExit: { code in Task { @MainActor in self.helperEnded(code) } })
      self.helper = helper
      let params = StartParams(systemLanguages: Locale.preferredLanguages, resourcesPath: places.packed ? resources.path : nil)
      let start = try await helper.connection.request("start", params, as: ShellStart.self)
      (self.start, words) = (start, start.words)
      guard let lock = try InstanceLock.acquire(URL(filePath: start.configDirectory).appending(path: "shell.lock")) else {
        OtherShell.tell(start.configDirectory, link: pendingLink ?? Self.launchLink())
        return NSApp.terminate(nil)
      }
      self.lock = lock
      OtherShell.listen(start.configDirectory) { [weak self] link in self?.another(link) }
      installMenu()
      registerLinks()
      let initial = pendingLink ?? Self.launchLink()
      pendingLink = nil
      // 首次深链也只接受已运行、资料标识相符的本机服务，不按链接创建资料目录。
      enqueue(initial)
      // As the Electron shell, once the first board has opened: the Skill found and put in place, or
      // the person asked where (H38–H41).
      let first = opening
      Task {
        await first?.value
        if canvas != nil { _ = try? await helper.connection.answer("skill.setup") }
      }
    } catch {
      report(error)
      NSApp.terminate(nil)
    }
  }

  private static func launchLink() -> String? { CommandLine.arguments.first { $0.hasPrefix("hicanvas:") } }

  func application(_ application: NSApplication, open urls: [URL]) {
    for url in urls where url.scheme == "hicanvas" {
      if start == nil || lock == nil { pendingLink = url.absoluteString } else { enqueue(url.absoluteString) }
    }
  }

  // Another shell started for this settings folder, and handed over its link (or none) before ending.
  private func another(_ link: String?) {
    if let link { return enqueue(link) }
    if let canvas { canvas.showInactive() } else { enqueue(nil) }
  }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    if canvas == nil, lock != nil { enqueue(nil) }
    return true
  }

  // Boards open one after another, as they were asked for.
  private func enqueue(_ link: String?) {
    let previous = opening
    opening = Task {
      await previous?.value
      do { try await showCanvas(link) } catch is Stayed {} catch { report(error) }
    }
  }

  private func showCanvas(_ link: String?) async throws {
    guard let helper, let start else { return }
    // 后台是另一版时请它做完手上的生图后退出，换成这一版的（#601）。
    let target = try await helper.connection.request("canvas", CanvasParams(link: link), as: CanvasTarget.self)
    guard let url = URL(string: target.url) else { throw HelperError(words?.helperFault ?? "") }
    guard let service = URL(string: start.baseUrl) else { throw HelperError(words?.helperFault ?? "") }
    let window = canvas ?? CanvasWindow(host: self, store: Self.store(for: start.configDirectory), service: service)
    canvas = window
    try await window.navigate(to: url)
    window.showInactive()
  }

  // The page's storage, kept apart for each settings folder as Electron kept it in its own.
  private static func store(for directory: String) -> WKWebsiteDataStore {
    #if DEBUG
    // A check's run leaves no storage behind (#621).
    if ControlPort.enabled { return .nonPersistent() }
    #endif
    return WKWebsiteDataStore(forIdentifier: StoreIdentity.uuid(for: directory))
  }

  // The links are the packed app's to take (its Info.plist names the scheme); the bundle built while
  // developing names none, so it never takes the person's links from the app they use.
  private func registerLinks() {
    let types = Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]] ?? []
    guard types.contains(where: { ($0["CFBundleURLSchemes"] as? [String])?.contains("hicanvas") == true }) else { return }
    NSWorkspace.shared.setDefaultApplication(at: Bundle.main.bundleURL, toOpenURLsWithScheme: "hicanvas") { _ in }
  }

  // Built again when the 界面语言 changes.
  private func installMenu() {
    guard let words else { return }
    let commands = ["connection": #selector(showConnection(_:)), "licenses": #selector(showLicenses(_:))]
    NSApp.mainMenu = MainMenu.build(words.menu, commands: commands, target: self)
  }

  // The menu's AI 接入: the Skill's own dialog (skill-setup.mjs showConnection).
  @objc func showConnection(_ sender: Any?) {
    guard let helper else { return }
    Task {
      do { _ = try await helper.connection.answer("skill.connection") } catch { report(error) }
    }
  }

  // What the helper asks of the shell (helper-actions.mjs): the Skill's dialogs, on the board's window
  // while it shows, and the clipboard.
  private func asked(_ method: String, _ params: Data) async throws -> Data {
    let decoder = JSONDecoder(), window = canvas?.window
    switch method {
    case "dialog.message":
      let response = await ShellDialogs.message(try decoder.decode(MessageOptions.self, from: params), on: window)
      return try JSONEncoder().encode(MessageAnswer(response: response))
    case "dialog.folder":
      let paths = await ShellDialogs.folder(try decoder.decode(FolderOptions.self, from: params), on: window)
      return try JSONEncoder().encode(FolderAnswer(canceled: paths == nil, filePaths: paths ?? []))
    case "clipboard":
      let text = try decoder.decode(ClipboardParams.self, from: params).text
      NSPasteboard.general.clearContents()
      NSPasteboard.general.setString(text, forType: .string)
      return Data("null".utf8)
    default:
      throw HelperError("The shell does no \(method).")
    }
  }

  @objc func showLicenses(_ sender: Any?) {
    guard let start, let words else { return }
    let window = licenses ?? LicenseWindow(licenses: start.licenses, host: self)
    licenses = window
    Task {
      do { try await window.show(words) } catch { report(error) }
    }
  }

  private func heard(_ name: String, _ data: Data) {
    guard name == "words", let changed = try? JSONDecoder().decode(WordsEvent.self, from: data).words else { return }
    words = changed
    installMenu()
    licenses?.relabel(changed)
  }

  private func helperEnded(_ code: Int32) {
    if quitting { return }
    FileHandle.standardError.write(Data("hiCanvas shell: the helper ended (\(code)).\n".utf8))
    report(HelperError(words?.helperFault ?? "The helper ended (\(code))."))
    NSApp.terminate(nil)
  }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    guard let canvas, !canvas.savedForClose else { return .terminateNow }
    quitting = true
    canvas.close()
    return .terminateLater
  }

  func applicationWillTerminate(_ notification: Notification) {
    quitting = true
    helper?.stop()
  }

  func report(_ error: any Error) {
    #if DEBUG
    if ControlPort.enabled { return ControlPort.reported(Self.said(error)) }
    #endif
    let alert = NSAlert()
    alert.alertStyle = .critical
    alert.messageText = words?.cannotOpen ?? "hiCanvas"
    alert.informativeText = Self.said(error)
    if let words { alert.addButton(withTitle: words.dialog.ok) }
    alert.runModal()
  }

  /// What a failure says: the helper's sentence, or the page's own (as Electron said it, without the
  /// kind of error WebKit puts before it), or the system's.
  static func said(_ error: any Error) -> String {
    if let error = error as? HelperError { return error.message }
    let error = error as NSError
    guard let thrown = error.userInfo["WKJavaScriptExceptionMessage"] as? String else { return error.localizedDescription }
    return PageError.message(thrown)
  }
}

extension Shell: CanvasHost, LicenseHost {
  var dialogWords: DialogWords? { words?.dialog }

  func verdict(_ url: URL, origin: URL?) async -> NavigationVerdict? {
    try? await helper?.connection.request("navigation", NavigationParams(url: url.absoluteString, origin: origin?.absoluteString),
      as: NavigationVerdict.self)
  }

  func canvasClosed() {
    canvas = nil
    if quitting { NSApp.reply(toApplicationShouldTerminate: true) }
  }

  func canvasNotClosed(_ error: any Error) {
    if quitting {
      quitting = false
      NSApp.reply(toApplicationShouldTerminate: false)
    }
    if !(error is Stayed) { report(error) }
  }

  func licensesClosed() { licenses = nil }

  func bridge(_ method: String, value: String?) async throws -> Any? {
    guard let helper else { throw HelperError(words?.helperFault ?? "") }
    let answer = method == "language" ? try await helper.connection.answer(method, LanguageParams(value: value)) : try await helper.connection.answer(method)
    return try JSONSerialization.jsonObject(with: answer, options: .fragmentsAllowed)
  }
}
