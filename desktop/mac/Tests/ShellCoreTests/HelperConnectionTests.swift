import Foundation
import Synchronization
import Testing

@testable import ShellCore

// The shell's side of the helper's lines (desktop/helper-protocol.mjs is the other).
@Suite struct HelperConnectionTests {
  /// What a test keeps: lines, and whether sending fails.
  final class Log: Sendable {
    private let lines = Mutex<[String]>([])
    private let broken = Mutex(false)
    func add(_ line: String) { lines.withLock { $0.append(line) } }
    var all: [String] { lines.withLock { $0 } }
    var failing: Bool {
      get { broken.withLock { $0 } }
      set { broken.withLock { $0 = newValue } }
    }
  }

  /// A connection whose sent lines and heard events are kept.
  struct Wire {
    let sent = Log()
    let events = Log()
    let connection: HelperConnection
    init() {
      let (sent, events) = (self.sent, self.events)
      connection = HelperConnection(
        send: { data in
          if sent.failing { throw HelperError("pipe closed") }
          sent.add(String(decoding: data, as: UTF8.self))
        },
        onEvent: { name, data in events.add(name + " " + String(decoding: data, as: UTF8.self)) })
    }
  }

  struct Answer: Decodable, Equatable { let n: Int }
  struct Params: Encodable, Sendable { let link: String? }

  @Test func answersFindTheirRequestsInWhateverPiecesAndOrderTheyCome() async throws {
    let wire = Wire()
    let connection = wire.connection
    async let first = connection.request("one", Params(link: "hicanvas://open?url=http://127.0.0.1:1/"), as: Answer.self)
    async let second = connection.request("two", as: Answer.self)
    try await waitFor { wire.sent.all.count == 2 }
    // Numbered as they reach the connection: which of the two, sent at once, comes first is not fixed (#636).
    let sent = wire.sent.all
    let one = #""method":"one","params":{"link":"hicanvas://open?url=http://127.0.0.1:1/"}}"# + "\n"
    let two = #""method":"two","params":{}}"# + "\n"
    let (oneID, twoID) = sent.contains(#"{"id":1,"# + one) ? (1, 2) : (2, 1)
    #expect(sent.sorted() == [#"{"id":\#(oneID),"# + one, #"{"id":\#(twoID),"# + two].sorted())
    connection.receive(Data(#"{"id":\#(twoID),"res"#.utf8))
    connection.receive(Data("ult\":{\"n\":2}}\n\n{\"id\":\(oneID),\"result\":{\"n\":1}}\n".utf8))
    #expect(try await [first, second] == [Answer(n: 1), Answer(n: 2)])
  }

  @Test func aFailureIsTheHelpersSentenceAndAnEventIsHeard() async throws {
    let wire = Wire()
    let connection = wire.connection
    let failed = Task { try await connection.answer("canvas") }
    try await waitFor { !wire.sent.all.isEmpty }
    connection.receive(Data("{\"event\":\"words\",\"words\":{}}\n{\"id\":1,\"error\":{\"message\":\"画板链接与本机资料目录不匹配。\"}}\n".utf8))
    await #expect(throws: HelperError("画板链接与本机资料目录不匹配。")) { try await failed.value }
    #expect(wire.events.all == [#"words {"event":"words","words":{}}"#])
  }

  @Test func aHelperThatHasEndedFailsWhatWaitsAndWhatIsAskedAfter() async throws {
    let wire = Wire()
    let connection = wire.connection
    let waiting = Task { try await connection.answer("canvas") }
    try await waitFor { !wire.sent.all.isEmpty }
    connection.close(HelperError("ended"))
    await #expect(throws: HelperError("ended")) { try await waiting.value }
    await #expect(throws: HelperError("ended")) { try await connection.answer("words") }
    // A late answer, or a line that is not a message, changes nothing.
    connection.receive(Data("{\"id\":1,\"result\":null}\nnot json\n".utf8))
  }

  @Test func aLineThatCannotBeSentFailsItsRequest() async {
    let wire = Wire()
    wire.sent.failing = true
    await #expect(throws: HelperError("pipe closed")) { try await wire.connection.answer("start") }
  }

  @Test func nullAndPlainValuesAreAnswersToo() async throws {
    let wire = Wire()
    let connection = wire.connection
    async let nothing = connection.answer("language")
    try await waitFor { !wire.sent.all.isEmpty }
    connection.receive(Data("{\"id\":1,\"result\":null}\n".utf8))
    #expect(String(decoding: try await nothing, as: UTF8.self) == "null")
  }

  @Test func whatTheHelperAsksIsAnsweredUnderItsOwnId() async throws {
    let sent = Log()
    let connection = HelperConnection(send: { sent.add(String(decoding: $0, as: UTF8.self)) }, onRequest: { method, params in
      if method == "clipboard" { return Data(#"{"seen":\#(String(decoding: params, as: UTF8.self))}"#.utf8) }
      throw HelperError("不认识 \(method)")
    })
    connection.receive(Data((#"{"id":7,"method":"clipboard","params":{"text":"a/b"}}"# + "\n").utf8))
    connection.receive(Data((#"{"id":8,"method":"dialog.nothing"}"# + "\n").utf8))
    try await waitFor { sent.all.count == 2 }
    #expect(Set(sent.all) == [#"{"id":7,"result":{"seen":{"text":"a/b"}}}"# + "\n", #"{"error":{"message":"不认识 dialog.nothing"},"id":8}"# + "\n"])
    // The helper's own ids do not meet the shell's: an answer the shell asked for still finds its request.
    async let answer = connection.answer("words")
    try await waitFor { sent.all.count == 3 }
    connection.receive(Data((#"{"id":1,"result":"ok"}"# + "\n").utf8))
    #expect(String(decoding: try await answer, as: UTF8.self) == #""ok""#)
  }
}

/// Waits a little at a time until `done` holds, at most a second.
func waitFor(_ done: () -> Bool) async throws {
  for _ in 0..<200 where !done() { try await Task.sleep(for: .milliseconds(5)) }
  #expect(done())
}
