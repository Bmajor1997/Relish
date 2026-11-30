# Related recipes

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
