# Explore discovery

Explore improvements added to PR #128 on 2026-12-01, starting from its existing head `45b6e2fd5f63e878f2107406e63f292136db5ebd`. The original rounded catalog count remains: the search placeholder uses “700+ recipes,” while result counts are exact.

## Browse and filters

Search and All / Meals / Cocktails remain above the list. Refinement controls are beneath them, inside the list header, so they can scroll away on small screens instead of leaving no room for recipes.

- Meals: 30 minutes or less, Plant-packed, Vegetarian, Vegan. The time limit includes exactly 30 minutes and mandatory waiting time. Vegetarian/Vegan filtering requires an existing ingredient-check fit, not merely the existence of an adaptation. Missing or uncertain information does not qualify.
- Cocktails: Gin, Rum, Vodka, Tequila, Mezcal, Whiskey, Brandy and Other, matched from listed ingredients rather than names. Blends can match more than one listed spirit; recognized alcohol-free substitutes, extracts, syrups, bitters and liqueurs are excluded from spirit matching. Other covers recipes without a recognized listed spirit, including wine/liqueur-based drinks. This is a discovery aid, not an ABV calculation.
- Alcoholic, Alcohol-free and Alcohol-free option are distinct. Alcohol status comes from the structured cocktail record. An option requires an alcoholic original with a written non-alcoholic adaptation. Those results explicitly say they open the regular drink and the user must choose the adaptation inside. The current catalog has zero alcohol-free originals and 231 written options; the zero-result state offers a direct way to browse those options without relabeling the originals.
- Quick meals, Brunch, Plant-packed meals and Classic cocktails are directly selectable collections. Existing Home shelf links still work. Quick and Plant-packed membership uses the opening recipe rather than assuming the regular recipe's time/label.
- Switching kinds or collections discards incompatible refinements. Tapping the already selected Meals/Cocktails tab preserves filters. Active choices are shown in a summary and can be toggled off; Clear all removes search and filters. The selected sort remains unchanged.

## Cards, counts and search

Cards show total elapsed time, including required waiting. The redundant Meal/Cocktail caption is omitted when that kind is already selected. Existing Plant-packed labels remain visible before opening and match the opening dietary version. A selected authored diet version is named on its card.

Search normalizes case, accents and punctuation and checks names, aliases, the opening title and opening ingredients. Exact name/alias matches precede prefixes, other name matches and ingredient matches. Ingredient matches are identified on the card. Quickest sorting applies within relevance groups; with no search, it sorts all matching recipes by total elapsed time. A–Z remains the default. Missing times sort last and never qualify as quick. No AI requests, invented popularity rankings, recipe merges or catalog changes are involved.

Result counts update politely for screen readers. No-result states name the query and active filters and offer context-appropriate Clear filters, Search all recipes and Clear search actions. Search all recipes preserves the query while removing its scope/refinements. The search box also has a one-tap clear control.

## Recipe versions and accessibility

Metadata, ingredient search and diet/time filters use the same bundled opening-recipe selector as navigation. Premium vegetarian/vegan settings therefore affect the index exactly as they affect the recipe that opens. A named vegan adaptation with an uncertain ingredient (for example unqualified wine in Vegan Ropa Vieja) can still be excluded by the conservative Vegan filter. These checks are not allergy guarantees.

Parsing and ingredient/diet indexes are cached per recipe and opening diet. Cards remain normal recipe-opening buttons. Card-label decoration stays hidden from assistive technology, with its text included once in the card's spoken description. The grid switches to one column below 360 logical pixels or above font scale 1.3, and filter rows scroll horizontally. No native dependencies or configuration changed.

## Verification

- Mobile `npm test`: 498 passed, 1 opt-in audit skipped, 64 files.
- New/expanded Explore tests: catalog preservation, kinds, elapsed/wait times, unknown times, actual opening diets, uncertain diet exclusions, spirits, alcohol originals versus adaptations, collections, incompatible filter reset, ingredient search, ranking, accents, result counts, empty-state recovery, clear controls and one-column accessibility layout.
- Mobile `npm run typecheck`, `npm run lint`, `npm run format:check`: pass.
- Mobile `npm run test:coverage`: passes configured thresholds (the new Explore module has focused behavior tests but is not added to the existing coverage scope).
- Root `npm test` and `npm run lint`: pass (87 backend tests).
- `git diff --check`: pass. Selective native build scope: none.
- `npx expo export --platform android --output-dir <scratch directory>`: Android JavaScript bundle and assets exported successfully.

No new APK was installed, and no physical Android/iOS visual test or screen-reader run of this revision is claimed. The source update is intended for review in PR #128; it is not a merge to main or a production deployment.
