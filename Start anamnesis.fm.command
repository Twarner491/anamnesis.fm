#!/bin/bash
# Double-click to run anamnesis.fm on this Mac.
# Installs what's needed, counts each station's recordings (the station index),
# starts the radio, opens it in your browser and notifies you when it's ready.
# While this window is open, edits to the code reload by themselves, and the
# station index is rebuilt whenever shared/stations.ts changes.
# Close this window (or press Ctrl-C) to stop the radio.
#
# With the menu bar app installed, the app keeps the radio running by itself (from login, restarting
# it if it stops) by running this file with RADIO_BACKGROUND=1: no Terminal window needed. Double-
# clicking this file then just switches the app to this radio.

cd "$(dirname "$0")" || exit 1
LOGS=".logs"
mkdir -p "$LOGS"

# A copy of the radio can run beside this one: put NAME, SITE_PORT and API_PORT in .launcher.env.
NAME="anamnesis.fm"; SITE_PORT=4321; API_PORT=8787; INDEX_ARGS=""
[ -f .launcher.env ] && . ./.launcher.env
export API_PORT

APP="$HOME/Applications/anamnesis.fm.app"
BACKGROUND="${RADIO_BACKGROUND:-}"
[ -n "$BACKGROUND" ] && export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

# The menu bar app keeps the radio running: hand over to it instead of starting a second copy.
if [ -z "$BACKGROUND" ] && [ -d "$APP" ] && [ "$(defaults read fm.anamnesis.menubar keepRunning 2>/dev/null)" != "0" ]; then
  defaults write fm.anamnesis.menubar url "http://localhost:$SITE_PORT"
  open "$APP"
  echo "The menu bar app runs $NAME in the background now: click the radio icon in the menu bar."
  sleep 3
  exit 0
fi

notify() { osascript -e "display notification \"$1\" with title \"$NAME\"" >/dev/null 2>&1; }
say() { echo "[$(date +%H:%M:%S)] $1" | tee -a "$LOGS/launcher.log"; }

if ! command -v node >/dev/null; then
  say "Node.js isn't installed. Install it with: brew install node"
  notify "Node.js isn't installed — see the Terminal window"
  [ -z "$BACKGROUND" ] && read -r -p "Press Return to close."
  exit 1
fi

# Install dependencies when missing or when the lock files have changed.
install_if_needed() {
  local dir="$1"
  if [ ! -d "$dir/node_modules" ] || [ "$dir/package-lock.json" -nt "$dir/node_modules" ]; then
    say "Installing dependencies in $dir…"
    (cd "$dir" && npm ci --no-audit --no-fund >>"$OLDPWD/$LOGS/install.log" 2>&1) || {
      say "Install failed — see $LOGS/install.log"; notify "Install failed"; [ -z "$BACKGROUND" ] && read -r -p "Press Return to close."; exit 1; }
    touch "$dir/node_modules"
  fi
}
install_if_needed .
install_if_needed worker

build_index() {
  say "Counting recordings on archive.org (station index)…"
  if npm run stations:index -- $INDEX_ARGS >"$LOGS/index.log" 2>&1; then
    say "Station index updated."
    touch "$LOGS/.index-built"
  else
    say "Station index failed — see $LOGS/index.log"
    notify "Station index failed"
  fi
}
# Count first only if there's no index at all. When the station list has changed, the radio starts
# straight away and the new stations are counted in the background (see the loop at the end), so it
# never sits waiting for archive.org before it plays.
if grep -q '"generated": null' shared/station-index.json 2>/dev/null; then
  build_index
fi

# Stop everything this started (including anything left on the radio's ports).
kill_tree() { local child; for child in $(pgrep -P "$1" 2>/dev/null); do kill_tree "$child"; done; kill "$1" 2>/dev/null; }
free_ports() {
  local port
  for port in "$SITE_PORT" "$API_PORT" "$((API_PORT + 1442))"; do
    lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null
  done
}
if [ -n "$BACKGROUND" ]; then
  # Only its own servers: a newer run may already be using these ports.
  trap 'for job in $(jobs -p); do kill_tree "$job"; done' EXIT
  trap 'exit 0' TERM INT HUP
  free_ports # left over from before a crash or restart
  sleep 1
