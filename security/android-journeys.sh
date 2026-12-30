#!/usr/bin/env bash
# Installs the development app on the running emulator and completes the journeys in android_journeys.py, then those of
# people who sign in, in android_account_journeys.py.
# Needs a rooted emulator image (to move the clock to a Sunday), and apps/mobile and server dependencies installed.
set -euo pipefail
apk=$1
finish() {
  adb logcat -d > device-logcat.txt || true
}
source security/journey-servers.sh android 10.0.2.2

adb root
adb wait-for-device
# With animations off, Android reports Reduce Motion and the app's moving pictures hold still.
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$scale" 1
done
adb shell settings put global auto_time 0
adb shell settings put secure show_ime_with_hard_keyboard 0
# The key that unlocked the emulator can find its home screen still starting. It then never answers, and Android says so
# over Relish every few seconds. Starting it afresh drops that key.
adb shell am force-stop com.android.launcher3
adb install -r "$apk"
adb logcat -c
failed=0
python3 security/android_journeys.py "a photo offers dishes" || failed=1
adb logcat -d | grep -iE "ReactNative|AndroidRuntime|Modal|Dialog|WindowManager|mealsandmixers" | tail -80 || true
exit "$failed"
