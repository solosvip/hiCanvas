#if DEBUG
import AppKit
import ShellCore
import WebKit

/// The checks' hold on the shell (#621), in the development build only: `swift build` makes it, as
/// tools/swift-shell.mjs bundles it; the packed app's release build has none of it, which packing and
/// the cloud's Swift check make sure of (tools/shell-control.mjs). HICANVAS_SHELL_CONTROL=1 opens it.
/// Requests come on the shell's standard input and answers go out on its standard output, as the shell
/// and its Node helper talk (HelperConnection), the other way round: {"id", "method", "params"} answered
/// {"id", "result"} or {"id", "error": {"message"}}, and {"event"} of its own. Only the process that
/// started the shell can speak to it, and the shell quits (the board saved first, as on Quit) when that
/// process lets go of it.
///
/// While it is open the shell keeps out of the person's way: no Dock icon and never the active app
/// (main.swift), the pages' storage kept in memory, its errors told here rather than shown, and its
/// windows clear, letting clicks through, above the person's on every desktop; its clipboard is its own,
/// and a crash ends it quietly, with no report and nothing asked on the person's screen (ControlSystem).
/// Behind other windows WebKit counts a page hidden and runs none of its frames; clear at the front it
/// draws as for a window in sight, while the person sees nothing of it.
@MainActor enum ControlPort {
  static let enabled = ProcessInfo.processInfo.environment["HICANVAS_SHELL_CONTROL"] == "1"

  /// The window the port showed last: what the person would have in front.
  private(set) static weak var front: NSWindow?

  private nonisolated static let connection = HelperConnection(send: write, onRequest: { method, params in try await answer(method, params) })

  static func start() {
    ControlInput.install()
    ControlTarget.install()
    ControlSystem.install()
    FileHandle.standardInput.readabilityHandler = { input in
      let data = input.availableData
      if !data.isEmpty { return connection.receive(data) }
      input.readabilityHandler = nil
      Task { @MainActor in fromRunLoop { NSApp.terminate(nil) } }
    }
    send(["event": "ready", "pid": Int(getpid())])
  }

  /// How a window shows while the port is open.
  static func present(_ window: NSWindow) {
    window.alphaValue = 0
    window.isOpaque = false
    window.ignoresMouseEvents = true
    window.level = .floating
    window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    window.orderFrontRegardless()
    // As the system does for a window that becomes key: its view takes the keys.
    if window.firstResponder === window, let view = window.contentView { window.makeFirstResponder(view) }
    front = window
  }

  /// Done as an event's work is, from the run loop: quitting waits for the board to be saved in a run
  /// loop of its own, where work on the main queue (as a request's) would wait for it in turn. Work
  /// that must be done while it waits (a press on what it asks, #907) takes the common modes.
  static func fromRunLoop(in modes: [RunLoop.Mode] = [.default], _ work: @escaping @MainActor () -> Void) {
    RunLoop.main.perform(inModes: modes) { MainActor.assumeIsolated(work) }
  }

  /// A failure the shell would have shown in a dialog of its own.
  static func reported(_ text: String) { send(["event": "error", "text": text]) }

  /// An address the shell would have handed to the browser (WebPanels.openOutside), only told here.
  static func opened(_ url: URL) { send(["event": "open", "url": url.absoluteString]) }

  /// Something the shell did, told as an event of the port's own (ControlPanels).
  static func tell(_ event: [String: Any]) { send(event) }

  private static func send(_ event: [String: Any]) {
    guard let line = try? JSONSerialization.data(withJSONObject: event) else { return }
    write(line + Data("\n".utf8))
  }

  // One line after another, answers and events alike, however long: a line never cut into by another.
  private nonisolated static let output = DispatchQueue(label: "hiCanvas.control-port.output")
  private nonisolated static func write(_ line: Data) { output.sync { FileHandle.standardOutput.write(line) } }

  private static func answer(_ method: String, _ params: Data) async throws -> Data {
    let given = (try? JSONSerialization.jsonObject(with: params)) as? [String: Any] ?? [:]
    let result: Any
    do { result = try await perform(method, given) ?? NSNull() } catch let error as HelperError { throw error } catch { throw HelperError("\(error)") }
    // Checked inside a list, so that a lone string or number counts as well.
    guard JSONSerialization.isValidJSONObject([result]) else { throw HelperError("The answer to \(method) is not JSON.") }
    return try JSONSerialization.data(withJSONObject: result, options: .fragmentsAllowed)
  }

