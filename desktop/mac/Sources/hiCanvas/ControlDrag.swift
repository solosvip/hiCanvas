#if DEBUG
import AppKit
import ShellCore
import WebKit

/// Files dragged from the Finder onto a page, for the control port (#621): what the system hands the
/// page's view for a drag, the files on a pasteboard of the drag's own (never the person's clipboard).
/// The drag enters and moves until the page has said what it would do with it, as WebKit answers
/// only once its page has seen the move, then drops there.
@MainActor enum ControlDrag {
  static func drop(_ paths: [String], at point: NSPoint, in view: WKWebView) async throws {
    guard !paths.isEmpty, paths.allSatisfy({ $0.hasPrefix("/") && FileManager.default.fileExists(atPath: $0) }) else {
      throw HelperError("A drop is files that are there, by their whole paths.")
    }
    let urls = paths.map { URL(fileURLWithPath: $0) }
    let board = NSPasteboard(name: NSPasteboard.Name("hiCanvas.control-drag.\(getpid())"))
    board.clearContents()
    board.writeObjects(urls as [NSURL])
    // The Finder's own list of the files' paths, which WebKit reads them by.
    board.setPropertyList(paths, forType: NSPasteboard.PasteboardType("NSFilenamesPboardType"))
    let drag = Dragged(board: board, urls: urls, at: point, in: view.window)
    _ = view.draggingEntered(drag)
    var operation: NSDragOperation = []
    for _ in 0..<50 where operation.isEmpty {
      try await Task.sleep(for: .milliseconds(40))
      operation = view.draggingUpdated(drag)
    }
    guard !operation.isEmpty else {
      view.draggingExited(drag)
      throw HelperError("The page did not take the drag.")
    }
    guard view.prepareForDragOperation(drag), view.performDragOperation(drag) else { throw HelperError("The page did not take the drop.") }
    view.concludeDragOperation(drag)
  }
}

/// A drag as the system describes it to the view it is over.
@MainActor private final class Dragged: NSObject, @preconcurrency NSDraggingInfo {
  let draggingPasteboard: NSPasteboard
  let draggingLocation: NSPoint
  let draggingDestinationWindow: NSWindow?
  private let urls: [URL]
  var draggingFormation: NSDraggingFormation = .default
  var animatesToDestination = false
  var numberOfValidItemsForDrop: Int

  init(board: NSPasteboard, urls: [URL], at point: NSPoint, in window: NSWindow?) {
    draggingPasteboard = board
    draggingLocation = point
    draggingDestinationWindow = window
    self.urls = urls
    numberOfValidItemsForDrop = urls.count
  }

  // What the Finder offers for a file.
  var draggingSourceOperationMask: NSDragOperation { [.copy, .link, .generic] }
  var draggedImageLocation: NSPoint { draggingLocation }
  var draggedImage: NSImage? { nil }
  var draggingSource: Any? { nil }
  var draggingSequenceNumber: Int { 1 }
  var springLoadingHighlight: NSSpringLoadingHighlight { .none }
  func slideDraggedImage(to screenPoint: NSPoint) {}
  func resetSpringLoading() {}

  func enumerateDraggingItems(options enumOpts: NSDraggingItemEnumerationOptions = [], for view: NSView?, classes classArray: [AnyClass],
    searchOptions: [NSPasteboard.ReadingOptionKey: Any] = [:], using block: (NSDraggingItem, Int, UnsafeMutablePointer<ObjCBool>) -> Void)
  {
    var stop = ObjCBool(false)
    for (index, url) in urls.enumerated() where !stop.boolValue {
      block(NSDraggingItem(pasteboardWriter: url as NSURL), index, &stop)
    }
  }
}
#endif
