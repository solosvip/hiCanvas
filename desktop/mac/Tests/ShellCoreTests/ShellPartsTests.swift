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
    var first = try InstanceLock.acquire(file)
    #expect(first != nil)
    #expect(try InstanceLock.acquire(file) == nil)
    #expect(try InstanceLock.acquire(folder.appending(path: "other/shell.lock")) != nil)
    first = nil
    #expect(try InstanceLock.acquire(file) != nil)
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
  }
}
