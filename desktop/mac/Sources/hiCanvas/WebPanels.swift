import AppKit
import ShellCore
import WebKit

/// What the page asks of the window beyond going places: new windows (web links go to the browser,
/// nothing opens in the app), the file picker, saving what it hands over as a file, its alert and
/// confirm boxes, and the camera or microphone (always refused, as Electron's permission handlers did).
@MainActor final class WebPanels: NSObject, WKUIDelegate, WKDownloadDelegate {
  weak var window: NSWindow?
  private weak var host: (any PageHost)?

  init(host: any PageHost) { self.host = host }

  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
    windowFeatures: WKWindowFeatures) -> WKWebView?
  {
    if let url = action.request.url { openOutside(url) }
    return nil
  }

  /// Opens `url` in the browser when the rules say it is a web address; anything else goes nowhere.
  func openOutside(_ url: URL) {
    Task {
      guard await host?.verdict(url, origin: nil)?.external == true else { return }
      NSWorkspace.shared.open(url)
    }
  }

  func webView(_ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin, initiatedBy frame: WKFrameInfo,
    type: WKMediaCaptureType) async -> WKPermissionDecision
  {
    .deny
  }

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.canChooseDirectories = parameters.allowsDirectories
    panel.canChooseFiles = true
    return await present(panel) == .OK ? panel.urls : nil
  }

  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
    _ = await ask(message, cancel: false)
  }

  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
    await ask(message, cancel: true)
  }

  // Electron gave pages no prompt box; nor does the shell.
  func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
    initiatedByFrame frame: WKFrameInfo) async -> String?
  {
    nil
  }

  private func ask(_ message: String, cancel: Bool) async -> Bool {
    let alert = NSAlert()
    alert.messageText = message
    if let words = host?.dialogWords {
      alert.addButton(withTitle: words.ok)
      if cancel { alert.addButton(withTitle: words.cancel) }
    }
    guard let window else { return alert.runModal() == .alertFirstButtonReturn }
    return await alert.beginSheetModal(for: window) == .alertFirstButtonReturn
  }

  // A file the page hands over is saved where the person says, as Chromium asks (Downloads first).
  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
    let panel = NSSavePanel()
    panel.nameFieldStringValue = suggestedFilename
    panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
    guard await present(panel) == .OK, let url = panel.url else { return nil }
    // The panel has asked whether to replace a file of that name; WebKit will not write over it.
    try? FileManager.default.removeItem(at: url)
    return url
  }

  private func present(_ panel: NSSavePanel) async -> NSApplication.ModalResponse {
    guard let window else { return panel.runModal() }
    return await panel.beginSheetModal(for: window)
  }
}
