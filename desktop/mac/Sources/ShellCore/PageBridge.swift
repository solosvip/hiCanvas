import Foundation

/// What the board's page may ask the shell through `window.hiCanvasDesktop`, as Electron's preload
/// gave it (the same names and answers): the computer's languages, given with
/// the bridge; the Skill's state, a folder chosen again and its instruction copied; the page's
/// 界面语言. Each call goes to the helper, by the method `calls` names for it; three Electron's had no
/// need of the shell answers itself: `paste` (PasteGate), `asPressed` (`pressed`), and `print`, the
/// page's print port's sheet printed from a page of the shell's own (#644), as the system's WebKit hears
/// nothing of a frame's print().
public enum PageBridge {
  public struct Call: Equatable, Sendable {
    public let method: String
    /// Whether the page's value goes with it (as the language).
    public let sendsValue: Bool
    /// Whether the shell answers it itself, not the helper.
    public let byShell: Bool

    init(method: String, sendsValue: Bool, byShell: Bool = false) {
      self.method = method
      self.sendsValue = sendsValue
      self.byShell = byShell
    }
  }

  public static let calls: [String: Call] = [
    "skillStatus": Call(method: "skill.status", sendsValue: false), "chooseSkillDirectory": Call(method: "skill.choose", sendsValue: false),
    "copySkillPrompt": Call(method: "skill.copy", sendsValue: false), "setLanguage": Call(method: "language", sendsValue: true),
    "paste": Call(method: "paste", sendsValue: false, byShell: true), "asPressed": Call(method: "asPressed", sendsValue: false, byShell: true),
    "print": Call(method: "print", sendsValue: true, byShell: true),
  ]

  /// The page's own 粘贴, from its menus (#635). WebKit gives a page what is on the clipboard only in
  /// the paste event of the system's paste (the menu's 粘贴, ⌘V), or after the person has said yes
  /// to its own 粘贴 button: the page asks the shell for the system's paste instead, which the shell
  /// does only as the person's, within a second of their last click or key in the page, once for
  /// each. The shell never reads the clipboard itself; the page gets it in the paste event, as from
  /// the menu.
  public struct PasteGate: Sendable {
    public static let within: Double = 1
    private var pressed: Double?

    public init() {}

    /// The person clicked or pressed a key in the page at `time` (seconds, the system's uptime).
    public mutating func press(at time: Double) { pressed = time }

    /// Whether a paste the page asks for at `time` is the person's: the press it follows is used up.
    public mutating func allows(at time: Double) -> Bool {
      defer { pressed = nil }
      guard let pressed, time >= pressed else { return false }
      return time - pressed <= Self.within
    }
  }

  /// Run in the page when it asks for `asPressed` (src/new-editor/as-pressed.js): what WebKit lets a page do as the
  /// person's input only, a copy, it refuses soon after the key, and a script of the shell's counts as such
  /// input (#835). The page does then what it has ready. It learns nothing by it that it could not read before: a
  /// paste stays behind its gate.
  public static let pressed = "window.dispatchEvent(new Event('hicanvas-pressed'))"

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
          paste: () => call('paste'),
          asPressed: () => call('asPressed'),
          print: sheet => call('print', sheet),
        }) })
      })()
      """
  }
}

/// What the page asks before it is left (save-guard.js, #907), in its own words and its two buttons';
/// none when it saved and has nothing to ask, or answered anything else.
public struct LeaveQuestion: Equatable, Sendable {
  public let message: String, leave: String, stay: String

  public init?(_ answer: Any?) {
    guard let said = answer as? [String: Any], let message = said["message"] as? String,
      let leave = said["leave"] as? String, let stay = said["stay"] as? String else { return nil }
    (self.message, self.leave, self.stay) = (message, leave, stay)
  }
}
