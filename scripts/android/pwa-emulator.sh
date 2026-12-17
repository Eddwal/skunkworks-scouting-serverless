#!/usr/bin/env bash
# Runs the installable app (PWA) in an Android tablet emulator against the local
# Firebase emulators. See docs/android-emulator.md.
#
#   scripts/android/pwa-emulator.sh avd       create the tablet emulator (once)
#   scripts/android/pwa-emulator.sh start     boot it and wait until it is ready
#   scripts/android/pwa-emulator.sh serve     production build + server on :3200 (background)
#   scripts/android/pwa-emulator.sh connect   forward ports into the tablet and open Chrome
#   scripts/android/pwa-emulator.sh all       all four, in that order
#   scripts/android/pwa-emulator.sh status    what is running
#   scripts/android/pwa-emulator.sh stop      stop the server and clear its cached data
#
# Run it from the root of the checkout you want to test (main or a worktree), or
# set REPO=/path/to/checkout. Settings: PORT (3200), AVD_NAME, ANDROID_SDK_ROOT.
#
# Why it works this way:
# - The service worker only runs in a production build (components/pwa/pwa-provider.tsx),
#   so this uses `next build` + `next start`, not `next dev`.
# - The tablet reaches the Mac through `adb reverse`, so Chrome sees http://localhost:PORT.
#   That is a secure context (service worker and install work), and the client only
#   switches to the Firebase emulators when the hostname is localhost
#   (lib/firebase/firebase-client.ts). Do NOT use 10.0.2.2: a production build there
#   would talk to real Firebase.
# - The server gets the same environment as tests/e2e/harness.ts: emulator hosts set,
#   real credentials blanked, so .env can't point it at real Firebase.
set -euo pipefail

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Library/Android/sdk}}"
ADB="$SDK/platform-tools/adb"
EMULATOR="$SDK/emulator/emulator"
AVD_NAME="${AVD_NAME:-Medium_Tablet_API_37}"
AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"
PORT="${PORT:-3200}"
FIREBASE_PORTS=(8080 9099 9199) # firestore, auth, storage
REPO="${REPO:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
# Outside .next/: `next build` empties that folder.
STATE_DIR="${TMPDIR:-/tmp}/skunkworks-android-pwa/$(basename "$REPO")"
PID_FILE="$STATE_DIR/server.pid"
LOG_FILE="$STATE_DIR/server.log"

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

need_sdk() {
  [[ -x "$ADB" ]] || die "adb not found at $ADB. Install Android Studio, or set ANDROID_SDK_ROOT."
  [[ -x "$EMULATOR" ]] || die "Android emulator not found at $EMULATOR. Install it in Android Studio > SDK Manager > SDK Tools."
}

responds() { curl -s -o /dev/null --max-time 3 "$1"; }

# ---------- avd ----------
system_image() {
  local arch; arch="$(uname -m)"; [[ "$arch" == "arm64" ]] && arch="arm64-v8a"
  # Newest installed image with the Play Store (it includes Chrome).
  ls -d "$SDK"/system-images/android-*/google_apis_playstore/"$arch" 2>/dev/null | sort -V | tail -1
}

