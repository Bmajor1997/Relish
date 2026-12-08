# Meal nutrition, Plant-packed by weight, serving info and the Portion log

Added on 2026-12-05. The owner approved the thresholds and the food groups, and asked that no food stand in for
another.

## Where the numbers come from

- **Source:** USDA Agricultural Research Service, *SR Legacy* (the final Standard Reference release, April 2018,
  now part of FoodData Central), ASCII files `sr28asc.zip` from https://fdc.nal.usda.gov/download-datasets/.
  Public domain (CC0).
- **More foods:** for foods SR Legacy doesn't have, FoodData Central's *Foundation Foods* (October 2026) and *FNDDS
  2021-2023* (survey foods, October 2024), copied by FDC ID into `data/nutrition/fdc-foods.json` (farro, Oaxaca cheese,
  king oyster mushrooms, poblanos, injera, vegan mayonnaise, soy yogurt, fried tofu, Shaoxing (rice) wine, guacamole,
  pico de gallo, prosciutto, smoked fish, mashed potatoes). FNDDS also has USDA's own "not further specified" foods,
  used only when the recipe itself doesn't name a kind: cheese, fish, mushrooms, berries and mixed salad greens.
- **Branded foods:** for store-bought foods that only exist as products (mirin, gochujang, curry pastes, fresh udon,
  ramen and rice noodles, mascarpone, cheese curds, vegan cheese, smoked tofu, andouille, linguiça, pizza dough, chili
  oil, tonkatsu and okonomiyaki sauce, dark soy and sweet soy sauce, palm sugar, jaggery, piloncillo, gnocchi,
  dried porcini, tostadas, dumpling wrappers, crema, halloumi, pancetta, guanciale, rice vinegar and others), one product from FoodData Central's *Branded Foods*:
  among the labels named exactly for that food, the one closest to the middle on calories, protein, carbohydrate, fat
  and sodium, with a complete label where one was available. Its brand is named in the recipe's notes. A liquid sold by
  volume has values per 100 ml, and 1 ml is counted as 1 g. A nutrient a label leaves out stays unknown, except where
  it must be zero (no saturated fat without fat; no fiber or sugar without carbohydrate).
- **Pinned:** `scripts/usda_subset.py path/to/sr28asc.zip` copies only the foods Relish uses into
  `data/nutrition/sr28-subset.json` (nutrients per 100 g and USDA's household weights), with the archive's
  SHA-256 (`8308fd1d…ee70a`). The build reads only this file. Nothing is downloaded during the build, and
  nothing is looked up when someone opens a recipe.
- **Mappings:** `scripts/nutrition_foods.py` maps ingredient wording to about 370 SR foods, with each food's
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
| A food USDA doesn't list (mirin, paneer, dashi…) | **No stand-in.** Up to about a tablespoon (15 g) of it is listed under "Not counted", and a salty one makes sodium a minimum. A seasoning (a spice blend, rice vinegar, Dijon mustard) up to 60 g is also listed there, and then every value is shown as a minimum. More than that means **no nutrition** for that recipe until the exact food is added |
| A food named only loosely ("grated cheese", "mixed berries", "white fish") | USDA's own "not further specified" food when FNDDS has one; otherwise ("beef", "tortillas") treated like a food USDA doesn't list, never given a default kind |
| A line measuring two foods ("1 lb mushrooms and 1 cup cooked lentils") | Each measured food is counted |
| Bone-in cuts, ribs, chops, whole birds | Only the edible share, from USDA's own refuse figures where it has them |
| A line naming options ("firm white fish (cod, halibut or mahi-mahi)") | The first option USDA lists, noted |
| A mixture (ginger-garlic paste) | Worked out from its USDA ingredients (half ginger, half garlic) |

**Nutrients:** calories, protein, carbs, fat, saturated fat, fiber, sugar and sodium, per serving and per
batch. SR Legacy has no **added sugars**, so they aren't shown.

## Coverage today

| | Recipes and versions | Share |
|---|---|---|
| Meal recipes and versions in the app | 486 (394 meals) | |
| With Plant-packed quantities | 486 | 100% |
| With nutrition | 445 | 92% |
| Cocktails | none, by design | |

Every ingredient now has an amount and a food mapping. The 41 recipes without nutrition use a food that USDA's data doesn't
have in any form (nothing stands in for it). The most common are dashi (6), harissa, sambal and other chili pastes
(5), wheat flatbreads, and takoyaki sauce and Japanese mayonnaise (3 each); `data/nutrition/coverage.md` lists them all.

To cover them: download FoodData Central's newer data (Foundation Foods, FNDDS and, for products like curry paste,
Branded Foods) from https://fdc.nal.usda.gov/download-datasets/, add those foods to the subset with their FDC IDs,
and replace each `pending` mapping with the exact food.

## Plant-packed by weight

The thresholds are in `apps/mobile/src/recipes/plantPackedRule.json` (needs approval): **50%** of the dish's
edible weight from qualifying plants, **150 g** of them a serving, **2** different ones. The other checks are
unchanged. What counts is in `docs/VEGETABLE-FORWARD-LABEL.md`.

