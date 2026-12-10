import AppKit
import ShellCore

/// The dialogs the helper asks the shell for (the Skill's, desktop/skill-setup.mjs), drawn as
/// Electron's dialog module drew them on the Mac: a sheet on `window` when it is showing (their
/// parent there), else a dialog of their own.
@MainActor enum ShellDialogs {
  /// dialog.showMessageBox: the index of the button pressed.
  static func message(_ options: MessageOptions, on window: NSWindow?) async -> Int {
    let alert = NSAlert()
    switch options.type {
    case "info": alert.alertStyle = .informational
    case "warning", "error": alert.alertStyle = .critical
    default: break
    }
    alert.messageText = options.message
    alert.informativeText = options.detail ?? ""
    for title in options.buttons { alert.addButton(withTitle: title.isEmpty ? "(empty)" : title) }
    let buttons = alert.buttons
    // Return presses the default button, drawn pressed as Electron drew it; Escape the cancelling one,
    // which the system puts last. As Electron's, one that is both is the cancelling one.
    if let id = options.defaultId, buttons.indices.contains(id) {
      buttons[id].highlight(true)
      buttons[0].keyEquivalent = ""
      buttons[id].keyEquivalent = "\r"
    }
    if let id = options.cancelId, buttons.count > 1, buttons.indices.contains(id) { buttons[id].keyEquivalent = "\u{1b}" }
    let response: NSApplication.ModalResponse
    if let window, window.isVisible {
      response = await withCheckedContinuation { done in alert.beginSheetModal(for: window) { done.resume(returning: $0) } }
    } else {
      response = alert.runModal()
    }
    return max(response.rawValue - NSApplication.ModalResponse.alertFirstButtonReturn.rawValue, 0)
  }

  /// dialog.showOpenDialog: the folders chosen, or nil when the person cancelled.
  static func folder(_ options: FolderOptions, on window: NSWindow?) async -> [String]? {
    let panel = NSOpenPanel()
    let properties = Set(options.properties ?? [])
    panel.canChooseDirectories = properties.contains("openDirectory")
    panel.canChooseFiles = properties.contains("openFile") || !properties.contains("openDirectory")
    panel.canCreateDirectories = properties.contains("createDirectory")
    panel.allowsMultipleSelection = properties.contains("multiSelections")
    panel.showsHiddenFiles = properties.contains("showHiddenFiles")
    if let title = options.title { panel.title = title }
    if let message = options.message { panel.message = message }
    if let label = options.buttonLabel, !label.isEmpty { panel.prompt = label }
    if let path = options.defaultPath, !path.isEmpty { panel.directoryURL = URL(filePath: path, directoryHint: .isDirectory) }
    return await choose(panel, on: window)?.map(\.path)
  }

  /// A save or open panel, a sheet on `window` when it is showing, else a dialog of its own: what the
  /// person chose (a save panel's one place), or nil when they cancelled.
  static func choose(_ panel: NSSavePanel, on window: NSWindow?) async -> [URL]? {
    #if DEBUG
    if ControlPort.enabled { return ControlPanels.chosen(panel) }
    #endif
    let response = if let window, window.isVisible { await panel.beginSheetModal(for: window) } else { panel.runModal() }
    guard response == .OK else { return nil }
    return (panel as? NSOpenPanel)?.urls ?? panel.url.map { [$0] }
  }
}
