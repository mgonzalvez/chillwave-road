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
clang -O -fobjc-arc -bundle -x objective-c saver/main.m \
  -o "$BUNDLE/Contents/MacOS/ChillwaveRoad" \
  -framework ScreenSaver -framework WebKit -framework Cocoa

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

# Install for the current user.
DEST="$HOME/Library/Screen Savers"
mkdir -p "$DEST"
rm -rf "$DEST/ChillwaveRoad.saver"
cp -R "$BUNDLE" "$DEST/"

echo "built  $BUNDLE"
echo "saved  $DEST/ChillwaveRoad.saver"