"""Drive two signed-in Relish flows on the CI emulator with local fixture data."""
import re
import subprocess
import sys
import time
from pathlib import Path
from xml.etree import ElementTree

PACKAGE = "com.mealsandmixers.app"
DEVICE_XML = "/sdcard/relish-feature-smoke.xml"
EVIDENCE = Path("android-smoke-features.xml")


def adb(*args, check=True):
    return subprocess.run(["adb", *args], check=check, capture_output=True, timeout=25).stdout


def view():
    adb("shell", "rm", "-f", DEVICE_XML)
    adb("shell", "uiautomator", "dump", DEVICE_XML, check=False)
    result = adb("exec-out", "cat", DEVICE_XML, check=False)
    if not result:
        return []
    EVIDENCE.write_bytes(result)
    return list(ElementTree.fromstring(result).iter("node"))


def find(pattern, timeout=35):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        for element in view():
            if any(re.search(pattern, element.get(a, ""), re.IGNORECASE) for a in ("content-desc", "text")):
                return element
        time.sleep(0.5)
    raise AssertionError(f"Could not find {pattern!r}; see the Android UI dump.")


def tap(pattern):
    element = find(pattern)
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", element.attrib["bounds"]))
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))


def main(apk):
    adb("install", "-r", apk)
    adb("shell", "pm", "clear", PACKAGE)
    adb("shell", "am", "start", "-W", "-n", f"{PACKAGE}/.MainActivity")
    tap(r"^Open your Weekly Wrap$")
    find(r"^Your week in food$")
    find(r"1 day logged.*220 calories")
    tap(r"^Close Weekly Wrap$")
    tap(r"^Kitchen$")
    tap(r"^Portion log(?:, tab.*)?$")
    tap(r"^Add food or drink$")
    tap(r"^What did you have\?$")
    adb("shell", "input", "text", "Eggs")
    tap(r"^Edit calories$")
    tap(r"^Calories for what you had$")
    adb("shell", "input", "text", "75")
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    tap(r"^Save entry$")
    find(r"\b75 cal(?:ories)?\b")
    find(r"protein\s+6\s*(?:grams|g)\b|^6 g$", timeout=65)
    find(r"\b75 cal(?:ories)?\b")
    print("Android rendered the Sunday Weekly Wrap and filled macros while preserving 75 manual calories.")


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    finally:
        Path("android-smoke-features-logcat.txt").write_bytes(adb("logcat", "-d", "-s", "ReactNativeJS:W", "AndroidRuntime:E", check=False))
        Path("android-smoke-features.png").write_bytes(adb("exec-out", "screencap", "-p", check=False))
