/// What an item of the Electron shell's menu (desktop/menu.mjs) does by its role, as Electron did it:
/// the action it sends (`selector`, to whichever window or view takes it) and its key. The roles
/// Electron did itself rather than by the system's action (reload, page zoom, full screen) send the
/// shell's own (`hiCanvas…:`), which the board's and the notices' windows take: the system would
/// otherwise put its own words on the full screen item, and the board is saved before reloading.
public struct MenuRole: Equatable, Sendable {
  public struct Modifiers: OptionSet, Equatable, Sendable {
    public let rawValue: Int
    public init(rawValue: Int) { self.rawValue = rawValue }
    public static let command = Modifiers(rawValue: 1)
    public static let shift = Modifiers(rawValue: 2)
    public static let option = Modifiers(rawValue: 4)
    public static let control = Modifiers(rawValue: 8)
  }

  public let selector: String
  public let key: String
  public let modifiers: Modifiers
  /// Keys that do the same with the same modifiers, not shown. Electron matched its keys by the key on
  /// the keyboard: Zoom In's ⌘+ is on the = key, and ⌘= (no Shift) zoomed in too (#621). The system's
  /// menu matches by the character typed, so ⌘= has an item of its own, hidden, as Safari's has. A
  /// capital letter is the key with Shift: Paste's "V" is ⌘⇧V, the board's paste as plain text, which
  /// the page took itself in Electron; in WebKit only the system's paste gives the page the clipboard (#635).
  public let hiddenKeys: [String]

  init(_ selector: String, _ key: String = "", _ modifiers: Modifiers = .command, hiddenKeys: [String] = []) {
    self.selector = selector
    self.key = key
    self.modifiers = key.isEmpty ? [] : modifiers
    self.hiddenKeys = hiddenKeys
  }

  public static func named(_ role: String) -> MenuRole? { roles[role] }

  static let roles: [String: MenuRole] = [
    "about": MenuRole("orderFrontStandardAboutPanel:"),
    "hide": MenuRole("hide:", "h"),
    "hideOthers": MenuRole("hideOtherApplications:", "h", [.command, .option]),
    "unhide": MenuRole("unhideAllApplications:"),
    "quit": MenuRole("terminate:", "q"),
    "undo": MenuRole("undo:", "z"),
    "redo": MenuRole("redo:", "z", [.command, .shift]),
    "cut": MenuRole("cut:", "x"),
    "copy": MenuRole("copy:", "c"),
    "paste": MenuRole("paste:", "v", hiddenKeys: ["V"]),
    "selectAll": MenuRole("selectAll:", "a"),
    "reload": MenuRole("hiCanvasReload:", "r"),
    "resetZoom": MenuRole("hiCanvasActualSize:", "0"),
    "zoomIn": MenuRole("hiCanvasZoomIn:", "+", hiddenKeys: ["="]),
    "zoomOut": MenuRole("hiCanvasZoomOut:", "-"),
    "togglefullscreen": MenuRole("hiCanvasFullScreen:", "f", [.command, .control]),
    "minimize": MenuRole("performMiniaturize:", "m"),
    "zoom": MenuRole("performZoom:"),
    "close": MenuRole("performClose:", "w"),
  ]
}
