import Foundation

/// What the board's page may ask the shell through `window.hiCanvasDesktop`, as Electron's preload
/// gave it (desktop/preload.cjs, the same names and answers): the computer's languages, given with
/// the bridge; the Skill's state, a folder chosen again and its instruction copied; the page's
/// 界面语言. Each call goes to the helper, by the method `calls` names for it.
public enum PageBridge {
  public struct Call: Equatable, Sendable {
    public let method: String
    /// Whether the page's value goes with it (as the language).
    public let sendsValue: Bool
  }

  public static let calls: [String: Call] = [
    "skillStatus": Call(method: "skill.status", sendsValue: false), "chooseSkillDirectory": Call(method: "skill.choose", sendsValue: false),
    "copySkillPrompt": Call(method: "skill.copy", sendsValue: false), "setLanguage": Call(method: "language", sendsValue: true),
  ]

  /// Only the board's own page, as Electron allowed it: the main frame of the board's window, on the
  /// origin of the board's service. A frame inside it, or any other page, is refused.
  public static func allowed(ownWindow: Bool, mainFrame: Bool, scheme: String, host: String, port: Int, service: URL) -> Bool {
    guard ownWindow, mainFrame, let serviceScheme = service.scheme?.lowercased(), let serviceHost = service.host else { return false }
    // WebKit gives 0 for a scheme's own port.
    let ownPort = { (scheme: String) in scheme == "https" ? 443 : 80 }
    let bare = { (host: String) in host.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "[]")) }
    return scheme.lowercased() == serviceScheme && bare(host) == bare(serviceHost)
      && (port == 0 ? ownPort(scheme.lowercased()) : port) == (service.port ?? ownPort(serviceScheme))
  }

  /// The bridge as the page sees it, put in before the page's own scripts run, with the computer's
  /// preferred languages `systemLanguages` (the page starts its 界面语言 by them, #546).
  public static func script(systemLanguages: [String]) -> String {
    let languages = (try? String(decoding: JSONEncoder().encode(systemLanguages), as: UTF8.self)) ?? "[]"
    return """
      (() => {
        const handler = window.webkit?.messageHandlers?.hiCanvasDesktop
        if (!handler) return
        // The page shows only what the shell said, already in its 界面语言 (#546).
        const call = (method, value) => handler.postMessage({ method, value }).catch(error => {
          throw new Error(String(error?.message ?? error))
        })
        Object.defineProperty(window, 'hiCanvasDesktop', { enumerable: true, value: Object.freeze({
          systemLanguages: Object.freeze(\(languages)),
          skillStatus: () => call('skillStatus'),
          chooseSkillDirectory: () => call('chooseSkillDirectory'),
          copySkillPrompt: () => call('copySkillPrompt'),
          setLanguage: language => call('setLanguage', language),
        }) })
      })()
      """
  }
}
