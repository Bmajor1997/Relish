# Relish continuation, 2026-11-30

## Starting point and evidence

Continued Claude's existing open PR #123, branch `fix/test-findings-and-lighter-meals-2026-11-30`, at `16cabd4e933df5f4aadabd614ed540325a60a15b`. Latest remote main was `262b5e49eb7bd3e99afc0a897c9757c1dd98b76c`, verified with git ls-remote. A fresh isolated clone was used; existing checkouts and their work were left intact. No merge or production deployment was performed.

PR: https://github.com/Bmajor1997/Relish/pull/123

Claude had already implemented the six findings and the Home feature. The PR description and dated regression tests document the 2026-11-30 findings. The full original 2026-11-30 emulator report was not found locally or in the repository. Older 2026-11-27 E2E and 2026-11-29 recipe audits exist, but must not be treated as that missing report. Therefore this continuation verifies the six documented fixes, not an assertion that every original emulator journey has passed.

## Confirmed documented findings

All six are present on main and addressed in Claude's PR. They predate this PR; exact first-introducing commits were not established.

| Finding | Root cause and existing fix | Verification in this continuation |
| --- | --- | --- |
| B1 counted shopping ingredients read “5 lime,” losing capitals | Display reused normalized matching names. Preserve a display label and pluralize counted items. | shoppingPlurals.test.ts, including Roma tomatoes, aggregation and existing lists. |
| B2 stale “already on your list” after clearing | Planner's initial note survived successful clearing. Replace it with clear confirmation. | clearShoppingList.component.test.ts. |
| B3 clear confirmation below viewport / Back handling | Inline confirmation lacked scroll and focus/back lifecycle behavior. Scroll on layout; intercept Android Back; close on navigation blur. | clearShoppingList.component.test.ts; device layout not reverified. |
| B4 Pantry input moves after first item | Summary and messages inserted above the form. Move below form. | kitchenPantry.component.test.ts. |
| B5 dates lose capitals | Entire day label lowercased for sentences. Lowercase only today/tomorrow. | planDayLabel.test.ts. |
| B6 Report shows internal dish key | Form displayed grouping key rather than displayed recipe title. Prefer snapshot title with fallback. | reportRecipe.component.test.ts, including version title; no real report sent. |

## Work completed here

Reproduced the review finding that pomegranate molasses counted as fruit and caused Persian Fesenjan to qualify. Added tests that fail on Claude's starting code, then excluded molasses, fruit concentrates, nectar and explicit garnishes from the plant count. Independently reproduced unknown sweetener/rich-ingredient quantities counting as zero. Those now withhold the label. Removed unsupported mass-to-volume assumptions for ounces/pounds; explicit volume and butter-stick measures remain supported. Gram, mass-ounce and unrecognized measures conservatively withhold the label for these limited ingredients.

Home retains its Vegetable-forward meals row, Explore “See all,” accessible card descriptions and recipe-detail explanation, with no photo overlays. Replaced “mostly vegetables” wording with an explicit ingredient-based selection and explained that entries are counted, not portions or weight. Existing estimated nutrition is an AI estimate, not verified nutrition, and is not used to award this label. No additional AI calls or recurring service cost.

The rule requires at least four ingredient entries, at least two qualifying plant entries and at least half of counted main entries qualifying; excludes deep-frying and processed meat; and rejects at least two tablespoons per serving of recognized sweeteners or rich ingredients. Unknown limited-ingredient quantities withhold the label. These are product heuristics, not a validated nutrition score. Forty-nine of 346 standard meals qualify after these corrections; no drinks qualify. Twenty explicit vegetarian/vegan versions gain the label and none loses a label held by its regular recipe. Rules run on the displayed recipe version.

Limitations: ingredient wording and entry splitting affect classification. This does not measure portion proportions, sodium, total calories, saturated fat, overall dietary suitability or all preparation methods. Amounts are not converted across mass and volume without density information. A professionally validated general health rating would need complete standardized quantities and verified per-serving nutrition. Historical USDA MyPlate advice inspired the feature but does not validate counting recipe lines or Relish's tablespoon thresholds.

Guidance reviewed: American Heart Association cooking methods (https://www.heart.org/en/healthy-living/healthy-eating/cooking-skills/cooking/techniques/healthy-cooking-methods) and Health Canada's plate guidance (https://www.canada.ca/en/health-canada/services/food-guide/eating-support/cooking/make-healthy-meals-plate.html). These support general preparation/plate guidance, not this specific algorithm or its thresholds.

## Variation recommendation

See RECIPE-VARIATIONS-2026-11-30.md for comparisons, actual ingredient differences and data effects. Recommend additive Related variations first, followed by optional grouped Home cards after approval. Keep all 702 recipe IDs, exact-name search, selected dietary/alcohol status, photos, saved snapshots, plan occurrences and shopping calculations. No grouping, hiding, deletion, renaming or image consolidation was implemented.

## Commands and results

- Node v24.19.0, npm 11.17.0.
- Root `npm ci --ignore-scripts`: passed.
- Mobile `npm ci --ignore-scripts`: failed with Windows EPERM creating the local minimatch symlink. Retried `npm ci --ignore-scripts --install-links`: passed, 801 packages, no lockfile changes.
- New classifier tests against starting implementation: 2 failed, 9 passed. Used existing Vitest 5.1.0 executable against this checkout while its dependency install completed: `node C:/Users/benja/Documents/Codex/relish-premium-planning/apps/mobile/node_modules/vitest/vitest.mjs run tests/vegetableForward.test.ts`. After fixes: 11 passed.
- Root `npm test`: 87 passed. Root `npm run lint`: passed.
- Mobile `npm test`: 57 files passed; 448 tests passed, 1 opt-in diet audit skipped.
- Mobile `npm run typecheck` and `npm run lint`: passed.
- Mobile `npm run format:check`: first reported three files; formatted those with Prettier, then passed.
- `python -m unittest discover -s code_checks -p '*_test.py'`: 34 passed.
- `python scripts/check_recipe_quality.py`: zero problems.
- `python scripts/check_recipe_consistency.py`: 702 visible dishes agree with sources.
- `python scripts/check_allergens.py`: zero possible issues, zero require review.
- `git diff --check`: passed.
- `scripts.native_build_scope.native_build_scope` on changed paths: `none`; no native dependencies/configuration changed, so no native builds required by selective workflow.

Android emulator-5554 is available and booted, with com.mealsandmixers.app 0.1.0 installed. Package inspection did not show a development launcher/debug build; no Metro server was listening on 8081/8082. This continuation did not replace the installed APK or its data, and did not run the changed UI on a device. Component tests cover the changes, but fresh Android visual verification remains outstanding. No iOS simulator testing was performed on this Windows host.

GitHub Assurance and Final commit review succeeded on Claude's old head, but one unresolved review conversation remained. Those old check results do not approve the continuation commit. Final-head CI and review must be checked separately before an approved merge.
