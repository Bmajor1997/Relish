#!/usr/bin/env bash
set -euo pipefail
package=com.mealsandmixers.app
evidence() {
  adb logcat -d > android-smoke-logcat.txt || true
  adb exec-out screencap -p > android-smoke-screen.png || true
}
trap evidence EXIT
# A standalone release must contain its JS bundle before it reaches the emulator.
python3 - "$1" <<'PY'
import sys
import zipfile
with zipfile.ZipFile(sys.argv[1]) as apk:
    if apk.getinfo('assets/index.android.bundle').file_size == 0:
        raise SystemExit('The APK has an empty JavaScript bundle')
PY
adb install -r "$1"
adb logcat -c
# The start screen's photos drift without end, and uiautomator can't capture a screen that never goes idle. With
# animations off, Android reports Reduce Motion, so the photos hold still (as they do for people who turn it on).
for scale in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$scale" 0
done
adb shell am force-stop "$package"
adb shell am start -W -n "$package/.MainActivity" | tee android-smoke-launch.txt
grep -q 'Status: ok' android-smoke-launch.txt
for attempt in $(seq 1 30); do
  adb shell uiautomator dump /sdcard/recipeak-smoke.xml >/dev/null 2>&1 || true
  adb shell cat /sdcard/recipeak-smoke.xml > android-smoke-ui.xml || true
  # Require rendered application content, rather than merely a live process or splash screen.
  if grep -q 'Get started' android-smoke-ui.xml; then
    adb shell dumpsys activity activities > android-smoke-activity.txt
    grep -E 'mResumedActivity|topResumedActivity' android-smoke-activity.txt | grep -q "$package"
    python3 security/android-smoke-ui.py
    adb logcat -d -s ReactNativeJS:E ReactNative:E AndroidRuntime:E > android-smoke-errors.txt
    if grep -Eq 'FATAL EXCEPTION|JavascriptException|TypeError:|ReferenceError:|Invariant Violation|Unable to load script' android-smoke-errors.txt; then
      echo 'A fatal application error occurred during the smoke test.' >&2
      exit 1
    fi
    adb shell pidof "$package" >/dev/null
    echo 'Bundled Relish completed its offline recipe smoke test.'
    exit 0
  fi
  # A busy CI emulator can freeze one of Android's own apps (its launcher, "Quickstep"), and that app's "isn't
  # responding" pop-up covers the screen, so the dump shows only the pop-up. Answer "Wait" for the other app and look
  # again; the app must still show its first-launch screen in time. A pop-up about this app itself still fails.
  if grep -q "isn.t responding" android-smoke-ui.xml; then
    if grep -qE 'text="(Relish|Recipeak|Meals and Mixers)[^"]*isn.t responding' android-smoke-ui.xml; then
      echo 'The app itself stopped responding.' >&2
      break
    fi
    # Each lookup may find nothing, which must not end the script (set -e): it just looks again.
    wait_button=$(grep -o '<node [^>]*resource-id="android:id/aerr_wait"[^>]*>' android-smoke-ui.xml | head -n 1 || true)
    [ -n "$wait_button" ] || wait_button=$(grep -o '<node [^>]*text="Wait"[^>]*>' android-smoke-ui.xml | head -n 1 || true)
    bounds=$(grep -o 'bounds="[^"]*"' <<<"$wait_button" | grep -o '[0-9]\+' | tr '\n' ' ' || true)
    x1='' y1='' x2='' y2=''
    read -r x1 y1 x2 y2 _ <<<"$bounds" || true
    if [ -n "$y2" ]; then
      echo "Android showed: $(grep -o 'text="[^"]*isn.t responding"' android-smoke-ui.xml | head -n 1). Answering Wait." >&2
      adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2)) || true
    fi
  fi
  sleep 2
done
echo 'Relish did not render its first-launch screen within 60 seconds.' >&2
# Say why in the job log too, so a failure can be read without downloading the evidence: the app's own errors,
# whether it is still running, and the words on screen.
echo '--- app errors (ReactNativeJS, AndroidRuntime) ---' >&2
adb logcat -d -s ReactNativeJS:W ReactNative:E AndroidRuntime:E 2>/dev/null | tail -n 60 >&2 || true
echo '--- running ---' >&2
adb shell pidof "$package" >&2 || echo 'not running' >&2
echo '--- on screen ---' >&2
grep -o 'text="[^"]*"' android-smoke-ui.xml 2>/dev/null | head -n 40 >&2 || echo 'no screen dump' >&2
exit 1
