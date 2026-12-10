import Foundation

/// One shell for each settings folder, as Electron's single instance lock kept it: the shell that
/// holds the lock file in the folder is the one, the next to start finds it held. The lock goes when
/// its holder ends, however it ends.
public final class InstanceLock: Sendable {
  private let descriptor: Int32

  private init(descriptor: Int32) { self.descriptor = descriptor }

  /// The lock at `file`, or nil when another holds it.
  public static func acquire(_ file: URL) throws -> InstanceLock? {
    try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
    let descriptor = open(file.path, O_RDWR | O_CREAT | O_CLOEXEC, 0o600)
    guard descriptor >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
    guard flock(descriptor, LOCK_EX | LOCK_NB) == 0 else {
      close(descriptor)
      return nil
    }
    return InstanceLock(descriptor: descriptor)
  }

  deinit { close(descriptor) }
}
