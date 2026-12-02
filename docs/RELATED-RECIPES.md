# Related recipes

## Update 2026-12-01: recipe families

Related's six hand-picked groups are replaced by **recipe families**: 30 reviewed groups of separate recipes that are versions of the same drink or dish (Margaritas, Old Fashioneds, Classic sours, Tacos…).
- **Where the list lives:** `apps/mobile/src/recipes/families.ts`, approved by the owner on 2026-12-01.
- **Nothing is merged:** each recipe keeps its own ID, photo, ingredients, allergens, labels and place in Saved and Plan.
- **The switcher:** a recipe in a family shows a row of its versions under the title, for example "MARGARITAS · 4: Classic · Tommy's · Grand · Mango Chile". Tapping one opens that recipe, the same way a Related card does.
- **Tests:** `tests/families.test.ts` checks every ID exists, each family has one kind, no recipe is in two families, and what was left out on review stays out.

## Update 2026-11-30: a row to swipe through, below "Rate this recipe"

The section is called **Related** and sits below "Rate this recipe". It is a row of photo cards that you swipe left
and right, the same cards as Home's rows: photo, name and time, plus the green "Plant-packed" label when it applies.
The "Related · N recipes" link near the title scrolls to it. Tapping a card opens that recipe.

`apps/mobile/src/recipes/related.ts` fills it on the phone from the bundled recipes, with no AI and no cost, in this
order:

1. **The recipe's family** (`apps/mobile/src/recipes/families.ts`, 30 reviewed families since 2026-12-01): up to 5 other versions, the nearest in the family's order first. The family switcher under the recipe's title lists the whole family.
2. **Hand-picked meal-and-drink pairings:** the same 30 pairings as Home's "Tonight's pick". This lets a meal show a
   cocktail and a cocktail show a meal.
3. **Close matches of the same kind,** from shared key ingredients (`MIN_MATCH`: 0.30 for cocktails, 0.34 for meals).
   - Words for how an ingredient is cut or bought, and staples (salt, oil, garlic, onion, sugar, citrus juice), are
     ignored.
   - Rare shared ingredients count for more than common ones.
4. **The next most alike recipes,** added only until the row has `MIN_RELATED` (6) cards. The row holds at most
   `MAX_RELATED` (10).

Two rules keep the matches sensible:

- **Cocktails never cross base spirit families** (whiskey, gin, rum, agave, vodka, brandy).
- **Desserts and savory dishes never mix.** A meal counts as sweet when it has at least 1/2 tablespoon of sugar,
  honey, chocolate and the like per serving, and nothing savory (onion, garlic, meat, fish, soy, chili, stock,
  cheese, beans, rice and so on). Tiramisu sits with brownies and chocolate cake, not with a fish stew.

**Coverage:** 700 of 702 recipes have at least 6 related cards. The other two have 5, because their spirit or style
has few matches. Nothing about the recipes, photos or catalog records changes.

## Earlier notes

Implemented after the user approved the recipe-page approach. This supersedes the earlier analysis-only status for the Related section; grouped Home cards remain unimplemented.

The complete ingredient list and steps stay in place. A Related section immediately below the steps contains only each linked recipe's own photo and name. A Related link with a recipe count near the title scrolls down to the section. Empty sections are omitted. No comparison descriptions or new “variations” heading were added.

Initial reviewed relationships are in apps/mobile/src/recipes/related.ts: Margaritas, Collins, Daiquiris, Shakshuka, Risotto and Chili. They are reciprocal links between existing IDs, not merged recipes. Expand this registry through editorial review. All search entries, photos, saved records, plans, recipe quantities and ingredient data remain unchanged.

Each card opens the existing full recipe screen using Expo Router. Bundled ingredients and instructions are used without AI or free-photo charges. Existing subscriber vegetarian/vegan preferences are honored through the bundled version selector. Preparation finishes before navigation and is cancelled when the recipe flow changes; repeated taps are ignored during loading. The originating view stays mounted, preserving its scroll and serving selection, and its recipe snapshot is restored when returning from the related screen.

Validation on 2026-11-30:

- Mobile `npm test`: 453 passed, 1 skipped, 58 files. New tests cover real relationship IDs, reciprocal links, self/duplicate exclusion, empty sections, content order, complete target recipe, source restoration and changed serving selection, double taps and a late result after leaving.
- `npm run typecheck`, `npm run lint`, `npm run format:check`: passed. Formatting initially flagged the edited test file; formatting and rechecking resolved it.
- Backend `npm test`: 87 passed; `npm run lint`: passed.
- `git diff --check`: passed.
- `npx expo export --platform android --output-dir <scratch-directory>`: passed, 2,147 modules, Android Hermes bundle and assets exported. This verifies bundling, not an installed device run.
- Native scope: none. No dependencies, native configuration or generated catalog files changed.
- No fresh Android or iOS visual/device testing was performed. The existing installed app was not replaced; no app data was removed.

The implementation continues PR #123; merge and deployment remain separate from these source changes.
