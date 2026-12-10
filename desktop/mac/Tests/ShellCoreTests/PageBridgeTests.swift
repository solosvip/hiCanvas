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

  @Test func eachCallAsksTheHelperWhatElectronsShellDid() {
    #expect(PageBridge.calls["skillStatus"] == .init(method: "skill.status", sendsValue: false))
    #expect(PageBridge.calls["chooseSkillDirectory"] == .init(method: "skill.choose", sendsValue: false))
    #expect(PageBridge.calls["copySkillPrompt"] == .init(method: "skill.copy", sendsValue: false))
    #expect(PageBridge.calls["setLanguage"] == .init(method: "language", sendsValue: true))
    #expect(PageBridge.calls["constructor"] == nil)
    let script = PageBridge.script(systemLanguages: ["zh-Hans-CN", "en-\"x"])
    for name in ["systemLanguages", "skillStatus", "chooseSkillDirectory", "copySkillPrompt", "setLanguage", "Object.freeze"] {
      #expect(script.contains(name))
    }
    #expect(script.contains(#"["zh-Hans-CN","en-\"x"]"#))
  }
}
