#!/usr/bin/env bash
# Starts an iPhone simulator and completes the journeys in android_journeys.py and android_account_journeys.py in the
# development app. Needs a Mac with Xcode, WebDriverAgent built in the folder of the second argument, and apps/mobile and server dependencies installed.
set -euo pipefail
DEVICE_APP=$1
DRIVER=$2
# iOS 26 keeps a GitHub Mac so busy (a load above 100 on three cores) that it loses touches.
runtime=$(xcrun simctl list runtimes | grep -o 'com.apple.CoreSimulator.SimRuntime.iOS-18-[0-9]*' | tail -1)
DEVICE_ID=$(xcrun simctl create "Relish journeys" "iPhone 16" "$runtime")
export DEVICE_APP DEVICE_ID JOURNEY_DEVICE=ios
finish() {
  [ -z "${driver:-}" ] || kill "$driver" || true
  xcrun simctl spawn "$DEVICE_ID" log show --last 5m --predicate 'process == "Relish"' > device-ios.log 2>&1 || true
  xcrun simctl delete "$DEVICE_ID" || true
}
source security/journey-servers.sh ios 127.0.0.1

xcrun simctl boot "$DEVICE_ID"
xcrun simctl bootstatus "$DEVICE_ID" -b
# Typed words must arrive as they were typed.
for setting in KeyboardAutocorrection KeyboardPrediction KeyboardAutocapitalization SmartPunctuationEnabled KeyboardPeriodShortcut; do
  xcrun simctl spawn "$DEVICE_ID" defaults write com.apple.Preferences "$setting" -bool NO
  xcrun simctl spawn "$DEVICE_ID" defaults write com.apple.keyboard.preferences "$setting" -bool NO
done
# Apple's push service can't connect from here. Its endless retries, and the log of them, keep the Mac so busy that touches
# and typed letters are lost. Relish's reminders come from the phone itself and don't use it.
xcrun simctl spawn "$DEVICE_ID" launchctl disable system/com.apple.apsd
xcrun simctl shutdown "$DEVICE_ID"
xcrun simctl boot "$DEVICE_ID"
xcrun simctl bootstatus "$DEVICE_ID" -b
xcrun simctl spawn "$DEVICE_ID" defaults write com.apple.Accessibility ReduceMotionEnabled -bool YES
# The first start of an app on a new simulator takes minutes, so it is not left to a journey.
xcrun simctl install "$DEVICE_ID" "$DEVICE_APP"
xcrun simctl launch "$DEVICE_ID" com.mealsandmixers.app || true
# iOS then indexes the new phone in the background. Touches are lost while that keeps the Mac busy.
for _ in $(seq 1 60); do
  load=$(sysctl -n vm.loadavg | awk '{print int($2)}')
  echo "Load $load"
  [ "$load" -lt 8 ] && break
  sleep 10
done
ps -Ao %cpu,comm -r | sed -n 1,12p | sed 's|/.*/||'
xcodebuild test-without-building -xctestrun "$(ls "$DRIVER"/*.xctestrun)" -destination "id=$DEVICE_ID" > device-driver.log 2>&1 &
driver=$!
for _ in $(seq 1 60); do
  curl --silent --fail --max-time 5 http://127.0.0.1:8100/status && break
  sleep 5
done
failed=0
# The app's own part that keeps React Native from losing a typed letter.
xcrun -sdk iphonesimulator clang -arch arm64 -mios-simulator-version-min=16.4 -fobjc-arc -framework UIKit -framework Foundation \
  security/steady_typing_test.m apps/mobile/modules/steady-typing/ios/SteadyTyping.m -o "$DRIVER/steady-typing-test"
xcrun simctl spawn "$DEVICE_ID" "$DRIVER/steady-typing-test" || failed=1
python3 security/android_account_journeys.py || failed=1
python3 security/android_account_journeys.py || failed=1
exit "$failed"
