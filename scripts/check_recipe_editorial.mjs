import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { app, root } from "./recipe_modules.mjs";

const { curated_non_alcoholic } = await import(app("curatedVersions.ts"));
const { typical_abv } = await import(app("../health/drinks.ts"));
const { diet_profile } = await import(app("diets.ts"));
const { parse_recipe } = await import(app("parse.ts"));
const { parse_quantity } = await import(app("scale.ts"));

const known_units = new Map(Object.entries({
  tsp: "tsp", teaspoon: "tsp", teaspoons: "tsp",
  tbsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
  cup: "cup", cups: "cup", oz: "oz", ounce: "oz", ounces: "oz",
  "fl oz": "oz", ml: "ml", g: "g", gram: "g", grams: "g", kg: "kg", lb: "lb", lbs: "lb",
}));
const unit = [...known_units.keys()].sort((a, b) => b.length - a.length).join("|");
const quantity = "(?:[0-9]+ +)?(?:[0-9]+/[0-9]+|[0-9]+(?:\\.[0-9]+)?|[¼½¾⅓⅔⅛⅜⅝⅞])";
const embedded_unit = new RegExp(`^(?:${quantity}\\s+)?(?:${unit})\\b`, "i");
const measured_action = new RegExp(
  `\\b(?:add|heat|pour in|stir in|whisk in|mix in)\\s+(${quantity})\\s+(${unit})\\s+(?:of\\s+)?([a-z][a-z -]*?)(?=\\s+(?:in|into|over|to|with|and|then)\\b|[.,;]|$)`,
  "gi",
);

const unspecified = [
  {
    diet: "gluten-free",
    ingredient: /\benchilada sauce\b/i,
    verified: /\bgluten-free\b/i,
  },
  {
    diet: "nut-free",
    ingredient: /\b(?:vegan feta(?:-style)? cheese|vegan (?:plant-based )?advocaat-style liqueur)\b/i,
    verified: /\b(?:nut-free|tree nut-free)\b/i,
  },
];

const words = (text) => text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").match(/[a-z]+/g) ?? [];
const simple_name = (item) => (item.split(/[,()]/)[0] ?? "").trim().toLowerCase();
const liquid_measure = (amount, name) => {
  const value = parse_quantity(amount);
  const ml = { tsp: 5, tbsp: 15, cup: 237, oz: 29.57, ml: 1 }[known_units.get(name.toLowerCase())];
  return value === null || !ml ? null : value * ml;
};
const measure_text = ({ amount, unit, item }) => [amount, unit, item].filter(Boolean).join(" ");
const own = (object, key) => Object.hasOwn(object, key) ? object[key] : undefined;

function catalog_versions(catalog, visible) {
  const versions = new Map();
  for (const [id, entry] of Object.entries(catalog)) {
    const recipes = { regular: entry.recipe, ...(entry.variants ?? {}) };
    if (entry.lighter) recipes.lighter = entry.lighter;
    const regular = parse_recipe(entry.recipe);
    const alcohol_free = entry.kind === "cocktail" ? curated_non_alcoholic(regular) : null;
    if (alcohol_free) recipes["non-alcoholic"] = alcohol_free;

    for (const [variant, value] of Object.entries(recipes)) {
      if (typeof value === "string") continue; // Same recipe as another variant.
      versions.set(`${id}|${variant}`, { id, variant, kind: entry.kind, recipe: parse_recipe(value), visible: visible.has(id) });
    }
  }
  return versions;
}

export function ingredient_instruction_findings(recipe) {
  const findings = [];
  for (const ingredient of recipe.ingredients) {
    if (!ingredient.unit && embedded_unit.test(ingredient.item)) {
      findings.push(["embedded-unit", measure_text(ingredient)]);
    }
  }
  for (const [index, step] of recipe.steps.entries()) {
    for (const [, amount, name, item] of step.matchAll(measured_action)) {
      const value = parse_quantity(amount);
      const ingredient = item.trim().toLowerCase();
      // A bare "oil" can refer to neutral oil. Other modifiers can describe different ingredients.
      const matches = recipe.ingredients.filter((entry) => {
        const listed = simple_name(entry.item);
        return listed === ingredient || (ingredient === "oil" && listed === "neutral oil");
      });
      if (matches.length === 1 && value !== null) {
        const [listed] = matches;
        const total = parse_quantity(listed.amount);
        if (total !== null && value > total && known_units.get(name.toLowerCase()) === known_units.get(listed.unit.toLowerCase())) {
          findings.push(["step-exceeds-ingredient", `step ${index + 1} uses ${amount} ${name} ${item}; listed ${measure_text(listed)}`]);
        }
      }
    }
  }
  return findings;
}

