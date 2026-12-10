import CoreGraphics
import Testing

@testable import ShellCore

/// The windows open where the Electron app's did (#628): the middle of the main screen, rounded as
/// Electron rounds, wherever the person is working.
@Suite struct WindowPlacementTests {
  // The built-in screen of the Mac the two shells were compared on: Electron put the board's window at
  // 308,195 and the notices' at 578,305, counted from the top left.
  let builtIn = CGRect(x: 0, y: 0, width: 2056, height: 1329)

  @Test func theBoardAndTheNoticesOpenWhereElectronPutThem() {
    let board = WindowPlacement.centered(CGSize(width: 1440, height: 940), on: builtIn)
    #expect(board == CGRect(x: 308, y: 1329 - 195 - 940, width: 1440, height: 940))
    let notices = WindowPlacement.centered(CGSize(width: 900, height: 720), on: builtIn)
    #expect(notices == CGRect(x: 578, y: 1329 - 305 - 720, width: 900, height: 720))
  }

  // A half pixel to spare goes away from zero each way, as C's round(), which Electron uses.
  @Test func halvesRoundAwayFromZero() {
    let odd = WindowPlacement.centered(CGSize(width: 100, height: 100), on: CGRect(x: 0, y: 0, width: 301, height: 201))
    #expect(odd.minX == 101)
    #expect(odd.maxY == CGFloat(201 - 51))
    // A window larger than the screen starts beyond its edges, as Electron's did.
    let large = WindowPlacement.centered(CGSize(width: 1440, height: 940), on: CGRect(x: 0, y: 0, width: 1279, height: 799))
    #expect(large.minX == -81)
    #expect(large.maxY == CGFloat(799 + 71))
  }

  // Only the main screen counts: the frame is that screen's, wherever it is in the arrangement.
  @Test func theMainScreensFrameIsTheOneThatCounts() {
    let main = CGRect(x: 0, y: 0, width: 1512, height: 982)
    let frame = WindowPlacement.centered(CGSize(width: 1440, height: 940), on: main)
    #expect(frame == CGRect(x: 36, y: 21, width: 1440, height: 940))
    #expect(main.contains(frame))
  }
}