else
  trap 'kill 0 2>/dev/null' EXIT
fi
say "Starting the radio…"
npm run dev --prefix worker -- --port "$API_PORT" --inspector-port "$((API_PORT + 1442))" >"$LOGS/api.log" 2>&1 &
npm run dev -- --port "$SITE_PORT" >"$LOGS/site.log" 2>&1 &

up() { curl -s -m 10 -o /dev/null "http://localhost:$SITE_PORT" && curl -s -m 10 -o /dev/null "http://localhost:$API_PORT/api/listeners"; }
ready=""
for _ in $(seq 1 90); do
  if up; then
    ready=1
    if [ -n "$BACKGROUND" ]; then say "Ready at http://localhost:$SITE_PORT (running in the background)"; break; fi
    # With the menu bar app installed, the radio opens there (radio icon, top right); otherwise in the browser.
    if [ -d "$HOME/Applications/anamnesis.fm.app" ]; then
      defaults write fm.anamnesis.menubar url "http://localhost:$SITE_PORT"
      open "$HOME/Applications/anamnesis.fm.app"
      say "Ready: click the radio icon in the menu bar (or open http://localhost:$SITE_PORT)"
      notify "The radio is ready: click the radio icon in the menu bar"
    else
      open "http://localhost:$SITE_PORT"
      say "Ready at http://localhost:$SITE_PORT"
      notify "The radio is ready to test"
    fi
    break
  fi
  sleep 1
done

# In the background, if it never came up, stop: the menu bar app starts it again.
if [ -n "$BACKGROUND" ] && [ -z "$ready" ]; then say "The radio didn't start — trying again."; exit 1; fi

# Favourites are backed up by the radio's server (here, the local one). Every few minutes, copy every
# backup into "Favourites backup/" beside this file too, with one dated copy a day for the last 30 days,
# so they're safe on this Mac whatever happens to the browser.
BACKUPS="Favourites backup"
backup_favourites() {
  local fresh="$BACKUPS/.fresh.json"
  mkdir -p "$BACKUPS"
  curl -s -m 20 -o "$fresh" "http://localhost:$API_PORT/api/favourites-backup" || { rm -f "$fresh"; return; }
  # Only a real list of backups (not an error page, and not empty).
  if head -c 1 "$fresh" | grep -q '{' && grep -q '"favourites"' "$fresh"; then
    cmp -s "$fresh" "$BACKUPS/favourites.json" || cp "$fresh" "$BACKUPS/favourites.json"
    cp "$fresh" "$BACKUPS/favourites-$(date +%F).json"
    ls -1t "$BACKUPS"/favourites-*.json 2>/dev/null | tail -n +31 | while read -r old; do rm -f "$old"; done
  fi
  rm -f "$fresh"
}

# Keep the station index in step with the station list, and the favourites backed up.
failures=0
ticks=0
while true; do
  sleep 10
  ticks=$((ticks + 1))
  [ $((ticks % 30)) -eq 3 ] && backup_favourites # 30 seconds after starting, then every 5 minutes
  # In the background, a radio that stops answering for a minute is restarted (by the menu bar app).
  if [ -n "$BACKGROUND" ]; then
    # The menu bar app that started this has gone (closed or replaced): stop with it.
    if [ "$(ps -o ppid= -p $$ | tr -d ' ')" = "1" ]; then say "The menu bar app closed — stopping."; exit 0; fi
    if up; then failures=0; else failures=$((failures + 1)); fi
    if [ "$failures" -ge 6 ]; then say "The radio stopped answering — restarting it."; exit 1; fi
  fi
  if [ shared/stations.ts -nt "$LOGS/.index-built" ]; then
    build_index
    notify "Station list updated — the radio has the new stations"
  fi
done
