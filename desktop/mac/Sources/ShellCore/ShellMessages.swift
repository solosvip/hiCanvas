import Foundation

// What the helper answers (desktop/helper-actions.mjs), as the shell reads it.

/// The shell's words in the 界面语言 now: its menu as the Electron shell's template has it
/// (desktop/menu.mjs), and what its own windows say.
public struct ShellWords: Decodable, Equatable, Sendable {
  public let language: String
  public let cannotOpen: String
  public let licensesTitle: String
  public let licensesUnopenable: String
  public let helperFault: String
  /// Said to a page that is not the board's own when it calls the bridge (PageBridge).
  public let notAllowed: String
  public let dialog: DialogWords
  public let menu: [MenuEntry]
}

/// The helper telling the shell its words again: the 界面语言 has changed.
public struct WordsEvent: Decodable, Equatable, Sendable {
  public let words: ShellWords
}

public struct DialogWords: Decodable, Equatable, Sendable {
  public let ok: String
  public let cancel: String
}

/// One item of the menu: a submenu, a separator, an item with a role (what the Electron shell's role
/// did) or one whose `click` names the shell's own command.
public struct MenuEntry: Decodable, Equatable, Sendable {
  public let label: String?
  public let role: String?
  public let click: String?
  public let type: String?
  public let submenu: [MenuEntry]?

  public var separator: Bool { type == "separator" }
}

/// Where the notices are, and their page in each 界面语言.
public struct Licenses: Decodable, Equatable, Sendable {
  public let directory: String
  public let pages: [String: String]
}

/// What the helper answers as the shell opens.
public struct ShellStart: Decodable, Equatable, Sendable {
  public let configDirectory: String
  public let baseUrl: String
  public let version: String
  public let licenses: Licenses
  public let words: ShellWords
}

public struct StartParams: Encodable, Sendable {
  public let systemLanguages: [String]
  public let resourcesPath: String?
  public init(systemLanguages: [String], resourcesPath: String?) {
    self.systemLanguages = systemLanguages
    self.resourcesPath = resourcesPath
  }
}

/// Where the window goes.
public struct CanvasTarget: Decodable, Equatable, Sendable {
  public let url: String
}

public struct CanvasParams: Encodable, Sendable {
  public let link: String?
  public init(link: String?) { self.link = link }
}

/// What the rules (desktop/navigation.mjs, desktop/license-window.mjs) say of an address: whether the
/// board's window may go there from `origin`, whether the notices window may show it, and whether
/// it is a web address to open in the browser.
public struct NavigationVerdict: Decodable, Equatable, Sendable {
  public let canvas: Bool
  public let notice: Bool
  public let external: Bool
}

public struct NavigationParams: Encodable, Sendable {
  public let url: String
  public let origin: String?
  public init(url: String, origin: String?) {
    self.url = url
    self.origin = origin
  }
}

// What the helper asks the shell (#619): the Skill's dialogs, as Electron's dialog module took them,
// and the clipboard.

/// dialog.showMessageBox's options.
public struct MessageOptions: Decodable, Equatable, Sendable {
  public let type: String?
  public let message: String
  public let detail: String?
  public let buttons: [String]
  public let defaultId: Int?
  public let cancelId: Int?
}

public struct MessageAnswer: Encodable, Equatable, Sendable {
  public let response: Int
  public init(response: Int) { self.response = response }
}

/// dialog.showOpenDialog's options.
public struct FolderOptions: Decodable, Equatable, Sendable {
  public let title: String?
  public let message: String?
  public let buttonLabel: String?
  public let defaultPath: String?
  public let properties: [String]?
}

public struct FolderAnswer: Encodable, Equatable, Sendable {
  public let canceled: Bool
  public let filePaths: [String]
  public init(canceled: Bool, filePaths: [String]) { (self.canceled, self.filePaths) = (canceled, filePaths) }
}

public struct ClipboardParams: Decodable, Equatable, Sendable {
  public let text: String
}

/// The page's 界面语言, as it tells it (setLanguage); none when what it gave is not a word.
public struct LanguageParams: Encodable, Sendable {
  public let value: String?
  public init(value: String?) { self.value = value }
}
