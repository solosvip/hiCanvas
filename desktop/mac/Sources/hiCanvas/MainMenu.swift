import AppKit
import ShellCore

/// The app's menu from the Electron shell's template (desktop/menu.mjs), in the 界面语言 the helper
/// said it in: each role does what Electron's did (MenuRole); an item whose `click` names a command
/// of the shell's sends it to `target`. As Electron's, every item shows ready whatever has the focus
/// (the system does not grey them by what could take them). 「AI 接入」 has no command until the
/// Skill moves to this shell (#619): it shows, greyed.
@MainActor enum MainMenu {
  static func build(_ entries: [MenuEntry], commands: [String: Selector], target: AnyObject) -> NSMenu {
    let bar = NSMenu()
    for entry in entries {
      let menu = NSMenu(title: entry.label ?? "")
      menu.autoenablesItems = false
      for item in entry.submenu ?? [] { menu.addItem(self.item(item, commands: commands, target: target)) }
      let top = NSMenuItem(title: entry.label ?? "", action: nil, keyEquivalent: "")
      top.submenu = menu
      bar.addItem(top)
    }
    return bar
  }

  private static func item(_ entry: MenuEntry, commands: [String: Selector], target: AnyObject) -> NSMenuItem {
    if entry.separator { return .separator() }
    let title = entry.label ?? ""
    if let click = entry.click {
      let item = NSMenuItem(title: title, action: commands[click], keyEquivalent: "")
      item.target = commands[click] == nil ? nil : target
      item.isEnabled = commands[click] != nil
      return item
    }
    guard let role = entry.role.flatMap(MenuRole.named) else {
      FileHandle.standardError.write(Data("hiCanvas shell: the menu has a role the shell does not know: \(entry.role ?? "")\n".utf8))
      return NSMenuItem(title: title, action: nil, keyEquivalent: "")
    }
    let item = NSMenuItem(title: title, action: NSSelectorFromString(role.selector), keyEquivalent: role.key)
    item.keyEquivalentModifierMask = modifiers(role.modifiers)
    return item
  }

  private static func modifiers(_ modifiers: MenuRole.Modifiers) -> NSEvent.ModifierFlags {
    var flags: NSEvent.ModifierFlags = []
    if modifiers.contains(.command) { flags.insert(.command) }
    if modifiers.contains(.shift) { flags.insert(.shift) }
    if modifiers.contains(.option) { flags.insert(.option) }
    if modifiers.contains(.control) { flags.insert(.control) }
    return flags
  }
}
