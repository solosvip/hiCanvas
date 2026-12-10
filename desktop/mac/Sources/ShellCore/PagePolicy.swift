import Foundation

/// What the shell's windows decide when their page goes somewhere (desktop/main.mjs, license-window.mjs).
public enum PageDecision: Equatable, Sendable {
  case allow
  case cancel
  case download
  /// Not here: in the browser, if the rules say it is a web address.
  case outside
}

public enum PagePolicy {
  /// The board's window: a link that saves a file is saved; its frames go where they go, as in
  /// Electron (only the window's own page was held); the page goes where the shell itself sent it,
  /// or where the rules allow from the page it is on (desktop/navigation.mjs); nowhere else, and
  /// nowhere when the rules cannot be asked.
  public static func canvas(download: Bool, mainFrame: Bool, url: URL?, permitted: URL?, isolation: isolated (any Actor)? = #isolation,
    verdict: (URL) async -> NavigationVerdict?) async -> PageDecision
  {
    if download { return .download }
    guard mainFrame, let url else { return .allow }
    if url == permitted { return .allow }
    return await verdict(url)?.canvas == true ? .allow : .cancel
  }

  /// The notices' window: only the notices' own files; anything else is for the browser.
  public static func notices(url: URL?, isolation: isolated (any Actor)? = #isolation, verdict: (URL) async -> NavigationVerdict?)
    async -> PageDecision
  {
    guard let url else { return .cancel }
    return await verdict(url)?.notice == true ? .allow : .outside
  }
}

/// A page's thrown error as WebKit hands it over ("Error: …"): the page's own sentence.
public enum PageError {
  public static func message(_ thrown: String) -> String {
    guard let range = thrown.range(of: #"^[A-Za-z]*Error: "#, options: .regularExpression) else { return thrown }
    return String(thrown[range.upperBound...])
  }
}
