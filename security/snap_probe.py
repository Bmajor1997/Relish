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
grant = sys.argv[2] == "1"
def cleared():
    d.shell(f"am force-stop {d.PACKAGE}; pm clear {d.PACKAGE}")
    if grant: d.shell(f"pm grant {d.PACKAGE} android.permission.CAMERA")
def start(url):
    d.shell(f"am force-stop {d.PACKAGE}")
    d.shell(f"am start -W -n {d.PACKAGE}/.MainActivity", timeout=90)
d.launch = start
d.clear = cleared
print(d.shell(f"dumpsys package {d.PACKAGE} | grep -E 'targetSdk|versionName'"))
scales(0)
j.begin()
j.tab("Settings"); j.wait_for("Appearance & photos")
x, y = d.center(j.wait_for("Snap"))
import base64, io
from pathlib import Path
from PIL import Image
def small(path):
    d.picture(Path(path)); i=Image.open(path).convert('RGB'); i.thumbnail((240,520)); b=io.BytesIO(); i.save(b,'JPEG',quality=45)
    print('PIC',path,base64.b64encode(b.getvalue()).decode(),flush=True)
# Relaunch with animations on, as on a real phone: Home's photo wall keeps moving.
scales(1)
for wait in (20, 4):
    d.shell(f"am force-stop {d.PACKAGE}")
    d.shell(f"am start -W -n {d.PACKAGE}/.MainActivity", timeout=90)
    time.sleep(8)
    d.press(540, 1629)  # Continue in test mode
    time.sleep(wait)
    subprocess.run(["adb", "logcat", "-c"])
    small(f"{wait}-before.png")
    for n in range(3):
        d.press(x, y)
        for t in (0.3, 4):
            time.sleep(t); report(f"wait {wait} press {n} after {t}")
        small(f"{wait}-press{n}.png")
    pid = d.shell(f"pidof {d.PACKAGE}").strip()
    print(d.shell(f"logcat -d --pid={pid} | grep -E 'SNAP|FATAL|Error|ReactNative' | tail -80"))
