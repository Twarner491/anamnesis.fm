#!/bin/bash
# Double-click to build the LAB menu bar radio: a second radio icon with a 2 beside it, opening the
# lab page (experimental looks, with tabs). It plays through the radio your main menu bar app keeps
# running, so it never starts or stops anything itself, and building it leaves the main app alone.
# The app goes in your Applications folder (~/Applications). Run this again after changes.

cd "$(dirname "$0")" || exit 1
APP="$HOME/Applications/anamnesis.fm lab.app"
ID="fm.anamnesis.lab"
say() { echo "[$(date +%H:%M:%S)] $1"; }

if ! xcrun --find swiftc >/dev/null 2>&1; then
  say "Building needs Apple's free Command Line Tools. A window will ask to install them."
  xcode-select --install >/dev/null 2>&1
  read -r -p "Press Return to close."
  exit 1
fi

say "Building the lab menu bar radio…"
BUILD="$(mktemp -d)"
mkdir -p "$BUILD/lab.app/Contents/MacOS" "$BUILD/lab.app/Contents/Resources"
if ! xcrun swiftc -O -D LAB AnamnesisBar.swift -o "$BUILD/lab.app/Contents/MacOS/anamnesis-lab" \
     -framework Cocoa -framework WebKit 2>"$BUILD/errors.txt"; then
  cat "$BUILD/errors.txt"
  say "The build failed (details above)."
  read -r -p "Press Return to close."
  exit 1
fi

cat > "$BUILD/lab.app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>$ID</string>
  <key>CFBundleName</key><string>anamnesis.fm lab</string>
  <key>CFBundleDisplayName</key><string>anamnesis.fm lab</string>
  <key>CFBundleExecutable</key><string>anamnesis-lab</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSUIElement</key><true/>
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST

codesign --force --sign - "$BUILD/lab.app" >/dev/null 2>&1

# Replace an older lab app (only the lab one: the main radio is left alone).
pkill -x anamnesis-lab 2>/dev/null
for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -x anamnesis-lab >/dev/null || break; sleep 0.5; done
pkill -9 -x anamnesis-lab 2>/dev/null
mkdir -p "$HOME/Applications"
rm -rf "$APP"
mv "$BUILD/lab.app" "$APP"
rm -rf "$BUILD"

# It opens the lab page with your favourites (your backup code, from the newest backup on this Mac),
# and doesn't run the radio itself or open at login.
CODE=""
if [ -f "../Favourites backup/favourites.json" ] && command -v python3 >/dev/null; then
  CODE=$(python3 -c "import json;d=json.load(open('../Favourites backup/favourites.json'));print(max(d,key=lambda k:len(d[k].get('favourites',[]))) if d else '')" 2>/dev/null)
fi
URL="http://localhost:4321/lab"
[ -n "$CODE" ] && URL="$URL?favourites=$CODE"
defaults write "$ID" url "$URL"
defaults write "$ID" keepRunning -bool false

open "$APP"
say "Done: look for a radio icon with a 2 beside it in your menu bar. Click it to open the lab radio."
sleep 6