Regular recipes that qualify (65):

> Akara-Inspired Black-Eyed Pea Fritters, Baked Cod with Tomato Chickpeas, Beef Tomato Butter Bean Stew, Beet and
> Cabbage Borscht, Black Bean and Avocado Tostadas, Cabbage Rolls, Caponata with White Beans, Chana masala,
> Chermoula Cauliflower and Chickpea Quinoa Bowls, Chicken Cacciatore, Chicken tortilla soup,
> Chickpea Spinach Shakshuka, Chickpea Vegetable Tagine with Couscous, Chickpea and Potato Bunny Chow, Coconut Red
> Lentil Spinach Dal, Corn and Potato Chowder, Dal Makhani, Egyptian koshari, Fasolakia with Potatoes, Filipino
> kare kare, Filipino sinigang, Ful Medames, Gallo Pinto with Avocado, Garlic Shrimp with Lemony White Beans,
> Georgian Lobio with Walnuts, Ginger-Soy Glazed Tofu and Broccoli, Guacamole and chips, Harissa-Roasted Vegetable
> Freekeh Bowls, Imam Bayildi, Indian baingan bharta, Indian rajma chawal, Kimchi Jjigae, Korean sundubu jjigae,
> Lentil Pastel de Choclo, Misir Wat, Miso Cod with Broccoli and Brown Rice, Miso-Glazed Eggplant Rice Bowls,
> Moroccan harira, Moroccan-Spiced Carrot and Lentil Stew, Moussaka, Mushroom Barley Soup, Pasta e Ceci,
> Ratatouille, Roasted Cauliflower Red Lentil Soup, Roasted Red Pepper Turkey Chili, Roasted Red Pepper and White
> Bean Soup, Roasted Tomato Eggplant Lentil Pasta, Rustic Ratatouille with Bread, Salmon Farro and Citrus Salad,
> Shawarma-Spiced Chickpea Pitas, Sheet-Pan Tofu Fajita Bowls, Smoky Black Bean and Quinoa Stuffed Peppers, Som Tam,
> Spiced Lamb and Chickpea Skillet, Sukiyaki-Style Beef and Tofu Hot Pot, Sweet Potato Chickpea Peanut Stew, Sweet Potato Kale Black Bean Chili, Tomato Olive
> Chicken with Butter Beans, Turkey and Black Bean Stuffed Sweet Potatoes, Tuscan Ribollita, Vegetable Split Pea
> Soup, Vegetarian Hoppin' John, Warm Farro Squash Cranberry Salad, White Bean Kale Pesto Soup, Za'atar Chicken
> and Cauliflower Traybake

Compared with the old entry-count rule (regular recipes):

- **Gained (14):** Cabbage Rolls, Chicken tortilla soup, Corn and Potato Chowder, Egyptian koshari, Kimchi Jjigae,
  Korean sundubu jjigae, Miso-Glazed Eggplant Rice Bowls, Moroccan-Spiced Carrot and Lentil Stew, Moussaka, Roasted
  Red Pepper and White Bean Soup, Som Tam, Turkey and Black Bean Stuffed Sweet Potatoes, Vegetable Split Pea Soup,
  Za'atar Chicken and Cauliflower Traybake.
- **Lost (22), all on quantity:** Chakhchoukha (42% plants), Chicken Artichoke Sun-Dried Tomato Rice (24%), Chicken
  Sancocho (32%), Chinese mapo tofu (72%, but 125 g a serving), Coconut Curry Tofu Rice Noodle Bowls (32%),
  Encebollado (31%), Indian aloo gobi (48%), Indian pav bhaji (40%), Indonesian gado gado (49%), Japchae (40%),
  Jollof rice (43%), Miso Mushroom Soba Bowls (43%), Mushroom and Spinach Orzo (44%), Oatmeal (46%), Peruvian
  Ceviche (27%), Salmon with Orange-Fennel Salad (42%), Senegalese thieboudienne (32%), Sopa de Fideo (49%), Sweet
  Chili Salmon Noodle Salad (29%), Tabbouleh (130 g a serving: parsley counts as an herb), Turkish lahmacun (41%),
  Venezuelan pabellón criollo (48%).
- Premium vegetarian versions: 88 → 80 labelled; vegan: 90 → 81.
- **Recipe cleanup done:** 36 ingredient lines that had no amount ("salsa and sour cream", "tortilla chips") were
  split and given amounts in `data/recipes/src/` (37 lines in all), and three recipes now name the white fish they suggest.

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
  **Never sent to Relish's servers.** The phone's own backup (Android Auto Backup, iCloud) may still copy it, as it
  does other app data, and the screen and privacy policy say so (2026-12-07 audit F5: an earlier "not backed up"
  promise didn't match Android's default backup). Signing in as someone else shows their log; deleting the
  account clears it. Signed out, "Add to log" asks you to sign in.
