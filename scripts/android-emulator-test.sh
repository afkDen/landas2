#!/usr/bin/env bash
# Runs the instrumentation tests on a started emulator (.github/workflows/android.yml): the real app
# without signal, with signal and restarted without signal, then the walk with the screen off.
set -euo pipefail

app=ph.landas.app
mkdir -p screenshots
adb wait-for-device
adb logcat -c || true
adb logcat > logcat.log &
trap 'kill $! 2>/dev/null || true' EXIT
adb install -r -t android-artifacts/app-debug.apk
adb install -r -t android-artifacts/app-debug-androidTest.apk
adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true
for permission in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do
  adb shell pm grant "$app" "android.permission.$permission"
done

test_once() {
  echo "== $1"
  adb shell am instrument -w -e debug false -e class "$app.$1" "$app.test/androidx.test.runner.AndroidJUnitRunner" | tee last.log
  cat last.log >> instrumentation.log
  adb pull "/sdcard/Android/data/$app/files/." screenshots || true
  grep -q "OK (" last.log
}
# Google Play services sometimes restart on a fresh emulator and Android then stops every app that uses them.
# Only a test that ended that way runs a second time.
services_restarted() { adb logcat -d -t 4000 | grep -q "Killing .*:$app/.* in dying proc com.google.android.gms"; }
run() { test_once "$1" || { services_restarted && sleep 15 && test_once "$1"; }; }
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
