"""Finds duplicate recipes, and recipes alike enough for a person to compare (scripts/recipe_similarity.py).

    python3 scripts/review_similar_recipes.py

Prints a Markdown report for the CI job summary and fails (exit 1) when two recipes in the app are the same recipe
and nobody has decided what to do about it. Either consolidate them (remove one recipe and its photo, add its names
to the other's, and map its id to the kept one in "retired_ids" in data/curated-photos/manifest.json, so saved
recipes and plans still find it), or, if they are really different, record that in
data/recipes/duplicate-review.json with a reason. "Review" pairs are listed but never fail: most are real variations.

Only recipes in the app count, plus recipes waiting in data/recipes/pending/ for a photo; hidden photos don't.
Standard library only: offline, free and deterministic.
"""
import json
import sys
from pathlib import Path

from recipe_similarity import compare, similar

ROOT = Path(__file__).resolve().parent.parent
REVIEW = ROOT / "data/recipes/duplicate-review.json"


def candidates(recipes, threshold=None):
    """Every flagged pair as (ingredient score, a, b), duplicates first. `threshold` is kept for old callers."""
    return [(scores["ingredients"], a, b) for _, scores, a, b in similar(recipes)]


def decided(decisions, a, b):
    return any(set(d.get("recipes", [])) == {a, b} for d in decisions)


def unresolved(recipes, decisions, hidden):
    """Duplicate pairs among the recipes in the app that nobody has consolidated or recorded as distinct."""
    shown = {k: v for k, v in recipes.items() if k not in hidden}
    return [(a, b) for verdict, _, a, b in similar(shown) if verdict == "duplicate" and not decided(decisions, a, b)]


def main():
    recipes = json.loads((ROOT / "data/recipes/recipes.json").read_text(encoding="utf8"))
    manifest = json.loads((ROOT / "data/curated-photos/manifest.json").read_text(encoding="utf8"))
    hidden = {p["file"][:-4] for p in manifest["photos"] if p.get("hidden")}
    decisions = json.loads(REVIEW.read_text(encoding="utf8")) if REVIEW.exists() else []
    stale = [d for d in decisions if any(r not in recipes for r in d.get("recipes", []))]
    shown = {k: v for k, v in recipes.items() if k not in hidden}
    pairs = similar(shown)
    print("# Similar recipe candidates\n")
    print("Ingredients are compared without amounts or preparation words; names and steps are compared too.\n")
    open_pairs = [(a, b, s) for v, s, a, b in pairs if v == "duplicate" and not decided(decisions, a, b)]
    print(f"## Duplicates to consolidate ({len(open_pairs)})\n")
    for a, b, s in open_pairs:
        print(f"- **{a}** / **{b}**: {s}")
    print(f"\n## Alike: review by hand, often real variations ({sum(1 for v, *_ in pairs if v == 'review')})\n")
    for v, s, a, b in pairs:
        if v == "review":
            print(f"- {a} / {b}: ingredients {s['ingredients']}, name {s['name']}, steps {s['steps']}")
    for d in stale:
        print(f"\nStale decision in {REVIEW.name}: {d.get('recipes')} names a recipe that no longer exists.")
    if open_pairs or stale:
        print(f"\n{len(open_pairs)} duplicate(s) need consolidating or a decision in {REVIEW.relative_to(ROOT)}.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
