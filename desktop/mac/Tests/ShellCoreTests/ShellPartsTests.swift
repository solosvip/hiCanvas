import Foundation
import Testing

@testable import ShellCore

@Suite struct ShellPartsTests {
  @Test func developingTheBundleNamesNodeTheRepositoryAndItsOwnFolders() throws {
    let resources = URL(filePath: "/Apps/hiCanvas.app/Contents/Resources")
    let json = #"{"node":"/opt/node/bin/node","appRoot":"/work/hiCanvas","environment":{"HICANVAS_PORT":"43238"}}"#
    let developing = try ShellPlaces.resolve(resources: resources) { $0.lastPathComponent == "shell.json" ? Data(json.utf8) : nil }
    #expect(developing.node.path == "/opt/node/bin/node")
    #expect(developing.helper.path == "/work/hiCanvas/desktop/helper.mjs")
    #expect(developing.environment == ["HICANVAS_PORT": "43238"])
    #expect(!developing.packed)
    let packed = try ShellPlaces.resolve(resources: resources) { _ in nil }
    #expect(packed == ShellPlaces(node: resources.appending(path: "node/bin/node"), appRoot: resources.appending(path: "app"), packed: true))
    #expect(throws: (any Error).self) { try ShellPlaces.resolve(resources: resources) { _ in Data("{".utf8) } }
  }

  @Test func oneShellHoldsTheLockOfItsFolderUntilItEnds() throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: "hicanvas-lock-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: folder) }
    let file = folder.appending(path: "shell.lock")
    // Only yes or no goes to #expect: a lock it is handed may be kept by it (Swift Testing keeps the
    // values it checks on some versions), and a lock kept is a lock held.
    var first = try InstanceLock.acquire(file)
    let held = first != nil
    let refused = try InstanceLock.acquire(file) == nil
    let other = try InstanceLock.acquire(folder.appending(path: "other/shell.lock")) != nil
    first = nil
    let again = try reacquired(file)
    #expect(held)
    #expect(refused)
    #expect(other)
    #expect(again)
  }

  @Test func theSameFolderHasTheSameStorageAndOthersTheirOwn() {
    let one = StoreIdentity.uuid(for: "/tmp/config")
    #expect(StoreIdentity.uuid(for: "/tmp/./config/") == one)
    #expect(StoreIdentity.uuid(for: "/tmp/other") != one)
    #expect(one.uuidString.dropFirst(14).first == "5")
    #expect(StoreIdentity.digest("/tmp/config").count == 64)
  }

  // The roles the Electron shell's menu uses (desktop/menu.mjs), each with what Electron gave it.
  @Test func everyRoleDoesWhatElectronsDid() {
    #expect(MenuRole.named("quit") == MenuRole("terminate:", "q"))
    #expect(MenuRole.named("redo") == MenuRole("redo:", "z", [.command, .shift]))
    #expect(MenuRole.named("hideOthers")?.modifiers == [.command, .option])
    #expect(MenuRole.named("togglefullscreen") == MenuRole("hiCanvasFullScreen:", "f", [.command, .control]))
    #expect(MenuRole.named("about")?.modifiers == [])
    #expect(MenuRole.named("services") == nil)
    // Electron's ⌘+ is on the = key and took ⌘= too (#621); the board's ⌘⇧V needs the system's paste
    // in WebKit (#635); no other role has another key.
    #expect(MenuRole.named("zoomIn") == MenuRole("hiCanvasZoomIn:", "+", hiddenKeys: ["="]))
    #expect(MenuRole.named("paste") == MenuRole("paste:", "v", hiddenKeys: ["V"]))
    #expect(MenuRole.roles.filter { !$0.value.hiddenKeys.isEmpty }.map(\.key).sorted() == ["paste", "zoomIn"])
  }

  // The lock taken again once its holder has let go. A program another test starts meanwhile in this
  // process (HelperProcessTests) is handed, for a moment, a copy of what the process has open, the lock
  // among them, and the lock goes when that copy does, before a millisecond is out (#636): so a while.
  private func reacquired(_ file: URL, within seconds: Double = 2) throws -> Bool {
    let end = Date().addingTimeInterval(seconds)
    repeat {
      if try InstanceLock.acquire(file) != nil { return true }
      Thread.sleep(forTimeInterval: 0.01)
    } while Date() < end
    return false
  }
}
