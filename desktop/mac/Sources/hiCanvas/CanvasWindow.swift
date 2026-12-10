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
}

/// The board's window (desktop/main.mjs showCanvas): the system's WebKit at the size Electron's window
/// had, every permission refused, only the board's own service's home page to go to, web links sent
/// to the browser, and closing only once the page has saved the board (window-navigation.mjs).
@MainActor final class CanvasWindow: NSObject, NSWindowDelegate, WKNavigationDelegate {
  let window: NSWindow
  let webView: WKWebView
  private weak var host: (any CanvasHost)?
  private let panels: WebPanels
  private(set) var savedForClose = false
  private var closing = false
  private var permitted: URL?
  private var loading: [ObjectIdentifier: CheckedContinuation<Void, any Error>] = [:]
  private var title: NSKeyValueObservation?

  init(host: any CanvasHost, store: WKWebsiteDataStore) {
    self.host = host
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = store
    configuration.preferences.isElementFullscreenEnabled = true
    configuration.mediaTypesRequiringUserActionForPlayback = []
    webView = PageView(frame: .zero, configuration: configuration)
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 940), styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered, defer: false)
    panels = WebPanels(host: host)
    super.init()
    // Electron's sizes are the whole window's, title bar included.
    window.setFrame(NSRect(x: 0, y: 0, width: 1440, height: 940), display: false)
    window.minSize = NSSize(width: 640, height: 480)
    window.center()
    window.title = "hiCanvas"
    window.isReleasedWhenClosed = false
    window.isRestorable = false
    window.tabbingMode = .disallowed
    window.contentView = webView
    window.delegate = self
    webView.navigationDelegate = self
    webView.uiDelegate = panels
    panels.window = window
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
  // (another page, or none loaded) has nothing to wait for.
  func saveBeforeLeaving() async throws {
    guard let url = webView.url, url.absoluteString != "about:blank" else { return }
    let script = "if (typeof window.hiCanvasPrepareNavigation === 'function') await window.hiCanvasPrepareNavigation(); return true"
    _ = try await webView.callAsyncJavaScript(script, contentWorld: .page)
  }

  /// Shows the window without taking the person away from what they are in; in front when the app is.
  func showInactive() {
    if window.isMiniaturized { window.deminiaturize(nil) }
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

  // The page's process ended under it: the page loads again rather than stay blank.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

  private func settle(_ navigation: WKNavigation?, _ error: (any Error)?) {
    guard let navigation, let continuation = loading.removeValue(forKey: ObjectIdentifier(navigation)) else { return }
    // A load another one took the place of is not a failure: the other is the one that counts.
    if let error, (error as NSError).code != NSURLErrorCancelled { continuation.resume(throwing: error) } else { continuation.resume() }
  }
}

/// The page's view: no menu of its own on a right click, as Electron gave none; the page shows its own.
final class PageView: WKWebView {
  override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) { menu.removeAllItems() }
}

extension WKWebView {
  /// Electron's page zoom: level 0 is actual size, each menu step half a level, a level 20% more,
  /// within what Chromium allows (a quarter to five times).
  var zoomLevel: Double {
    get { log(pageZoom) / log(1.2) }
    set { pageZoom = min(max(pow(1.2, newValue), 0.25), 5) }
  }
}
