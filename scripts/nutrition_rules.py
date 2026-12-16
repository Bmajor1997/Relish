"""Turns a recipe's ingredient lines into edible grams, USDA foods and food groups, for scripts/build_nutrition.py.

Everything here is deterministic and offline: the foods come from scripts/nutrition_foods.py (checked-in mappings) and
their nutrients from data/nutrition/sr28-subset.json (a pinned extract of USDA SR Legacy; see
docs/NUTRITION-AND-PLANT-PACKED.md). Nothing is looked up on the internet.

The two jobs:
  ingredient_grams()  edible grams for one ingredient line, as a low-high range, or None with the reason it can't tell
  measure_recipe()    the per-ingredient table, batch and per-serving nutrition, and the Plant-packed quantities
"""
import collections
import json
import re
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SUBSET = ROOT / "data" / "nutrition" / "sr28-subset.json"
# Foods SR Legacy doesn't have, copied by FDC ID from FoodData Central's Foundation Foods and FNDDS (survey) data.
FDC_FOODS = ROOT / "data" / "nutrition" / "fdc-foods.json"
RULE = ROOT / "apps" / "mobile" / "src" / "recipes" / "plantPackedRule.json"

NUTRIENTS = {  # SR nutrient number -> the app's key
    "208": "calories",
    "203": "protein_g",
    "205": "carbs_g",
    "204": "fat_g",
    "606": "saturated_fat_g",
    "291": "fiber_g",
    "269": "sugar_g",
    "307": "sodium_mg",
}
QUALIFYING = {"vegetable", "legume", "fruit", "whole_grain"}

