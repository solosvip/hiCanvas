import AppKit
import ShellCore
import WebKit

/// What the board's window and the notices' window ask of the shell.
@MainActor protocol PageHost: AnyObject {
  /// What the rules say of `url` from the page at `origin`; nil when they could not be asked.
  func verdict(_ url: URL, origin: URL?) async -> NavigationVerdict?
  var dialogWords: DialogWords? { get }
}

@MainActor protocol CanvasHost: PageHost {
  func canvasClosed()
  func canvasNotClosed(_ error: any Error)
  var words: ShellWords? { get }
  /// The helper's answer to `method` (PageBridge) as the page gets it; `value` the page's, when sent.
  func bridge(_ method: String, value: String?) async throws -> Any?
}

/// What the page asks before it is left, in its own words and its two buttons'.
struct LeaveQuestion {
  let message: String, leave: String, stay: String

  init?(_ answer: Any?) {
    guard let said = answer as? [String: Any], let message = said["message"] as? String,
      let leave = said["leave"] as? String, let stay = said["stay"] as? String else { return nil }
    (self.message, self.leave, self.stay) = (message, leave, stay)
  }
}

/// The person will not leave yet: nothing went wrong, and nothing is said.
struct Stayed: Error {}

/// The board's window: the system's WebKit at the size Electron's window
/// had, every permission refused, only the board's own service's home page to go to, web links sent
/// to the browser, closing only once the page has saved the board, and the
/// page's bridge to the shell (PageBridge) answered only for the board's own page on `service`.
@MainActor final class CanvasWindow: NSObject, NSWindowDelegate, WKNavigationDelegate {
  let window: NSWindow
  let webView: PageView
  private weak var host: (any CanvasHost)?
  private let panels: WebPanels
  private(set) var savedForClose = false
  private var closing = false
  private var permitted: URL?
  private var loading: [ObjectIdentifier: CheckedContinuation<Void, any Error>] = [:]
  private var title: NSKeyValueObservation?
  private let service: URL
  private let bridge = BridgeHandler()

