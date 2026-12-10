import Foundation

/// Where the shell finds the Node it runs its helper with and the app's own files.
///
/// While developing, the bundle that tools/swift-shell.mjs builds carries `shell.json` in its
/// resources: the computer's Node 24, the repository, and the environment that keeps the shell on
/// folders and a port of its own (never the person's boards). Packed (#620), the Node is the
/// bundle's own in `node/bin/node` and the app's files are in `app`, with no environment added.
public struct ShellPlaces: Equatable, Sendable {
  public let node: URL
  public let appRoot: URL
  public let environment: [String: String]
  /// Whether the shell runs from a packed app: its notices are in its resources then.
  public let packed: Bool

  public var helper: URL { appRoot.appending(path: "desktop/helper.mjs") }

  public init(node: URL, appRoot: URL, environment: [String: String] = [:], packed: Bool) {
    self.node = node
    self.appRoot = appRoot
    self.environment = environment
    self.packed = packed
  }

  private struct Developing: Decodable {
    let node: String
    let appRoot: String
    let environment: [String: String]?
  }

  /// The places for a bundle whose resources are at `resources`; `read` gives a file's bytes, or nil.
  public static func resolve(resources: URL, read: (URL) -> Data? = { try? Data(contentsOf: $0) }) throws -> ShellPlaces {
    guard let data = read(resources.appending(path: "shell.json")) else {
      return ShellPlaces(node: resources.appending(path: "node/bin/node"), appRoot: resources.appending(path: "app"), packed: true)
    }
    let developing = try JSONDecoder().decode(Developing.self, from: data)
    return ShellPlaces(node: URL(filePath: developing.node), appRoot: URL(filePath: developing.appRoot, directoryHint: .isDirectory),
      environment: developing.environment ?? [:], packed: false)
  }
}
