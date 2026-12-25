#!/bin/bash
# Builds "Modular trio.app" next to this folder. Needs Apple's command line tools: xcode-select --install
# Usage: mac/build.sh [output folder] [extra swiftc flags]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; out="${1:-$here/..}"; shift || true
app="$out/Modular trio.app"; tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
new="$tmp/app"; mkdir -p "$new/Contents/MacOS" "$new/Contents/Resources" "$tmp/i.iconset"

# the three compiles do not depend on each other, so they run side by side
jobs=()
for arch in arm64 x86_64; do swiftc -O -swift-version 5 -target $arch-apple-macos14.5 "$@" "$here/main.swift" -o "$tmp/bin-$arch" & jobs+=($!); done
swiftc -swift-version 5 "$here/icon.swift" -o "$tmp/icon" & jobs+=($!)
for j in "${jobs[@]}"; do wait "$j"; done
lipo -create "$tmp/bin-arm64" "$tmp/bin-x86_64" -output "$new/Contents/MacOS/Modular trio"

"$tmp/icon" "$tmp/1024.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$tmp/1024.png" --out "$tmp/i.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$tmp/1024.png" --out "$tmp/i.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/i.iconset" -o "$new/Contents/Resources/icon.icns"
mkdir "$new/Contents/Resources/web"; cp "$here/../docs/"*.{html,js} "$new/Contents/Resources/web/"

cat > "$new/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Modular trio</string><key>CFBundleDisplayName</key><string>Modular trio</string>
<key>CFBundleExecutable</key><string>Modular trio</string><key>CFBundleIdentifier</key><string>local.modular-trio</string>
<key>CFBundleIconFile</key><string>icon</string><key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string><key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>14.5</string><key>LSApplicationCategoryType</key><string>public.app-category.music</string>
<key>NSHighResolutionCapable</key><true/><key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
P
codesign --force -s - "$new"
rm -rf "$app"; mv "$new" "$app"; echo "Built $app"
