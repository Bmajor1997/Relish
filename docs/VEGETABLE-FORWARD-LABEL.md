# The "Plant-packed" label

Recipe cards on Home (the shelf rows and Tonight's pick) and in Explore show a small green **Plant-packed** label
for meals that qualify. It sits directly under the photo, so you can spot these meals without opening them.

- **Look:** white bold words and a sparkle on green (`fresh` / `freshText` in `palette.ts`, about 5:1 contrast),
  the same in light and dark mode.
- **Same everywhere:** the recipe page shows the same green badge, and the Home row is called "Plant-packed meals".
- **Earlier name:** the label was first called "Vegetable-forward" (it still is in the code). On 2026-11-30 the owner
  chose "Plant-packed" instead: it is upbeat, and it says exactly what the rule checks without a health claim.

## What qualifies

The rule is in `apps/mobile/src/recipes/vegetableForward.ts` (`VEGETABLE_FORWARD_CRITERIA`). The app works it
out on the phone from the recipe as written. It uses no AI and costs nothing. A meal qualifies when **all** of
these are true:

- At least half of its main ingredient entries are vegetables, beans or lentils, whole fruit, or whole grains,
  and at least two of them are.
  - It counts entries, not weight or portions.
  - Seasonings, oil, onion, garlic, herbs and white potatoes don't count as plants.
  - Juices, concentrates, syrups, flours, sauces and garnishes don't count either.
- It isn't deep-fried.
- It has no processed meat (bacon, ham, sausage and similar).
- It has under 2 tablespoons of sugar, honey or syrup per serving.
- It has under 2 tablespoons of butter, cream, cheese or mayonnaise per serving.

It shows **no label** in these cases:

- **Drinks:** never, fruit or not.
- **Uncertain meals:** a sweetener or rich ingredient whose amount can't be measured, or fewer than four
  ingredients.
- **Meals that don't qualify:** they get no label at all, never a "not healthy" one.

Sources for the rule:

- **USDA MyPlate and the Dietary Guidelines for Americans:** half the plate fruit and vegetables, and less added
  sugar and saturated fat.
- **American Heart Association:** its guidance on cooking methods other than frying.
- **WHO/IARC (2015):** its classification of processed meat.

These are Relish's ingredient rules, not nutrition guidelines. The label is not a nutrition rating or medical
advice.

## The recipe the card opens

A card is labelled from the recipe it will open, which can differ by person:

- **Premium members who chose vegetarian or vegan** open that bundled version (`useOpenWallDish`), so their
  cards are labelled from that version. Ropa vieja, for example, is labelled for a Premium vegan but not for
  anyone else.
- **Everyone else** opens the regular recipe, and that is what labels their cards.
- **Rows:** the "Plant-packed meals" row on Home and its "See all" in Explore use the same per-person list
  (`vegetable_forward_dishes`), so the row and its labels always agree.

How many meals are labelled today (all 346 meals, 356 drinks):

| Who | Labelled meals |
|---|---|
| Regular recipes (free accounts, or no diet chosen) | 49 |
| Premium vegetarian | 59 |
| Premium vegan | 61 |

## Accessibility

- **Never colour or icon alone:** the label is a sparkle and the words together.
- **Spoken once:** screen readers hear it once, inside the card's own description, for example "Chana masala.
  Meal. Plant-packed. 35 min." The label itself is hidden from them, so it isn't read twice.
- **Large text:** the label wraps instead of being cut off. On a Home card its strip grows and the photo gives up
  the space.

## Why it doesn't say "Healthy choice"

"Healthy choice" was considered on 2026-11-30 and set aside in favour of "Plant-packed", for the reasons below.

"Healthy choice" would be a broad health claim, and the recipe data can't support it today:

- **No verified nutrition.** The bundled recipes carry no nutrition values.
  - The only nutrition in the app is the Premium estimate (`NutritionPanel`). The server makes it with AI from
    the ingredient list on request.
  - That is an estimate, not a verified value, so it must not drive a label.
  - It also reports total sugar and total fat, not **added** sugar and **saturated** fat, which is what health
    guidance limits.
- **Sodium can't be worked out.**
  - 64 of 346 meals list salt with no amount ("salt to taste").
  - 182 use salty ingredients (soy sauce, stock, cheese, olives and so on) whose sodium depends on the brand.
  - A vegetable-heavy dish can still be high in sodium.
- **Many amounts are incomplete.** 168 of 346 meals have at least one ingredient without an amount.
  - The vegetable-forward rule refuses a meal when a sweetener or rich ingredient can't be measured: 35 meals
    today.
  - A health claim would need every ingredient measured.
- **Serving sizes aren't standard.** "Serves 4" is the recipe writer's estimate, not a weighed serving.

The FDA's 2024 rule for the "healthy" claim on food labels shows what a defensible claim needs (21 CFR 101.65,
final rule December 2024):

- a minimum amount from food groups;
- per-serving limits on sodium, saturated fat and added sugars, for example sodium at most 30% of the Daily Value
  for a meal.

That rule is for packaged food labels, but it is the clearest public standard.

### What "Healthy choice" would need

1. **Every ingredient measured** in grams or a standard volume, with no "to taste" or unmeasured amounts, and a
   defined serving weight.
2. **Nutrition worked out from a reliable food database** (for example USDA FoodData Central) from those
   measured ingredients.
   - It needs saturated fat, added sugars and sodium per serving.
   - It must not use AI estimates.
   - The result should be stored with each recipe and checked by the recipe build, like the allergen and safety
     checks.
3. **Brand-dependent ingredients** (stock, soy sauce, cheese) given a sodium value from a named product or a
   database default, clearly noted.
4. **Published thresholds**, such as the FDA's food-group minimums and its sodium, saturated fat and added sugar
   limits for a meal.
   - "Healthy choice" shows only when a recipe meets every threshold and has complete data.
   - The vegetable-forward rule stays as a separate, ingredient-only label.
5. **A person to review the criteria and the wording** before it ships, because it is a health claim.

Until then the cards say **Plant-packed**.
