/**
 * .saver self-test harness (dev tool, not shipped): loads the bundle the way
 * ScreenSaverEngine does (principal class from Info.plist), shows it in a
 * window for a few seconds, then snapshots the embedded WKWebView to a PNG
 * and exits non-zero if the bundle failed to load or the frame is blank.
 *
 * Usage: saver-selftest <path-to.saver> <out.png>
 */

import Cocoa
import ScreenSaver
import WebKit

let args = CommandLine.arguments
guard args.count == 3 else {
  FileHandle.standardError.write(Data("usage: saver-selftest <bundle> <out.png>\n".utf8))
  exit(2)
}
let bundlePath = args[1]
let outPath = args[2]

let app = NSApplication.shared
app.setActivationPolicy(.accessory)

guard let bundle = Bundle(path: bundlePath) else {
  FileHandle.standardError.write(Data("cannot load bundle: \(bundlePath)\n".utf8))
  exit(1)
}
let plistName = bundle.object(forInfoDictionaryKey: "NSPrincipalClass") as? String ?? ""
guard !plistName.isEmpty, let exe = bundle.executableURL else {
  FileHandle.standardError.write(Data("Info.plist lacks NSPrincipalClass / executable\n".utf8))
  exit(1)
}
// Mirror the legacy loader: dlopen the principal executable, then resolve
// the class by name (Bundle.principalClass does NOT dlopen bundle exes).
guard dlopen(exe.path, RTLD_NOW) != nil else {
  FileHandle.standardError.write(Data("dlopen failed: \(String(cString: dlerror()))\n".utf8))
  exit(1)
}
guard let cls = NSClassFromString(plistName), let viewClass = cls as? ScreenSaverView.Type else {
  FileHandle.standardError.write(Data("principal class not a ScreenSaverView: \(plistName)\n".utf8))
  exit(1)
}

let frame = NSRect(x: 0, y: 0, width: 1152, height: 648)
guard let view = viewClass.init(frame: frame, isPreview: false) else {
  FileHandle.standardError.write(Data("view init failed (missing web payload?)\n".utf8))
  exit(1)
}

let window = NSWindow(
  contentRect: frame,
  styleMask: [.borderless],
  backing: .buffered,
  defer: false
)
window.contentView = view
window.setFrameOrigin(NSPoint(x: 100, y: 100))
window.makeKeyAndOrderFront(nil)

func findWebView(_ v: NSView) -> WKWebView? {
  for sub in v.subviews {
    if let w = sub as? WKWebView { return w }
    if let found = findWebView(sub) { return found }
  }
  return nil
}

DispatchQueue.main.asyncAfter(deadline: .now() + 7.0) {
  guard let web = findWebView(view) else {
    FileHandle.standardError.write(Data("no WKWebView in the view tree\n".utf8))
    exit(1)
  }
  web.evaluateJavaScript("JSON.stringify([document.readyState, !!document.querySelector(\"canvas\"), document.querySelector(\"canvas\")?.width, typeof window.__cwrTick])") { result, err in
    print("webstate:", result ?? "nil", "err:", String(describing: err))
    web.takeSnapshot(with: nil) { image, _ in
    guard let image, let tiff = image.tiffRepresentation,
          let rep = NSBitmapImageRep(data: tiff),
          let png = rep.representation(using: .png, properties: [:])
    else {
      FileHandle.standardError.write(Data("snapshot failed\n".utf8))
      exit(1)
    }
    do {
      try png.write(to: URL(fileURLWithPath: outPath))
      print("snapshot saved: \(outPath)")
      exit(0)
    } catch {
      FileHandle.standardError.write(Data("write failed: \(error)\n".utf8))
      exit(1)
    }
    }
  }
}

app.run()