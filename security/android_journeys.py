"""Run complete Relish journeys in the installed development app on an Android emulator or an iPhone simulator.

    python3 security/android_journeys.py [part of a journey's name ...]

JOURNEY_DEVICE=ios chooses the simulator; android_device.py and ios_device.py hold what differs between the two. Needs
the development app installed, Metro on port 8081 and security/device_server.mjs on port 8787. Every journey starts from
a cleared app and its own account, uses the same controls a person does, and reads the result off the screen. Records
are kept by the phone and by the real server; sign-in, the subscription check and AI are stand-ins.
"""
import datetime
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import traceback

if os.environ.get("JOURNEY_DEVICE") == "ios":
    import ios_device as device
else:
    import android_device as device

OPEN = f"mealsandmixers://expo-development-client/?url=http%3A%2F%2F{device.HOST}%3A8081&disableOnboarding=1"
STATE = Path("device-state.json")
RESULTS = Path("device-results.json")
# A Saturday, and the Sunday after it, when the Weekly Wrap for the week just ended opens.
SATURDAY = datetime.datetime(2027, 1, 9, 10)
SUNDAY = datetime.datetime(2027, 1, 10, 10)
JOURNEYS = []
screen = device.screen
back = device.back


def journey(name):
    def add(run):
        JOURNEYS.append((name, run))
        return run
    return add


def words(node):
    return [value for value in (node.get("content-desc"), node.get("text")) if value]


def fits(value, label):
    return bool(label.search(value)) if isinstance(label, re.Pattern) else value == label