cmd_avd() {
  need_sdk
  if [[ -f "$AVD_HOME/$AVD_NAME.ini" ]]; then say "Emulator $AVD_NAME already exists."; return; fi
  local image; image="$(system_image)"
  [[ -n "$image" ]] || die "No Google Play system image installed. In Android Studio: Device Manager > Create device, or SDK Manager > SDK Platforms > a 'Google Play' image."
  local rel="${image#"$SDK"/}"                       # system-images/android-37.0/google_apis_playstore/arm64-v8a
  local target; target="$(cut -d/ -f2 <<<"$rel")"    # android-37.0
  local abi; abi="$(basename "$image")"
  local dir="$AVD_HOME/$AVD_NAME.avd"
  mkdir -p "$dir"
  cat >"$AVD_HOME/$AVD_NAME.ini" <<EOF
avd.ini.encoding=UTF-8
path=$dir
path.rel=avd/$AVD_NAME.avd
target=$target
EOF
  # Android Studio's "Medium Tablet" profile: 2560x1600 at 320 dpi, which Chrome
  # shows as a 1280x800 viewport in landscape, the size the app is designed for.
  cat >"$dir/config.ini" <<EOF
AvdId=$AVD_NAME
avd.ini.displayname=${AVD_NAME//_/ }
avd.ini.encoding=UTF-8
PlayStore.enabled=true
abi.type=$abi
hw.cpu.arch=$([[ "$abi" == arm64-v8a ]] && echo arm64 || echo x86_64)
hw.cpu.ncore=4
hw.ramSize=4096
vm.heapSize=512
disk.dataPartition.size=6G
hw.device.manufacturer=Generic
hw.device.name=medium_tablet
hw.lcd.width=2560
hw.lcd.height=1600
hw.lcd.density=320
hw.initialOrientation=landscape
hw.keyboard=yes
hw.mainKeys=no
hw.dPad=no
hw.trackBall=no
hw.gpu.enabled=yes
hw.gpu.mode=auto
hw.camera.back=virtualscene
hw.camera.front=emulated
hw.accelerometer=yes
hw.gyroscope=yes
hw.sensors.orientation=yes
hw.audioInput=yes
hw.battery=yes
hw.sdCard=yes
sdcard.size=512M
showDeviceFrame=no
skin.dynamic=yes
skin.name=2560x1600
skin.path=2560x1600
image.sysdir.1=$rel/
tag.id=google_apis_playstore
tag.ids=google_apis_playstore
tag.display=Google Play
tag.displaynames=Google Play
target=$target
runtime.network.latency=none
runtime.network.speed=full
fastboot.forceColdBoot=no
fastboot.forceFastBoot=yes
EOF
  say "Created emulator $AVD_NAME ($target, $abi). It also appears in Android Studio's Device Manager."
}

# ---------- start ----------
serial() { # serial of the running emulator for $AVD_NAME, if any
  local s
  for s in $("$ADB" devices | awk '/^emulator-/{print $1}'); do
    if [[ "$("$ADB" -s "$s" emu avd name 2>/dev/null | head -1 | tr -d '\r')" == "$AVD_NAME" ]]; then echo "$s"; return; fi
  done
}

cmd_start() {
  need_sdk
  [[ -f "$AVD_HOME/$AVD_NAME.ini" ]] || cmd_avd
  "$ADB" start-server >/dev/null
  if [[ -z "$(serial)" ]]; then
    say "Booting $AVD_NAME (the first boot takes a minute or two)..."
    mkdir -p "$STATE_DIR"
    nohup "$EMULATOR" -avd "$AVD_NAME" -netdelay none -netspeed full >"$STATE_DIR/emulator.log" 2>&1 &
  fi
  local s="" i
  for i in $(seq 1 180); do s="$(serial)"; [[ -n "$s" ]] && break; sleep 1; done
  [[ -n "$s" ]] || die "The emulator didn't come up. See $STATE_DIR/emulator.log"
  for i in $(seq 1 300); do
    [[ "$("$ADB" -s "$s" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == "1" ]] && { say "$AVD_NAME is ready ($s)."; return; }
    sleep 1
  done
  die "The emulator didn't finish booting. See $STATE_DIR/emulator.log"
}

# ---------- serve ----------
emulator_env() {
  # Same as tests/e2e/harness.ts: emulators only, real credentials blanked.
  # The project id must match the one the emulator data was seeded under.
  local project="${PROJECT_ID:-}"
  if [[ -z "$project" && -f "$REPO/.env" ]]; then
    project="$(sed -n 's/^NEXT_PUBLIC_FIREBASE_PROJECT_ID=//p' "$REPO/.env" | tr -d '"'"'"' \r')"
  fi
  project="${project:-demo-scouting}"
  ENV_VARS=(
    NODE_ENV=production
    FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
    FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
    FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199
    NEXT_PUBLIC_FIREBASE_PROJECT_ID="$project"
    NEXT_PUBLIC_FIREBASE_API_KEY=emulator-api-key
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="$project.firebaseapp.com"
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="$project.appspot.com"
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=0
    NEXT_PUBLIC_FIREBASE_APP_ID=1:0:web:0
    NEXT_PUBLIC_FIREBASE_RECAPTCHA_SITE_KEY=emulator-site-key  # turns App Check on, as in production
    NEXT_PUBLIC_APPCHECK_DEBUG_TOKEN=
    FIREBASE_CLIENT_EMAIL=
    FIREBASE_PRIVATE_KEY=
    TBA_API_KEY=
    STATBOTICS_ENABLED=
  )
}

clear_data_cache() { rm -rf "$REPO/.next/cache/fetch-cache"; }

server_running() { [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; }

cmd_serve() {
  local p
  for p in "${FIREBASE_PORTS[@]}"; do
    responds "http://127.0.0.1:$p/" || die "No Firebase emulator on port $p. Start them first: npx firebase-tools emulators:start --only auth,firestore,storage"
  done
  if server_running; then say "Server already running on :$PORT (pid $(cat "$PID_FILE")). Run 'stop' first to rebuild."; return; fi
  responds "http://localhost:$PORT/" && die "Something else is already using port $PORT. Set PORT=... to use another."
  [[ -d "$REPO/node_modules/next" ]] || die "No node_modules in $REPO. Run npm install there first."
  emulator_env
  mkdir -p "$STATE_DIR"
  clear_data_cache # Next caches Firestore reads between builds; don't mix emulator and real data.
  say "Building $REPO (production) ..."
  (cd "$REPO" && env "${ENV_VARS[@]}" node node_modules/next/dist/bin/next build) >"$STATE_DIR/build.log" 2>&1 \
    || { tail -30 "$STATE_DIR/build.log"; die "Build failed. Full log: $STATE_DIR/build.log"; }
  say "Starting the server on :$PORT ..."
  (cd "$REPO" && { nohup env "${ENV_VARS[@]}" node node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$PORT" >"$LOG_FILE" 2>&1 & echo $! >"$PID_FILE"; })
  local i
  for i in $(seq 1 60); do responds "http://localhost:$PORT/" && { say "Serving http://localhost:$PORT (log: $LOG_FILE)."; return; }; sleep 1; done
  die "The server didn't start. See $LOG_FILE"
}

# ---------- connect ----------
cmd_connect() {
  need_sdk
  local s; s="$(serial)"; [[ -n "$s" ]] || die "$AVD_NAME isn't running. Run: $0 start"
  local p
  for p in "$PORT" "${FIREBASE_PORTS[@]}"; do "$ADB" -s "$s" reverse "tcp:$p" "tcp:$p" >/dev/null; done
  say "Forwarded localhost:$PORT and Firebase ports ${FIREBASE_PORTS[*]} into $AVD_NAME."
  "$ADB" -s "$s" shell am start -a android.intent.action.VIEW -d "http://localhost:$PORT/" com.android.chrome >/dev/null 2>&1 \
    || "$ADB" -s "$s" shell am start -a android.intent.action.VIEW -d "http://localhost:$PORT/" >/dev/null
  say "Opened http://localhost:$PORT in Chrome on the tablet."
  echo "Debug it from the Mac: open chrome://inspect/#devices in desktop Chrome."
}

# ---------- status / stop ----------
cmd_status() {
  local s=""; [[ -x "$ADB" ]] && s="$(serial || true)"
  echo "emulator:  ${s:-not running} ($AVD_NAME)"
  if server_running; then echo "server:    running on :$PORT (pid $(cat "$PID_FILE"), $REPO)"; else echo "server:    not running"; fi
  local p; for p in "${FIREBASE_PORTS[@]}"; do responds "http://127.0.0.1:$p/" && echo "firebase:  :$p up" || echo "firebase:  :$p DOWN"; done
  [[ -n "$s" ]] && { echo "forwards:"; "$ADB" -s "$s" reverse --list | sed 's/^/  /'; }
  return 0
}

cmd_stop() {
  if server_running; then kill "$(cat "$PID_FILE")" && say "Stopped the server on :$PORT."; else say "No server to stop."; fi
  rm -f "$PID_FILE"
  clear_data_cache
  local s=""; [[ -x "$ADB" ]] && s="$(serial || true)"
  [[ -n "$s" ]] && "$ADB" -s "$s" reverse --remove-all >/dev/null 2>&1 || true
  echo "The emulator is still running; close its window (or: adb -s <serial> emu kill) when you're done."
}

case "${1:-}" in
  avd) cmd_avd ;;
  start) cmd_start ;;
  serve) cmd_serve ;;
  connect) cmd_connect ;;
  all) cmd_avd; cmd_start; cmd_serve; cmd_connect ;;
  status) cmd_status ;;
  stop) cmd_stop ;;
  *) sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
