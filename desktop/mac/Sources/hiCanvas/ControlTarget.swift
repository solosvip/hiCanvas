#if DEBUG
import AppKit

/// The key window while the control port (#621) is open. The port's shell is never the active app, so
/// the system has no key or main window for it, and a menu item or a shortcut the page leaves to the
/// menu finds no one to take it: the menu counts the item greyed. While the system has none, the window
/// the port showed last is the key and main window, as it would be in front of the person.
@MainActor enum ControlTarget {
  static func install() {
    exchange(#selector(getter: NSApplication.keyWindow), #selector(NSApplication.controlKeyWindow))
    exchange(#selector(getter: NSApplication.mainWindow), #selector(NSApplication.controlMainWindow))
  }

  private static func exchange(_ system: Selector, _ port: Selector) {
    guard let one = class_getInstanceMethod(NSApplication.self, system), let other = class_getInstanceMethod(NSApplication.self, port) else { return }
    method_exchangeImplementations(one, other)
  }
}

extension NSApplication {
  // Exchanged with the system's: the call inside is the system's own.
  @objc fileprivate func controlKeyWindow() -> NSWindow? { controlKeyWindow() ?? MainActor.assumeIsolated { ControlPort.front } }
  @objc fileprivate func controlMainWindow() -> NSWindow? { controlMainWindow() ?? MainActor.assumeIsolated { ControlPort.front } }
}
#endif
