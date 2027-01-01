"""Which recipes are everyday drinks: iced tea, lemonade and other drinks made without alcohol in the first place."""


def everyday_drinks(recipes):
    """Every drink in recipes.json whose regular recipe has no alcohol, by id."""
    return {stem: e["recipe"] for stem, e in sorted(recipes.items())
            if e["kind"] == "cocktail" and not e["recipe"]["cocktail"]["alcoholic"]}
