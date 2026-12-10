import Foundation

/// The Node helper (desktop/helper.mjs) as a process of the shell's own: started with `node`, the
/// shell's environment with `environment` over it; its standard output read into `connection`, its
/// standard error passed on to the shell's. `stop` closes its input, and it ends; what it started
/// (the background service) runs on. `onRequest` answers what the helper asks the shell; `onExit`
/// hears its exit code when it ends.
public final class HelperProcess: @unchecked Sendable {
  public let connection: HelperConnection
  private let process = Process()
  private let input = Pipe()

  public init(places: ShellPlaces, environment: [String: String], onEvent: @escaping @Sendable (String, Data) -> Void,
    onRequest: @escaping @Sendable (String, Data) async throws -> Data = { method, _ in throw HelperError("The shell does no \(method).") },
    onExit: @escaping @Sendable (Int32) -> Void) throws
  {
    // Writing to a helper that has gone must fail the request, not end the shell.
    signal(SIGPIPE, SIG_IGN)
    let writer = input.fileHandleForWriting
    connection = HelperConnection(send: { try writer.write(contentsOf: $0) }, onEvent: onEvent, onRequest: onRequest)
    let output = Pipe()
    process.executableURL = places.node
    process.arguments = [places.helper.path]
    process.currentDirectoryURL = places.appRoot
    process.environment = ProcessInfo.processInfo.environment.merging(environment) { _, own in own }
    process.standardInput = input
    process.standardOutput = output
    process.standardError = FileHandle.standardError
    output.fileHandleForReading.readabilityHandler = { [connection] handle in
      let data = handle.availableData
      if data.isEmpty { handle.readabilityHandler = nil } else { connection.receive(data) }
    }
    process.terminationHandler = { [connection] ended in
      connection.close(HelperError("The helper ended (\(ended.terminationStatus))."))
      onExit(ended.terminationStatus)
    }
    try process.run()
  }

  public func stop() {
    try? input.fileHandleForWriting.close()
  }
}
