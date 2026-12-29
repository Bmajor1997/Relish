"""After a fresh start, what happens in the box around a lost letter, and does keeping React Native out of it help?"""
import collections
from pathlib import Path
import time
import traceback

import android_journeys as j
import ios_device as d

WORDS = "French Toast"
BOX = "Search meals, drinks and ingredients"
NOTES = Path("/tmp/relish_typed.log")


def value():
    box = next(iter(d.ask(f"{d.sessions[0]}/element/active").values()))
    return str(d.ask(f"{d.sessions[0]}/element/{box}/attribute/value") or "")


j.begin()
seen, shown = collections.Counter(), set()
end = time.monotonic() + 62 * 60
while time.monotonic() < end:
    try:
        NOTES.unlink(missing_ok=True)
        j.restart()
        j.tab("Explore")
        j.tap(BOX)
        time.sleep(0.5)
        d.touch("wda/keys", value=[WORDS], frequency=10)
        time.sleep(1)
        found = value()
        notes = NOTES.read_text().splitlines() if NOTES.exists() else []
        kind = next((line.split("KIND ")[1] for line in notes if "KIND " in line), "unknown")
        seen[kind, found == WORDS] += 1
        differs = any("DIFFERS" in line for line in notes)
        if found != WORDS or (kind, differs) not in shown:
            shown.add((kind, differs))
            print(f"{'LOST' if found != WORDS else 'SAMPLE'} {kind}: {found!r}", *notes[-90:], sep="\n    ", flush=True)
    except Exception:
        traceback.print_exc()
    print(f"RESULT so far: {dict(seen)}", flush=True)
print(f"RESULT: {dict(seen)}", flush=True)
