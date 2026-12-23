#if DEBUG
import AppKit
import ShellCore
import WebKit

/// The input the control port (#621) gives a page's view: what the system would send it for a mouse, a
/// wheel, a trackpad pinch, the keyboard and an input method, as the person's own to the page
/// (isTrusted). Mouse events go to the view itself: through the window, a click in a window of an app
/// that is not the active one would only bring it forward. Places are the page's CSS pixels from its
/// top left.
@MainActor enum ControlInput {
  /// The mouse buttons the port's presses hold. WebKit reads what a drag holds from the system
  /// (NSEvent.pressedMouseButtons), which knows only the real mouse: while the port is open, the
  /// system's answer is this, so the person's own mouse never reaches into a check.
  nonisolated(unsafe) static var held = 0

  static func install() {
    guard let system = class_getClassMethod(NSEvent.self, #selector(getter: NSEvent.pressedMouseButtons)),
      let port = class_getClassMethod(NSEvent.self, #selector(getter: NSEvent.controlPressedMouseButtons))
    else { return }
    method_exchangeImplementations(system, port)
  }

  static func perform(_ method: String, _ params: [String: Any], in view: WKWebView) throws {
    let point = try place(params, in: view), flags = modifiers(params["modifiers"] as? [String] ?? [])
    switch method {
    case "mouse": try mouse(params["type"] as? String ?? "", at: point, flags: flags, clicks: params["clickCount"] as? Int ?? 1, in: view)
    case "wheel": wheel(x: number(params["deltaX"]), y: number(params["deltaY"]), at: point, flags: flags, in: view)
    case "magnify": try magnify(number(params["amount"]), phase: params["phase"] as? String ?? "", at: point, in: view)
    case "ime": try compose(params, in: view)
    default: try key(params, flags: flags, in: view)
    }
  }

  // The left button: down, drag, up; or a move with none held.
  private static func mouse(_ type: String, at point: NSPoint, flags: NSEvent.ModifierFlags, clicks: Int, in view: WKWebView) throws {
    let kinds: [String: NSEvent.EventType] = ["down": .leftMouseDown, "drag": .leftMouseDragged, "up": .leftMouseUp, "move": .mouseMoved]
    guard let kind = kinds[type] else { throw HelperError("A mouse event is down, drag, up or move.") }
    held = type == "up" || type == "move" ? 0 : 1
    guard let event = NSEvent.mouseEvent(with: kind, location: point, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime,
      windowNumber: view.window?.windowNumber ?? 0, context: nil, eventNumber: 0, clickCount: type == "move" ? 0 : clicks,
      pressure: type == "up" || type == "move" ? 0 : 1)
    else { throw HelperError("The mouse event could not be made.") }
    switch kind {
    case .leftMouseDown: view.mouseDown(with: event)
    case .leftMouseDragged: view.mouseDragged(with: event)
    case .leftMouseUp: view.mouseUp(with: event)
    default: moved(event, over: view)
    }
  }

  /// Waits until the page has taken the mouse events sent so far. WebKit hands a page one mouse event at
  /// a time, the next only once the one before is taken, so a key pressed or a script run at once can get
  /// in before those still waiting (#780: once moves arrived too, ⌘W after a drag came before the
  /// button's release). Three seconds at most: a press that opens a dialog is not taken until answered.
  static func taken(by view: WKWebView) async {
    let after = NSSelectorFromString("_doAfterProcessingAllPendingMouseEvents:")
    guard view.responds(to: after) else { return }
    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      var waiting: CheckedContinuation<Void, Never>? = continuation
      let done: @MainActor () -> Void = { waiting?.resume(); waiting = nil }
      let block: @convention(block) () -> Void = { MainActor.assumeIsolated(done) }
      view.perform(after, with: unsafeBitCast(block, to: AnyObject.self))
      DispatchQueue.main.asyncAfter(deadline: .now() + 3) { MainActor.assumeIsolated(done) }
    }
  }

  // A move with no button held. WebKit hears it through the owner of its view's tracking area, not
  // through the view itself (#780): handed to the view, the page got none and showed no hover.
  private static func moved(_ event: NSEvent, over view: WKWebView) {
    let move = #selector(NSResponder.mouseMoved(with:))
    let owners = view.trackingAreas.filter { $0.options.contains(.mouseMoved) }.compactMap { $0.owner as? NSObject }
    for owner in owners where owner.responds(to: move) { owner.perform(move, with: event) }
    if owners.isEmpty { view.mouseMoved(with: event) }
  }

  // `x` and `y` as the page reads them (deltaX, deltaY): the system's wheel turns the other way.
  private static func wheel(x: Double, y: Double, at point: NSPoint, flags: NSEvent.ModifierFlags, in view: WKWebView) {
    guard let event = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(-y), wheel2: Int32(-x), wheel3: 0)
    else { return }
    event.flags = CGEventFlags(rawValue: UInt64(flags.rawValue))
    if let made = located(event, at: point) { view.scrollWheel(with: made) }
  }

