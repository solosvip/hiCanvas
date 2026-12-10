import Foundation
import Testing

@testable import ShellCore

// Where the shell's windows let their page go; the rules themselves are the helper's
// (desktop/navigation.mjs, tested there and in HelperProcessTests).
@Suite struct PagePolicyTests {
  let home = URL(string: "http://127.0.0.1:43238/")!
  let board = URL(string: "http://127.0.0.1:43238/?conversation=a")!
  let web = URL(string: "https://example.com/")!

  func rules(_ allowed: Set<URL>) -> (URL) async -> NavigationVerdict? {
    { url in NavigationVerdict(canvas: allowed.contains(url), notice: allowed.contains(url), external: url.scheme == "https") }
  }

  @Test func theBoardsWindowGoesOnlyWhereTheShellSentItOrTheRulesAllow() async {
    let allowed = rules([board])
    #expect(await PagePolicy.canvas(download: false, mainFrame: true, url: home, permitted: home, verdict: rules([])) == .allow)
    #expect(await PagePolicy.canvas(download: false, mainFrame: true, url: board, permitted: home, verdict: allowed) == .allow)
    #expect(await PagePolicy.canvas(download: false, mainFrame: true, url: web, permitted: home, verdict: allowed) == .cancel)
    // The rules not answering (the helper gone): nowhere.
    #expect(await PagePolicy.canvas(download: false, mainFrame: true, url: board, permitted: nil) { _ in nil } == .cancel)
  }

  @Test func framesGoTheirWayAndFilesAreSaved() async {
    let none: (URL) async -> NavigationVerdict? = { _ in Issue.record("frames ask no rules"); return nil }
    #expect(await PagePolicy.canvas(download: false, mainFrame: false, url: web, permitted: nil, verdict: none) == .allow)
    #expect(await PagePolicy.canvas(download: true, mainFrame: true, url: URL(string: "blob:http://127.0.0.1:43238/x"), permitted: nil,
      verdict: none) == .download)
  }

  @Test func theNoticesWindowShowsOnlyTheNoticesAndSendsTheRestOut() async {
    let page = URL(filePath: "/Apps/hiCanvas.app/Contents/Resources/third-party-licenses/index.html")
    #expect(await PagePolicy.notices(url: page, verdict: rules([page])) == .allow)
    #expect(await PagePolicy.notices(url: web, verdict: rules([page])) == .outside)
    #expect(await PagePolicy.notices(url: nil, verdict: rules([page])) == .cancel)
  }

  @Test func aPagesErrorIsItsOwnSentence() {
    #expect(PageError.message("Error: 画板修改尚未保存：本机服务没有回应，改动先留在窗口里。") == "画板修改尚未保存：本机服务没有回应，改动先留在窗口里。")
    #expect(PageError.message("TypeError: x is undefined") == "x is undefined")
    #expect(PageError.message("出错了：Error: 里面") == "出错了：Error: 里面")
  }
}
