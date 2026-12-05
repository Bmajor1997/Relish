# Meal nutrition, Plant-packed by weight, serving info and the Portion log

Added on branch `feature/portions-nutrition` (2026-12-05). Not merged; the decisions at the end need the owner's
approval first.

## Where the numbers come from

- **Source:** USDA Agricultural Research Service, *SR Legacy* (the final Standard Reference release, April 2018,
  now part of FoodData Central), ASCII files `sr28asc.zip` from https://fdc.nal.usda.gov/download-datasets/.
  Public domain (CC0).
- **Pinned:** `scripts/usda_subset.py path/to/sr28asc.zip` copies only the foods Relish uses into
  `data/nutrition/sr28-subset.json` (nutrients per 100 g and USDA's household weights), with the archive's
  SHA-256 (`8308fd1d…ee70a`). The build reads only this file. Nothing is downloaded during the build, and
  nothing is looked up when someone opens a recipe.
- **Mappings:** `scripts/nutrition_foods.py` maps ingredient wording to about 250 SR foods, with each food's
  group (vegetable, legume, fruit, whole grain, potato, grain, protein, dairy, fat, sweetener, seasoning, sauce,
  nut, liquid), preparation state, and conversions for cups, spoons, pieces and cans.
- **Build:** `scripts/build_nutrition.py` (run by `make_collection.py`, checked in CI with `--check`) writes:
  - `apps/mobile/src/recipes/collectionNutrition.json`: what the app ships, keyed by each recipe's fingerprint.
  - `data/nutrition/recipe-nutrition.json`: the full working for review. For every line: the SR food and NDB
    number, preparation state, edible grams (as a low–high range) and how they were converted.
  - `data/nutrition/coverage.md`: coverage and every line still blocking a recipe.

## How a recipe is worked out

**Per recipe version.** The regular recipe and each written vegetarian or vegan version are worked out separately,
with their own yield. Each result is keyed by a fingerprint of the servings and every ingredient line as written
(`recipe_fingerprint` in `nutrition.ts`, the same FNV-1a hash in Python). A personal edit, a copy with a changed
amount, a different yield or a recipe from a scan has a different fingerprint, so it never shows numbers (or a
Plant-packed label) worked out for other ingredients. Changing the recipe source and rebuilding recalculates.

**Grams.**

- Weights (lb, oz, g) are used as written. Volumes and pieces use USDA's household weight for that food ("1 cup,
  chopped" onion is 160 g; "1 medium" onion 110 g). Where USDA has none, a Relish estimate is used and marked as
  one in the working.
- A weight written beside a count wins: "4 cod fillets (about 5 oz each)".
- Cans: the size in the line or a usual size for that food; "drained" keeps only the solids (60% for beans).
- Bone-in meat and whole birds count only the edible share.

**Raw, dry, cooked, canned.**

- Dry grains, pasta and legumes use USDA's dry food. A canned or cooked one is worked out from the dry food at its
  cooked weight (1 cup cooked lentils ≈ 1/2.5 cup dry), so 2 cans aren't counted as 2 cans of dry beans.
- Cooking losses (vitamins, fat dripping off) aren't modelled.

**Honest gaps.**

| Case | What happens |
|---|---|
| Salt (or another seasoning) "to taste" | Left out; sodium shows as a minimum ("640 mg+") when the salt could change it noticeably |
| Oil "for frying" | Left out; calories and fat show as minimums |
| Garnishes, optional extras, sides "for serving" | Listed under "Not counted" |
| Brand-dependent foods (stock, soy sauce, cheese, salsa) | USDA's typical value, with a note that sodium varies by brand |
| A range ("2–3 cups") | The middle for nutrition |
| "A or B" | The first option, noted |
| A main ingredient with no amount, or wording with no mapping | **No nutrition** for that recipe |
| A nutrient USDA doesn't report for a main ingredient | That value shows **Not known**, never 0 |
| A stand-in food (spelt for farro, fish stock for dashi) | Used, and named in "How it's worked out" |

**Nutrients:** calories, protein, carbs, fat, saturated fat, fiber, sugar and sodium, per serving and per
batch. SR Legacy has no **added sugars**, so they aren't shown.

## Coverage today

| | Recipes and versions | Share |
|---|---|---|
| Meal recipes and versions in the app | 486 (394 meals) | |
| With nutrition | 398 (312 of the 394 regular recipes) | 82% |
| With Plant-packed quantities | 409 | 84% |
| Cocktails | none, by design | |

What blocks the rest (`data/nutrition/coverage.md` lists every line): 48 ingredient wordings without a mapping
(mostly single uses: specific cheeses, cuts and regional ingredients) and 34 main ingredients without an amount
("white rice", "tortilla chips", "chicken thighs"). To cover the whole catalog:

1. Add mappings for the remaining wordings in `nutrition_foods.py` (and rerun `usda_subset.py` if they need new
   SR foods).
2. Give the unmeasured main ingredients an amount in `data/recipes/src/`, or mark them "for serving".
3. For better sodium, name a checked brand for stock, soy sauce and similar, with its label value.

## Plant-packed by weight

The thresholds are in `apps/mobile/src/recipes/plantPackedRule.json` (needs approval): **50%** of the dish's
edible weight from qualifying plants, **150 g** of them a serving, **2** different ones. The other checks are
unchanged. What counts is in `docs/VEGETABLE-FORWARD-LABEL.md`.

Regular recipes that qualify (63):

> Akara-Inspired Black-Eyed Pea Fritters, Baked Cod with Tomato Chickpeas, Beef Tomato Butter Bean Stew, Beet and
> Cabbage Borscht, Black Bean and Avocado Tostadas, Cabbage Rolls, Caponata with White Beans, Chana masala,
> Chermoula Cauliflower and Chickpea Quinoa Bowls, Chicken Cacciatore, Chicken with Roasted Grapes and Shallots,
> Chickpea Spinach Shakshuka, Chickpea Vegetable Tagine with Couscous, Chickpea and Potato Bunny Chow, Coconut Red
> Lentil Spinach Dal, Corn and Potato Chowder, Dal Makhani, Egyptian koshari, Fasolakia with Potatoes, Filipino
> kare kare, Filipino sinigang, Ful Medames, Gallo Pinto with Avocado, Garlic Shrimp with Lemony White Beans,
> Georgian Lobio with Walnuts, Ginger-Soy Glazed Tofu and Broccoli, Harissa-Roasted Vegetable Freekeh Bowls, Imam
> Bayildi, Indian baingan bharta, Indian rajma chawal, Indonesian gado gado, Kimchi Jjigae, Korean sundubu jjigae,
> Lentil Pastel de Choclo, Misir Wat, Miso Cod with Broccoli and Brown Rice, Miso-Glazed Eggplant Rice Bowls,
> Moroccan harira, Moroccan-Spiced Carrot and Lentil Stew, Moussaka, Mushroom Barley Soup, Pasta e Ceci,
> Ratatouille, Roasted Cauliflower Red Lentil Soup, Roasted Red Pepper Turkey Chili, Roasted Red Pepper and White
> Bean Soup, Roasted Tomato Eggplant Lentil Pasta, Rustic Ratatouille with Bread, Salmon Farro and Citrus Salad,
> Shawarma-Spiced Chickpea Pitas, Sheet-Pan Tofu Fajita Bowls, Smoky Black Bean and Quinoa Stuffed Peppers, Spiced
> Lamb and Chickpea Skillet, Sweet Potato Chickpea Peanut Stew, Sweet Potato Kale Black Bean Chili, Tomato Olive
> Chicken with Butter Beans, Turkey and Black Bean Stuffed Sweet Potatoes, Tuscan Ribollita, Vegetable Split Pea
> Soup, Vegetarian Hoppin' John, Warm Farro Squash Cranberry Salad, White Bean Kale Pesto Soup, Za'atar Chicken
> and Cauliflower Traybake

Compared with the old entry-count rule (regular recipes):

- **Gained (13):** Cabbage Rolls, Chicken with Roasted Grapes and Shallots, Corn and Potato Chowder, Egyptian
  koshari, Kimchi Jjigae, Korean sundubu jjigae, Miso-Glazed Eggplant Rice Bowls, Moroccan-Spiced Carrot and
  Lentil Stew, Moussaka, Roasted Red Pepper and White Bean Soup, Turkey and Black Bean Stuffed Sweet Potatoes,
  Vegetable Split Pea Soup, Za'atar Chicken and Cauliflower Traybake.
- **Lost on quantity (20):** Chakhchoukha (42% plants), Chicken Artichoke Sun-Dried Tomato Rice (24%), Chicken
  Sancocho (34%), Chinese mapo tofu (72%, but 125 g a serving), Coconut Curry Tofu Rice Noodle Bowls (32%),
  Encebollado (31%), Indian aloo gobi (124 g a serving), Indian pav bhaji (38%), Japchae (29%), Jollof rice
  (43%), Miso Mushroom Soba Bowls (42%), Mushroom and Spinach Orzo (44%), Oatmeal (46%), Peruvian Ceviche (27%),
  Salmon with Orange-Fennel Salad (42%), Sopa de Fideo (49%), Sukiyaki-Style Beef and Tofu Hot Pot (47%), Sweet
  Chili Salmon Noodle Salad (29%), Tabbouleh (130 g a serving: parsley counts as an herb), Turkish lahmacun (41%).
- **Lost because the data can't support it (3), needing recipe cleanup:** Guacamole and chips ("tortilla chips"
  has no amount), Senegalese thieboudienne ("cassava or sweet potato, in chunks" has no amount), Venezuelan
  pabellón criollo ("white rice and salt" has no amount).