UNICODE = {"¼": "1/4", "½": "1/2", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8"}


def quantity(text):
    """'1 1/2' -> 1.5, '½' -> 0.5, '2' -> 2. None when it isn't one number (the app's parse_quantity)."""
    t = text.strip()
    for k, v in UNICODE.items():
        t = re.sub(rf"(\d)\s*{k}", rf"\1 {v}", t).replace(k, v)
    m = re.fullmatch(r"(\d+)\s+(\d+)/(\d+)", t)
    if m and int(m[3]):
        return int(m[1]) + int(m[2]) / int(m[3])
    m = re.fullmatch(r"(\d+)/(\d+)", t)
    if m and int(m[2]):
        return int(m[1]) / int(m[2])
    if re.fullmatch(r"\d+(\.\d+)?", t):
        return float(t)
    return None


def amount_range(text):
    """(low, high) from '2', '1 1/2' or a range like '2-3' / '6 to 8'; None when there is no number."""
    t = text.strip()
    if not t:
        return None
    m = re.fullmatch(r"(.+?)\s*(?:[-–]|\bto\b)\s*(.+)", t)
    if m:
        a, b = quantity(m[1]), quantity(m[2])
        if a is not None and b is not None:
            return (min(a, b), max(a, b))
    n = quantity(t)
    return None if n is None else (n, n)


WEIGHT_UNITS = {"lb": 453.592, "lbs": 453.592, "pound": 453.592, "pounds": 453.592, "oz": 28.3495, "ounce": 28.3495,
                "ounces": 28.3495, "g": 1.0, "kg": 1000.0}
VOLUME_CUPS = {"cup": 1, "cups": 1, "tbsp": 1 / 16, "tablespoon": 1 / 16, "tablespoons": 1 / 16, "tsp": 1 / 48, "teaspoon": 1 / 48,
               "teaspoons": 1 / 48, "quart": 4, "quarts": 4, "pint": 2, "pints": 2, "fl oz": 1 / 8, "pinch": 1 / 768,
               "big pinch": 1 / 384, "dash": 1 / 384, "bar spoon": 1 / 48, "barspoon": 1 / 48, "ml": 1 / 236.588, "l": 1000 / 236.588}
CONTAINERS = ("can", "cans", "jar", "jars", "bottle", "bottles", "tube", "packet", "bag", "box", "carton", "package")
# Words that only say "about this much": they can't be weighed, so the amount counts as unknown.
VAGUE = ("handful", "large handful", "servings", "portions", "small handful", "splash")


def container_oz(unit, item):
    """Net ounces in one container: '(15 oz)' in the unit or the item, '15-ounce', '(15 oz each)'."""
    for text in (unit, item):
        m = re.search(r"(\d+(?:\.\d+)?)\s*-?\s*(?:oz|ounces?)\b", text)
        if m:
            return float(m[1])
        m = re.search(r"(\d+(?:\.\d+)?)\s*ml\b", text)
        if m:
            return float(m[1]) / 29.5735
    return None


class Unknown(Exception):
    """The amount can't be turned into grams; the message says why."""


def grams_per(food, unit, item):
    """Grams in one `unit` of `food` (one cup, one clove, one medium...), with how it was worked out."""
    u = unit.lower().strip()
    base = re.sub(r"\s*\(.*\)$", "", u)
    if base in WEIGHT_UNITS:
        return WEIGHT_UNITS[base], f"1 {base} = {WEIGHT_UNITS[base]:g} g"
    if base in VOLUME_CUPS:
        if base in ("tsp", "teaspoon", "teaspoons", "pinch", "big pinch", "dash") and food.tsp:
            g, how = food.tsp
            return g * VOLUME_CUPS[base] * 48, f"1 tsp = {g:g} g ({how})"
        if base in ("tbsp", "tablespoon", "tablespoons") and food.tbsp:
            g, how = food.tbsp
            return g, f"1 tbsp = {g:g} g ({how})"
        for word, (g, how) in food.cup_words.items():
            if word in item.lower():
                return g * VOLUME_CUPS[base], f"1 cup = {g:g} g ({how})"
        if food.cup:
            g, how = food.cup
            return g * VOLUME_CUPS[base], f"1 cup = {g:g} g ({how})"
        raise Unknown(f"no volume weight for {food.key}")
    if base in CONTAINERS or base.rstrip("s") in CONTAINERS:
        oz = container_oz(unit, item) or food.can_oz
        if not oz:
            raise Unknown("container size not given")
        g = oz * 28.3495
        how = f"{oz:g} oz container"
        drained = food.drained or (0.6 if food.group == "legume" else None)
        if drained and re.search(r"\b(?:drained|rinsed)\b", item.lower()):
            g *= drained
            how += f", drained solids {drained:.0%} of the can"
        return g, how
    if base in VAGUE:
        raise Unknown(f"'{unit}' isn't a measure")
    if base in ("", "small", "medium", "large", "whole"):
        size = base if base in ("small", "large") else None
        if not size:
            # Only a size that describes the food itself counts ("2 large onions"), not how it's cut ("cut into large
            # chunks"), so look before the first comma, parenthesis or cutting word.
            head = re.split(r",|\(|\b(?:cut|into|in|halved|sliced|diced|chopped)\b", item.lower(), maxsplit=1)[0]
            m = re.search(r"\b(small|medium|large|big)\b", head)
            size = {"big": "large"}.get(m[1], m[1]) if m else "medium"
        if not food.each:
            raise Unknown(f"no weight for one {food.key}")
        g, how = food.each.get(size) or food.each.get("medium") or next(iter(food.each.values()))
        return g, f"1 {size} = {g:g} g ({how})"
    word = re.sub(r"s$", "", base.replace("leaves", "leaf"))
    for name, (g, how) in food.units.items():
        if word == name or base == name:
            return g, f"1 {name} = {g:g} g ({how})"
    raise Unknown(f"no weight for a {unit} of {food.key}")


def ingredient_grams(food, ingredient):
    """((low, high) edible grams as written, how) or raises Unknown."""
    r = amount_range(ingredient["amount"])
    if r is None:
        raise Unknown("no amount")
    unit, item = ingredient["unit"], ingredient["item"]
    if not unit.strip():
        m = re.match(r"(heads?|bunch(?:es)?|sprigs?|cloves?|stalks?|slices?|pieces?|cubes?|slabs?) of\s+(.*)", item)
        if m:
            unit, item = m[1], m[2]
    if not unit.strip():
        # "8 | | large green cabbage leaves": a piece word in the item ("leaves", "cloves", "stalks") is the unit when
        # the food has a weight for it, so it isn't read as eight whole heads.
        # Only the name counts, not how it's cut: "2 tomatoes, cut into wedges" is still two tomatoes.
        name = re.split(r",|\(|\b(?:cut|into|in|halved|sliced|diced|chopped|torn)\b", item.lower(), maxsplit=1)[0]
        piece = re.search(r"\b(leaves|leaf|cloves?|stalks?|ribs?|slices?|wedges?|sprigs?|sheets?|ears?|fillets?|pods?|heads?|sticks?)\b", name)
        if piece:
            word = {"leaves": "leaf"}.get(piece[1], piece[1].rstrip("s"))
            if word in food.units:
                unit = word
    if not unit.strip():
        # "1 | | tbsp cornstarch": the unit was written at the start of the item
        m = re.match(r"(tbsp|tsp|cups?|oz|lb)\b\s*(.*)", item)
        if m:
            unit, item = m[1], m[2]
    base = re.sub(r"\s*\(.*\)$", "", unit.lower().strip())
    if base in ("", "slab", "slabs", "piece", "pieces", "fillet", "fillets", "steak", "steaks", "chop", "chops", "rack", "racks", "loaf",
                "cubes", "cube", "small", "medium", "large", "whole", "portions", "portion", "servings", "serving"):
        # A count with the weight written beside it: "(about 5 oz each)", "(about 3/4 lb)", "about 5 lb total"
        # A range like "(4 to 5 lb)" keeps both ends: nutrition uses the middle, Plant-packed the careful end.
        num = r"(\d+(?:\.\d+)?(?:\s+\d/\d)?|\d/\d)"
        each = re.search(num + r"(?:\s*(?:to|-)\s*" + num + r")?\s*(oz|lb)s? each\b", item)
        total = re.search(r"(?:\(|\babout )(?:about )?" + num + r"(?:\s*(?:to|-)\s*" + num + r")?\s*(oz|lb)s?\b(?! each)", item)
        edible = food.edible or 1.0

        def span(m):
            lo = quantity(m[1]) * WEIGHT_UNITS[m[3]] * edible
            hi = quantity(m[2]) * WEIGHT_UNITS[m[3]] * edible if m[2] else lo
            words = f"{m[1]} to {m[2]} {m[3]}" if m[2] else f"{m[1]} {m[3]}"
            return lo, hi, words
        if each:
            lo, hi, words = span(each)
            return (r[0] * lo, r[1] * hi), f"{words} each, as written"
        if total and r[0] == r[1]:
            lo, hi, words = span(total)
            return (lo, hi), f"{words} in all, as written" + (f", {edible:.0%} edible" if edible < 1 else "")
    per, how = grams_per(food, unit, item)
    if food.edible and re.sub(r"\s*\(.*\)$", "", unit.lower().strip()) in WEIGHT_UNITS:
        per *= food.edible
        how += f", {food.edible:.0%} edible (bones)"
    return (r[0] * per, r[1] * per), how


def drink_ingredient_grams(food, ingredient):
    """Count drink fruit/vegetable pieces as pieces, never as whole produce.

    Bar cuts vary. These disclosed portion estimates use the same USDA food's whole-fruit weights;
    lemon's 7 g wedge/slice and pineapple's 56 g thin slice are USDA household portions.
    Explicit weight/volume measurements and whole fruit cut up afterwards keep their written amounts.
    """
    unit = ingredient["unit"].lower().strip()
    name = re.split(r",|\(|\b(?:cut|into|in|halved|sliced|diced|chopped|torn)\b",
                    ingredient["item"].lower(), maxsplit=1)[0]
    shape = re.search(r"\b(half[- ]wheels?|slices?|wheels?|wedges?)\b", unit or name)
    if not shape or (unit and not re.fullmatch(r"(?:thin |thick )?(?:half[- ]wheels?|slices?|wheels?|wedges?)", unit)):
        return ingredient_grams(food, ingredient)
    if food.group not in ("fruit", "vegetable") and food.key not in ("lemon", "lime"):
        return ingredient_grams(food, ingredient)
    piece = shape[1].rstrip("s").replace(" ", "-")
    # A citrus or peach wheel/wedge/slice is estimated as 1/8 fruit; a half-wheel is half that portion.
    portions = {"orange": 131 / 8, "lemon": 7, "lime": 67 / 8, "apple": 182 / 8,
                "pineapple": 56, "peaches": 150 / 8, "cucumber": 301 / (66 if "thin" in (unit + " " + name) else 33)}
    if food.key not in portions:
        raise Unknown(f"no weight for a {piece} of {food.key}")
    amount = amount_range(ingredient["amount"])
    if amount is None:
        raise Unknown("no amount")
    per = portions[food.key] / (2 if piece == "half-wheel" else 1)
    how = f"Relish portion estimate: 1 {piece} of {food.key} = {per:g} g"
    if food.key == "lemon" and piece != "half-wheel":
        how = f"USDA household portion: 1 {piece} of lemon = 7 g"
    return (amount[0] * per, amount[1] * per), how


GARNISH = re.compile(r"\b(?:garnish|to garnish|for garnish|for the rim|to rim|for rimming)\b", re.I)
OPTIONAL = re.compile(r"\boptional\b|\bnot eaten\b|\bfor the steamer\b|\bfor lining\b", re.I)
FRYING = re.compile(r"\bfor (?:deep[- ]|shallow[- ]|pan[- ])?frying\b|\bfor the fryer\b|\bdeep-frying\b", re.I)
# Salt for water that is drained away: how much the food keeps isn't known.
DISCARDED = re.compile(r"\bfor (?:the )?(?:rice |pasta |cooking |boiling )?water\b|\bfor boiling\b", re.I)
SERVING = re.compile(r"\b(?:for serving|to serve|serve with|for the table|on the side)\b", re.I)


SEASONING_G = 15  # up to about a tablespoon of something USDA doesn't list is named as not counted
# A seasoning USDA doesn't list (vinegar, mustard, a spice blend) is left out up to this much, with every value shown
# as a minimum; more than this and the recipe has no nutrition.
SEASONING_MAX_G = 60


def mixture(food, subset):
    """A mixture worked out from its USDA ingredients (ginger-garlic paste is half ginger, half garlic)."""
    if not food.parts:
        return None
    per = {}
    for k in NUTRIENTS:
        values = [subset["foods"][desc]["per_100g"].get(k) for desc, _ in food.parts]
        per[k] = None if None in values else sum(v * share for v, (_, share) in zip(values, food.parts))
    return {"ndb": "+".join(subset["foods"][d]["ndb"] for d, _ in food.parts), "per_100g": per, "weights": []}


def load_subset():
    subset = json.loads(SUBSET.read_text(encoding="utf-8"))
    extra = json.loads(FDC_FOODS.read_text(encoding="utf-8"))["foods"]
    clash = set(extra) & set(subset["foods"])
    if clash:
        raise SystemExit(f"FoodData Central and SR Legacy both describe: {sorted(clash)}")
    subset["foods"].update(extra)
    return subset


def rule():
    return json.loads(RULE.read_text(encoding="utf-8"))


def match_food(foods, item):
    """The food an ingredient line names (the first in the table that matches), and every food the line mentions."""
    text = item.lower()
    hits = []
    for order, f in enumerate(foods):
        m = f.pattern.search(text)
        if m:
            hits.append((m.start(), -(m.end() - m.start()), order, f))
    hits.sort(key=lambda h: h[:3])
    found = [h[3] for h in hits]
    # The ingredient is the food named first in the line ("dried red chilies, soaked in hot water" is chilies); when
    # two start at the same place, the longer name wins ("flour tortillas" over "flour").
    return (found[0] if found else None), found


def longest_at(foods, text, start):
    """The food whose name starts at `start` and runs longest ("bread dough", not "bread", in "pizza or bread dough")."""
    best, length = None, -1
    for f in foods:
        for m in f.pattern.finditer(text):
            if m.start() == start and m.end() - m.start() > length:
                best, length = f, m.end() - m.start()
    return best


SIDE_GROUPS = {"seasoning", "liquid", "equipment"}


def unsplit_pair(foods, item, food):
    """'1 1/2 lb tofu and oyster mushrooms': two different kinds of food share one amount, so neither weight is known."""
    head = re.sub(r"\([^)]*\)", "", item.split(",")[0])
    halves = re.split(r"\s+and\s+", head)
    if len(halves) != 2 or re.search(r"\b(?:with|made)\b|\b(?:blended|mixed) with\b", head, re.I):
        return None
    whole_match = food.pattern.search(head.lower())
    if whole_match and " and " in whole_match.group(0):
        return None  # one food named with "and", like "peas and carrots"
    first, second = (match_food(foods, h)[0] for h in halves)
    if not first or not second or first.key == second.key or {first.group, second.group} & SIDE_GROUPS:
        return None
    plants = {first.group, second.group} <= QUALIFYING and (first.plant_name or first.key) != (second.plant_name or second.key)
    return f"{first.key} and {second.key}" if first.group != second.group or plants else None


def inside(outer, inner, text):
    """True when `inner`'s name is part of `outer`'s ("mushrooms" in "king oyster mushrooms", "bread" in "pizza or bread
    dough"), so it isn't a separate option."""
    o, i = outer.pattern.search(text), inner.pattern.search(text)
    return bool(o and i and o.start() <= i.start() < o.end())


def fingerprint(servings, ingredients):
    """The app's recipe_fingerprint (nutrition.ts): FNV-1a over the servings and every ingredient as written."""
    text = f"{servings}\n" + "\n".join(f'{i["amount"]}|{i["unit"]}|{i["item"]}' for i in ingredients)
    h = 0x811C9DC5
    for ch in text:
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}{len(ingredients):02x}"