  init(host: any CanvasHost, store: WKWebsiteDataStore, service: URL) {
    self.host = host
    self.service = service
    let configuration = WKWebViewConfiguration()
    let script = PageBridge.script(systemLanguages: Locale.preferredLanguages)
    configuration.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .page))
    configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "hiCanvasDesktop")
    configuration.websiteDataStore = store
    configuration.preferences.isElementFullscreenEnabled = true
    // Tab goes on to links and buttons too, as in Electron's; WebKit's own stops on fields only (#688).
    configuration.preferences.tabFocusesLinks = true
    configuration.mediaTypesRequiringUserActionForPlayback = []
    webView = PageView(frame: .zero, configuration: configuration)
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 940), styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered, defer: false)
    panels = WebPanels(host: host)
    super.init()
    // Electron's sizes are the whole window's, title bar included; it opens where Electron's did (#628).
    window.setFrame(WindowPlacement.centered(CGSize(width: 1440, height: 940), on: NSScreen.screens.first?.frame ?? .zero), display: false)
    window.minSize = NSSize(width: 640, height: 480)
    window.title = "hiCanvas"
    window.isReleasedWhenClosed = false
    window.isRestorable = false
    window.tabbingMode = .disallowed
    window.contentView = webView
    window.delegate = self
    webView.navigationDelegate = self
    webView.uiDelegate = panels
    panels.window = window
    bridge.owner = self
    title = webView.observe(\.title) { [weak self] view, _ in
      MainActor.assumeIsolated { self?.window.title = view.title.flatMap { $0.isEmpty ? nil : $0 } ?? "hiCanvas" }
    }
  }

  /// Goes to `url`, the page having saved the board first; done once the page has loaded.
  func navigate(to url: URL) async throws {
    if webView.url == url { return }
    try await saveBeforeLeaving()
    permitted = url
    try await load { $0.load(URLRequest(url: url)) }
  }

  private func load(_ start: (WKWebView) -> WKNavigation?) async throws {
    try await withCheckedThrowingContinuation { continuation in
      guard let navigation = start(webView) else { return continuation.resume() }
      loading[ObjectIdentifier(navigation)] = continuation
    }
  }

  // The page's own wait for the board to be saved (src/canvasNavigation.js); a page that has none
  // (another page, or none loaded) has nothing to wait for. What leaving would break off, an export
  // under way (#907), it hands back to be asked about here: Stayed is thrown when the person will not.
  func saveBeforeLeaving() async throws {
    guard let url = webView.url, url.absoluteString != "about:blank" else { return }
    let script = "if (typeof window.hiCanvasPrepareNavigation !== 'function') return null; "
      + "return (await window.hiCanvasPrepareNavigation({ asked: true })) ?? null"
    let answer = try await webView.callAsyncJavaScript(script, contentWorld: .page)
    guard let question = LeaveQuestion(answer) else { return }
    showInactive()
    guard await panels.leaves(question) else { throw Stayed() }
  }

  /// Shows the window without taking the person away from what they are in; in front when the app is.
  func showInactive() {
    if window.isMiniaturized { window.deminiaturize(nil) }
    #if DEBUG
    if ControlPort.enabled { return ControlPort.present(window) }
    #endif
    if Shell.behind { window.orderBack(nil) } else if NSApp.isActive { window.makeKeyAndOrderFront(nil) } else { window.orderFrontRegardless() }
  }

  /// Closes once the page has saved the board; when it could not, the window stays and the host hears why.
  func close() {
    if savedForClose { return window.close() }
    if closing { return }
    closing = true
    Task {
      do {
        try await saveBeforeLeaving()
        savedForClose = true
        window.close()
      } catch {
        closing = false
        host?.canvasNotClosed(error)
      }
    }
  }

  func windowShouldClose(_ sender: NSWindow) -> Bool {
    if savedForClose { return true }
    close()
    return false
  }

  func windowWillClose(_ notification: Notification) {
    title = nil
    webView.configuration.userContentController.removeAllScriptMessageHandlers()
    host?.canvasClosed()
  }

  // The menu's page items (MenuRole): the board saved before it is loaded again.
  @objc func hiCanvasReload(_ sender: Any?) {
    Task {
      do {
        try await saveBeforeLeaving()
        webView.reload()
      } catch { host?.canvasNotClosed(error) }
    }
  }

  @objc func hiCanvasActualSize(_ sender: Any?) { webView.zoomLevel = 0 }
  @objc func hiCanvasZoomIn(_ sender: Any?) { webView.zoomLevel += 0.5 }
  @objc func hiCanvasZoomOut(_ sender: Any?) { webView.zoomLevel -= 0.5 }
  @objc func hiCanvasFullScreen(_ sender: Any?) { window.toggleFullScreen(sender) }

  // Where the page may go (PagePolicy.canvas).
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, preferences: WKWebpagePreferences)
    async -> (WKNavigationActionPolicy, WKWebpagePreferences)
  {
    let url = action.request.url, origin = webView.url
    let decision = await PagePolicy.canvas(download: action.shouldPerformDownload, mainFrame: action.targetFrame?.isMainFrame == true,
      url: url, permitted: permitted) { [host] in await host?.verdict($0, origin: origin) }
    if decision == .allow, url == permitted { permitted = nil }
    switch decision {
    case .allow: return (.allow, preferences)
    case .download: return (.download, preferences)
    case .cancel, .outside: return (.cancel, preferences)
    }
  }

  func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
    response.isForMainFrame && !response.canShowMIMEType ? .download : .allow
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = panels }
  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = panels }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { settle(navigation, nil) }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) { settle(navigation, error) }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) {
    settle(navigation, error)
  }

  // A call of the page's bridge: answered for the board's own page only, as Electron's shell did; what
  // fails goes back as the shell says it, in its 界面语言.
  fileprivate func answer(_ message: WKScriptMessage) async -> (Any?, String?) {
    guard let host else { return (nil, nil) }
    let frame = message.frameInfo, origin = frame.securityOrigin
    guard PageBridge.allowed(ownWindow: message.webView === webView, mainFrame: frame.isMainFrame, scheme: origin.protocol, host: origin.host,
      port: origin.port, service: service)
    else { return (nil, host.words?.notAllowed ?? "") }
    let body = message.body as? [String: Any]
    guard let name = body?["method"] as? String, let call = PageBridge.calls[name] else { return (nil, host.words?.helperFault ?? "") }
    if call.byShell {
      switch call.method {
      case "print": return await printForPage(body?["value"] as? String)
      case "asPressed": return await pressForPage()
      default: return pasteForPage()
      }
    }
    do { return (try await host.bridge(call.method, value: call.sendsValue ? body?["value"] as? String : nil) ?? NSNull(), nil) } catch {
      return (nil, Shell.said(error))
    }
  }

  // The page's own 粘贴 (PageBridge.PasteGate): the system's paste into the page, as the menu's, when
  // the person has just clicked or pressed a key in it. Refused, the page says so in its own words.
  private func pasteForPage() -> (Any?, String?) {
    guard webView.pressedJustNow() else { return (nil, "The page's paste did not follow the person's click or key.") }
    NSApp.sendAction(NSSelectorFromString("paste:"), to: webView, from: nil)
    return (NSNull(), nil)
  }

  // What the page has ready and may do as the person's input only (PageBridge.pressed).
  private func pressForPage() async -> (Any?, String?) {
    do {
      _ = try await webView.callAsyncJavaScript(PageBridge.pressed, arguments: [:], contentWorld: .page)
      return (NSNull(), nil)
    } catch { return (nil, Shell.said(error)) }
  }

  // The page's print (PrintSheet): its print port's sheet printed from a page of the shell's own, the
  // system's print panel on this window; whether it was printed, as the person left the panel.
  private func printForPage(_ sheet: String?) async -> (Any?, String?) {
    guard let sheet else { return (nil, host?.words?.helperFault ?? "") }
    do { return (try await PrintSheet.print(sheet, title: webView.title ?? "", on: window), nil) } catch { return (nil, Shell.said(error)) }
  }

  // The page's process ended under it: the page loads again rather than stay blank.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

  private func settle(_ navigation: WKNavigation?, _ error: (any Error)?) {
    guard let navigation, let continuation = loading.removeValue(forKey: ObjectIdentifier(navigation)) else { return }
    // A load another one took the place of is not a failure: the other is the one that counts.
    if let error, (error as NSError).code != NSURLErrorCancelled { continuation.resume(throwing: error) } else { continuation.resume() }
  }
}