  // A pinch as the trackpad sends it: a gesture of the zoom kind (fields 110 and 113, and its phase in
  // field 132 in the system's own numbers, as AppKit reads them), `amount` the change in scale.
  private static func magnify(_ amount: Double, phase: String, at point: NSPoint, in view: WKWebView) throws {
    let phases: [String: Int64] = ["begin": 1, "change": 2, "end": 4]
    guard let code = phases[phase], let event = CGEvent(source: nil), let gesture = CGEventType(rawValue: 29),
      let kind = CGEventField(rawValue: 110), let scale = CGEventField(rawValue: 113), let stage = CGEventField(rawValue: 132)
    else { throw HelperError("A pinch is begin, change or end.") }
    event.type = gesture
    event.setIntegerValueField(kind, value: 8)
    event.setDoubleValueField(scale, value: amount)
    event.setIntegerValueField(stage, value: code)
    guard let made = located(event, at: point), made.type == .magnify else { throw HelperError("The pinch could not be made.") }
    view.magnify(with: made)
  }

  // What an input method does in the page's view as the person types (the system's NSTextInputClient):
  // `mark` shows `text` not yet chosen, its `selected` part chosen within it; `insert` puts the chosen
  // `text` in its place; `unmark` keeps what is shown as it is.
  private static func compose(_ params: [String: Any], in view: WKWebView) throws {
    guard let client = (view as AnyObject) as? NSTextInputClient else { throw HelperError("The page's view takes no input method.") }
    let text = params["text"] as? String ?? "", nowhere = NSRange(location: NSNotFound, length: 0)
    switch params["type"] as? String {
    case "mark":
      let selected = params["selected"] as? [Int] ?? [text.utf16.count, 0]
      guard selected.count == 2 else { throw HelperError("selected is a place and a length.") }
      client.setMarkedText(text, selectedRange: NSRange(location: selected[0], length: selected[1]), replacementRange: nowhere)
    case "insert": client.insertText(text, replacementRange: nowhere)
    case "unmark": client.unmarkText()
    default: throw HelperError("An input method marks, inserts or unmarks.")
    }
  }

  // An event made from a system event belongs to no window: the place it has in one is read as its
  // place on the screen, so that is where it is put.
  private static func located(_ event: CGEvent, at point: NSPoint) -> NSEvent? {
    event.location = CGPoint(x: point.x, y: (NSScreen.screens.first?.frame.maxY ?? 0) - point.y)
    return NSEvent(cgEvent: event)
  }

  // A key as the system hands it to the key window: one with Command or Control is a key equivalent
  // first, the page's view's (which gives the page its go and sends what it leaves on to the app) and
  // then the menu's; else, or when none takes it, the key goes down to the view.
  private static func key(_ params: [String: Any], flags: NSEvent.ModifierFlags, in view: WKWebView) throws {
    let type = params["type"] as? String
    guard type == "down" || type == "up", let characters = params["key"] as? String, let code = params["code"] as? Int else {
      throw HelperError("A key is down or up, with its key and code.")
    }
    let plain = params["plain"] as? String ?? characters
    guard let event = NSEvent.keyEvent(with: type == "down" ? .keyDown : .keyUp, location: .zero, modifierFlags: flags,
      timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: view.window?.windowNumber ?? 0, context: nil, characters: characters,
      charactersIgnoringModifiers: plain, isARepeat: false, keyCode: UInt16(code))
    else { throw HelperError("The key event could not be made.") }
    guard let window = view.window else { return }
    if type == "down", !flags.isDisjoint(with: [.command, .control]) {
      if window.performKeyEquivalent(with: event) || NSApp.mainMenu?.performKeyEquivalent(with: event) == true { return }
    }
    window.sendEvent(event)
  }

  static func place(_ params: [String: Any], in view: WKWebView) throws -> NSPoint {
    if params["x"] == nil && params["y"] == nil { return .zero }
    guard let x = params["x"] as? NSNumber, let y = params["y"] as? NSNumber else { throw HelperError("A place is x and y.") }
    let zoom = view.pageZoom, down = y.doubleValue * zoom
    return view.convert(NSPoint(x: x.doubleValue * zoom, y: view.isFlipped ? down : view.bounds.height - down), to: nil)
  }

  private static func number(_ value: Any?) -> Double { (value as? NSNumber)?.doubleValue ?? 0 }

  private static let flagNames: [(String, NSEvent.ModifierFlags)] = [
    ("shift", .shift), ("control", .control), ("option", .option), ("command", .command), ("function", .function),
  ]

  static func modifiers(_ names: [String]) -> NSEvent.ModifierFlags {
    flagNames.reduce(into: []) { flags, entry in if names.contains(entry.0) { flags.insert(entry.1) } }
  }

  static func names(_ flags: NSEvent.ModifierFlags) -> [String] { flagNames.filter { flags.contains($0.1) }.map(\.0) }
}

extension NSEvent {
  @objc fileprivate class var controlPressedMouseButtons: Int { ControlInput.held }
}
#endif
