import subprocess, sys, time, collections
sys.path.insert(0, "security")
import android_journeys as j
import xml.etree.ElementTree as ET
KINDS = {"instant": ("input tap {0} {1}", 0), "pause_then_instant": ("input tap {0} {1}", 1), "finger": ("input swipe {0} {1} {0} {1} 100", 0)}
def state():
    root = j.screen(); node = j.find(root, "Vegan")
    return ET.tostring(root), j.bounds(node)
def go(load, rounds):
    hogs = [subprocess.Popen(["sh", "-c", "while :; do :; done"]) for _ in range(load)]
    count = collections.Counter(); 
    try:
        for n in range(rounds):
            for kind, (command, pause) in KINDS.items():
                before, (x1, y1, x2, y2) = state()
                time.sleep(pause)
                j.adb("logcat", "-c")
                j.shell(command.format((x1 + x2) // 2, (y1 + y2) // 2))
                end = time.monotonic() + 5; ok = False
                while time.monotonic() < end and not ok:
                    ok = state()[0] != before
                count[kind, ok] += 1
                if not ok:
                    log = j.adb("logcat", "-d", "-v", "time")
                    print("TAPS missed", kind, [l[:200] for l in log.splitlines() if any(w in l for w in ("Input", "ReactNative", "relish", "Choreo", "anr", "ANR"))][-12:], flush=True)
    finally:
        for hog in hogs: hog.kill()
    print("TAPS load", load, dict(count), flush=True)
j.clear(); j.tap("Get started"); j.wait_for("See it work"); j.tap("Next"); j.wait_for("What are you here for?"); j.tap("Next"); j.wait_for("How do you eat?")
print("TAPS node", state()[0][:600], flush=True)
for load, rounds in ((0, 15), (4, 30), (8, 30)): go(load, rounds)
