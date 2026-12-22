// Gives a GitHub Mac's virtual screen room for the Swift shell's window (#733): it opens at 1440×940
// and the machines' screen is 1024×768. Run by the workflow before the shell's checks, on GitHub only:
// anywhere else it refuses before it touches the display, so nobody's screen is ever changed by it.
import CoreGraphics
import Foundation

func stop(_ why: String, _ code: Int32) -> Never {
    FileHandle.standardError.write(Data("\(why)\n".utf8))
    exit(code)
}

guard ProcessInfo.processInfo.environment["GITHUB_ACTIONS"] == "true" else {
    stop("只在云端机器上改屏幕大小，这台电脑的显示设置不动。", 2)
}

let display = CGMainDisplayID()
let options = [kCGDisplayShowDuplicateLowResolutionModes: kCFBooleanTrue] as CFDictionary
let every = (CGDisplayCopyAllDisplayModes(display, options) as? [CGDisplayMode]) ?? []
let modes = every.filter { $0.isUsableForDesktopGUI() }
let sizes = Set(modes.map { "\($0.width)×\($0.height)" }).sorted()
print("屏幕现在 \(CGDisplayPixelsWide(display))×\(CGDisplayPixelsHigh(display))，能选：\(sizes.joined(separator: " "))")

// One pixel to the point, as before; the smallest that holds the window below the menu bar and above the Dock.
let fitting = modes.filter { $0.width == $0.pixelWidth && $0.width >= 1600 && $0.height >= 1080 }
guard let mode = fitting.min(by: { $0.width * $0.height < $1.width * $1.height }) else {
    stop("没有放得下 1440×940 窗口的屏幕模式。", 1)
}

var configuration: CGDisplayConfigRef?
guard CGBeginDisplayConfiguration(&configuration) == .success else { stop("开不了显示设置。", 1) }
CGConfigureDisplayWithDisplayMode(configuration, display, mode, nil)
// For the whole login session: it stays after this program ends.
guard CGCompleteDisplayConfiguration(configuration, .forSession) == .success else { stop("屏幕大小没改成。", 1) }
print("屏幕改为 \(CGDisplayPixelsWide(display))×\(CGDisplayPixelsHigh(display))")
