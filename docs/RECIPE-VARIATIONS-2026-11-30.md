# Recipe variation review, 2026-11-30

Analysis only. No recipes, photos, identifiers, counts or discovery results have been changed by this review.

## Recommendation

Start with a curated **Related variations** section on recipe details, preserving every existing recipe and identifier. After reviewing usage, consider family cards on selected Home rows, with an explicit variation count and a way to browse every member. Keep exact-name search results separate and directly reachable. Do not collapse the whole catalog or migrate saved data yet.

The current bundled catalog has 702 entries: 346 meals and 356 drinks. Explore searches names and aliases, sorts by name and filters by kind or Home shelf. It does not have a recipe-family model. Vegetarian and vegan versions already live under the base recipe ID in collectionVariants.json and are selected by bundled_version; other diet versions can come from the server. Drinks have an alcohol flag and a written non_alcoholic_version. Recipe variations can also be free-text suggestions, which are not independently identified catalog records.

## Actual examples

| Entries | What differs | Recommendation |
| --- | --- | --- |
| Classic Margarita (`margarita`) and Grand Margarita (`grand-margarita`) | Tequila, lime and orange liqueur, shaken over ice with a salt rim. Grand Marnier replaces Cointreau; ratios also differ. | Strong related-variation candidate. Keep exact recipes and amounts; a family selector could later show both names. |
| Classic Margarita and Tommy's Margarita (`tommy-s-margarita`) | Tommy's omits orange liqueur and uses agave syrup. | Related, but retain the established name and distinct ingredient list. Never substitute the default silently. |
| Tom Collins (`tom-collins`) and John Collins (`john-collins`) | Both gin/lemon/syrup/soda; repository Tom uses Old Tom gin, John uses London dry gin, with different ratios and garnishes. | Similar preparation under different names. Relate them without declaring a duplicate or rewriting cocktail history. |
| Blueberry Lemon Gin Collins and Pear Green Tea Gin Collins | Blueberries are muddled and strained; the pear version includes pear nectar and brewed tea. | Same broad Collins family, but meaningfully different ingredients and preparation. Keep separate search results. |
| Classic Daiquiri and Hemingway Daiquiri | Hemingway adds grapefruit and maraschino liqueur instead of the classic's simple syrup. | Distinct named cocktails; related links, no consolidation. |
| Bundled vegetarian/vegan versions of meals | Existing structured diet versions replace ingredients and sometimes instructions/timing. | Keep the existing version mechanism. A family UI must preserve selected diet, full ingredients and allergens. |

Cultural names and preparations need editorial review, not automatic similarity-based merging. Ingredient overlap is a candidate-finding tool, not evidence that two recipes are interchangeable. Alcohol-free wording must always identify the actual selected recipe and alcohol status, including ingredient-dependent alcohol; an alternate suggestion must not make the alcoholic original appear alcohol-free.

## Options and effects

| Option | User experience and discovery | Data and images | Effort and cost |
| --- | --- | --- | --- |
| Main recipe with selectable variations | Compact family page; selection must visibly change title, ingredients, allergens, alcohol status and preparation. Search must still find each exact name and open its selection. A default risks obscuring established drinks or dietary choices. | Safest implementation preserves child IDs and links; a true merge would need redirects and migration of saves, plans and analytics. Cover must match the selection. Counts must distinguish recipes from families. | High; selection/navigation state and migration risks. Curated metadata needs no AI calls. |
| Grouped Home/search cards | One card, e.g. “Margaritas · 3 recipes,” opens all members. Reduces visual repetition. Broad queries may group; exact-name searches should expose the matching recipe. Grouped dietary/alcohol badges are unsafe unless true of every member. | Keep child IDs, selected photos and original records. Display family-card counts separately from recipe counts. Saves and plans continue targeting members. | Medium to high, including search ranking, accessibility and group navigation. No recurring AI cost required. |
| Related variations on details | Each recipe stays directly discoverable. A small section explains differences and links to each recipe. Does less to reduce repetition on Home. | Additive metadata only; counts, links, saves, shopping and plans stay intact. Each related card uses its own photo. | Low to medium; curated relationships and component/navigation tests. No paid AI required. |
| Related links first, grouped Home rows later | Lowest-risk starting point; test whether families help before altering browse density. | Preserve all records. Group presentation only after separate approval. | Recommended staged approach; editorial upkeep as catalog grows. |

## Existing relationships that must survive

SavedRecipe has its own ID, recipe snapshot, optional bundled_id, private photo and folder/sync timestamps. PlannedRecipe has its own occurrence ID, day/meal, snapshot, optional saved_id/bundled_id, servings and AI flag. Shopping items are combined by ingredient/unit and record source titles; planned additions track individual plan IDs and servings. A family must never replace those occurrence IDs or make two planned variations buy only one set of ingredients.

Future metadata could be a small reviewed family registry with member IDs, display order and a short factual difference for each member. Validate that all members exist, kinds are compatible and IDs are not duplicated. Keep dietary selection separate from family membership. Preserve recipe/deep-link IDs, existing photos and saved snapshots; avoid modifying old snapshots to match a newly chosen default. Test exact-name and alias search, opening each member, saved version restoration, servings, meal-plan occurrences and shopping deduplication before shipping grouping.

## Photo evidence and limits

The repository's duplicate-review.json records shared photos with different crops, including Brooklyn/La Louisiane, Man O' War/Perfect Manhattan, Bahama Mama/Hurricane and Fitzgerald/Gold Rush. These are recorded prior visual reviews, not a new side-by-side image audit in this continuation. Other listed pairs were reviewed as distinct photos in a similar studio style. Neither a shared picture nor similar styling establishes recipe equivalence: replace inaccurate covers separately, rather than merging dishes to solve an image problem. Existing temporary same-photo exceptions expire 2027-02-28.

No catalog grouping or image replacement is implemented. The next product decision is whether to approve the additive related-variations section.
