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


def wait_for(label, stage):
    for _ in range(12):
        # Never accept an old successful dump after a failed dump command.
        try:
            adb("shell", "rm", "-f", "/sdcard/relish-functional.xml")
            adb("shell", "uiautomator", "dump", "/sdcard/relish-functional.xml")
            xml = adb("shell", "cat", "/sdcard/relish-functional.xml")
            Path(f"android-smoke-{stage}.xml").write_text(xml, encoding="utf-8")
            node = find_node(xml, label)
            if node is not None:
                return node
        except (subprocess.SubprocessError, ET.ParseError):
            pass
        time.sleep(1)
    raise RuntimeError(f"Relish did not render {label!r} during {stage}")


def main():
    adb("shell", "input", "tap", *tap_point(wait_for("Get started", "welcome")))
    wait_for("See it work", "samples")
    adb("shell", "input", "tap", *tap_point(wait_for("Margarita, Cocktail. See recipe", "sample-button")))
    wait_for("Ingredients", "recipe")
    adb("shell", "input", "tap", *tap_point(wait_for("Close recipe", "recipe-close")))
    adb("shell", "input", "tap", *tap_point(wait_for("Next", "sample-return")))
    wait_for("What are you here for?", "next-step")
    print("Relish opened a bundled recipe, closed it, and advanced the tour without signing in.")


if __name__ == "__main__":
    main()
