import Foundation
import Testing

@testable import ShellCore

// Who may call the page's bridge, and what each call asks the helper (#619).
@Suite struct PageBridgeTests {
  let service = URL(string: "http://127.0.0.1:43238")!

  func allowed(own: Bool = true, main: Bool = true, scheme: String = "http", host: String = "127.0.0.1", port: Int = 43238) -> Bool {
    PageBridge.allowed(ownWindow: own, mainFrame: main, scheme: scheme, host: host, port: port, service: service)
  }

  @Test func onlyTheBoardsOwnPageMayCall() {
    #expect(allowed())
    // A frame inside the board (an AI web frame on the content host's port), another window's page,
    // another port, host, scheme: refused.
    #expect(!allowed(main: false))
    #expect(!allowed(own: false))
    #expect(!allowed(port: 43239))
    #expect(!allowed(port: 0))
    #expect(!allowed(host: "localhost"))
    #expect(!allowed(host: "example.com"))
    #expect(!allowed(scheme: "https"))
    #expect(!allowed(scheme: "file", host: "", port: 0))
    #expect(PageBridge.allowed(ownWindow: true, mainFrame: true, scheme: "http", host: "[::1]", port: 0, service: URL(string: "http://[::1]")!))
  }

  @Test func theShellAsksOnlyWhatThePageAsks() {
    let said: [String: Any] = ["message": "正在导出，现在离开会中断。仍要离开？", "leave": "离开", "stay": "取消"]
    let question = LeaveQuestion(said)
    #expect(question?.message == "正在导出，现在离开会中断。仍要离开？")
    #expect(question?.leave == "离开")
    #expect(question?.stay == "取消")
    // Saved with nothing to ask (null comes over as NSNull), no guard on the page, or half an answer: no box.
    #expect(LeaveQuestion(nil) == nil)
    #expect(LeaveQuestion(NSNull()) == nil)
    #expect(LeaveQuestion(true) == nil)
    #expect(LeaveQuestion(["message": "正在导出", "leave": "离开"]) == nil)
  }

  @Test func eachCallAsksTheHelperWhatElectronsShellDid() {
    #expect(PageBridge.calls["skillStatus"] == .init(method: "skill.status", sendsValue: false))
    #expect(PageBridge.calls["chooseSkillDirectory"] == .init(method: "skill.choose", sendsValue: false))
    #expect(PageBridge.calls["copySkillPrompt"] == .init(method: "skill.copy", sendsValue: false))
    #expect(PageBridge.calls["setLanguage"] == .init(method: "language", sendsValue: true))
    #expect(PageBridge.calls["paste"] == .init(method: "paste", sendsValue: false, byShell: true))
    #expect(PageBridge.calls["print"] == .init(method: "print", sendsValue: true, byShell: true))
    #expect(PageBridge.calls["asPressed"] == .init(method: "asPressed", sendsValue: false, byShell: true))
    #expect(PageBridge.calls.filter(\.value.byShell).map(\.key).sorted() == ["asPressed", "paste", "print"])
    #expect(PageBridge.calls["constructor"] == nil)
    let script = PageBridge.script(systemLanguages: ["zh-Hans-CN", "en-\"x"])
    for name in ["systemLanguages", "skillStatus", "chooseSkillDirectory", "copySkillPrompt", "setLanguage", "paste", "asPressed", "print", "Object.freeze"] {
      #expect(script.contains(name))
    }
    #expect(script.contains(#"["zh-Hans-CN","en-\"x"]"#))
  }

  // The page's own 粘贴 is the system's only within a second of the person's click or key, once (#635).
  @Test func thePagesPasteFollowsThePersonsPress() {
    var gate = PageBridge.PasteGate()
    func paste(at time: Double) -> Bool { gate.allows(at: time) }
    #expect(!paste(at: 10))
    gate.press(at: 10)
    #expect(paste(at: 10.4))
    // Once for each press: the page cannot paste again on the same click.
    #expect(!paste(at: 10.5))
    gate.press(at: 20)
    #expect(!paste(at: 21.2))
    // The late try used the press up too.
    #expect(!paste(at: 21.3))
    gate.press(at: 30)
    gate.press(at: 31)
    #expect(paste(at: 31.9))
    gate.press(at: 40)
    #expect(!paste(at: 39))
    #expect(PageBridge.PasteGate.within == 1)
  }
}
