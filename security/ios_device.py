"""An iPhone simulator, as security/android_journeys.py uses it, through Apple's simctl and WebDriverAgent.

WebDriverAgent is Apple's own UI test framework behind a local web address; ios-journeys.sh starts it. Needs DEVICE_ID (a
booted simulator) and DEVICE_APP (the development app). The screen is read from what VoiceOver would be told, so a control
without a name can't be used here either.
"""
import atexit
import contextlib
import datetime
import http.client
import json
import os
import pathlib
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "com.mealsandmixers.app"
# A simulator has no camera, but it has a few photos of its own.
CAMERA = False
# What VoiceOver adds after a control's name, such as the diet beside Food preferences, can't be read here.
HINTS = False
# An iPhone lists a control as one thing, without the words inside it.
PARTS = False
SIZE = (393, 852)
HOST = "127.0.0.1"
FIELD = "TextField"
DEVICE = os.environ["DEVICE_ID"]
# A development build shows its own menu at first, and a floating button that would cover Relish's Skip.
MENU = ("-EXDevMenuShowFloatingActionButton", "NO", "-EXDevMenuShowsAtLaunch", "NO", "-EXDevMenuIsOnboardingFinished", "YES")
# Nothing here needs these, and reading them takes time.
UNUSED = "visible,frame,nativeFrame,traits,customActions,minValue,maxValue,placeholderValue"
# Questions iOS itself may ask over the app, with the answer that changes nothing.
QUESTIONS = {"Save Password?": "Not Now", "Would you like to save this password": "Not Now",
             "Would Like to Send You Notifications": "Allow"}


def run(*args, timeout=60):
    done = subprocess.run([str(arg) for arg in args], capture_output=True, text=True, timeout=timeout)
    if done.returncode:
        print("Failed:", *args, done.stdout[-500:], done.stderr[-1500:], flush=True)
        done.check_returncode()
    return done.stdout


def simctl(action, *args, timeout=240):
    return run("xcrun", "simctl", action, DEVICE, *args, timeout=timeout)


def ask(path, body=None):
    """One request to WebDriverAgent."""
    connection = http.client.HTTPConnection(HOST, 8100, timeout=180)
    with contextlib.closing(connection):
        connection.request("GET" if body is None else "POST", path, None if body is None else json.dumps(body),
                           {"Content-Type": "application/json"})
        answer = connection.getresponse()
        text = answer.read().decode(errors="replace")
    if answer.status >= 400:
        print("Refused:", path, text[:1500], flush=True)
        raise OSError(f"WebDriverAgent answered {answer.status}")
    return json.loads(text)["value"]


sessions = []


def touch(action, **body):
    if not sessions:
        sessions.append("/session/" + ask("/session", {"capabilities": {"alwaysMatch": {}}})["sessionId"])
        # Relish always has something moving, so waiting for it to stand still would never end.
        ask(sessions[0] + "/appium/settings", {"settings": {"waitForIdleTimeout": 0, "animationCoolOffTimeout": 0}})
    return ask(f"{sessions[0]}/{action}", body)


def stroke(points, milliseconds):
    (x1, y1), (x2, y2) = points
    touch("actions", actions=[{"type": "pointer", "id": "finger", "parameters": {"pointerType": "touch"}, "actions": [
        {"type": "pointerMove", "duration": 0, "x": x1, "y": y1}, {"type": "pointerDown", "button": 0},
        {"type": "pointerMove", "duration": milliseconds, "x": x2, "y": y2},
        # A finger that stops before it leaves doesn't send the page gliding on.
        {"type": "pause", "duration": 300}, {"type": "pointerUp", "button": 0}]}])


def keyboard_top(root):
    """How far down the screen the keyboard begins, or None while it is closed."""
    tops = [int(re.findall(r"-?\d+", node.get("bounds"))[1]) for node in root.iter("node")
            if node.get("class") == "Keyboard" and node.get("bounds")]
    return min(tops, default=None)


