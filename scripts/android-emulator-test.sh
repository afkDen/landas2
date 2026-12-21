#!/usr/bin/env bash
# Runs the instrumentation tests on a started emulator (.github/workflows/android.yml): the walk with the screen off,
# then the real app without signal, with signal, and restarted without signal.
set -euo pipefail

app=ph.landas.app
adb wait-for-device
adb install -r -t android-artifacts/app-debug.apk
adb install -r -t android-artifacts/app-debug-androidTest.apk
adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true
for permission in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
  adb shell pm grant "$app" "android.permission.$permission"
done

run() {
  echo "== $1"
  adb shell am instrument -w -e debug false -e class "$app.$1" "$app.test/androidx.test.runner.AndroidJUnitRunner" | tee last.log
  cat last.log >> instrumentation.log
  if ! grep -q "OK (" last.log; then
    adb logcat -d -t 400 > logcat.log || true
    screenshots
    exit 1
  fi
}
screenshots() { adb pull "/sdcard/Android/data/$app/files" screenshots || true; }
airplane() { adb shell cmd connectivity airplane-mode "$1"; sleep 5; }

airplane enable
run LiveSiteInstrumentedTest#firstStartWithoutSignalExplainsItself
airplane disable
run LiveSiteInstrumentedTest#opensTheLiveSiteWithServerAndPhone
airplane enable
adb shell am force-stop "$app"
run LiveSiteInstrumentedTest#restartWithoutSignalOpensTheMap
airplane disable
run ScreenOffGuidanceInstrumentedTest
screenshots
