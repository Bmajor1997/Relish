"""Works out each bundled meal's nutrition and Plant-packed quantities from its ingredients, during the catalog build.

    python3 scripts/build_nutrition.py           (make_collection.py runs it too)
    python3 scripts/build_nutrition.py --check   fails if the committed files are out of date

For every meal and drink in the app and each of its written versions (vegetarian, vegan and lighter) it maps every ingredient line to a
USDA SR Legacy food (scripts/nutrition_foods.py), converts the amount to edible grams, and adds up the nutrients from
data/nutrition/sr28-subset.json and data/nutrition/fdc-foods.json. Nothing is fetched from the internet and no AI is used.

It writes:
  apps/mobile/src/recipes/collectionNutrition.json  what the app needs, keyed by the recipe's fingerprint (its servings
                                                    and ingredient lines), so an edited copy or another version never
                                                    shows numbers worked out for different ingredients
  data/nutrition/recipe-nutrition.json              the full working for review: each line's USDA food (NDB number),
                                                    preparation state, edible grams and how they were converted
  data/nutrition/coverage.md                        how many meals are covered, and the lines that still need a mapping
                                                    or an amount

Drinks are worked out the same way (a drink's "oz" is a fluid ounce), so each can show its calories per serving. A
drink's standard drinks are worked out in the app from its spirits, wines and beers (apps/mobile/src/health/drinks.ts).
See docs/NUTRITION-AND-PLANT-PACKED.md.
"""
import collections
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nutrition_foods import FOODS, PROBLEMS  # noqa: E402
from nutrition_rules import fingerprint, load_subset, measure_recipe, plant_packed, rule  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
APP_OUT = ROOT / "apps" / "mobile" / "src" / "recipes" / "collectionNutrition.json"
FULL_OUT = ROOT / "data" / "nutrition" / "recipe-nutrition.json"
REPORT = ROOT / "data" / "nutrition" / "coverage.md"


def versions(entry):
    yield "regular", entry["recipe"]
    for diet, v in (entry.get("variants") or {}).items():
        if isinstance(v, dict):
            yield diet, v
    if entry.get("lighter"):
        yield "lighter", entry["lighter"]


def build():
    subset = load_subset()
    foods = [f.resolve(subset["foods"][f.sr]["weights"] if f.sr else []) for f in FOODS]
    if any(not f.sr and not f.parts and not f.pending and f.group not in ("seasoning", "liquid", "equipment") for f in foods):
        raise SystemExit("A food needs an exact USDA food, its USDA ingredients, or a pending reason")
    if PROBLEMS:
        raise SystemExit("\n".join(PROBLEMS))
    thresholds = rule()
    manifest = json.loads((ROOT / "data" / "curated-photos" / "manifest.json").read_text())
    shown = {p["file"][:-4] for p in manifest["photos"] if not p.get("hidden")}
    recipes = json.loads((ROOT / "data" / "recipes" / "recipes.json").read_text())
    app, full, lines = {}, {}, collections.Counter()
    for stem in sorted(shown):
        entry = recipes.get(stem)
        if not entry:
            continue
        for version, r in versions(entry):
            m = measure_recipe(r, foods, subset)
            key = fingerprint(r["servings"], r["ingredients"])
            full[f"{stem}|{version}"] = {"title": r["title"], "fingerprint": key, **m,
                                         "plant_packed": plant_packed(m["plant"], thresholds)}
            for row in m["ingredients"]:
                if row.get("problem") and (row["problem"] == "no food mapping" or
                                           any(row["line"].endswith(u) for u in m["unknown"])):
                    lines[f'{row["problem"]}: {row["line"]}'] += 1
            n = m["nutrition"]
            app[key] = {
                "servings": r["servings"],
                "plant": m["plant"],
                **({"nutrition": {"per_serving": n["per_serving"], "at_least": n["at_least"], "left_out": n["left_out"],
                                  "notes": n["notes"]}} if n else {}),
            }
    return app, full, lines, thresholds


def report(full, lines, thresholds):
    meals = sorted({k.split("|")[0] for k in full})
    out = ["# Nutrition and Plant-packed coverage", "",
           "Made by `scripts/build_nutrition.py`. Don't edit by hand.", "",
           f"Thresholds (`apps/mobile/src/recipes/plantPackedRule.json`): at least {thresholds['min_share']:.0%} of the dish's"
           f" edible weight from qualifying plants, at least {thresholds['min_per_serving_g']} g of them a serving, and at least"
           f" {thresholds['min_plants']} different ones. The app also keeps the frying, processed-meat, sweetener and rich-ingredient"
           " checks, so a meal can pass here and still not show the label.", ""]
    versions_total = len(full)
    with_n = sum(1 for v in full.values() if v["nutrition"])
    with_p = sum(1 for v in full.values() if "unknown" not in v["plant"])
    out += [f"- Meals: {len(meals)}; recipes including vegetarian and vegan versions: {versions_total}",
            f"- With nutrition: {with_n} ({with_n / versions_total:.0%})",
            f"- With Plant-packed quantities: {with_p} ({with_p / versions_total:.0%})",
            f"- Meeting the quantity thresholds: {sum(1 for v in full.values() if v['plant_packed'])}", ""]
    out += ["## Lines that need a food mapping or an amount", "",
            "Each is a reason a recipe has no nutrition or no Plant-packed quantities. Count is how many recipes use it.", ""]
    out += [f"- {n} × {line}" for line, n in lines.most_common()]
    return "\n".join(out) + "\n"


def main():
    app, full, lines, thresholds = build()
    files = {
        APP_OUT: json.dumps(dict(sorted(app.items())), ensure_ascii=False, separators=(",", ":")) + "\n",
        FULL_OUT: json.dumps(full, ensure_ascii=False, indent=1) + "\n",
        REPORT: report(full, lines, thresholds),
    }
    if "--check" in sys.argv:
        def same(p, text):
            if not p.exists():
                return False
            if p.suffix == ".json":  # the app's copy is reformatted by Prettier; compare the data
                return json.loads(p.read_text(encoding="utf-8")) == json.loads(text)
            return p.read_text(encoding="utf-8") == text

        stale = [str(p.relative_to(ROOT)) for p, text in files.items() if not same(p, text)]
        if stale:
            raise SystemExit("Out of date; run python3 scripts/build_nutrition.py: " + ", ".join(stale))
        print("Nutrition files are up to date")
        return
    for p, text in files.items():
        p.write_text(text, encoding="utf-8")
    print(f"Nutrition for {sum(1 for v in full.values() if v['nutrition'])} of {len(full)} meal and drink recipes; "
          f"Plant-packed quantities for {sum(1 for v in full.values() if 'unknown' not in v['plant'])}")


if __name__ == "__main__":
    main()
