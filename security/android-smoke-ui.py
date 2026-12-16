"""Exercise the bundled onboarding recipe without an account or network service."""
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from pathlib import Path


def find_node(xml, label):
    for node in ET.fromstring(xml).iter("node"):
        if label in (node.get("text"), node.get("content-desc")):
            return node
    return None


def tap_point(node):
    match = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if not match:
        raise ValueError("Missing or invalid screen bounds")
    x1, y1, x2, y2 = map(int, match.groups())
    if x2 <= x1 or y2 <= y1:
        raise ValueError("The control is not visible")
    return str((x1 + x2) // 2), str((y1 + y2) // 2)


def adb(*args):
    return subprocess.run(["adb", *args], check=True, capture_output=True, text=True, timeout=15).stdout


def dismiss_launcher_anr(xml):
    """Dismiss only the emulator launcher's known ANR, never an application ANR."""
    root = ET.fromstring(xml)
    titles = [node.get("text", "") for node in root.iter("node")]
    if not any("isn't responding" in title or "is not responding" in title for title in titles):
        return False
    if "Quickstep isn't responding" not in titles:
        raise RuntimeError("An unexpected app stopped responding during the smoke test")
    for node in root.iter("node"):
        if node.get("package") == "android" and node.get("resource-id") == "android:id/aerr_close":
            adb("shell", "input", "tap", *tap_point(node))
            return True
    raise RuntimeError("The launcher ANR has no visible Close app control")


def wait_for(label, stage, retry_control=None):
    for _ in range(12):
        # Never accept an old successful dump after a failed dump command.
        try:
            adb("shell", "rm", "-f", "/sdcard/relish-functional.xml")
            adb("shell", "uiautomator", "dump", "/sdcard/relish-functional.xml")
            xml = adb("shell", "cat", "/sdcard/relish-functional.xml")
            Path(f"android-smoke-{stage}.xml").write_text(xml, encoding="utf-8")
            if dismiss_launcher_anr(xml):
                continue
            node = find_node(xml, label)
            if node is not None:
                return node
            # A launcher dialog can intercept the first tap. Retry only while the
            # original control is still visible; never advance an extra tour step.
            previous = find_node(xml, retry_control) if retry_control else None
            if previous is not None:
                adb("shell", "input", "tap", *tap_point(previous))
        except (subprocess.SubprocessError, ET.ParseError):
            pass
        time.sleep(1)
    raise RuntimeError(f"Relish did not render {label!r} during {stage}")


def main():
    adb("shell", "input", "tap", *tap_point(wait_for("Get started", "welcome")))
    wait_for("See it work", "samples", retry_control="Get started")
    adb("shell", "input", "tap", *tap_point(wait_for("Margarita, Cocktail. See recipe", "sample-button")))
    wait_for("Ingredients", "recipe")
    adb("shell", "input", "tap", *tap_point(wait_for("Close recipe", "recipe-close")))
    adb("shell", "input", "tap", *tap_point(wait_for("Next", "sample-return")))
    wait_for("What are you here for?", "next-step")
    print("Relish opened a bundled recipe, closed it, and advanced the tour without signing in.")


if __name__ == "__main__":
    main()
