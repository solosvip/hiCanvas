import CryptoKit
import Foundation

/// What a second shell for the same settings folder hands the first before it ends (Electron's
/// second-instance): the `hicanvas:` link it was started with, or none, to bring the board forward.
/// The message is for the shells of that folder only; whatever link it carries is checked again by
/// the one that opens it, as every link is.
public enum OtherShell {
  static func name(_ configDirectory: String) -> Notification.Name {
    Notification.Name("hiCanvas.shell.another." + StoreIdentity.digest(configDirectory))
  }

  public static func tell(_ configDirectory: String, link: String?) {
    let info: [String: String]? = link.map { ["link": $0] }
    DistributedNotificationCenter.default().postNotificationName(name(configDirectory), object: nil, userInfo: info, deliverImmediately: true)
  }

  /// `heard` hears each other shell's link, on the main thread, for as long as the shell runs.
  public static func listen(_ configDirectory: String, _ heard: @escaping @MainActor @Sendable (String?) -> Void) {
    DistributedNotificationCenter.default().addObserver(forName: name(configDirectory), object: nil, queue: .main) { note in
      let link = note.userInfo?["link"] as? String
      MainActor.assumeIsolated { heard(link) }
    }
  }
}

/// Names that stand for a settings folder: the same folder, the same name, without its path.
public enum StoreIdentity {
  public static func digest(_ directory: String) -> String {
    SHA256.hash(data: Data(URL(filePath: directory).standardizedFileURL.path.utf8)).map { String(format: "%02x", $0) }.joined()
  }

  /// The identity of the page's storage for the folder (WKWebsiteDataStore(forIdentifier:)).
  public static func uuid(for directory: String) -> UUID {
    var bytes = Array(SHA256.hash(data: Data(URL(filePath: directory).standardizedFileURL.path.utf8)).prefix(16))
    bytes[6] = (bytes[6] & 0x0F) | 0x50
    bytes[8] = (bytes[8] & 0x3F) | 0x80
    return UUID(uuid: (bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
      bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]))
  }
}
