#!/usr/bin/env bash
# Build + install the Chillwave Road macOS screensaver (.saver bundle).
#
# The bundle wraps the built site in a WKWebView-hosted ScreenSaverView; the
# legacy ScreenSaver loader (the same one that serves Aerial.saver) picks it
# up from ~/Library/Screen Savers on any macOS that still lists third-party
# savers. Re-run after site changes to refresh the bundled dist/.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -d dist ]; then
  echo "dist/ missing — run npm run build first" >&2
  exit 1
fi

BUNDLE="build/ChillwaveRoad.saver"
rm -rf "$BUNDLE"
mkdir -p "$BUNDLE/Contents/MacOS" "$BUNDLE/Contents/Resources/web"

# ObjC host (not Swift): the savers proven to load on modern macOS are ObjC
# bundles, and Swift ObjC-class registration inside a dlopen'd bundle
# executable proved unreliable (listed in System Settings, black Preview).
# Universal (x86_64 + arm64): the legacy screensaver host sometimes runs the
# appex slice under Rosetta (observed: legacyScreenSaver-x86_64 compositing a
# secondary display), and an arm64-only bundle fails to dlopen there (black).
clang -O -fobjc-arc -bundle -arch x86_64 -x objective-c saver/main.m \
  -o "$BUNDLE/.exe-x86_64" \
  -framework ScreenSaver -framework WebKit -framework Cocoa
clang -O -fobjc-arc -bundle -arch arm64 -x objective-c saver/main.m \
  -o "$BUNDLE/.exe-arm64" \
  -framework ScreenSaver -framework WebKit -framework Cocoa
lipo -create "$BUNDLE/.exe-x86_64" "$BUNDLE/.exe-arm64" \
  -output "$BUNDLE/Contents/MacOS/ChillwaveRoad"
rm -f "$BUNDLE/.exe-x86_64" "$BUNDLE/.exe-arm64"

swiftc -O saver/selftest.swift \
  -o build/saver-selftest \
  -framework ScreenSaver -framework WebKit -framework Cocoa

cp -R dist/ "$BUNDLE/Contents/Resources/web/"

cat > "$BUNDLE/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>English</string>
  <key>CFBundleExecutable</key>
  <string>ChillwaveRoad</string>
  <key>CFBundleIdentifier</key>
  <string>com.mgonzalvez.chillwave-road.saver</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Chillwave Road</string>
  <key>CFBundlePackageType</key>
  <string>BNDL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0</string>
  <key>CFBundleSignature</key>
  <string>????</string>
  <key>CFBundleSupportedPlatforms</key>
  <array>
    <string>MacOSX</string>
  </array>
  <key>CFBundleVersion</key>
  <string>1.0</string>
  <key>NSPrincipalClass</key>
  <string>ChillwaveRoadView</string>
</dict>
</plist>
PLIST

# Install for the current user, preserving the arcade-mode marker across
# reinstalls (the bundle dir is rebuilt from scratch).
DEST="$HOME/Library/Screen Savers"
mkdir -p "$DEST"
KEEP_ARCADE=no
if [ -e "$DEST/ChillwaveRoad.saver/Contents/Resources/arcade-mode" ]; then
  KEEP_ARCADE=yes
fi
rm -rf "$DEST/ChillwaveRoad.saver"
cp -R "$BUNDLE" "$DEST/"
if [ "$KEEP_ARCADE" = yes ]; then
  touch "$DEST/ChillwaveRoad.saver/Contents/Resources/arcade-mode"
fi

echo "built  $BUNDLE"
echo "saved  $DEST/ChillwaveRoad.saver"