export function variant_findings(recipe, kind, variant, overrides) {
  const findings = [];
  if (variant === "non-alcoholic") {
    for (const ingredient of recipe.ingredients) {
      const ambiguous_cider = /\bapple cider\b/i.test(ingredient.item) && !/\bhard\b/i.test(ingredient.item);
      const vanilla_extract = /^(?:pure\s+)?vanilla extract\b/i.test(ingredient.item) &&
        !/\b(?:alcohol[- ]free|non[- ]alcoholic|zero[- ]proof)\b/i.test(ingredient.item);
      if ((!ambiguous_cider && typical_abv(ingredient.item) > 0) || vanilla_extract) {
        findings.push(["alcohol-free-ingredient", measure_text(ingredient)]);
      }
    }
    if (!recipe.ingredients.length) {
      const method = (recipe.steps[0] ?? "").replace(/\b(?:non[- ]alcoholic|alcohol[- ]free|zero[- ]proof)\s+(?:pure\s+)?vanilla extract\b/gi, "");
      for (const clause of method.split(/[.;]/)) {
        if (/\bvanilla extract\b/i.test(clause) && !/\b(?:skip|omit|without|instead of|replace)\b/i.test(clause)) {
          findings.push(["alcohol-free-ingredient", clause.trim()]);
        }
      }
      for (const step of recipe.steps) {
        const egg_method = step.replace(/\b(?:without|skip|omit|leave out|no) (?:the )?egg whites?\b/gi, "");
        if (/\b(?:whole egg|egg whites?|egg yolks?)\b/i.test(egg_method) &&
            !/\b(?:pasteuri[sz]ed|aquafaba|cook|simmer|boil)\b/i.test(egg_method)) {
          findings.push(["alcohol-free-raw-egg", egg_method.trim()]);
        }
      }
    }
  }

  const { fits } = diet_profile(recipe, kind, [], overrides);
  for (const { diet, ingredient, verified } of unspecified) {
    if (!fits.includes(diet)) continue;
    for (const entry of recipe.ingredients) {
      if (ingredient.test(entry.item) && !verified.test(entry.item)) {
        findings.push(["unverified-diet-label", `${diet} with ${entry.item}`]);
      }
    }
  }
  return findings;
}

function alcoholic_share(recipe) {
  let total = 0;
  let alcoholic = 0;
  for (const ingredient of recipe.ingredients) {
    if (/\b(?:ice|garnish)\b/i.test(ingredient.item) || /^(?:pinch|dash)/i.test(ingredient.unit)) continue;
    const ml = liquid_measure(ingredient.amount, ingredient.unit);
    if (ml === null) continue;
    total += ml;
    if (typical_abv(ingredient.item) > 0) alcoholic += ml;
  }
  return total > 0 ? alcoholic / total : null;
}

export function editor_suggestions(recipe, kind, previous, compare_ingredients) {
  const suggestions = [];
  const method = new Set(words([...recipe.steps, recipe.cocktail?.garnish ?? ""].join(" ")));
  const previous_items = new Map(previous?.ingredients.map((item) => [simple_name(item.item), item]));
  for (const ingredient of recipe.ingredients) {
    const name = simple_name(ingredient.item);
    const before = previous_items.get(name);
    const terms = words(name).filter((word) => !["fresh", "large", "small", "chopped", "ground", "neutral"].includes(word));
    if (compare_ingredients && !before && terms.length && !terms.some((word) => method.has(word) || method.has(`${word}s`) || method.has(word.replace(/s$/, "")))
      && !/\b(?:optional|to taste|as needed|to serve|for serving|garnish)\b/i.test(ingredient.item)) {
      suggestions.push(`Check whether the method uses ${measure_text(ingredient)}.`);
    }

    if (before) {
      const from = parse_quantity(before.amount);
      const to = parse_quantity(ingredient.amount);
      const same_unit = known_units.get(before.unit.toLowerCase()) === known_units.get(ingredient.unit.toLowerCase()) &&
        (known_units.has(before.unit.toLowerCase()) || before.unit === ingredient.unit);
      if (same_unit && from > 0 && to > 0 && Math.max(from / to, to / from) >= 3) {
        suggestions.push(`Quantity changed from ${measure_text(before)} to ${measure_text(ingredient)}.`);
      } else if (!same_unit && from !== null && to !== null) {
        suggestions.push(`Unit changed from ${measure_text(before)} to ${measure_text(ingredient)}.`);
      }
    }
    if (kind === "cocktail" && previous && !before && typical_abv(ingredient.item) > 0) {
      suggestions.push(`Check this change to the drink's alcoholic ingredients: added ${measure_text(ingredient)}.`);
    }
    if (recipe.cocktail?.alcoholic === false && /\bapple cider\b/i.test(name)
        && !/\b(?:non[- ]alcoholic|alcohol[- ]free|hard)\b/i.test(name)) {
      suggestions.push(`Specify non-alcoholic apple cider in ${measure_text(ingredient)}.`);
    }
    const volume = liquid_measure(ingredient.amount, ingredient.unit);
    if (volume !== null && kind === "cocktail" && typical_abv(ingredient.item) >= 0.3 && volume / recipe.servings >= 120) {
      suggestions.push(`Check the serving yield for ${measure_text(ingredient)}.`);
    }
    if (volume !== null && /^(?:kosher |fine |sea |table )?salt$/i.test(name) &&
        !/\bfor the (?:rice |pasta |cooking |boiling )?water\b/i.test(ingredient.item) && volume / recipe.servings >= 5) {
      suggestions.push(`Check salt per serving for ${measure_text(ingredient)}.`);
    }
  }
  for (const { item } of previous_items.values()) {
    const name = simple_name(item);
    if (name && !recipe.ingredients.some((entry) => simple_name(entry.item) === name) &&
        recipe.steps.some((step) => step.toLowerCase().includes(name))) {
      suggestions.push(`Check whether the method still needs the removed ingredient ${item}.`);
    }
  }
  if (kind === "cocktail" && previous && recipe.cocktail?.alcoholic) {
    const from = alcoholic_share(previous);
    const to = alcoholic_share(recipe);
    if (from !== null && to !== null && Math.abs(to - from) >= 0.2) {
      suggestions.push(`Measured alcoholic ingredients changed from ${Math.round(from * 100)}% to ${Math.round(to * 100)}% of measured liquids. Check the base-to-mixer ratio.`);
    }
  }
  return suggestions;
}

