"""An Android emulator, as security/android_journeys.py uses it: what the screen shows, and what a finger can do."""
import contextlib
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "com.mealsandmixers.app"
CAMERA = True
HINTS = True
# The words inside one control are listed with their own places.
PARTS = True
SIZE = (1080, 2400)
HOST = "10.0.2.2"
FIELD = "android.widget.EditText"
DUMP = "/sdcard/relish-journey.xml"
# A development build shows its own menu at first, and a floating button that would cover Relish's Skip.
MENU = "".join(f'<boolean name="{name}" value="{value}" />' for name, value in
               (("showFab", "false"), ("showsAtLaunch", "false"), ("isOnboardingFinished", "true")))


def adb(*args, timeout=30):
    return subprocess.run(["adb", *args], check=True, capture_output=True, text=True, timeout=timeout).stdout


def shell(command, timeout=30):
    return adb("shell", command, timeout=timeout)


def center(node):
    x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", node.get("bounds")))
    return (x1 + x2) // 2, (y1 + y2) // 2


def answer_android(root):
    """Closes one of Android's own apps that isn't responding, or its message keeps coming back over Relish and takes
    the touches meant for it. The system's own screen can only be waited for. Relish itself fails."""
    title = next((text for node in root.iter("node") if (text := node.get("text", "")) and
                  re.search(r"isn.t responding", text)), None)
    if not title:
        return False
    if "Relish" in title:
        raise AssertionError("Relish stopped responding")
    print("Android:", title, flush=True)
    answer = "aerr_wait" if "System UI" in title else "aerr_close"
    for node in root.iter("node"):
        if node.get("resource-id") == f"android:id/{answer}":
            press(*center(node))
            return True
    return False


def screen():
    """What is on the screen now. An old copy is never read again when Android can't make a new one."""
    for _ in range(20):
        try:
            text = shell(f"rm -f {DUMP}; uiautomator dump {DUMP} >/dev/null 2>&1; cat {DUMP}", timeout=40)
            root = ET.fromstring(text)
        except (subprocess.SubprocessError, ET.ParseError):
            time.sleep(0.5)
            continue
        if not answer_android(root):
            return root
    raise AssertionError("Android could not describe the screen")


def swipe(x1, y1, x2, y2, milliseconds):
    shell(f"input swipe {x1} {y1} {x2} {y2} {milliseconds}")


def settle():
    """Android describes a screen only when it holds still, so a place just read is where the control is."""
    return False


def press(x, y, settled=False):
    # A finger rests on the glass for a moment; `input tap` lifts at once.
    swipe(x, y, x, y, 100)


@contextlib.contextmanager
def held(x, y, seconds):
    with subprocess.Popen(["adb", "shell", f"input swipe {x} {y} {x} {y} {seconds * 1000}"]):
        yield


def type_line(text):
    safe = text.replace(" ", "%s")
    assert re.fullmatch(r"[\w%.,/@-]+", safe), text
    # Two R's within 0.2 seconds reload a development build. In a pop-up, React Native doesn't notice they were typed in
    # a box.
    for part in re.findall(r"[^Rr]*[Rr]|[^Rr]+", safe):
        shell(f"input text '{part}'")
        time.sleep(0.3)


def enter():
    shell("input keyevent 66")


def erase():
    """To the end of the box, then back over what is there."""
    shell("input keyevent 123")
    shell("input keyevent " + " ".join(["67"] * 40))


def back():
    shell("input keyevent 4")


def alert_outside(title, seconds):
    """Leaves Relish for the phone's home screen, waits for its alert there, and comes back."""
    shell("input keyevent 3")
    end = time.monotonic() + seconds
    while True:
        # A busy emulator sometimes drops one of these requests. Only an alert that never shows fails the journey.
        with contextlib.suppress(subprocess.SubprocessError):
            if title in shell("dumpsys notification --noredact"):
                break
        assert time.monotonic() < end, f"No alert {title!r} outside Relish"
        time.sleep(3)
    shell(f"monkey -p {PACKAGE} -c android.intent.category.LAUNCHER 1")


def tap_alert(title, seconds):
    """Waits for an alert outside Relish with Relish closed by the phone, as it does to save memory, and taps it."""
    shell("input keyevent 3")
    time.sleep(2)
    # Not force-stop: that would also take away the alerts it has set.
    shell(f"am kill {PACKAGE}")
    assert not shell(f"pidof {PACKAGE} || true").strip(), "Relish is still running"
    end = time.monotonic() + seconds
    while True:
        with contextlib.suppress(subprocess.SubprocessError):
            if title in shell("dumpsys notification --noredact"):
                break
        assert time.monotonic() < end, f"No alert {title!r} outside Relish"
        time.sleep(3)
    shell("cmd statusbar expand-notifications")
    time.sleep(2)
    for node in screen().iter("node"):
        if title in node.get("text", ""):
            return press(*center(node))
    raise AssertionError(f"The alert {title!r} can't be tapped")


def uncover(y):
    """Android shrinks the page for its keyboard, so it covers nothing on it."""
    return False


def hide_keyboard():
    back()


def set_clock(when):
    shell(f"date {when:%m%d%H%M%Y.%S}")


def text_size(large):
    """The largest text in Android's settings, or its usual size. Takes effect when the app opens again."""
    shell(f"settings put system font_scale {2.0 if large else 1.0}")


def launch(url):
    shell(f"am force-stop {PACKAGE}")
    shell(f"am start -W -a android.intent.action.VIEW -d '{url}' {PACKAGE}", timeout=90)


def clear():
    shell(f"am force-stop {PACKAGE}; pm clear {PACKAGE}")
    shell(f"echo '<map>{MENU}</map>' | run-as {PACKAGE} sh -c "
          "'mkdir -p shared_prefs && cat > shared_prefs/expo.modules.devmenu.sharedpreferences.xml'")
    shell(f"pm grant {PACKAGE} android.permission.CAMERA")
    # What someone allows for a cooking timer's alert. Its own question can't be answered here: a running clock changes the
    # screen every second, and Android describes a screen only when it holds still.
    shell(f"pm grant {PACKAGE} android.permission.POST_NOTIFICATIONS")
    shell(f"appops set {PACKAGE} SCHEDULE_EXACT_ALARM allow")


def forget_crashes():
    adb("logcat", "-b", "crash", "-c")


def crashes():
    crash = adb("logcat", "-b", "crash", "-d", "-t", "60")
    state = shell("dumpsys input_method | grep -m1 mInputShown; dumpsys window | grep -m3 -i navigationBars")
    # Messages from Android that came over Relish and may have taken a touch.
    covered = shell("logcat -d | grep -o 'Application Not Responding: [a-z0-9.]*' | sort | uniq -c")
    return (crash if PACKAGE in crash else "") + state + covered


def picture(path):
    path.write_bytes(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=30).stdout)
