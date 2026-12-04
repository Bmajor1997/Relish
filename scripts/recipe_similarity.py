"""How alike two recipes are, for finding duplicates. Standard library only: offline, free and deterministic.

Used by scripts/review_similar_recipes.py (which fails CI on an unreviewed duplicate) and
scripts/check_recipe_quality.py --similar.

Two recipes are compared on three things:
- Ingredients, the main signal. Each line is reduced to what it is: amounts, preparation ("rinsed and picked over",
  "divided", "plus more for boiling"), serving notes and sizes go; words that change what an ingredient is stay
  ("dry" vs "sweet" vermouth, "smoked", "brown" lentils). Plurals are made singular and a few common synonyms are
  merged. Two lines match when one's words contain the other's ("brown lentils" and "dried brown lentils").
  Staples nearly every recipe has (salt, water, oil, ice) don't count, so they can't make unrelated recipes look
  alike.
- Names: "Mujadara" and "Mujaddara" are one dish spelled two ways.
- Steps: the same method in the same order.

The result is one of:
- "duplicate": the same recipe. CI fails until it is consolidated or a person records it as distinct in
  data/recipes/duplicate-review.json.
- "review": alike enough for a person to look, often a real variation (Manhattan and Perfect Manhattan).
- None: different recipes.
"""
import re
import unicodedata
from difflib import SequenceMatcher

# Words that say how much, how it's cut or prepared, or how it's served. They never change what an ingredient is.
PREP = set(
    """
    a about an and as at bite-size boiling chilled chopped cleaned coarsely cold cooked cooled crushed cubed cut
    diced divided drained each extra finely for fresh freshly from garnish grated halved handful heaping hot in inch
    into julienned large leftover lightly matchstick medium minced more needed of optional or over packed peeled
    picked pieces plus quartered rinsed roughly room scrubbed seeded serve serving shredded size sliced slivered
    small softened sorted soaked strip taste temperature the thick thin thinly to torn trimmed warm washed wedge
    well whole with your
    cup tbsp tablespoon tsp teaspoon oz ounce lb pound gram kg ml liter litre pinch dash splash can jar package
    """.split()
)
# Staples: they say little about which recipe this is.
STAPLE = {
    "salt", "kosher salt", "sea salt", "black pepper", "pepper", "salt and pepper", "salt and black pepper", "water",
    "ice", "oil", "olive oil", "extra-virgin olive oil", "neutral oil", "vegetable oil", "canola oil", "sunflower oil",
    "cooking spray", "ice cube",
}
SYNONYMS = {
    "garbanzo": "chickpea", "garbanzos": "chickpea", "cilantro": "coriander", "courgette": "zucchini",
    "aubergine": "eggplant", "prawn": "shrimp", "scallion": "green onion", "spring onion": "green onion",
    "confectioners": "powdered", "icing": "powdered", "capsicum": "bell pepper",
}
IRREGULAR = {"leaves": "leaf", "tomatoes": "tomato", "potatoes": "potato", "loaves": "loaf", "halves": "half"}


def plain(text):
    """Lowercase, no accents or punctuation (except hyphens inside words)."""
    text = unicodedata.normalize("NFKD", text.lower())
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9\- ]+", " ", text)


def singular(word):
    if word in IRREGULAR:
        return IRREGULAR[word]
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("es") and word[-3] in "sxz":
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def ingredient_key(item):
    """What an ingredient line is, as a set of words: "1 1/2 cups dried brown lentils, rinsed" -> {brown, lentil, dried}."""
    text = re.sub(r"\(.*?\)", " ", item)
    text = re.split(r",|;| plus | for (?:serving|garnish|the)", text, maxsplit=1)[0]
    text = plain(text)
    for a, b in SYNONYMS.items():
        text = re.sub(rf"\b{a}\b", b, text)
    words = [singular(w) for w in text.split() if not re.fullmatch(r"[\d\-/.]+", w)]
    words = [w for w in words if w not in PREP and len(w) > 1]
    return frozenset(words)


def is_staple(key):
    return " ".join(sorted(key)) in {" ".join(sorted(s.split())) for s in STAPLE} or key <= {"salt", "pepper", "black", "water", "oil", "olive", "ice", "kosher", "sea"}


