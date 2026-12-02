#!/bin/bash
# Double-click to build the anamnesis.fm menu bar app and open it.
# It puts a radio icon in the top bar: click it and the radio drops down; it plays on when closed.
# Right-click the icon to switch between the main radio and the test copy, or to quit.
# It opens at login and keeps the chosen radio running in the background (no Terminal needed).
# The app goes in your Applications folder (~/Applications). Run this again after changes.

cd "$(dirname "$0")" || exit 1
APP="$HOME/Applications/anamnesis.fm.app"
say() { echo "[$(date +%H:%M:%S)] $1"; }

if ! xcrun --find swiftc >/dev/null 2>&1; then
  say "Building needs Apple's free Command Line Tools. A window will ask to install them."
  say "When that's finished, double-click this file again."
  xcode-select --install >/dev/null 2>&1
  read -r -p "Press Return to close."
  exit 1
fi

say "Building the menu bar app…"
BUILD="$(mktemp -d)"
mkdir -p "$BUILD/anamnesis.fm.app/Contents/MacOS" "$BUILD/anamnesis.fm.app/Contents/Resources"
if ! xcrun swiftc -O AnamnesisBar.swift -o "$BUILD/anamnesis.fm.app/Contents/MacOS/anamnesis.fm" \
     -framework Cocoa -framework WebKit 2>"$BUILD/errors.txt"; then
  cat "$BUILD/errors.txt"
  say "The build failed (details above)."
  read -r -p "Press Return to close."
  exit 1
fi

cat > "$BUILD/anamnesis.fm.app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>fm.anamnesis.menubar</string>
  <key>CFBundleName</key><string>anamnesis.fm</string>
  <key>CFBundleDisplayName</key><string>anamnesis.fm</string>
  <key>CFBundleExecutable</key><string>anamnesis.fm</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <!-- Menu bar only: no Dock icon -->
  <key>LSUIElement</key><true/>
  <!-- The radio runs on this Mac (localhost) while testing -->
  <key>NSAppTransportSecurity</key>
  <dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST

codesign --force --sign - "$BUILD/anamnesis.fm.app" >/dev/null 2>&1

# Replace any older copy (quitting it first), then open the new one.
# (Closed by name: asking it to quit can be silently blocked by macOS, leaving the old one running.)
pkill -x anamnesis.fm 2>/dev/null
for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -x anamnesis.fm >/dev/null || break; sleep 0.5; done
pkill -9 -x anamnesis.fm 2>/dev/null
mkdir -p "$HOME/Applications"
rm -rf "$APP"
mv "$BUILD/anamnesis.fm.app" "$APP"
rm -rf "$BUILD"

# The app keeps the radio running itself (from login): tell it where the project is and where Node is.
defaults write fm.anamnesis.menubar project "$(cd .. && pwd)"
defaults write fm.anamnesis.menubar path "$PATH"

# Show whichever radio is running now (the test copy if it's up), unless one was chosen before.
if ! defaults read fm.anamnesis.menubar url >/dev/null 2>&1; then
  if curl -s -o /dev/null http://localhost:4322; then
    defaults write fm.anamnesis.menubar url "http://localhost:4322"
  else
    defaults write fm.anamnesis.menubar url "http://localhost:4321"
  fi
fi
open "$APP"
say "Done: look for the radio icon in your menu bar (top right). Right-click it for options."
say "It opens when you log in and keeps the radio running. If macOS asks whether anamnesis.fm"
say "may access your Desktop folder, click Allow (that's where the radio's files are)."
say "You can close any radio Terminal windows: the app runs the radio from now on."
sleep 8
