import sys, time, re, subprocess
sys.path.insert(0, "security")
import android_journeys as j
import android_device as d
moving = sys.argv[1] == "1"
def scales(v):
    for s in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
        d.shell(f"settings put global {s} {v}")
def report(name):
    print("==", name, flush=True)
    print(d.shell("dumpsys window windows | grep -E 'Window #|mCurrentFocus|mAttrs' | grep -iE 'meals|Focus' | head -20 || true"))
clear = d.clear
def cleared():
    clear()
    for p in ("ACCESS_LOCAL_NETWORK", "NEARBY_WIFI_DEVICES", "CAMERA"):
        subprocess.run(["adb", "shell", f"pm grant {d.PACKAGE} android.permission.{p}"], capture_output=True)
d.clear = cleared
print(d.shell(f"dumpsys package {d.PACKAGE} | grep -E 'targetSdk|versionName'"))
scales(0)
j.begin()
j.tab("Settings"); j.wait_for("Appearance & photos")
x, y = d.center(j.wait_for("Snap"))
if moving: scales(1)
time.sleep(2)
subprocess.run(["adb", "logcat", "-c"])
report("before")
d.press(x, y); time.sleep(1); report("1 s after Snap"); time.sleep(5); report("6 s after Snap")
scales(0); time.sleep(1)
try: print("SCREEN", j.shown(j.screen())[:40])
except AssertionError as e: print("SCREEN?", e)
d.press(x, y); time.sleep(4); report("second press")
try: print("SCREEN", j.shown(j.screen())[:40])
except AssertionError as e: print("SCREEN?", e)
pid = d.shell(f"pidof {d.PACKAGE}").strip()
print(d.shell(f"logcat -d --pid={pid} | grep -vE 'GC|gralloc|OpenGL|EGL' | tail -70"))
