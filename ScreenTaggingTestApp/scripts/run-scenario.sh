#!/bin/bash
# Runs one hands-free scenario of ScreenTaggingTestApp on an iOS simulator and an Android emulator,
# capturing screenshots and UXCam tag logs.
#
#   UXCAM_APP_KEY=<key> IOS_UDID=<booted simulator udid> [TRACKING=false] scripts/run-scenario.sh <full|extras|single|nonav> [out-dir]
#
# TRACKING=false runs the same scenario without automatic tagging (baseline, user identity suffix -baseline).
#
# Prerequisites: app built and installed on both (see README.md), Metro running from this folder,
# `adb reverse tcp:8081 tcp:8081`. The key and mode are written into App.tsx only for the run and reset after.
set -u
MODE=$1
TRACKING=${TRACKING:-true}
case $TRACKING in true|false) ;; *) echo "TRACKING must be true or false" >&2; exit 2;; esac
OUT=${2:-/tmp/screen-tagging-runs}/$MODE$([ "$TRACKING" = true ] || echo -baseline)
: "${UXCAM_APP_KEY:?set UXCAM_APP_KEY}"; : "${IOS_UDID:?set IOS_UDID}"
HERE=$(cd "$(dirname "$0")/.." && pwd); APP=$HERE/App.tsx
case $MODE in full) STEPS=18;; extras) STEPS=12;; *) STEPS=2;; esac
IOS_BUNDLE=org.reactjs.native.example.ScreenTaggingTestApp; ANDROID_PKG=com.screentaggingtestapp
rm -rf "$OUT"; mkdir -p "$OUT/ios" "$OUT/android"
cleanup() { sed -i '' -E "s/^export const APP_KEY = '[^']*';/export const APP_KEY = '';/; s/^export const MODE: Mode = '[a-z]+';/export const MODE: Mode = 'full';/; s/^export const TRACKING = [a-z]+;/export const TRACKING = true;/" "$APP"; }
trap cleanup EXIT
sed -i '' -E "s/^export const MODE: Mode = '[a-z]+';/export const MODE: Mode = '$MODE';/; s/^export const APP_KEY = '[^']*';/export const APP_KEY = '$UXCAM_APP_KEY';/; s/^export const TRACKING = [a-z]+;/export const TRACKING = $TRACKING;/" "$APP"
for _ in $(seq 1 30); do curl -s "http://localhost:8081/index.bundle?platform=ios&dev=true&minify=false" | grep -q "MODE = '$MODE'" && curl -s "http://localhost:8081/index.bundle?platform=ios&dev=true&minify=false" | grep -q "TRACKING = $TRACKING" && break; sleep 2; done
DUR=$(( (STEPS + 1) * 5 + 8 ))

# iOS: screenshot 2.5 s after each step, anchored on the first UXCam tag (JS logs don't reach os_log).
xcrun simctl terminate "$IOS_UDID" $IOS_BUNDLE 2>/dev/null
( until xcrun simctl spawn "$IOS_UDID" log show --last 20s --style compact --predicate 'process == "ScreenTaggingTestApp" AND eventMessage CONTAINS "tagScreenName called"' 2>/dev/null | grep -q called; do sleep 0.5; done
  sleep 2; xcrun simctl io "$IOS_UDID" screenshot "$OUT/ios/00.png" >/dev/null 2>&1
  for i in $(seq 1 $STEPS); do sleep 5; xcrun simctl io "$IOS_UDID" screenshot "$OUT/ios/$(printf %02d $i).png" >/dev/null 2>&1; done ) &
sleep 1; xcrun simctl launch "$IOS_UDID" $IOS_BUNDLE >/dev/null
sleep $DUR
xcrun simctl launch "$IOS_UDID" com.apple.Preferences >/dev/null   # background (not kill) so the session uploads
xcrun simctl spawn "$IOS_UDID" log show --last $((DUR + 10))s --style compact --predicate 'process == "ScreenTaggingTestApp" AND eventMessage CONTAINS "[UXCam"' 2>/dev/null > "$OUT/ios-uxcam.log"

# Android: screenshot 2.5 s after each "[AutoTest] step" log line.
adb shell am force-stop $ANDROID_PKG; adb logcat -c
adb logcat > "$OUT/android-logcat.txt" 2>&1 & LOGCAT=$!
( tail -n +1 -f "$OUT/android-logcat.txt" | while read -r line; do
    case "$line" in
      *"[AutoTest] starting"*) (sleep 3; adb exec-out screencap -p > "$OUT/android/00.png") & ;;
      *"[AutoTest] step "*) n=$(echo "$line" | sed -E 's/.*step ([0-9]+).*/\1/'); (sleep 2.5; adb exec-out screencap -p > "$OUT/android/$(printf %02d "$n").png") & ;;
      *"[AutoTest] done"*) exit 0 ;;
    esac
  done ) & WATCH=$!
sleep 1; adb shell am start -n $ANDROID_PKG/.MainActivity >/dev/null
for _ in $(seq 1 $((DUR / 2 + 10))); do grep -q "AutoTest\] done" "$OUT/android-logcat.txt" && break; sleep 2; done
sleep 4; adb shell input keyevent KEYCODE_HOME; sleep 2
kill $LOGCAT $WATCH 2>/dev/null
grep "Screen tagged with name" "$OUT/android-logcat.txt" | sed 's/.*name: //' | uniq > "$OUT/android-tags.txt"
echo "done: $OUT (sessions upload in ~1-3 min; verify the recorded timelines in UXCam)"
