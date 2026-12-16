import AppKit
import ShellCore
import WebKit

@MainActor protocol LicenseHost: PageHost {
  func licensesClosed()
}

/// The notices window (desktop/license-window.mjs): read only, no scripts, nothing kept; only the
/// notices pages and the runtime licenses they link to; web links open in the browser. It shows the
/// notices in the shell's 界面语言, and in the new one where it stands when the language changes.
@MainActor final class LicenseWindow: NSObject, NSWindowDelegate, WKNavigationDelegate {
  private let licenses: Licenses
  private weak var host: (any LicenseHost)?
  private let window: NSWindow
  private let webView: WKWebView
  private let panels: WebPanels
  private var words: ShellWords?
  private var loading: CheckedContinuation<Void, any Error>?
  private var title: NSKeyValueObservation?

  init(licenses: Licenses, host: any LicenseHost) {
    self.licenses = licenses
    self.host = host
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.defaultWebpagePreferences.allowsContentJavaScript = false
    // Tab goes on to the notices' links, as in Electron's (#688).
    configuration.preferences.tabFocusesLinks = true
    webView = PageView(frame: .zero, configuration: configuration)
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 900, height: 720), styleMask: [.titled, .closable, .miniaturizable, .resizable],
      backing: .buffered, defer: false)
    panels = WebPanels(host: host)
    super.init()
    // Opens where Electron's did (#628).
    window.setFrame(WindowPlacement.centered(CGSize(width: 900, height: 720), on: NSScreen.screens.first?.frame ?? .zero), display: false)
    window.minSize = NSSize(width: 480, height: 360)
    window.isReleasedWhenClosed = false
    window.isRestorable = false
    window.tabbingMode = .disallowed
    window.contentView = webView
    window.delegate = self
    webView.navigationDelegate = self
    webView.uiDelegate = panels
    panels.window = window
    // As Electron's window, its title is the page's once the page has one.
    title = webView.observe(\.title) { [weak self] view, _ in
      MainActor.assumeIsolated {
        guard let self, let title = view.title, !title.isEmpty else { return }
        self.window.title = title
      }
    }
  }

  private var directory: URL { URL(filePath: licenses.directory, directoryHint: .isDirectory) }

  private func page(_ words: ShellWords) -> URL {
    directory.appending(path: licenses.pages[words.language] ?? licenses.pages["zh-cn"] ?? "index.html")
  }

  /// Opens the window, or brings it to the front, on the notices in `words`' language.
  func show(_ words: ShellWords) async throws {
    self.words = words
    if !window.isVisible { window.title = words.licensesTitle }
    do { try await load(page(words)) } catch {
      window.close()
      throw HelperError(words.licensesUnopenable)
    }
    #if DEBUG
    if ControlPort.enabled { return ControlPort.present(window) }
    #endif
    if Shell.behind { window.orderBack(nil) } else { window.makeKeyAndOrderFront(nil) }
  }

  /// Only while it shows the notices: the runtime's own license pages are in English either way.
  func relabel(_ words: ShellWords) {
    self.words = words
    guard window.isVisible, let shown = webView.url?.lastPathComponent, licenses.pages.values.contains(shown) else { return }
    Task { try? await load(page(words)) }
  }

  private func load(_ page: URL) async throws {
    loading?.resume()
    try await withCheckedThrowingContinuation { continuation in
      loading = continuation
      webView.loadFileURL(page, allowingReadAccessTo: directory)
    }
  }

  func windowWillClose(_ notification: Notification) {
    title = nil
    host?.licensesClosed()
  }

  @objc func hiCanvasReload(_ sender: Any?) { webView.reload() }
  @objc func hiCanvasActualSize(_ sender: Any?) { webView.zoomLevel = 0 }
  @objc func hiCanvasZoomIn(_ sender: Any?) { webView.zoomLevel += 0.5 }
  @objc func hiCanvasZoomOut(_ sender: Any?) { webView.zoomLevel -= 0.5 }
  @objc func hiCanvasFullScreen(_ sender: Any?) { window.toggleFullScreen(sender) }

  // Only the notices' own files; a web link opens in the browser (PagePolicy.notices).
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, preferences: WKWebpagePreferences)
    async -> (WKNavigationActionPolicy, WKWebpagePreferences)
  {
    let url = action.request.url
    let decision = await PagePolicy.notices(url: url) { [host] in await host?.verdict($0, origin: nil) }
    if decision == .outside, let url { panels.openOutside(url) }
    return (decision == .allow ? .allow : .cancel, preferences)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { settle(nil) }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) { settle(error) }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) { settle(error) }

  private func settle(_ error: (any Error)?) {
    guard let continuation = loading else { return }
    loading = nil
    // Leaving a page that is still loading reports that page as stopped; the notices load regardless.
    if let error, (error as NSError).code != NSURLErrorCancelled { continuation.resume(throwing: error) } else { continuation.resume() }
  }
}
