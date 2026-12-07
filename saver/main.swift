/**
 * Chillwave Road macOS screensaver host (legacy .saver bundle).
 *
 * The bundle is a ScreenSaverView whose view embeds a WKWebView running the
 * bundled site (dist/ copied to Resources/web by scripts/build-saver.sh).
 * The web app owns every frame of animation (rAF loop, day/night cycle);
 * this host only sizes the view and keeps the engine's frame interval at 60.
 *
 * ES modules cannot load over file:// (CORS on opaque origins), so the site
 * is served through a custom WKURLSchemeHandler with real MIME types — the
 * standard pattern for WKWebView-hosted web apps.
 *
 * Built with swiftc against the deprecated-but-present ScreenSaver framework;
 * the same legacy loader that still serves Aerial.saver and friends on modern
 * macOS picks the principal class up from Info.plist (NSPrincipalClass).
 */

import Cocoa
import ScreenSaver
import WebKit

/// Serves the bundled web assets under a custom scheme with sane MIME types.
final class WebSchemeHandler: NSObject, WKURLSchemeHandler {
  static let scheme = "chillwave"
  private let root: URL

  init(root: URL) {
    self.root = root
  }

  static func mime(_ ext: String) -> String {
    switch ext {
    case "html": return "text/html; charset=utf-8"
    case "js", "mjs": return "text/javascript; charset=utf-8"
    case "css": return "text/css; charset=utf-8"
    case "json", "webmanifest": return "application/json"
    case "png": return "image/png"
    case "svg": return "image/svg+xml"
    case "ico": return "image/x-icon"
    default: return "application/octet-stream"
    }
  }

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else {
      task.didFailWithError(NSError(domain: "saver", code: 1))
      return
    }
    // Directory paths map to index.html inside them.
    var path = url.path
    if path.isEmpty || path == "/" { path = "/index.html" }
    let file = root.appendingPathComponent(path)
    var isDir: ObjCBool = false
    guard
      FileManager.default.fileExists(atPath: file.path, isDirectory: &isDir),
      !isDir.boolValue,
      let data = try? Data(contentsOf: file)
    else {
      task.didFailWithError(NSError(domain: "saver", code: 404))
      return
    }
    let ext = (file.path as NSString).pathExtension
    let response = HTTPURLResponse(
      url: url,
      statusCode: 200,
      httpVersion: "HTTP/1.1",
      headerFields: [
        "Content-Type": WebSchemeHandler.mime(ext),
        "Access-Control-Allow-Origin": "*",
      ]
    )
    task.didReceive(response!)
    task.didReceive(data)
    task.didFinish()
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

@objc(ChillwaveRoadView)
final class ChillwaveRoadView: ScreenSaverView {
  private var web: WKWebView?

  override init?(frame: NSRect, isPreview: Bool) {
    super.init(frame: frame, isPreview: isPreview)
    animationTimeInterval = 1.0 / 60.0
    wantsLayer = true
    layer?.backgroundColor = .black

    // Bundle.main.resourceURL is the saver Resources under the real engine;
    // Bundle(for:).resourceURL is malformed under foreign loaders (selftest),
    // but its bundleURL is right — so try both roots.
    func findWebRoot() -> URL? {
      for res in [
        Bundle.main.resourceURL,
        Bundle(for: ChillwaveRoadView.self).bundleURL.appendingPathComponent("Contents/Resources"),
      ] {
        guard let res else { continue }
        let web = res.appendingPathComponent("web")
        if FileManager.default.fileExists(atPath: web.appendingPathComponent("index.html").path) {
          return web
        }
      }
      return nil
    }
    guard let webRoot = findWebRoot() else {
      return nil // missing bundle payload — refuse to load rather than show black
    }

    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(WebSchemeHandler(root: webRoot), forURLScheme: WebSchemeHandler.scheme)
    let view = WKWebView(frame: bounds, configuration: config)
    view.autoresizingMask = [.width, .height]
    view.setValue(false, forKey: "drawsBackground") // let the layer show through
    if let url = URL(string: "\(WebSchemeHandler.scheme)://app/index.html") {
      view.load(URLRequest(url: url))
    }
    addSubview(view)
    web = view
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  /// The web app animates itself; the engine just needs a tick rate
  /// (set via `animationTimeInterval` in init).
  override func animateOneFrame() {}
}