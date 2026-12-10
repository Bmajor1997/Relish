// Writes every bundled drink's alcohol-free version as JSON on stdout, made by the app's own code
// (apps/mobile/src/recipes/curatedVersions.ts), so scripts/build_nutrition.py measures exactly what the app shows.
//
//     node scripts/alcohol_free_versions.mjs   (build_nutrition.py runs it)
//
// Each line gives the dish, the key the app looks its nutrition up by (fingerprint.ts `facts_key`), the servings,
// the ingredients to measure, and whether they're only part of the drink (a version written as a sentence).
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

// The app imports its modules without a file extension; Node runs the TypeScript itself once it can find them.
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.[a-z]+$/i.test(specifier)) {
      try {
        return next(`${specifier}.ts`, context);
      } catch {
        // Not a TypeScript file: resolved as written below.
      }
    }
    return next(specifier, context);
  },
});
process.removeAllListeners("warning");

const root = new URL("..", import.meta.url);
const app = (file) => pathToFileURL(fileURLToPath(new URL(`apps/mobile/src/recipes/${file}`, root))).href;
const { alcohol_free_measure } = await import(app("curatedVersions.ts"));
const { facts_key } = await import(app("fingerprint.ts"));

const recipes = JSON.parse(readFileSync(new URL("data/recipes/recipes.json", root), "utf8"));
const out = [];
for (const [id, entry] of Object.entries(recipes).sort(([a], [b]) => a.localeCompare(b))) {
  if (entry.kind !== "cocktail") continue;
  const made = alcohol_free_measure(entry.recipe);
  if (!made) continue;
  out.push({
    id,
    title: made.version.title,
    key: facts_key(made.version),
    servings: made.version.servings,
    ingredients: made.ingredients.map(({ amount, unit, item }) => ({ amount, unit, item })),
    partial: made.partial,
  });
}
process.stdout.write(`${JSON.stringify(out)}\n`);