const read_json = (path) => JSON.parse(readFileSync(path, "utf8"));

function main() {
  const before_path = process.argv[2];
  const before = before_path ? read_json(before_path) : null;
  const catalog = read_json(new URL("data/recipes/recipes.json", root));
  const visible = new Set(Object.keys(read_json(new URL("apps/mobile/src/recipes/collection.json", root))));
  const exemptions = new Set(read_json(new URL("data/recipes/editorial-baseline.json", root)));
  const overrides = read_json(new URL("apps/mobile/src/recipes/dietReview.json", root));
  const current = catalog_versions(catalog, visible);
  const past = before ? catalog_versions(before, new Set(Object.keys(before))) : new Map();

  const sections = new Map([
    ["Ingredient and instruction consistency", []],
    ["Final recipe variants and labels", []],
    ["Unusual ingredients and proportions", []],
  ]);
  let failures = 0;
  let existing = 0;
  let changed = 0;
  for (const [key, { id, variant, kind, recipe, visible: shipped }] of current) {
    const previous = past.get(key)?.recipe;
    const blocks = [
      ["Ingredient and instruction consistency", ingredient_instruction_findings(recipe)],
      ["Final recipe variants and labels", variant_findings(recipe, kind, variant, variant === "regular" && shipped ? own(overrides, id) : undefined)],
    ];
    for (const [section, findings] of blocks) {
      for (const [code, detail] of findings) {
        const finding = `${key} | ${code} | ${detail}`;
        const known = exemptions.delete(finding);
        sections.get(section).push(`${known ? "Known" : "FAIL"} — ${finding}`);
        if (known) existing += 1;
        else failures += 1;
      }
    }
    if (before && JSON.stringify(recipe) === JSON.stringify(previous)) continue;
    changed += 1;
    for (const suggestion of editor_suggestions(recipe, kind, previous, Boolean(before))) {
      sections.get("Unusual ingredients and proportions").push(`Review — ${key} | ${suggestion}`);
    }
  }

  console.log("# Recipe editorial checks\n");
  console.log(`${current.size} recipe records checked. ${failures} new contradictions. ${existing} known issues. ${changed} records scanned for editorial suggestions.`);
  if (!before) console.log("No prior catalog supplied. Editorial suggestions cover current quantities and ambiguous ingredients.");
  for (const [section, findings] of sections) {
    console.log(`\n## ${section}\n`);
    if (!findings.length) console.log("No findings.");
    // Indented Markdown code treats recipe text as literal data, including HTML and link syntax.
    for (const finding of findings) console.log(`    ${finding.replace(/\s+/g, " ")}`);
  }
  if (exemptions.size) {
    console.log("\nRemove these resolved entries from data/recipes/editorial-baseline.json:\n");
    for (const line of exemptions) console.log(`    ${line.replace(/\s+/g, " ")}`);
  }
  process.exitCode = failures || exemptions.size ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
