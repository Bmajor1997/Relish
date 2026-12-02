# Offline photo identification evaluation

The scorer compares previously collected replies with three inspected collection photos:
`apps/mobile/assets/collection/margarita.jpg`, `shakshuka.jpg`, and `greek-salad.jpg`.
It does not call an AI provider or collect replies. Use only replies obtained with permission;
do not include keys, personal information, or private user photos.

Save a JSON array with one item for each case ID. The `reply` value is the provider's parsed
identification response, with `kind` and `guesses` as used by the app. For example, the format
below is illustrative, not a recording of model behavior:

```json
[
  {"id":"margarita","reply":{"kind":"cocktail","guesses":[{"name":"Margarita","confidence":"high"}]}},
  {"id":"shakshuka","reply":{"kind":"meal","guesses":[{"name":"Shakshuka","confidence":"high"}]}},
  {"id":"greek-salad","reply":{"kind":"meal","guesses":[{"name":"Greek salad","confidence":"high"}]}}
]
```

Run `node scripts/evaluate_identification_offline.js replies.json`. The script reports whether
responses pass the app's validation, the kind, and whether a recognized name is ranked first
or among the first three. It exits unsuccessfully for invalid replies, incorrect kinds or a
missing expected name. The CI unit tests exercise the scoring logic with synthetic replies;
they do **not** measure a real model. These three clear catalog photos are a smoke test, not
a representative sample of camera images or proof of food safety. Results depend on the
model and date the replies were collected. Add reviewed examples before drawing conclusions.

## Review a saved recipe

To screen one previously collected AI recipe without calling a provider, save the recipe
object as JSON and run `python3 scripts/review_ai_recipe_offline.py recipe.json meal` (or
`cocktail`). It uses the existing food-safety, timing and allergen heuristics and the
instruction-review check. Findings need human review; a clean result cannot establish
accuracy, correct dietary classification or food safety. The CI tests use synthetic
examples and do not measure live model performance.
