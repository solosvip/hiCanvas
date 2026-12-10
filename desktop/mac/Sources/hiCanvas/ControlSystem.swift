#if DEBUG
import AppKit
import ShellCore

/// What the shell shares with the rest of the computer, kept apart while the control port (#621) is
/// open, so that a check touches nothing of the person's and puts nothing on their screen.
@MainActor enum ControlSystem {
  /// The clipboard: the system's own, the one every app copies to, is for this shell a private one,
  /// which WebKit then copies to and pastes from as well. Let go when the shell quits; after a kill the
  /// system keeps it, small, until the person logs out.
  nonisolated static let clipboard = NSPasteboard.Name("hiCanvas.control-port.\(getpid())")

  static func install() {
    // NSPasteboard(name:) is the system's pasteboardWithName:, and NSPasteboard.general its generalPasteboard.
    exchange(NSSelectorFromString("pasteboardWithName:"), #selector(NSPasteboard.controlNamed(_:)))
    exchange(#selector(getter: NSPasteboard.general), #selector(NSPasteboard.controlGeneral))
    NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: nil) { _ in
      NSPasteboard(name: clipboard).releaseGlobally()
    }
    endQuietly()
  }

  /// What is on the shell's clipboard: each kind it holds, its text and its HTML.
  static func read() throws -> [String: Any] {
    let board = try own()
    return [
      "name": board.name.rawValue, "types": board.types?.map(\.rawValue) ?? [],
      "text": board.string(forType: .string) ?? NSNull(), "html": board.string(forType: .html) ?? NSNull(),
    ]
  }

  static func put(_ text: String) throws {
    let board = try own()
    board.clearContents()
    board.setString(text, forType: .string)
  }

  // Nothing is read from or put on a clipboard that is not the shell's own.
  private static func own() throws -> NSPasteboard {
    guard NSPasteboard.general.name == clipboard, NSPasteboard(name: .general).name == clipboard else {
      throw HelperError("The shell's clipboard is not its own: it is left alone.")
    }
    return NSPasteboard.general
  }

  private static func exchange(_ system: Selector, _ port: Selector) {
    guard let one = class_getClassMethod(NSPasteboard.self, system), let other = class_getClassMethod(NSPasteboard.self, port) else { return }
    method_exchangeImplementations(one, other)
  }

  /// A crash ends the shell at once with 128 and the signal's number, as a shell's exit says it, and a
  /// line on its standard error. Ended so it has not crashed for the system, which then neither keeps a
  /// report nor asks on the person's screen whether to reopen it.
  private static func endQuietly() {
    let size = Int(MINSIGSTKSZ) * 4
    var stack = stack_t(ss_sp: UnsafeMutableRawPointer.allocate(byteCount: size, alignment: 16), ss_size: size, ss_flags: 0)
    sigaltstack(&stack, nil)
    for signal in [SIGSEGV, SIGBUS, SIGILL, SIGTRAP, SIGABRT, SIGFPE, SIGSYS] {
      var action = sigaction()
      // Only what is safe in a signal handler: a write and _exit.
      action.__sigaction_u.__sa_handler = { signal in
        let line = "hiCanvas shell: crashed under the control port\n"
        _ = line.withCString { write(2, $0, strlen($0)) }
        _exit(128 + signal)
      }
      action.sa_flags = SA_ONSTACK
      sigaction(signal, &action, nil)
    }
  }
}

extension NSPasteboard {
  // Exchanged with the system's: the calls inside are the system's own.
  @objc fileprivate class func controlNamed(_ name: NSPasteboard.Name) -> NSPasteboard {
    controlNamed(name == .general ? ControlSystem.clipboard : name)
  }

  // By name, which the exchanged pasteboardWithName: turns into the shell's own.
  @objc fileprivate class func controlGeneral() -> NSPasteboard { NSPasteboard(name: .general) }
}
#endif
