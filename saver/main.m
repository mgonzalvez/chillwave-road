/**
 * Chillwave Road macOS screensaver host (legacy .saver bundle).
 *
 * Objective-C on purpose: the savers proven to load on modern macOS
 * (Aerial, DeveloperExcuses) are ObjC bundles, and Swift's ObjC class
 * registration inside a dlopen'd bundle executable proved unreliable
 * (NSPrincipalClass / Bundle.principalClass could not resolve the class —
 * the System Settings list worked but Preview stayed black).
 *
 * The view embeds a WKWebView running the bundled site (dist/ copied to
 * Resources/web by scripts/build-saver.sh). ES modules cannot load over
 * file://, so the assets are served through a custom WKURLSchemeHandler
 * with real MIME types. The web app owns every frame; this host only sizes
 * the view and sets the engine's frame interval.
 */

#import <Cocoa/Cocoa.h>
#import <Foundation/NSURLResponse.h>
#import <ScreenSaver/ScreenSaver.h>
#import <WebKit/WebKit.h>

static NSString *CWRMime(NSString *path) {
  NSString *ext = path.pathExtension.lowercaseString;
  if ([ext isEqualToString:@"html"]) return @"text/html; charset=utf-8";
  if ([ext isEqualToString:@"js"] || [ext isEqualToString:@"mjs"])
    return @"text/javascript; charset=utf-8";
  if ([ext isEqualToString:@"css"]) return @"text/css; charset=utf-8";
  if ([ext isEqualToString:@"json"] || [ext isEqualToString:@"webmanifest"])
    return @"application/json";
  if ([ext isEqualToString:@"png"]) return @"image/png";
  if ([ext isEqualToString:@"svg"]) return @"image/svg+xml";
  if ([ext isEqualToString:@"ico"]) return @"image/x-icon";
  return @"application/octet-stream";
}

@interface CWRSchemeHandler : NSObject <WKURLSchemeHandler>
@property (nonatomic, copy) NSString *root;
@end

@implementation CWRSchemeHandler

- (void)webView:(WKWebView *)webView
    startURLSchemeTask:(id<WKURLSchemeTask>)task {
  NSURL *url = task.request.URL;
  if (!url) {
    [task didFailWithError:[NSError errorWithDomain:@"chillwave.saver"
                                              code:1
                                          userInfo:nil]];
    return;
  }
  NSString *path = url.path;
  if (path.length == 0 || [path isEqualToString:@"/"]) path = @"/index.html";
  NSString *file = [self.root stringByAppendingPathComponent:path];
  BOOL isDir = NO;
  NSData *data = nil;
  if (![[NSFileManager defaultManager] fileExistsAtPath:file isDirectory:&isDir] ||
      isDir) {
    [task didFailWithError:[NSError errorWithDomain:@"chillwave.saver"
                                              code:404
                                          userInfo:nil]];
    return;
  }
  data = [NSData dataWithContentsOfFile:file];
  if (!data) {
    [task didFailWithError:[NSError errorWithDomain:@"chillwave.saver"
                                              code:404
                                          userInfo:nil]];
    return;
  }
  NSHTTPURLResponse *resp = [[NSHTTPURLResponse alloc]
      initWithURL:url
         statusCode:200
        HTTPVersion:@"HTTP/1.1"
        headerFields:@{
          @"Content-Type": CWRMime(file),
          @"Access-Control-Allow-Origin": @"*",
        }];
  [task didReceiveResponse:resp];
  [task didReceiveData:data];
  [task didFinish];
}

- (void)webView:(WKWebView *)webView
    stopURLSchemeTask:(id<WKURLSchemeTask>)task {
  // Nothing to cancel: reads are synchronous and small.
}

@end

@interface ChillwaveRoadView : ScreenSaverView <WKNavigationDelegate>
@property (nonatomic, strong) WKWebView *web;
@end

@implementation ChillwaveRoadView