def core_keys(recipe):
    keys = [ingredient_key(i["item"]) for i in recipe.get("ingredients", [])]
    return [k for k in keys if k and not is_staple(k)]


def name_words(title):
    title = re.sub(r"\(.*?\)", " ", title)
    return [singular(w) for w in plain(title).split() if w not in {"the", "and", "with", "a", "of", "classic", "cocktail"}]


def step_words(recipe):
    return frozenset(singular(w) for s in recipe.get("steps", []) for w in plain(s).split() if len(w) > 3 and w not in PREP)


class Prepared:
    """A recipe's comparable parts, worked out once so a whole library can be compared quickly."""

    def __init__(self, recipe):
        self.keys = core_keys(recipe)
        self.words = frozenset(w for k in self.keys for w in k)
        self.name = " ".join(sorted(name_words(recipe.get("title", ""))))
        self.steps = step_words(recipe)


def ingredient_score_prepared(pa, pb):
    """Matched core ingredients over all core ingredients (0 to 1). A line matches if either's words contain the other's."""
    if not pa.keys or not pb.keys:
        return 0.0
    used, matched = set(), 0
    for x in pa.keys:
        for j, y in enumerate(pb.keys):
            if j not in used and (x <= y or y <= x):
                used.add(j)
                matched += 1
                break
    return matched / (len(pa.keys) + len(pb.keys) - matched)


def ingredient_score(a, b):
    return ingredient_score_prepared(Prepared(a), Prepared(b))


def name_score(a, b):
    """1 when the names are the same words (in any order or spelling); "mujadara" and "mujaddara" score high."""
    wa, wb = " ".join(sorted(name_words(a))), " ".join(sorted(name_words(b)))
    return SequenceMatcher(None, wa, wb).ratio() if wa and wb else 0.0


def step_score(a, b):
    """How alike the methods read, from their content words (0 to 1)."""
    wa, wb = step_words(a), step_words(b)
    return len(wa & wb) / len(wa | wb) if wa and wb else 0.0


def judge(ing, name, steps):
    """The verdict for three scores: "duplicate", "review" or None."""
    # The same core ingredients and the same method, or nearly the same ingredients under the same name.
    if (ing >= 0.9 and steps >= 0.5) or (ing >= 0.8 and name >= 0.85):
        return "duplicate"
    # Mostly the same ingredients; or a fair share of them under nearly the same name or with the same method.
    if ing >= 0.7 or (ing >= 0.6 and name >= 0.8) or (ing >= 0.5 and (name >= 0.85 or steps >= 0.6)):
        return "review"
    return None


def compare_prepared(pa, pb):
    ing = ingredient_score_prepared(pa, pb)
    if ing < 0.5:  # nothing below this can be flagged, so skip the slower name and step scores
        return None, {"ingredients": round(ing, 2)}
    name = SequenceMatcher(None, pa.name, pb.name).ratio() if pa.name and pb.name else 0.0
    steps = len(pa.steps & pb.steps) / len(pa.steps | pb.steps) if pa.steps and pb.steps else 0.0
    scores = {"ingredients": round(ing, 2), "name": round(name, 2), "steps": round(steps, 2)}
    return judge(ing, name, steps), scores


def compare(a, b):
    """(verdict, scores) for two recipes of the same kind: verdict is "duplicate", "review" or None."""
    return compare_prepared(Prepared(a), Prepared(b))


def similar(recipes):
    """Every pair of recipes of the same kind that is a duplicate or worth reviewing, most alike first.

    `recipes` maps an id to {"kind": ..., "recipe": {...}} as in data/recipes/recipes.json.
    """
    prepared = [(k, e["kind"], Prepared(e["recipe"])) for k, e in sorted(recipes.items())]
    found = []
    for i, (a, ka, pa) in enumerate(prepared):
        for b, kb, pb in prepared[i + 1:]:
            # At least half the ingredients must match, so two recipes with no ingredient word in common never can.
            if ka != kb or not (pa.words & pb.words):
                continue
            verdict, scores = compare_prepared(pa, pb)
            if verdict:
                found.append((verdict, scores, a, b))
    rank = {"duplicate": 0, "review": 1}
    return sorted(found, key=lambda f: (rank[f[0]], -f[1]["ingredients"], -f[1]["name"], f[2], f[3]))
