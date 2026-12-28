#!/usr/bin/env bash
# Installs the development app on the running emulator and completes the journeys in android_journeys.py, then those of
# people who sign in, in android_account_journeys.py.
# Needs a rooted emulator image (to move the clock to a Sunday), and apps/mobile and server dependencies installed.
set -euo pipefail
apk=$1
rm -f device-results.json
printf '{"account":"setup","plan":"free"}\n' > device-state.json
node security/device_server.mjs device-state.json > device-server.log 2>&1 &
server=$!
(cd apps/mobile && EXPO_PUBLIC_TEST_SERVER_URL=http://10.0.2.2:8787 CI=1 exec npx expo start --dev-client --port 8081) > device-metro.log 2>&1 &
metro=$!
# A second bundler gives the app sign-in settings, with a stand-in for the service that checks them.
(cd apps/mobile && EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:8787 EXPO_PUBLIC_TEST_AUTH_URL=http://10.0.2.2:8787 \
  EXPO_PUBLIC_FIREBASE_API_KEY=stand-in EXPO_PUBLIC_FIREBASE_PROJECT_ID=relish-journeys EXPO_PUBLIC_FIREBASE_APP_ID=1:1:web:1 \
  CI=1 exec npx expo start --dev-client --port 8082) > device-metro-accounts.log 2>&1 &
accounts=$!
finish() {
  adb logcat -d > device-logcat.txt || true
  kill "$server" "$metro" "$accounts" || true
}
trap finish EXIT

# The first bundle takes minutes, so each is made before the app asks for it.
for port in 8081 8082; do
  for _ in $(seq 1 60); do
    curl -fsS "http://127.0.0.1:$port/status" > /dev/null 2>&1 && break
    sleep 2
  done
  bundle=$(curl -fsS -H 'expo-platform: android' -H 'accept: application/expo+json,application/json' "http://127.0.0.1:$port/" |
    python3 -c 'import json, sys; print(json.load(sys.stdin)["launchAsset"]["url"])')
  curl -fsS --max-time 600 "$bundle" -o /dev/null
done
grep -q ready device-server.log

adb root
adb wait-for-device
# With animations off, Android reports Reduce Motion and the app's moving pictures hold still.
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$scale" 0
done
adb shell settings put global auto_time 0
adb shell settings put secure show_ime_with_hard_keyboard 0
# The key that unlocked the emulator can find its home screen still starting. It then never answers, and Android says so
# over Relish every few seconds. Starting it afresh drops that key.
adb shell am force-stop com.android.launcher3
adb install -r "$apk"
adb logcat -c
failed=0
python3 security/android_journeys.py || failed=1
python3 security/android_account_journeys.py || failed=1
exit "$failed"
