import Foundation
import Synchronization

/// A failure on the helper's side, its message already said in the shell's 界面语言
/// (desktop/helper-protocol.mjs), or the helper being gone.
public struct HelperError: Error, Equatable, Sendable {
  public let message: String
  public init(_ message: String) { self.message = message }
}

/// No values to send with a request.
public struct NoParams: Encodable, Sendable {
  public init() {}
}

/// The shell's side of the conversation with its Node helper (desktop/helper-protocol.mjs): JSON, one
/// message a line. `request` writes { id, method, params } with `send` and waits for the line with
/// that id; a line with an `event` is the helper telling something of its own accord (`onEvent`); one
/// with a `method` is the helper asking the shell (`onRequest`, given the params' JSON, giving the
/// result's), answered the same way. What arrives from the helper is handed to `receive` as it
/// comes, in pieces of any size.
public final class HelperConnection: Sendable {
  private struct State {
    var buffer = Data()
    var next = 0
    var waiting: [Int: CheckedContinuation<Data, any Error>] = [:]
    var gone: HelperError?
  }

  private let state = Mutex(State())
  private let send: @Sendable (Data) throws -> Void
  private let onEvent: @Sendable (String, Data) -> Void
  private let onRequest: @Sendable (String, Data) async throws -> Data

  public init(send: @escaping @Sendable (Data) throws -> Void, onEvent: @escaping @Sendable (String, Data) -> Void = { _, _ in },
    onRequest: @escaping @Sendable (String, Data) async throws -> Data = { method, _ in throw HelperError("The shell does no \(method).") })
  {
    self.send = send
    self.onEvent = onEvent
    self.onRequest = onRequest
  }

  /// Asks the helper `method` and decodes its answer as `Answer`.
  public func request<Answer: Decodable>(_ method: String, _ params: some Encodable & Sendable = NoParams(), as _: Answer.Type = Answer.self)
    async throws -> Answer
  {
    try JSONDecoder().decode(Answer.self, from: try await answer(method, params))
  }

  /// The answer to `method` as the JSON the helper sent.
  public func answer(_ method: String, _ params: some Encodable & Sendable = NoParams()) async throws -> Data {
    try await withCheckedThrowingContinuation { continuation in
      let id = state.withLock { state -> Int? in
        guard state.gone == nil else { return nil }
        state.next += 1
        state.waiting[state.next] = continuation
        return state.next
      }
      guard let id else { return continuation.resume(throwing: state.withLock { $0.gone! }) }
      do { try send(try Self.line(Request(id: id, method: method, params: params))) } catch {
        state.withLock { $0.waiting.removeValue(forKey: id) }?.resume(throwing: error)
      }
    }
  }

  /// What came from the helper: each whole line is an answer or an event; the rest waits for more.
  public func receive(_ data: Data) {
    let lines = state.withLock { state -> [Data] in
      state.buffer.append(data)
      var lines: [Data] = []
      while let end = state.buffer.firstIndex(of: UInt8(ascii: "\n")) {
        lines.append(state.buffer[state.buffer.startIndex..<end])
        state.buffer.removeSubrange(state.buffer.startIndex...end)
      }
      return lines
    }
    for line in lines where !line.allSatisfy({ $0 == UInt8(ascii: " ") || $0 == UInt8(ascii: "\r") }) { handle(Data(line)) }
  }

  /// The helper has ended: what is waiting, and whatever is asked from now on, fails with `error`.
  public func close(_ error: HelperError) {
    let waiting = state.withLock { state -> [CheckedContinuation<Data, any Error>] in
      if state.gone == nil { state.gone = error }
      defer { state.waiting = [:] }
      return Array(state.waiting.values)
    }
    for continuation in waiting { continuation.resume(throwing: error) }
  }

  private func handle(_ line: Data) {
    guard let message = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else {
      return Self.complain("The helper sent what is not a message: \(String(decoding: line.prefix(80), as: UTF8.self))")
    }
    if let event = message["event"] as? String { return onEvent(event, line) }
    if let method = message["method"] as? String {
      guard let id = message["id"] as? Int else { return Self.complain("The helper asked \(method) without an id.") }
      let params = (try? JSONSerialization.data(withJSONObject: message["params"] ?? [String: Any](), options: .fragmentsAllowed)) ?? Data("{}".utf8)
      return reply(id, method, params)
    }
    guard let id = message["id"] as? Int else {
      // Only a fault in the shell's own lines gets an answer without an id.
      return Self.complain("The helper could not read a request: \((message["error"] as? [String: Any])?["message"] ?? "")")
    }
    guard let continuation = state.withLock({ $0.waiting.removeValue(forKey: id) }) else {
      return Self.complain("The helper answered \(id), which nobody asked.")
    }
    if let error = message["error"] as? [String: Any] {
      return continuation.resume(throwing: HelperError(error["message"] as? String ?? ""))
    }
    do { continuation.resume(returning: try JSONSerialization.data(withJSONObject: message["result"] ?? NSNull(), options: .fragmentsAllowed)) }
    catch { continuation.resume(throwing: error) }
  }

  // The shell's answer to what the helper asked: its result, or its failure's message.
  private func reply(_ id: Int, _ method: String, _ params: Data) {
    Task { [onRequest, send] in
      var answer: [String: Any] = ["id": id]
      do { answer["result"] = try JSONSerialization.jsonObject(with: try await onRequest(method, params), options: .fragmentsAllowed) } catch {
        answer["error"] = ["message": (error as? HelperError)?.message ?? error.localizedDescription]
      }
      guard let line = try? JSONSerialization.data(withJSONObject: answer, options: [.sortedKeys, .withoutEscapingSlashes]) else { return }
      try? send(line + Data("\n".utf8))
    }
  }

  private struct Request<Params: Encodable>: Encodable {
    let id: Int
    let method: String
    let params: Params
  }

  /// One message as the line written for it.
  public static func line(_ message: some Encodable) throws -> Data {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
    return try encoder.encode(message) + Data("\n".utf8)
  }

  private static func complain(_ text: String) {
    FileHandle.standardError.write(Data("hiCanvas shell: \(text)\n".utf8))
  }
}