- Premium vegetarian versions: 88 → 81 labelled; vegan: 90 → 82.

## Serving information

- **Meals:** "Ingredients for 2 servings" under the Ingredients heading, following the serving control. Amounts
  and the shopping list already scale to it (`add_missing` takes the chosen servings and the version on screen).
- **Nutrition basis:** "Per serving. The recipe makes 4 servings; changing the servings scales the ingredients,
  not these numbers." A four-serving batch with 24 g of fiber shows 6 g; making 8 servings still shows 6 g.
- **Portion descriptions** ("About 1½ cups per bowl") are **not shown**: no recipe has a measured cooked yield
  yet, so they would be guesses.
- **Cocktails:** "Makes 1 drink", "Ingredients for 4 drinks", "(alcohol-free)" for an alcohol-free version, and
  a pitcher recipe's own yield ("Ingredients for 8 drinks"). A version written as a sentence says "Makes 1 drink"
  and shows its method, with no invented amounts.
- **Premium AI estimate:** still there for recipes without build numbers (and drinks), labelled "AI estimate",
  never used for Plant-packed.

## Portion log

- **Opt-in:** only "Add to log" on a recipe page makes an entry. Planning, saving and shopping never do (tested).
- **Amount:** servings or drinks in quarters (¼ to 20), default 1; date and time default to now, changed by a
  day or 15 minutes at a time. Grams and volumes aren't offered: no recipe has a reliable portion weight yet.
- **Snapshot:** each entry keeps a copy of the recipe, the version ("Regular", "Vegetarian", "Vegan",
  "Alcohol-free"), the amount, and the per-serving nutrition shown at the time. Editing the recipe later, or a
  new build, never changes it. Meals scale that nutrition to the amount; drinks show only the drink and version,
  with no health score or alcohol estimate. No totals or targets.
- **Kitchen → Log:** entries by day, newest first. An entry opens to change the amount or time, delete it (with a
  confirmation), or open the recipe as it was logged.
- **Storage:** on this phone, per account (`mealsandmixers.log.v1.<uid>` in AsyncStorage), like the meal plan.
  **Not synced or backed up**, and the screen says so. Signing in as someone else shows their log; deleting the
  account clears it. Signed out, "Add to log" asks you to sign in.