def hide_keyboard():
    """An iPhone keyboard has no button that closes it. A touch on plain words of the page does."""
    for attempt in range(6):
        root = screen()
        top = keyboard_top(root)
        if top is None:
            return
        plain = [box for node in root.iter("node") if node.get("class") == "StaticText" and node.get("alone") == "1" and node.get("bounds")
                 and SIZE[1] * 0.14 < (box := list(map(int, re.findall(r"-?\d+", node.get("bounds")))))[1] and box[3] < top]
        # The page behind a pop-up is listed as well. Its "Sign out" lies where the pop-up has Cancel, so words on any control,
        # in front or behind, are left alone while there are others.
        controls = [list(map(int, re.findall(r"-?\d+", node.get("bounds")))) for node in root.iter("node")
                    if node.get("class") in ("Button", FIELD) and node.get("bounds")]
        plain = [box for box in plain if not any(x1 <= (box[0] + box[2]) / 2 <= x2 and y1 <= (box[1] + box[3]) / 2 <= y2
                                                 for x1, y1, x2, y2 in controls)] or plain
        if attempt >= len(plain):
            # Done closes it as well, but also accepts what was typed.
            touch("wda/keys", value=["\n"])
            time.sleep(1)
            continue
        x1, y1, x2, y2 = sorted(plain, key=lambda box: -box[1])[attempt]
        touch("wda/tap", x=(x1 + x2) // 2, y=(y1 + y2) // 2)
        # A busy Mac takes seconds to close it, and the page moves with it: a second touch on where these words were could
        # land on another button, such as Cancel.
        end = time.monotonic() + 5
        while time.monotonic() < end:
            time.sleep(0.5)
            if keyboard_top(screen()) is None:
                time.sleep(0.5)
                return
    raise AssertionError("The keyboard stays open")


def convert(element, limit, parent):
    """One control in the form Android describes it. One past the edge of the screen has no place to touch."""
    frame = element.get("rect") or {}
    x, y, width, height = (float(frame.get(key) or 0) for key in ("x", "y", "width", "height"))
    limit = limit or (width, height)
    inside = 0 <= x + width / 2 <= limit[0] and 0 <= y + height / 2 <= limit[1]
    kind = str(element.get("type") or "")
    # A plain box repeats the words of everything in it, which VoiceOver never says.
    named = kind != "Other" or element.get("isNativeAccessibilityElement") == "1"
    node = ET.SubElement(parent, "node", {
        "content-desc": str(element.get("label") or "") if named else "",
        "text": str(element.get("value") or "") if named else "",
        "bounds": f"[{x:.0f},{y:.0f}][{x + width:.0f},{y + height:.0f}]" if inside else "",
        "enabled": "false" if element.get("isEnabled") == "0" else "true",
        "alone": str(element.get("isNativeAccessibilityElement") or ""),
        "class": FIELD if re.search("Text(Field|View)", kind) else kind,
    })
    for child in element.get("children") or []:
        convert(child, limit, node)
    return node


def read(found):
    root = ET.Element("hierarchy")
    convert(found, None, root)
    return root


def answer_ios(root):
    nodes = list(root.iter("node"))
    for question, answer in QUESTIONS.items():
        if any(question in node.get("content-desc") for node in nodes):
            for node in nodes:
                if node.get("content-desc") == answer and node.get("bounds"):
                    x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", node.get("bounds")))
                    touch("wda/tap", x=(x1 + x2) // 2, y=(y1 + y2) // 2)
                    return True
    return False


def screen():
    for _ in range(20):
        try:
            root = read(ask(f"/source?format=json&excluded_attributes={UNUSED}"))
        except (OSError, ValueError):
            time.sleep(0.5)
            continue
        if not answer_ios(root):
            return root
    raise AssertionError("The simulator could not describe the screen")


def alert_outside(title, seconds):
    """The simulator can't list a phone's alerts, so only the wait is kept: the timer's end is read in Relish."""
    time.sleep(seconds)


def tap_alert(title, seconds):
    """The simulator can't show or tap a phone's alerts, so only the wait is kept. False: the journey opens Relish itself."""
    time.sleep(seconds)
    return False


def uncover(y):
    """What the keyboard covers can't be touched, so the keyboard goes first, as it would for a person. True if it did."""
    top = keyboard_top(screen())
    if top is None or y < top:
        return False
    hide_keyboard()
    return True


def swipe(x1, y1, x2, y2, milliseconds):
    uncover(y1)
    stroke([(x1, y1), (x2, y2)], milliseconds)


def settle():
    """A page that has only just appeared doesn't take a touch yet, and may still move. Nobody is quicker than this."""
    time.sleep(1)
    return True


def press(x, y, settled=False):
    if not settled:
        settle()
    uncover(y)
    touch("wda/tap", x=x, y=y)


@contextlib.contextmanager
def held(x, y, seconds):
    """iOS describes a moving screen as well as a still one, so nothing has to be held."""
    yield


def seen_while_typing():
    """A person sees what they type, so the keyboard may not lie over the box."""
    top = keyboard_top(screen())
    box = next(iter(ask(f"{sessions[0]}/element/active").values()))
    place = ask(f"{sessions[0]}/element/{box}/rect")
    start, end = place["y"], place["y"] + place["height"]
    if top is not None and min(end, top) - start < 20:
        raise AssertionError(f"The keyboard covers the box being typed in, at {start:.0f} to {end:.0f}, keyboard from {top}")


def type_line(text):
    if text.strip():
        seen_while_typing()
    # At most ten letters a second, about as fast as a person.
    touch("wda/keys", value=[text], frequency=10)


def enter():
    type_line("\n")


def erase():
    type_line("\b" * 40)


def back():
    """An iPhone has no Back button. A sheet has Close, and on a page a finger from the left edge goes back."""
    for node in screen().iter("node"):
        if node.get("content-desc") in ("Close", "Close recipe") and node.get("bounds"):
            x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", node.get("bounds")))
            press((x1 + x2) // 2, (y1 + y2) // 2)
            return
    stroke([(1, SIZE[1] // 2), (SIZE[0] - 40, SIZE[1] // 2)], 300)
    time.sleep(0.7)


def set_clock(when):
    """The simulator shows the Mac's own time, so the Mac gets the right time back at the end."""
    if not moved:
        moved.append(True)
        now, since = datetime.datetime.now(), time.monotonic()
        atexit.register(lambda: set_mac_clock(now + datetime.timedelta(seconds=time.monotonic() - since)))
    set_mac_clock(when)


moved = []


def set_mac_clock(when):
    run("sudo", "date", f"{when:%m%d%H%M%Y.%S}")


def quietly(action):
    """Ending or removing an app that isn't there fails, or hangs for a while. Either way it is gone."""
    with contextlib.suppress(subprocess.TimeoutExpired):
        subprocess.run(["xcrun", "simctl", action, DEVICE, PACKAGE], capture_output=True, timeout=30)


def text_size(large):
    """The largest of an iPhone's ordinary text sizes, or its usual size. Takes effect when the app opens again."""
    simctl("ui", "content_size", "extra-extra-extra-large" if large else "large")


def launch(url):
    quietly("terminate")
    # Started without an address, a development build opens the last one by itself. A link sent after that loads the app a
    # second time over the first, which can crash it.
    simctl("launch", PACKAGE, *MENU, "--initialUrl", url)


def clear():
    quietly("uninstall")
    # Unlike the app's files, a kept sign-in outlives the app on an iPhone.
    simctl("keychain", "reset")
    simctl("install", os.environ["DEVICE_APP"])


REPORTS = pathlib.Path("~/Library/Logs/DiagnosticReports").expanduser()
known = set()


def forget_crashes():
    known.update(REPORTS.glob("Relish*"))


def crashes():
    """Why the app ended, and what it was doing then."""
    told = []
    for path in REPORTS.glob("Relish*.ips"):
        if path in known:
            continue
        text = path.read_text(errors="replace")
        try:
            report = json.loads(text.partition("\n")[2])
        except ValueError:
            # macOS may still be writing it.
            told.append(f"{path.name} {text[:2000]}")
            continue
        thread = report["threads"][report["faultingThread"]] if "faultingThread" in report else {}
        frames = [[frame.get("symbol") or frame.get("imageOffset") for frame in stack[:25]]
                  for stack in (report.get("lastExceptionBacktrace") or [], thread.get("frames") or [])]
        told.append(json.dumps([path.name, report.get("termination"), report.get("asi"), *frames]))
    return "\n".join(told)


def picture(path):
    simctl("io", "screenshot", str(path))
