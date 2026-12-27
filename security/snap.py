import time, sys, re
sys.path.insert(0, "security")
import android_journeys as j
import xml.etree.ElementTree as ET
def settle():
    last = None
    while (now := ET.tostring(j.screen())) != last:
        last = now
for n in range(24):
    wait = n % 2 == 1
    try:
        j.begin()
        if wait: settle()
        root = j.screen(); node = j.find(root, "Snap"); seen = j.shown(root)
        j.tap_node(node)
        try:
            j.wait_for("Take photo", 12); print(f"SNAP settled={wait} opened", flush=True)
        except AssertionError:
            print(f"SNAP settled={wait} MISSED box={j.bounds(node)} before={seen} after={j.shown(j.screen())}", flush=True)
            j.tap("Snap"); j.wait_for("Take photo", 12); print("SNAP second tap opened", flush=True)
    except AssertionError as e: print("SNAP error", e, flush=True)