  private static func perform(_ method: String, _ params: [String: Any]) async throws -> Any? {
    switch method {
    case "windows": return NSApp.windows.filter(\.isVisible).map(describe)
    case "screens": return NSScreen.screens.map { ["frame": place($0.frame), "scale": Double($0.backingScaleFactor)] }
    case "evaluate":
      guard let script = params["script"] as? String else { throw HelperError("evaluate needs a script.") }
      return try await webView(params).callAsyncJavaScript(script, arguments: params["args"] as? [String: Any] ?? [:], contentWorld: .page)
    case "snapshot": return try await snapshot(webView(params))
    // For a check that reads the window as the screen has it (tools/renderer-preview/shell-sharp-check.mjs), which a
    // clear window does not show. Asked for in the cloud only, where nobody sits at the screen.
    case "window.showOpaque": try window(params).alphaValue = 1
    case "menu": return NSApp.mainMenu.map(tree) ?? []
    case "menu.perform": try performMenu(params["path"] as? [String] ?? [])
    case "close":
      let window = try window(params)
      fromRunLoop { window.performClose(nil) }
    case "quit": fromRunLoop { NSApp.terminate(nil) }
    case "mouse", "wheel", "magnify", "key", "ime": try ControlInput.perform(method, params, in: webView(params))
    // The window may be gone by now: a press that closed it.
    case "mouse.taken": if let view = try? webView(params) { await ControlInput.taken(by: view) }
    case "drop":
      let view = try webView(params)
      try await ControlDrag.drop(params["paths"] as? [String] ?? [], at: ControlInput.place(params, in: view), in: view)
    case "alert": return try ControlPanels.alert(window(params)) ?? NSNull()
    case "alert.press": try ControlPanels.press(window(params), params["button"] as? String ?? "")
    case "panels.expect": try ControlPanels.expect(params["answers"] as? [[String: Any]] ?? [])
    case "clipboard": return try ControlSystem.read()
    case "clipboard.write": try ControlSystem.put(params)
    // Ends the shell as a crash would, for the check to see it end quietly (ControlSystem).
    case "crash": fromRunLoop { fatalError("The control port was asked to crash.") }
    default: throw HelperError("The control port does no \(method).")
    }
    return nil
  }

  // A window by its number, or the board's or the notices' by name ("canvas", "licenses").
  static func window(_ params: [String: Any]) throws -> NSWindow {
    let wanted = params["window"] ?? "canvas"
    let found = NSApp.windows.first { window in
      if let number = wanted as? Int { return window.windowNumber == number }
      return window.isVisible && kind(window) == wanted as? String
    }
    guard let found else { throw HelperError("No window \(wanted).") }
    return found
  }

  private static func webView(_ params: [String: Any]) throws -> WKWebView {
    guard let view = try window(params).contentView as? WKWebView else { throw HelperError("That window shows no page.") }
    return view
  }

  private static func kind(_ window: NSWindow) -> String {
    window.delegate is CanvasWindow ? "canvas" : window.delegate is LicenseWindow ? "licenses" : "other"
  }

  // A frame counted from the main screen's top left, as Electron and the checks count it.
  private static func place(_ frame: NSRect) -> [Double] {
    let top = NSScreen.screens.first?.frame.maxY ?? 0
    return [frame.minX, top - frame.maxY, frame.width, frame.height].map(Double.init)
  }

  private static func describe(_ window: NSWindow) -> [String: Any] {
    var entry: [String: Any] = ["id": window.windowNumber, "kind": kind(window), "title": window.title, "frame": place(window.frame)]
    // Whether the system counts it in sight: WebKit draws nothing of a page in one that is not.
    entry["inSight"] = window.occlusionState.contains(.visible)
    if let view = window.contentView as? WKWebView {
      entry["url"] = view.url?.absoluteString ?? NSNull()
      entry["zoom"] = Double(view.pageZoom)
    }
    return entry
  }

  // The page as WebKit draws it, whether or not it shows on a screen: a PNG at the screen's scale.
  private static func snapshot(_ view: WKWebView) async throws -> [String: Any] {
    let configuration = WKSnapshotConfiguration()
    configuration.afterScreenUpdates = true
    let image = try await view.takeSnapshot(configuration: configuration)
    guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
      let png = bitmap.representation(using: .png, properties: [:])
    else { throw HelperError("The snapshot could not be made a PNG.") }
    return ["png": png.base64EncodedString(), "width": bitmap.pixelsWide, "height": bitmap.pixelsHigh]
  }

  // Each item enabled or greyed as the system has just worked out for the key window.
  private static func tree(_ menu: NSMenu) -> [[String: Any]] {
    menu.update()
    return menu.items.map { item in
      if item.isSeparatorItem { return ["separator": true] }
      var entry: [String: Any] = ["title": item.title, "enabled": item.isEnabled, "key": item.keyEquivalent,
        "modifiers": ControlInput.names(item.keyEquivalentModifierMask), "action": item.action.map(NSStringFromSelector) ?? NSNull(),
        "hidden": item.isHidden, "alternate": item.isAlternate]
      if let submenu = item.submenu { entry["items"] = tree(submenu) }
      return entry
    }
  }

  // An item of the menu bar, by its titles, chosen as the person would with the port's window in front
  // (ControlTarget): the menu checks it and sends its action as for a click.
  private static func performMenu(_ path: [String]) throws {
    guard path.count == 2, let menu = NSApp.mainMenu?.items.first(where: { $0.title == path[0] })?.submenu,
      let index = menu.items.firstIndex(where: { $0.title == path[1] })
    else { throw HelperError("No menu item \(path).") }
    menu.update()
    guard menu.items[index].isEnabled else { throw HelperError("The menu item \(path) is greyed.") }
    fromRunLoop { menu.performActionForItem(at: index) }
  }
}

#endif