SECOND = re.compile(
    r"(?:,\s*)?\b(?:and|with|plus|mixed with|blended with|(?:soaked|steeped|dissolved) in)\s+(?P<amount>\d+(?:\s+\d+/\d+|/\d+|\.\d+)?)\s*"
    r"(?:(?P<unit>cups?|oz|lb|tbsp|tsp|g|inch|stalks?|cloves?|sprigs?|cans? \(\d+(?:\.\d+)? oz\)|cans?)\b)?\s*"
    r"(?P<item>[^,;]*?)(?=\s+(?:and|with|plus)\s+\d|\s*[,;]|$)",
    re.I,
)


def expand_lines(ingredients, foods):
    """Splits a line that measures more than one food ("1 lb mushrooms and 1 cup cooked lentils", "1/4 cup soy sauce,
    plus 2 tbsp for the eggs") into its parts, so every measured food is counted. Yields (part, whole line)."""
    for ingredient in ingredients:
        item = ingredient["item"]
        parts = list(SECOND.finditer(item))
        if not parts or not ingredient["amount"].strip():
            yield ingredient, ingredient
            continue
        main = {**ingredient, "item": item[: parts[0].start()].strip(" ,")}
        yield main, ingredient
        for n, m in enumerate(parts):
            sub_item = m["item"].strip()
            # "plus 1 can (15 oz) chickpeas, drained": how it's prepared stays with the food it follows.
            tail = item[m.end(): parts[n + 1].start() if n + 1 < len(parts) else len(item)].strip()
            if sub_item and tail.startswith(","):
                sub_item = f"{sub_item}{tail}"
            more = not sub_item or re.match(r"(?:for|more|to)\b", sub_item.lower())
            sub_food, _ = match_food(foods, sub_item) if not more else (None, [])
            # "plus 2 tbsp for the eggs", "plus 1 stalk finely chopped": more of the same food (not what it's for)
            name = sub_item if sub_food else re.sub(r",?\s*for (?:deep[- ]|shallow[- ])?frying\b.*", "", main["item"])
            yield {"amount": m["amount"], "unit": (m["unit"] or "").strip(), "item": name}, ingredient


