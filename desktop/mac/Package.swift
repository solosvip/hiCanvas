// swift-tools-version: 6.2
import PackageDescription

// The Swift shell (ADR 0025, #617): AppKit and the system's WebKit. What it decides without a window
// is in ShellCore, which the tests run; the windows, the menu and the app are in hiCanvas.
let package = Package(
  name: "HiCanvasShell",
  platforms: [.macOS(.v26)],
  products: [.executable(name: "hiCanvas", targets: ["hiCanvas"])],
  targets: [
    .target(name: "ShellCore"),
    .executableTarget(name: "hiCanvas", dependencies: ["ShellCore"]),
    .testTarget(name: "ShellCoreTests", dependencies: ["ShellCore"]),
  ]
)
