# Related recipes

## Update 2026-11-30: Related on most recipes, below "Rate this recipe"

The first version only linked 20 recipes in six hand-picked groups, so almost every recipe showed no Related section.
The section is now called **Related** and sits below "Rate this recipe". It lists up to six other bundled meals and
cocktails, each with its own photo, its name, and whether it is a meal or a cocktail. The "Related · N recipes" link
near the title still scrolls to it.

`apps/mobile/src/recipes/related.ts` fills it on the phone from the bundled recipes, with no AI and no cost, in this
order:

1. **Hand-picked groups** (`RELATED_GROUPS`, unchanged): versions of the same drink or dish, linked both ways.
2. **Hand-picked meal-and-drink pairings:** the same 30 pairings as Home's "Tonight's pick". This lets a meal show a
   cocktail and a cocktail show a meal.
3. **Close matches of the same kind,** from shared key ingredients.
   - Words for how an ingredient is cut or bought, and staples (salt, oil, garlic, onion, sugar, citrus juice), are
     ignored.
   - Rare shared ingredients count for more than common ones.
   - Cocktails must share a base spirit family (whiskey, gin, rum, agave, vodka, brandy).
   - A match must reach `MIN_MATCH` (0.30 for cocktails, 0.34 for meals). Below that, nothing is added, so the list
     is never padded with weak picks.

About 580 of 702 recipes now have at least one related recipe. The rest show no section. Nothing about the
recipes, photos or catalog records changes.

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
