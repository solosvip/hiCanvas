import AppKit

// The Swift shell (ADR 0025, #617): an app of its own, with the shell as its delegate.
MainActor.assumeIsolated {
  let app = NSApplication.shared
  let shell = Shell()
  app.delegate = shell
  #if DEBUG
  // Under the checks' control port (#621): no Dock icon, never the active app.
  app.setActivationPolicy(ControlPort.enabled ? .accessory : .regular)
  #else
  app.setActivationPolicy(.regular)
  #endif
  withExtendedLifetime(shell) { app.run() }
}