def bounds(node):
    found = re.fullmatch(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", node.get("bounds", ""))
    x1, y1, x2, y2 = map(int, found.groups()) if found else (0, 0, 0, 0)
    return (x1, y1, x2, y2) if x2 > x1 and y2 > y1 else None


def shown(root):
    return [text for node in root.iter("node") if bounds(node) for text in words(node)]


def find(root, label):
    """The matching control in front: Android lists a screen that is covered before the one that covers it."""
    found = [node for node in root.iter("node") if bounds(node) and any(fits(text, label) for text in words(node))]
    return found[-1] if found else None


def next_below(label, above):
    """The first matching control under another one, such as a card's own button beside other cards'."""
    root = screen()
    left, top, right, _ = bounds(find(root, above))
    below = [node for node in root.iter("node") if (box := bounds(node)) and box[1] > top and left <= box[0] < right
             and any(fits(text, label) for text in words(node))]
    assert below, f"Expected {label!r} under {above!r}"
    return min(below, key=lambda node: bounds(node)[1])


def wait_for(label, seconds=30):
    end = time.monotonic() + seconds
    while True:
        root = screen()
        node = find(root, label)
        if node is not None:
            return node
        if time.monotonic() > end:
            raise AssertionError(f"Expected {label!r} on the screen")
        time.sleep(0.3)


def wait_gone(label, seconds=20):
    end = time.monotonic() + seconds
    while find(screen(), label) is not None:
        if time.monotonic() > end:
            raise AssertionError(f"Expected {label!r} to leave the screen")
        time.sleep(0.3)


def absent(*labels):
    root = screen()
    for label in labels:
        assert find(root, label) is None, f"{label!r} should not be on the screen"


def tap_node(node, settled=False):
    x1, y1, x2, y2 = bounds(node)
    device.press((x1 + x2) // 2, (y1 + y2) // 2, settled)


def tap_found(look):
    """What covered or moved the control is waited for, and its place is read again right before the touch: closing the
    keyboard moves the page, and so does a button that appears late, such as Continue with Apple."""
    node = look()
    _, y1, _, y2 = bounds(node)
    if device.uncover((y1 + y2) // 2):
        node = look()
    if device.settle():
        node = look()
    tap_node(node, settled=True)


def tap(label, seconds=30):
    tap_found(lambda: wait_for(label, seconds))


def scroll_to(label, up=False, limit=14):
    """Brings a control into the middle of the screen, clear of bars pinned to its edges."""
    for _ in range(limit):
        root = screen()
        width, height = device.SIZE
        node = find(root, label)
        if node is not None:
            middle = (bounds(node)[1] + bounds(node)[3]) / 2 / height
            if 0.12 < middle < 0.78:
                return node
            up = middle <= 0.12
        start, end = (0.4, 0.65) if up else (0.65, 0.4)
        device.swipe(width // 2, int(height * start), width // 2, int(height * end), 400)
        time.sleep(0.5)
    if node is not None:
        return node
    raise AssertionError(f"Expected {label!r} somewhere on the page")


def scroll_tap(label, up=False):
    tap_found(lambda: scroll_to(label, up))


def keyboard(text):
    lines = text.split("\n")
    for index, line in enumerate(lines):
        if index:
            device.enter()
        device.type_line(line)


def fill(label, text, scroll=False):
    tap_found(lambda: scroll_to(label) if scroll else wait_for(label))
    time.sleep(0.5)
    keyboard(text)


def server(plan):
    state = json.loads(STATE.read_text())
    STATE.write_text(json.dumps({**state, "plan": plan}))


def launch():
    device.launch(OPEN)


def restart():
    """Ends the app's process and opens it again. Test mode asks for its user each time; a real sign-in is kept."""
    launch()
    tap("Continue in test mode", 120)
    wait_for(re.compile("^Kitchen(,|$)"))


def fresh(plan):
    """A phone that has never opened Relish, for an account the server hasn't seen."""
    STATE.write_text(json.dumps({"account": f"journey-{time.monotonic_ns()}", "plan": plan}))
    clear()


def clear():
    device.clear()
    launch()
    wait_for("Get started", 240)


def begin(plan="free"):
    fresh(plan)
    skip_tour()


def skip_tour():
    tap("Get started")
    tap("Skip the intro")
    tap("Continue in test mode")
    wait_for("Kitchen")


def tab(name):
    # Android puts a tab's icon before its name.
    tap(re.compile(rf"^(\W, )?{name}(,|$)"))


def kitchen(section):
    tab("Kitchen")
    tap(re.compile(rf"^{section}(, .*)?, tab, "))


def open_recipe(name):
    tab("Explore")
    fill("Search meals, drinks and ingredients", name)
    device.enter()
    tap(re.compile(rf"^{name}, (Meal|Drink), "))
    wait_for(re.compile("^(Save recipe|Saved\\.)"))


def number(text):
    return int(re.search(r"([\d,]+) cal", text)[1].replace(",", ""))


def text_of(label):
    return next(text for text in words(wait_for(label)) if fits(text, label))


ENTRY = re.compile(r"^French Toast\. .*Open to change or delete\.$")
TOTAL = re.compile(r"^(About |At least )[\d,]+( of [\d,]+)? cal$")


@journey("diet choices from the first tour still decide which version opens after a restart")
def diet_choices():
    fresh("premium")
    tap("Get started")
    wait_for("See it work")
    tap("Next")
    wait_for("What are you here for?")
    tap("Next")
    wait_for("How do you eat?")
    tap("Vegan")
    tap("Next")
    wait_gone("How do you eat?")
    tap("Next")
    tap("Not now")
    tap("Set up your account")
    # Without a sign-in there is no way past this screen, so nothing of the app is open to a signed-out person.
    absent("Kitchen", "Explore")
    tap("Continue in test mode")
    wait_for("Kitchen")
    restart()
    tab("Settings")
    if device.HINTS:
        wait_for(re.compile("Vegan"))
    open_recipe("Egg Fried Rice")
    wait_for(re.compile("Vegan Tofu Fried Rice"))


@journey("a photo offers dishes to choose from before any recipe opens")
def photo_guesses():
    def recipe_requests():
        return Path("device-server.log").read_text().count("POST /api/recipe ")

    before = recipe_requests()
    begin()
    tap("Snap")
    if device.CAMERA:
        # The button waits for the camera to start.
        end = time.monotonic() + 60
        while wait_for("Take photo").get("enabled") != "true":
            assert time.monotonic() < end, "The camera did not start"
        tap("Take photo")
    else:
        tap(re.compile("choose from your photos"))
        tap(re.compile("^Photo, "), 60)
    tap(re.compile("^(Use photo|Find recipe|Get recipe)$"))
    wait_for("Which one should Relish make?", 60)
    wait_for("Smoked Eel Gratin")
    tap("Nettle Pie")
    wait_for(re.compile("make a recipe and a photo for Nettle Pie"))

    assert recipe_requests() == before, "A recipe was requested before a dish was chosen"
    # The stand-in writes no recipes, so the app says that none was made.
    scroll_tap("Make AI recipe and photo")
    end = time.monotonic() + 30
    while recipe_requests() == before:
        assert time.monotonic() < end, "Choosing a dish asked for no recipe"
        time.sleep(0.5)


@journey("a diet filter keeps to recipes that fit, and a recipe shows its allergens and the allergen notice")
def diet_filter():
    begin()
    tab("Explore")
    tap("Filters")
    scroll_tap("Vegan")
    tap(re.compile(r"^Show \d+ recipes$"))
    wait_for("Filters, 1 on")
    fill("Search meals, drinks and ingredients", "French Toast")
    device.enter()
    time.sleep(2)
    absent(re.compile(r"^French Toast, "))
    tap("Filters, 1 on")
    tap("Clear all")
    tap(re.compile(r"^Show \d+ recipes?$"))
    open_recipe("French Toast")
    scroll_to("Contains eggs")
    scroll_to("Contains milk")
    scroll_tap("About allergens")
    wait_for(re.compile("^A photo can't show every ingredient"))
    tap("Close sheet")
    wait_gone(re.compile("^A photo can't show every ingredient"))
    wait_for("About allergens")


@journey("a saved recipe keeps its folder after a restart and returns on a new phone")
def saved_folder():
    begin("premium")
    open_recipe("French Toast")
    tap("Save recipe")
    wait_for("Saved. Tap to remove from Saved")
    back()
    kitchen("Saved")
    tap("Kitchen actions and help")
    tap(re.compile("^Select recipes"))
    tap(re.compile(r"^French Toast\. "))
    wait_for("1 selected")
    tap("Move to folder")
    fill("New folder name", "Brunch")
    tap(re.compile("^Move to .Brunch.$"))
    wait_for("Brunch")
    wait_for("Synced with your account.")
    restart()
    kitchen("Saved")
    wait_for("Brunch")
    # A cleared app is a new phone: only the server still has the recipe.
    clear()
    skip_tour()
    kitchen("Saved")
    wait_for("Brunch")
    tap("Brunch")
    tap(re.compile(r"^French Toast\. "))
    wait_for("Saved. Tap to remove from Saved")


@journey("a personal recipe with something missing is refused, then saves and reopens after a restart")
def own_recipe():
    begin()
    kitchen("Saved")
    scroll_tap("Add your own recipe")
    fill("Name", "Nana Soup")
    scroll_tap("Save to My Recipes")
    wait_for(re.compile("^Add .*ingredient"))
    # An iPhone also says the example that an empty box shows.
    scroll_tap(re.compile(r"^Ingredients\b"), up=True)
    keyboard("2 cups chicken broth\n1 tbsp butter")
    scroll_tap(re.compile(r"^Steps\b"))
    keyboard("Warm the broth.\nStir in the butter.")
    scroll_tap("Save to My Recipes")
    wait_for("Edit your recipe")
    restart()
    kitchen("Saved")
    tap(re.compile(r"^Nana Soup\. "))
    wait_for("Edit your recipe")
    scroll_to(re.compile("2 cups chicken broth"))
    scroll_to("Contains milk")


@journey("the pantry finds recipes and adds only the ingredients that are missing, once")
def pantry_missing():
    begin("premium")
    kitchen("Pantry")
    for item in ("eggs", "butter", "salt", "pepper", "chives"):
        fill("Ingredient", item)
        tap("Add to pantry")
        wait_for(f"Edit {item}")
    scroll_to(re.compile(r"^Open Soft Scrambled Eggs\. Meal\. .*1 missing"))
    card = "Show ingredients for Soft Scrambled Eggs"
    scroll_to(card)
    tap_node(next_below(re.compile("^Add missing ingredients"), card))
    scroll_tap(re.compile("^View shopping list"))
    wait_for("1 item to buy")
    wait_for(re.compile("^Edit .*milk", re.I))
    absent(re.compile("^Edit .*(egg|butter)", re.I))
    kitchen("Pantry")
    scroll_to(card)
    tap_node(next_below(re.compile("^Add missing ingredients"), card))
    kitchen("Shopping list")
    wait_for("1 item to buy")
    kitchen("Pantry")
    scroll_tap(re.compile("^(Find recipes in Explore|Explore recipes)$"))
    line = re.compile(r"^Your pantry, 5 items$")
    wait_for(line)
    absent("Use my pantry", "Open Pantry")
    # More than once: a slide that Android skips now and then once left the page empty.
    for _ in range(3):
        tap(line)
        wait_for("5 in your pantry")
        tab("Explore")
        wait_for(line)


@journey("a planned dinner fills the shopping list with its amounts, and Undo returns the one item removed")
def plan_to_shopping():
    begin("premium")
    kitchen("Meal plan")
    tap(re.compile("^Add a dinner for "))
    fill("Search recipes", "Soft Scrambled")
    tap("Choose Soft Scrambled Eggs")
    wait_for("Open Soft Scrambled Eggs")
    scroll_tap("Add ingredients to shopping list")
    items = re.compile(r"^Edit ")
    wait_for(re.compile("^Edit .*egg", re.I))
    before = sorted(text for text in shown(screen()) if items.search(text))
    assert any(re.search(r"\b4\b.*eggs", text) for text in before), before
    assert any(re.search(r"1 (tbsp|tablespoon).*butter", text, re.I) for text in before), before
    row = wait_for(re.compile("^Edit .*butter", re.I))
    _, y1, _, y2 = bounds(row)
    width, _ = device.SIZE
    device.swipe(int(width * 0.83), (y1 + y2) // 2, int(width * 0.09), (y1 + y2) // 2, 250)
    tap(re.compile("^Undo removing .*butter", re.I), 6)
    wait_for(re.compile("^Edit .*butter", re.I))
    after = sorted(text for text in shown(screen()) if items.search(text))
    assert after == before, (before, after)
    restart()
    kitchen("Shopping list")
    wait_for(re.compile("^Edit .*butter", re.I))
    assert sorted(text for text in shown(screen()) if items.search(text)) == before


@journey("logged portions change the day's calories and macros, unknown amounts stay unknown, and a restart keeps both")
def daily_log():
    begin()
    open_recipe("French Toast")
    scroll_tap("Log it")
    tap("Log 1 serving")
    scroll_tap("View log")
    scroll_to(ENTRY)
    one = number(text_of(ENTRY))
    assert number(text_of(TOTAL)) == one
    assert abs(one - 465) <= 5, one
    macros = re.compile("Protein")
    protein = text_of(macros)
    tap(ENTRY)
    # An iPhone also lists the recipe page underneath, with its own "More servings": wait for the entry itself.
    wait_for("Calories for this portion")
    for _ in range(4):
        tap("More servings")
    scroll_tap("Save changes")
    wait_for(re.compile(r"^French Toast\. 2 servings"))
    two = number(text_of(TOTAL))
    assert abs(two - 2 * one) <= 1, (one, two)
    assert text_of(macros) != protein or find(screen(), "32 g") is not None
    # The estimate can't be made while the provider is down, so its calories stay unknown and are never a zero.
    tap("Add food or drink")
    fill("What did you have?", "leftover stew")
    wait_for(re.compile("^Couldn't estimate"), 60)
    tap("Save entry")
    unknown = re.compile(r"^Leftover stew\. .*Calories (pending|unknown)\.", re.I)
    # The day's total is at the top of the page and its entries are further down.
    wait_for("1 entry missing calories")
    assert number(text_of(TOTAL)) == two
    scroll_to(unknown)
    restart()
    kitchen("Portion log")
    wait_for("1 entry missing calories")
    assert number(text_of(TOTAL)) == two
    scroll_to(unknown)
    scroll_to(re.compile(r"^French Toast\. 2 servings"))
    scroll_tap(ENTRY)
    scroll_tap("Delete entry")
    wait_gone(ENTRY)
    restart()
    kitchen("Portion log")
    wait_for("1 entry missing calories")
    absent(TOTAL)
    scroll_to(unknown)
    absent(ENTRY)


@journey("the weekly recap opens on Sunday outside the daily log and leaves days without records empty")
def weekly_wrap():
    device.set_clock(SATURDAY)
    begin()
    open_recipe("French Toast")
    scroll_tap("Log it")
    tap("Log 1 serving")
    scroll_tap("View log")
    tap(re.compile("^Set a daily goal"))
    fill("Daily calorie goal", "2000")
    tap("Save goal")
    wait_for(re.compile(r"of 2,000 cal$"))
    absent(re.compile("week", re.I))
    scroll_to(ENTRY)
    calories = number(text_of(ENTRY))
    tab("Home")
    absent("Open your Weekly Wrap")
    device.set_clock(SUNDAY)
    restart()
    kitchen("Portion log")
    absent(re.compile("wrap|this week|last week", re.I))
    tab("Home")
    tap("Open your Weekly Wrap")
    # A held finger keeps the story still. Android can't describe a screen that never stops moving.
    time.sleep(3)
    with device.held(540, 1200, 15):
        pause = wait_for("Pause story", 12)
    tap_node(pause)
    wait_for("Resume story")
    seen = []
    for _ in range(8):
        seen += shown(screen())
        if find(screen(), "Plan next week") is not None:
            break
        tap("Next")
    text = "\n".join(seen)
    assert "You logged 1 of 7 days" in text, text
    assert re.search(rf"{calories} calories a day", text), text
    assert "No food or drink log on Sunday, Monday, Tuesday, Wednesday, Thursday, Friday." in text, text
    tap("Close Weekly Wrap")
    wait_for("Open your Weekly Wrap")


@journey("with the largest text, recipe and log words stay whole, and shopping from the recipe still works")
def largest_text():
    def height(label):
        _, y1, _, y2 = bounds(scroll_to(label, limit=24))
        return y2 - y1

    def read_words():
        """The heights of words that were once split over two lines, read along the way from a recipe to its log entry."""
        open_recipe("French Toast")
        heights = {"Ingredients": height("Ingredients")}
        root = screen()
        heading, link = bounds(find(root, "Ingredients")), bounds(find(root, "Add missing to list"))
        assert link[2] <= device.SIZE[0], link
        assert link[1] >= heading[3] or link[0] >= heading[2], (heading, link)
        if device.PARTS:
            scroll_to("Log it", up=True, limit=24)
            scroll_tap("Log it")
            scroll_tap("Log 1 serving")
            scroll_tap("View log")
            # The bars start where their labels end.
            scroll_to("Carbs", up=True)
            root = screen()
            ends = {label: bounds(find(root, label))[2] for label in ("Protein", "Carbs", "Fat")}
            assert len(set(ends.values())) == 1, ends
            scroll_tap(ENTRY)
            wait_for("Calories for this portion")
            heights["When"] = height("When")
        return heights

    begin()
    usual = read_words()
    try:
        device.text_size(large=True)
        restart()
        large = read_words()
        # Text twice as big is twice as high on one line, and 4 times as high when it is split over two.
        for word, size in usual.items():
            assert large[word] < 3 * size, (word, size, large[word])
        restart()
        open_recipe("French Toast")
        scroll_to("Add missing to list", limit=24)
        scroll_tap("Add missing to list")
        wait_for(re.compile("^Added .* to your shopping list"))
    finally:
        device.text_size(large=False)


@journey("cooking shows one step at a time with its own ingredients, keeps the step when left, and a timer says when it is up, also outside Relish")
def cooking():
    begin()
    open_recipe("French Toast")
    scroll_tap("Start cooking")
    wait_for("Step 1 of 4")
    wait_for(re.compile("large eggs$"))
    wait_for("Listen")
    wait_for(re.compile("^Step 2\\. Soak each slice"))
    tap(re.compile("^Ingredients, tab"))
    tap(re.compile("large eggs$"))
    wait_for(re.compile("maple syrup$"))
    tap(re.compile("^Directions, tab"))
    first = bounds(wait_for("Next"))
    tap("Next")
    wait_for("Step 2 of 4")
    assert bounds(wait_for("Next")) == first, "Next moved between steps"
    tap("Next")
    wait_for("Step 3 of 4")
    wait_for(re.compile("butter$"))
    tap("Close cooking")
    wait_gone("Close cooking")
    tap("Start cooking")
    wait_for("Step 3 of 4")
    tap("Start 2 min timer")
    # The running clock changes every second, and Android describes a screen only when it holds still. Outside Relish the
    # phone itself has to say that the time is up.
    device.alert_outside("Cook: time’s up", 150)
    wait_for("Time's up. Cook · 2 min", 60)
    tap("Dismiss Cook · 2 min timer")
    wait_gone("Time's up. Cook · 2 min")
    tap("Previous")
    wait_for("Step 2 of 4")
    tap("Next")
    wait_for("Step 3 of 4")
    tap("Next")
    wait_for("Step 4 of 4")
    tap("Finish")
    wait_gone("Close cooking")
    tap("Start cooking")
    wait_for("Step 1 of 4")


def swipe_step(to_left):
    """One finger across the middle of the step, clear of the sides, where the phone's own back gesture starts."""
    width, height = device.SIZE
    start, end = (0.8, 0.25) if to_left else (0.2, 0.75)
    device.swipe(int(width * start), int(height * 0.36), int(width * end), int(height * 0.36), 200)


@journey("one swipe turns one cooking step, scrolling doesn't, and a swipe never leaves the first or last step")
def cooking_swipes():
    begin()
    open_recipe("French Toast")
    scroll_tap("Start cooking")
    wait_for("Step 1 of 4")
    swipe_step(to_left=False)
    time.sleep(1)
    wait_for("Step 1 of 4")
    for step in (2, 3, 4):
        swipe_step(to_left=True)
        wait_for(f"Step {step} of 4")
    swipe_step(to_left=True)
    time.sleep(1)
    wait_for("Step 4 of 4")
    wait_for("Finish")
    width, height = device.SIZE
    device.swipe(width // 2, int(height * 0.6), width // 2 + 20, int(height * 0.35), 300)
    time.sleep(1)
    wait_for("Step 4 of 4")
    swipe_step(to_left=False)
    wait_for("Step 3 of 4")


@journey("a cooking timer is kept when Relish is closed, and where alerts can be tapped, a tap opens its own recipe")
def cooking_alert():
    begin()
    open_recipe("French Toast")
    scroll_tap("Start cooking")
    tap("Next")
    tap("Next")
    tap("Start 2 min timer")
    wait_for(re.compile("^Cook · 2 min timer"))
    tap("Close cooking")
    wait_gone("Close cooking")
    tap("Close recipe")
    open_recipe("Beef Stew")
    scroll_tap("Start cooking")
    wait_for("Beef Stew")
    if device.tap_alert("Cook: time’s up", 150):
        wait_for("Time's up. Cook · 2 min", 60)
        wait_for("Step 3 of 4")
        absent("Beef Stew")
    # Test mode asks for its user after a restart, so an alert that starts Relish is covered by timerAlertTaps.
    restart()
    open_recipe("French Toast")
    scroll_tap("Start cooking")
    wait_for("Time's up. Cook · 2 min", 60)
    wait_for("Step 3 of 4")


@journey("a free account is offered Premium, and a plan that can't be checked is never treated as a refusal")
def premium_checks():
    begin("free")
    kitchen("Meal plan")
    scroll_to("Restore purchase")
    back()
    wait_for(re.compile("^This is part of Premium"))
    server("unavailable")
    restart()
    kitchen("Meal plan")
    wait_for(re.compile("^Couldn't check your Premium status"))
    absent("Restore purchase", re.compile("^This is part of Premium"))
    server("premium")
    tap("Try again")
    wait_for("Plan your week")


def main(wanted):
    chosen = [(name, run) for name, run in JOURNEYS if not wanted or any(part in name for part in wanted)]
    assert chosen, "No journey has that name"
    results = json.loads(RESULTS.read_text()) if RESULTS.exists() else []
    for index, (name, run) in enumerate(chosen, len(results) + 1):
        started = time.monotonic()
        error = None
        try:
            device.forget_crashes()
            run()
        except (AssertionError, subprocess.SubprocessError, StopIteration) as problem:
            error = f"{type(problem).__name__}: {problem}"
            traceback.print_exc()
            try:
                print("Crashes and keyboard:", device.crashes())
                print("On screen:", json.dumps([[text, bounds(node)] for node in screen().iter("node") if bounds(node)
                                                for text in words(node)], ensure_ascii=False))
                device.picture(Path(f"device-failure-{index}.png"))
            except (AssertionError, subprocess.SubprocessError) as other:
                print("The screen could not be read:", other)
        print(f"{'FAILED' if error else 'passed'} {name} ({time.monotonic() - started:.0f} s, load {os.getloadavg()[0]:.0f})", flush=True)
        results.append({"path": f"security/{Path(sys.argv[0]).name}", "name": name, "ok": error is None, "error": error})
        RESULTS.write_text(json.dumps(results, indent=2) + "\n")
    if any(not result["ok"] for result in results[-len(chosen):]):
        raise SystemExit(1)


if __name__ == "__main__":
    main(sys.argv[1:])
