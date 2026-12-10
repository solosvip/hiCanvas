import AppKit
import ShellCore
import WebKit

/// The board's print (#644). The system's WebKit tells a window nothing of its page's own print(), so
/// the page's print port (src/new-editor/print.js) hands the shell the sheet it made instead, the
/// picture inside: the shell lays it out in a page of its own, out of sight, and prints that with the
/// system's print panel on the board's window, as Electron printed the port's frame. Saving it as a
/// PDF is the panel's own. Public WebKit only: `printOperation(with:)` on a view the shell made.
@MainActor final class PrintSheet: NSObject, WKNavigationDelegate {
  private let view: WKWebView
  private var loading: CheckedContinuation<Void, any Error>?
  private var printing: CheckedContinuation<Bool, Never>?

  private init(size: NSSize) {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.defaultWebpagePreferences.allowsContentJavaScript = false
    view = WKWebView(frame: NSRect(origin: .zero, size: size), configuration: configuration)
    super.init()
    view.navigationDelegate = self
  }

  /// Prints `sheet`, the print port's page whole, as `title`, on `window`: whether it was printed
  /// (or saved), not cancelled.
  static func print(_ sheet: String, title: String, on window: NSWindow) async throws -> Bool {
    let info = (NSPrintInfo.shared.copy() as? NSPrintInfo) ?? NSPrintInfo()
    // The sheet keeps its own 10 mm inside the paper (print.js), as Electron's did, all on one page.
    info.topMargin = 0
    info.bottomMargin = 0
    info.leftMargin = 0
    info.rightMargin = 0
    let page = PrintSheet(size: info.paperSize)
    try await page.load(sheet)
    return await page.run(info, title: title, on: window)
  }

  private func load(_ sheet: String) async throws {
    try await withCheckedThrowingContinuation { (done: CheckedContinuation<Void, any Error>) in
      loading = done
      view.loadHTMLString(sheet, baseURL: nil)
    }
  }

  private func run(_ info: NSPrintInfo, title: String, on window: NSWindow) async -> Bool {
    let operation = view.printOperation(with: info)
    operation.jobTitle = title
    operation.showsPrintPanel = true
    operation.showsProgressPanel = true
    // WebKit's operation draws nothing from a view it was given no size for.
    operation.view?.frame = view.bounds
    #if DEBUG
    if ControlPort.enabled, !ControlPanels.printing(operation, on: window) { return false }
    #endif
    return await withCheckedContinuation { done in
      printing = done
      operation.runModal(for: window, delegate: self, didRun: #selector(printed(_:success:contextInfo:)), contextInfo: nil)
    }
  }

  @objc private func printed(_ operation: NSPrintOperation, success: Bool, contextInfo: UnsafeMutableRawPointer?) {
    printing?.resume(returning: success)
    printing = nil
  }

  // Only the sheet itself: it has no scripts, and nothing in it goes anywhere.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
    action.request.url?.absoluteString == "about:blank" ? .allow : .cancel
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { settle(nil) }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) { settle(error) }
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) { settle(error) }

  private func settle(_ error: (any Error)?) {
    if let error { loading?.resume(throwing: error) } else { loading?.resume() }
    loading = nil
  }
}
