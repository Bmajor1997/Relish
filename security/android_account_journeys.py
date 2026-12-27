"""Run the journeys of people who sign in, in the development app on an Android emulator.

    python3 security/android_account_journeys.py [part of a journey's name ...]

Needs the development APK installed, security/device_server.mjs on port 8787, and Metro on port 8082 with the settings
in android-journeys.sh. The app signs in with Firebase's own code. Only the service that answers it is a stand-in, so
Google's and Apple's own sign-in screens are not covered here.
"""
import re
import sys
import time

import android_journeys as phone
from android_journeys import (absent, clear, fresh, journey, kitchen, launch, open_recipe, screen, scroll_tap, shell,
                              shown, tab, tap, tap_node, wait_for)

PASSWORD = "Journey-password-1"
KITCHEN = re.compile("^Kitchen(,|$)")
phone.OPEN = phone.OPEN.replace("8081", "8082")
phone.JOURNEYS.clear()


def sign_in(name, password):
    """Fills in the form that is open."""
    wait_for("Password")
    fields = [node for node in screen().iter("node") if node.get("class") == "android.widget.EditText"]
    assert len(fields) == 2, shown(screen())
    for node, text in zip(fields, (f"{name}@example.com", password)):
        tap_node(node)
        time.sleep(0.5)
        # To the end of the box, then back over what a refused attempt left there.
        shell("input keyevent 123")
        shell("input keyevent " + " ".join(["67"] * 40))
        phone.keyboard(text)
    phone.back()
    time.sleep(0.5)
    scroll_tap("Log in")


def sign_out(name):
    tab("Settings")
    tap(re.compile(f"^Account, {name}@example.com"))
    scroll_tap(re.compile("^Sign out"))
    tap("Confirm sign out")
    tap("Log in with email", 60)


@journey("one account's recipes and log never reach the next person on the phone, and are back when their owner returns")
def two_accounts():
    # Premium keeps saved recipes with the account as well as on the phone.
    fresh("premium")
    tap("Get started")
    tap("Skip the intro")
    tap("Log in")
    sign_in("ada", "Wrong-password-1")
    wait_for(re.compile("^That email and password don.t match"))
    absent(KITCHEN)
    sign_in("ada", PASSWORD)
    wait_for(KITCHEN, 60)
    open_recipe("French Toast")
    tap("Save recipe")
    wait_for("Saved. Tap to remove from Saved")
    scroll_tap("Log it")
    tap("Log 1 serving")
    scroll_tap("View log")
    phone.scroll_to(phone.ENTRY)
    # The app opens again without asking who it is.
    launch()
    wait_for(KITCHEN, 120)
    kitchen("Saved")
    wait_for(re.compile(r"^French Toast\. "))
    wait_for("Synced with your account.")
    sign_out("ada")
    launch()
    tap("Log in with email", 120)
    sign_in("ben", PASSWORD)
    wait_for(KITCHEN, 60)
    kitchen("Saved")
    wait_for("No saved recipes yet")
    kitchen("Portion log")
    wait_for("Add food or drink")
    absent(phone.ENTRY, phone.TOTAL)
    sign_out("ben")
    sign_in("ada", PASSWORD)
    wait_for(KITCHEN, 60)
    kitchen("Portion log")
    phone.scroll_to(phone.ENTRY)
    kitchen("Saved")
    wait_for(re.compile(r"^French Toast\. "))
    # A cleared app is a new phone: only the account still has the recipe.
    clear()
    tap("Get started")
    tap("Skip the intro")
    tap("Log in")
    sign_in("ada", PASSWORD)
    wait_for(KITCHEN, 60)
    kitchen("Saved")
    wait_for(re.compile(r"^French Toast\. "))


@journey("an account is deleted only with its password, and can't be used afterwards")
def delete_account():
    fresh("premium")
    tap("Get started")
    tap("Skip the intro")
    tap("Log in")
    sign_in("cam", PASSWORD)
    wait_for(KITCHEN, 60)
    open_recipe("French Toast")
    tap("Save recipe")
    wait_for("Saved. Tap to remove from Saved")
    phone.back()
    tab("Settings")
    tap(re.compile("^Account, cam@example.com"))
    scroll_tap(re.compile("^Delete account"))
    phone.fill("Password", "Wrong-password-1")
    phone.back()
    scroll_tap("Delete account forever")
    wait_for(re.compile("^That password isn.t right"))
    tap("Password")
    shell("input keyevent 123")
    shell("input keyevent " + " ".join(["67"] * 40))
    phone.keyboard(PASSWORD)
    phone.back()
    scroll_tap("Delete account forever")
    tap(re.compile("^Log in( with email)?$"), 60)
    sign_in("cam", PASSWORD)
    wait_for(re.compile("^That email and password don.t match"))
    absent(KITCHEN)


if __name__ == "__main__":
    phone.main(sys.argv[1:])
