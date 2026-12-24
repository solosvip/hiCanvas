#if DEBUG
import AppKit
import ShellCore

/// The checks' hand on what the shell asks the person over a page (#621). An alert (ShellDialogs,
/// WebPanels) shows as a sheet on the port's clear window, read by its words and buttons and answered by
/// pressing one. A save or open panel is never shown: the system draws it in a process of its own, where
/// the port can neither read nor press it, and what it answers would be its own folder (Downloads), not
/// the check's. It is told as an event of the port instead, with all it would show, and answered as the
/// check said beforehand; cancelled when the check said nothing. So is the system's print panel, and
/// nothing goes to a printer (PrintSheet).
@MainActor enum ControlPanels {
  private static var answers: [[String: Any]] = []

  /// The alert on the window, or nil when it shows none.
  static func alert(_ window: NSWindow) -> [String: Any]? {
    guard let sheet = window.attachedSheet else { return nil }
    let views = all(in: sheet.contentView)
    let texts = views.compactMap { $0 as? NSTextField }.filter { !$0.isEditable && !$0.isHidden && !$0.stringValue.isEmpty }
    let pressable = buttons(in: views)
    return ["texts": texts.map(\.stringValue), "buttons": pressable.map(\.title),
      "default": pressable.first { $0.keyEquivalent == "\r" }?.title ?? NSNull(),
      "cancel": pressable.first { $0.keyEquivalent == "\u{1b}" }?.title ?? NSNull()]
  }

  /// Presses the alert's button by its title, as a click does.
  static func press(_ window: NSWindow, _ title: String) throws {
    guard let sheet = window.attachedSheet, let button = buttons(in: all(in: sheet.contentView)).first(where: { $0.title == title })
    else { throw HelperError("No alert with a button \(title).") }
    // Also while the app waits to quit, in AppKit's own run loop mode, where a real click is taken too.
    ControlPort.fromRunLoop(in: [.common]) { button.performClick(nil) }
  }

  /// How the next panels are answered, one each in turn: `paths` what the panel chooses (whole paths:
  /// a save panel's one, where it saves), or `cancel`.
  static func expect(_ given: [[String: Any]]) throws {
    for answer in given where answer["cancel"] as? Bool != true {
      let paths = answer["paths"] as? [String] ?? []
      guard !paths.isEmpty, paths.allSatisfy({ $0.hasPrefix("/") }) else { throw HelperError("A panel is answered with whole paths.") }
    }
    answers += given
  }

  /// The panel the shell would have shown, told and answered as the check said.
  static func chosen(_ panel: NSSavePanel) -> [URL]? {
    let answer = answers.isEmpty ? ["cancel": true] : answers.removeFirst()
    var told: [String: Any] = ["event": "panel", "kind": panel is NSOpenPanel ? "open" : "save", "title": panel.title ?? "",
      "message": panel.message ?? "", "prompt": panel.prompt ?? "", "name": panel.nameFieldStringValue,
      "directory": panel.directoryURL?.path ?? NSNull(), "createsFolders": panel.canCreateDirectories, "answer": answer]
    if let open = panel as? NSOpenPanel {
      told["folders"] = open.canChooseDirectories
      told["files"] = open.canChooseFiles
      told["many"] = open.allowsMultipleSelection
    }
    ControlPort.tell(told)
    guard answer["cancel"] as? Bool != true, let paths = answer["paths"] as? [String] else { return nil }
    return paths.map { URL(filePath: $0) }
  }

  /// The board's print (PrintSheet), told as the system's print panel would show it and never shown:
  /// saved as a PDF where the check said (`paths`, the PDF's one), without the panel and never on a
  /// printer; else not printed at all, as the panel cancelled. Whether the print goes on.
  static func printing(_ operation: NSPrintOperation, on window: NSWindow) -> Bool {
    let answer = answers.isEmpty ? ["cancel": true] : answers.removeFirst()
    let info = operation.printInfo
    ControlPort.tell(["event": "panel", "kind": "print", "window": window.windowNumber, "title": operation.jobTitle ?? "",
      "panel": operation.showsPrintPanel, "paper": [Double(info.paperSize.width), Double(info.paperSize.height)],
      "orientation": info.orientation == .landscape ? "landscape" : "portrait", "answer": answer])
    guard answer["cancel"] as? Bool != true, let path = (answer["paths"] as? [String])?.first else { return false }
    info.jobDisposition = .save
    info.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = URL(filePath: path)
    operation.showsPrintPanel = false
    operation.showsProgressPanel = false
    return true
  }

  private static func all(in view: NSView?) -> [NSView] {
    guard let view else { return [] }
    return [view] + view.subviews.flatMap { all(in: $0) }
  }

  // An alert's buttons as they show; its hidden "do not show again" box is not one of them.
  private static func buttons(in views: [NSView]) -> [NSButton] {
    views.compactMap { $0 as? NSButton }.filter { !$0.isHidden && !$0.title.isEmpty }
  }
}
#endif
