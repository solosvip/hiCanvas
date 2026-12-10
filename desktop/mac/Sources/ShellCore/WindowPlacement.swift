import CoreGraphics

/// Where a new window goes (#628): where Electron puts a window given no position, so the shell's
/// windows open where the Electron app's did. That is the middle of the main screen (the one with the
/// menu bar, `NSScreen.screens.first`), of the whole screen rather than what the menu bar and Dock
/// leave, each way rounded half away from zero, counted from the screen's top as Electron counts.
/// Not `NSWindow.center()`: that puts it on the screen in use, and higher than the middle.
public enum WindowPlacement {
  /// The frame for a window of `size` on the main screen whose frame is `main`, in screen coordinates
  /// (origin at the main screen's bottom left).
  public static func centered(_ size: CGSize, on main: CGRect) -> CGRect {
    let left = ((main.width - size.width) / 2).rounded()
    let top = ((main.height - size.height) / 2).rounded()
    return CGRect(x: main.minX + left, y: main.maxY - top - size.height, width: size.width, height: size.height)
  }
}
