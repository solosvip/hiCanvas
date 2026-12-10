import AppKit

// The Swift shell (ADR 0025, #617): an app of its own, with the shell as its delegate.
MainActor.assumeIsolated {
  let app = NSApplication.shared
  let shell = Shell()
  app.delegate = shell
  app.setActivationPolicy(.regular)
  withExtendedLifetime(shell) { app.run() }
}