- (instancetype)initWithFrame:(NSRect)frame isPreview:(BOOL)isPreview {
  self = [super initWithFrame:frame isPreview:isPreview];
  if (!self) return nil;

  self.animationTimeInterval = 1.0 / 60.0;
  self.wantsLayer = YES;
  self.layer.backgroundColor = NSColor.blackColor.CGColor;

  // Bundle.main.resourceURL is the saver Resources under the real engine;
  // Bundle(for:).resourceURL is malformed under foreign loaders, but its
  // bundleURL is right — try both roots.
  NSString *webRoot = nil;
  for (NSURL *res in @[
         [NSBundle mainBundle].resourceURL ?: [NSURL fileURLWithPath:@"/nonexistent"],
         [[NSBundle bundleForClass:[ChillwaveRoadView class]].bundleURL
             URLByAppendingPathComponent:@"Contents/Resources"]
             ?: [NSURL fileURLWithPath:@"/nonexistent"],
       ]) {
    NSURL *webURL = [res URLByAppendingPathComponent:@"web"];
    NSString *web = webURL.path;
    if (!web) continue;
    NSString *indexPath = [web stringByAppendingPathComponent:@"index.html"];
    if ([[NSFileManager defaultManager] fileExistsAtPath:indexPath]) {
      webRoot = web;
      break;
    }
  }
  if (!webRoot) return nil;  // missing payload — refuse to load, don't show black
  // Arcade mode is opt-in via a marker file next to web/ (survives rebuilds;
  // see README). Absent = the locked screensaver mode.
  NSString *marker = [[webRoot stringByAppendingPathComponent:@"../arcade-mode"]
      stringByStandardizingPath];
  BOOL arcade =
      [[NSFileManager defaultManager] fileExistsAtPath:marker];
  NSLog(@"CWR init preview=%d arcade=%d webRoot=%@", isPreview, arcade, webRoot);

  WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
  // No user-gesture gate: lets the page start a silent audio assertion right
  // after load (holds WebKit's foreground ProcessAssertion so secondary-
  // display instances are not suspended to black after a few seconds).
  config.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
  CWRSchemeHandler *handler = [[CWRSchemeHandler alloc] init];
  handler.root = webRoot;
  [config setURLSchemeHandler:handler forURLScheme:@"chillwave"];

  WKWebView *web =
      [[WKWebView alloc] initWithFrame:self.bounds configuration:config];
  web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  [web setValue:@NO forKey:@"drawsBackground"];
  web.navigationDelegate = self;
  [web loadRequest:[NSURLRequest
                       requestWithURL:[NSURL URLWithString:
                                           arcade ? @"chillwave://app/index.html?mode=arcade"
                                                  : @"chillwave://app/index.html"]]];
  [self addSubview:web];
  self.web = web;
  return self;
}

- (void)animateOneFrame {
  // The engine drives this at animationTimeInterval (60 Hz). WebKit can
  // pause requestAnimationFrame in the extension's occluded/hidden
  // visibility state (still-frame Preview), so pump the web app's frame
  // loop from here; the app dedupes against its own rAF loop.
  static int n = 0;
  if (n < 20) NSLog(@"CWR animateOneFrame #%d", ++n);
  if (self.web) {
    [self.web evaluateJavaScript:@"window.__cwrTick && window.__cwrTick()"
                completionHandler:^(id result, NSError *error) {
                  if (error) NSLog(@"CWR eval err %@", error);
                }];
  }
}

- (void)webView:(WKWebView *)webView
    didFinishNavigation:(WKNavigation *)navigation {
  // Silent AudioContext loop: holds WebKit's foreground process assertion so
  // the page is not suspended (destroyRenderingResources → black) on
  // secondary-display instances. Gain is zero — nothing is audible.
  if (!self.web) return;
  [self.web evaluateJavaScript:@"if (!window.__cwrSilent) { window.__cwrSilent = true; try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(); const g = ac.createGain(); g.gain.value = 0; o.connect(g); g.connect(ac.destination); o.start(); } catch (e) {} }" completionHandler:nil];
}

@end