/// The bridge's messages, for the window that owns it (held weakly: the page's configuration keeps it).
@MainActor private final class BridgeHandler: NSObject, WKScriptMessageHandlerWithReply {
  weak var owner: CanvasWindow?

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
    await owner?.answer(message) ?? (nil, nil)
  }
}

/// The page's view: no menu of its own on a right click, as Electron gave none; the page shows its own.
/// It keeps the person's last click or key in the page, for the page's own 粘贴 (PageBridge.PasteGate),
/// and gives the menu's 复制 and 剪切 to the page as the person's (#635): the board's copy waits for
/// the board's service, and WebKit lets the page put it on the clipboard then only within a second of
/// the person's own input, which a menu's command is not, but a script the shell runs in the page is.
final class PageView: WKWebView {
  private var gate = PageBridge.PasteGate()

  override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) { menu.removeAllItems() }

  override func mouseDown(with event: NSEvent) { pressed(); super.mouseDown(with: event) }
  override func mouseUp(with event: NSEvent) { pressed(); super.mouseUp(with: event) }
  override func rightMouseDown(with event: NSEvent) { pressed(); super.rightMouseDown(with: event) }
  override func keyDown(with event: NSEvent) { pressed(); super.keyDown(with: event) }

  private func pressed() { gate.press(at: ProcessInfo.processInfo.systemUptime) }
  /// Whether the page's paste now is the person's; once for each press.
  func pressedJustNow() -> Bool { gate.allows(at: ProcessInfo.processInfo.systemUptime) }

  @objc(copy:) func copyByPage(_ sender: Any?) { byPage("copy", sender) }
  @objc(cut:) func cutByPage(_ sender: Any?) { byPage("cut", sender) }

  // The page's own copy or cut, which a board's shapes go by, and the page's text as the system's
  // would; a frame inside the page (an AI web frame) has the focus: the system's, which is the frame's.
  private func byPage(_ command: String, _ sender: Any?) {
    Task {
      let script = "if (document.activeElement?.tagName === 'IFRAME') return false; document.execCommand(command); return true"
      let done = try? await callAsyncJavaScript(script, arguments: ["command": command], contentWorld: .page)
      if done as? Bool != true { system(command, sender) }
    }
  }

  private func system(_ command: String, _ sender: Any?) {
    let selector = NSSelectorFromString("\(command):")
    guard let method = class_getInstanceMethod(WKWebView.self, selector) else { return }
    typealias Action = @convention(c) (AnyObject, Selector, Any?) -> Void
    unsafeBitCast(method_getImplementation(method), to: Action.self)(self, selector, sender)
  }
}

extension WKWebView {
  /// Electron's page zoom: level 0 is actual size, each menu step half a level, a level 20% more,
  /// within what Chromium allows (a quarter to five times).
  var zoomLevel: Double {
    get { log(pageZoom) / log(1.2) }
    set { pageZoom = min(max(pow(1.2, newValue), 0.25), 5) }
  }
}