DRINK_CITRUS_PEEL = re.compile(
    r"\b(?:orange|lemon|lime|grapefruit|citrus)\b.*\b(?:peels?|twists?)\b|"
    r"\b(?:peels?|twists?)\b.*\b(?:orange|lemon|lime|grapefruit|citrus)\b", re.I)


def measure_recipe(recipe, foods, subset):
    """Everything the build stores for one meal recipe or version.

    Returns {"ingredients": [...per line...], "nutrition": {...} or None, "plant": {...}}.
    """
    servings = max(1, int(recipe.get("servings") or 1))
    rows, unknown_main, notes = [], [], set()
    batch = {k: 0.0 for k in NUTRIENTS.values()}
    missing_nutrient, lower_bound = set(), set()
    could_add = collections.Counter()  # most each nutrient could grow by, from seasonings with no amount
    small_gaps = collections.defaultdict(set)  # nutrients USDA has no value for, in a few grams of an ingredient
    excluded = []
    plant_q_lo = plant_total_hi = 0.0
    veg_lo = fruit_lo = 0.0  # vegetables and whole fruit on their own, for Veggie-packed and fruit and veg servings
    # A drink's "oz" is a fluid ounce (a meal's is a weight), and its bitters come in dashes.
    drink = bool(recipe.get("cocktail"))
    plant_names = set()
    plant_problem = None
    for ingredient, whole in expand_lines(recipe["ingredients"], foods):
        item = ingredient["item"]
        row = {"line": f'{ingredient["amount"]} {ingredient["unit"]} {item}'.strip(), "food": None}
        if whole is not ingredient:
            row["part_of"] = f'{whole["amount"]} {whole["unit"]} {whole["item"]}'.strip()
        rows.append(row)
        # Expressed citrus peels and twists flavour drinks but are not whole fruit servings. Exclude these garnish
        # lines before the meal mappings can give "1 orange peel" the USDA weight of a whole orange. Measured juice
        # and actual whole fruit still follow the ordinary mappings; meal zest/peels used in cooking are unchanged.
        if drink and DRINK_CITRUS_PEEL.search(item) and not re.search(r"\bjuice\b", item, re.I):
            row["nutrition"] = "left out (citrus peel or twist garnish)"
            excluded.append(item)
            continue
        food, mentioned = match_food(foods, item)
        # "olive oil, plus more to serve": the measured part is in the dish; only the extra is for the table. A part of a
        # combined line keeps the whole line's "to serve" or "optional".
        flags = re.sub(r"\bplus (?:more|extra)\b[^,;()]*", "", whole["item"] if whole is not ingredient else item)
        garnish, optional, serving = bool(GARNISH.search(flags)), bool(OPTIONAL.search(flags)), bool(SERVING.search(flags))
        # Frying is read from each part: "1/2 cup oil, for frying, plus 2 tbsp" fries with the first and cooks with the rest.
        frying = bool(FRYING.search(re.sub(r"\bplus (?:more|extra)\b[^,;()]*", "", item) if whole is not ingredient else flags))
        extra = re.search(r"\bplus (?:more|extra)\b[^,;()]*", whole["item"] if whole is not ingredient else item)
        extra_frying = bool(extra and FRYING.search(extra.group(0)))
        side = garnish or optional or serving
        if food is None:
            row["problem"] = "no food mapping"
            if side:
                excluded.append(item)
                continue
            unknown_main.append(item)
            plant_problem = plant_problem or f"no food mapping: {item}"
            continue
        # Only real choices count ("cod, halibut or mahi-mahi", "such as cod"). A parenthesis listing what something is
        # made of ("dosa batter (fermented rice and urad dal)") is not a choice, so the food stays pending.
        choice = re.search(r"\bor\b|\bsuch as\b", item.lower())
        # The choices start at the parenthesis that holds the "or", if there is one ("(cod, halibut or mahi-mahi)").
        options = choice and (re.search(r"\((?=[^()]*$)", item.lower()[: choice.start()]) or choice)
        # "8 flying fish fillets, or 1 1/2 lb white fish": the other choice has its own amount, so this one's doesn't fit it.
        own_amount = options and re.match(r"\s*(?:or|such as)\s+\d", item.lower()[choice.start():])
        if food.pending and options and not own_amount:
            # "firm white fish (cod, halibut or mahi-mahi)": use the first option the line names that USDA lists
            named = [f for f in mentioned if f is not food and not f.pending and f.group not in ("equipment", "seasoning")
                     and (f.sr or f.parts or f.group == "liquid") and f.pattern.search(item.lower()).start() > options.start()
                     and longest_at(foods, item.lower(), f.pattern.search(item.lower()).start()) is f
                     and not inside(food, f, item.lower())]
            if named:
                notes.add(f"'{item}': worked out with {named[0].key}, which the recipe names")
                food = named[0]
        row.update({"food": food.key, "group": food.group, "state": food.state})
        if food.group == "equipment":
            row["nutrition"] = "not food"
            continue
        if food.group == "liquid" and food.sr is None and not food.pending:
            row["nutrition"] = "water: none, and left out of the dish weight"
            continue
        sr = subset["foods"].get(food.sr) if food.sr else mixture(food, subset)
        if food.sr and sr is None:
            raise SystemExit(f"{food.key}: {food.sr} isn't in {SUBSET.name}; run scripts/usda_subset.py")
        if sr:
            row["sr"] = {"ndb": sr["ndb"], "description": food.sr}
        alternatives = " or " in item.lower() and len({f.key for f in mentioned}) > 1
        if alternatives:
            row["alternatives"] = [f.key for f in mentioned]
            notes.add(f"'{item}': worked out with the first option, {food.key}")
        if drink:
            unit = re.sub(r"\s*\(.*\)$", "", ingredient["unit"].lower().strip())
            if unit in ("oz", "ounce", "ounces") and food.cup:
                ingredient = {**ingredient, "unit": "fl oz"}
            elif unit in ("dashes", "drops", "drop"):
                ingredient = {**ingredient, "unit": "dash"}
        try:
            (lo, hi), how = (drink_ingredient_grams if drink else ingredient_grams)(food, ingredient)
            if how.startswith("Relish portion estimate"):
                notes.add(how)
            row["grams"] = [round(lo, 1), round(hi, 1)]
            row["how"] = how
            if lo != hi:
                notes.add(f"'{item}': a range; nutrition uses the middle")
        except Unknown as why:
            lo = hi = None
            row["problem"] = str(why)
        # Dry grains, pasta and legumes are compared as cooked; a canned or already cooked one already is.
        canned = re.sub(r"\s*\(.*\)$", "", ingredient["unit"].lower().strip()).rstrip("s") in CONTAINERS or \
            bool(re.search(r"(?<!not )(?<!un)\b(?:canned|cooked|cans?)\b", item.lower()))
        # --- nutrition ---
        if extra_frying:
            # "1/4 cup oil, plus more for frying": the measured oil counts; the frying oil soaked up isn't known.
            notes.add("oil soaked up in frying isn't counted")
            lower_bound.update({"calories", "fat_g", "saturated_fat_g"})
        if frying:
            # How much frying oil a dish soaks up isn't known, so it isn't counted and the energy and fat are minimums.
            row["nutrition"] = "frying oil: left out; the amount soaked up isn't known"
            notes.add("oil soaked up in frying isn't counted")
            lower_bound.update({"calories", "fat_g", "saturated_fat_g"})
        elif side:
            excluded.append(item)
            row["nutrition"] = "left out (garnish, optional or for serving)"
        elif food.group == "seasoning" and DISCARDED.search(flags):
            excluded.append(item)
            row["nutrition"] = "left out: most goes down the drain with the cooking water"
            notes.add(f"{food.key} in cooking water that's drained isn't counted")
            if sr:
                lower_bound.update(NUTRIENTS[k] for k, v in sr["per_100g"].items() if v)
        elif lo is None:
            if food.unmeasured_max is not None:
                row["nutrition"] = "not measured; left out"
                for k, v in (sr or {}).get("per_100g", {}).items():
                    if v:
                        could_add[NUTRIENTS[k]] += v * food.unmeasured_max / 100
            else:
                unknown_main.append(item)
        elif sr is None and (hi <= SEASONING_G or (food.group == "seasoning" and hi <= SEASONING_MAX_G)):
            # A few grams of something USDA doesn't list: named under "Not counted", never given made-up values.
            excluded.append(f"{item} (no USDA data)")
            row["nutrition"] = "not in USDA data: listed as not counted"
            if food.salty:
                lower_bound.add("sodium_mg")
            if hi > SEASONING_G:
                # More than a pinch of an unknown seasoning: everything it adds is missing, so every value is a minimum.
                lower_bound.update(NUTRIENTS.values())
                notes.add(f"{food.key} isn't in USDA data, so every value is at least what's shown")
        elif sr is None:
            row["problem"] = f"no exact USDA food yet: {food.pending or food.key}"
            unknown_main.append(item)
        elif whole is ingredient and (pair := unsplit_pair(foods, item, food)):
            row["problem"] = f"one amount for {pair}: how much of each isn't given"
            unknown_main.append(item)
        else:
            g = (lo + hi) / 2
            if canned and food.state == "dry" and food.cooked_yield:
                g /= food.cooked_yield
                notes.add(f"{food.key}: canned or cooked, worked out from USDA's dry food at its cooked weight")
            for k, key in NUTRIENTS.items():
                v = sr["per_100g"].get(k)
                if v is None and g <= 10:
                    small_gaps[key].add(food.key)  # a few grams of a spice: too little to change the total
                elif v is None:
                    missing_nutrient.add(key)
                else:
                    batch[key] += v * g / 100
            if food.unmeasured_max is not None and re.search(r"\bmore\b[^;]*\bto taste\b", row["line"].lower()):
                # "2 tsp salt, plus more to taste": the extra isn't measured, so it can still raise the total.
                for k, v in sr["per_100g"].items():
                    if v:
                        could_add[NUTRIENTS[k]] += v * food.unmeasured_max / 100
            if food.brand:
                notes.add(f"{food.key}: sodium varies by brand; USDA's typical value is used")
            if (food.sr or "").endswith(", branded"):
                notes.add(f"{food.key}: one product's label in USDA's branded foods ({food.sr.rsplit(' (', 1)[1].split(')')[0]})")
            if re.search(r"\b(?:drained|rinsed)\b", item.lower()) and food.drained and "drained" not in (food.sr or "").lower():
                notes.add(f"{food.key}: drained, counted per gram with USDA's canned (solids and liquid) values")
        # --- Plant-packed quantities (conservative) ---
        if garnish or optional or food.group == "liquid":
            continue
        if serving and lo is None:
            continue  # an unmeasured side served with the dish is outside it
        qualifies = food.group in QUALIFYING and not serving
        if alternatives and any(f.group not in QUALIFYING for f in mentioned):
            qualifies = False
        grow = 1.0 if canned else (food.cooked_yield or 1.0)
        if lo is None:
            if qualifies:
                continue  # an unmeasured plant only makes the share bigger; leave it out to stay careful
            if food.unmeasured_max is None:
                plant_problem = plant_problem or f"no amount: {item}"
                continue
            lo, hi = 0.0, food.unmeasured_max
        if alternatives:
            hi = max(hi, hi * max((f.cooked_yield or 1.0) for f in mentioned) / grow)
        if qualifies:
            plant_q_lo += lo * grow
            if food.group == "vegetable":
                veg_lo += lo * grow
            elif food.group == "fruit":
                fruit_lo += lo * grow
            plant_total_hi += hi * grow
            plant_names.add(food.plant_name or food.key)
        else:
            plant_total_hi += hi * grow
    for key, extra in could_add.items():
        # An unmeasured seasoning makes a value a minimum only when it could change it noticeably (salt to taste does).
        if extra > max(0.02 * batch[key], 0.5 * servings):
            lower_bound.add(key)
    for key, names in small_gaps.items():
        if key not in missing_nutrient:
            notes.add(f"{key.replace('_g', '').replace('_mg', '').replace('_', ' ')}: USDA has no value for {', '.join(sorted(names))}"
                      " (a few grams), so it isn't counted")
    nutrition = None
    if not unknown_main:
        per = {k: (None if k in missing_nutrient else round(v / servings, 1)) for k, v in batch.items()}
        nutrition = {
            "batch": {k: (None if k in missing_nutrient else round(v, 1)) for k, v in batch.items()},
            "per_serving": per,
            "servings": servings,
            "at_least": sorted(lower_bound - missing_nutrient),
            "left_out": excluded,
            "notes": sorted(notes),
        }
    plant = {"unknown": plant_problem} if plant_problem else {
        "qualifying_g": round(plant_q_lo),
        "dish_g": round(plant_total_hi),
        "share": round(plant_q_lo / plant_total_hi, 3) if plant_total_hi else 0,
        "per_serving_g": round(plant_q_lo / servings),
        "plants": len(plant_names),
        "veg_per_serving_g": round(veg_lo / servings),
        "fruit_per_serving_g": round(fruit_lo / servings),
    }
    return {"ingredients": rows, "nutrition": nutrition, "unknown": unknown_main, "plant": plant}


def plant_packed(plant, thresholds):
    """Whether the quantities meet the rule's thresholds (the app applies the same test in vegetableForward.ts)."""
    if "unknown" in plant:
        return False
    return (plant["share"] >= thresholds["min_share"] and plant["per_serving_g"] >= thresholds["min_per_serving_g"]
            and plant["plants"] >= thresholds["min_plants"])
