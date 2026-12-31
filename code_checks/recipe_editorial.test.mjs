import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { editor_suggestions, ingredient_instruction_findings, variant_findings } from "../scripts/check_recipe_editorial.mjs";
import { app, root } from "../scripts/recipe_modules.mjs";

const { curated_non_alcoholic } = await import(app("curatedVersions.ts"));
const { parse_recipe } = await import(app("parse.ts"));
const catalog_url = new URL("data/recipes/recipes.json", root);
const catalog = JSON.parse(readFileSync(catalog_url, "utf8"));

test("Dan Dan Noodles flags the excess oil in both diet variants and accepts the matching amount", () => {
  for (const diet of ["vegetarian", "vegan"]) {
    const recipe = structuredClone(catalog["dan-dan-noodles"].variants[diet]);
    assert.deepEqual(ingredient_instruction_findings(recipe), []);
    recipe.ingredients.find(({ item }) => item === "neutral oil").amount = "1";
    assert.ok(ingredient_instruction_findings(recipe).some(([code]) => code === "step-exceeds-ingredient"));
  }
});

test("a unit hidden in an ingredient name fails but a measured row or a count passes", () => {
  const recipe = { steps: [], ingredients: [{ amount: "1", unit: "", item: "oz aquafaba plus 1/2 oz oat milk" }] };
  assert.equal(ingredient_instruction_findings(recipe)[0][0], "embedded-unit");
  recipe.ingredients = [
    { amount: "1", unit: "oz", item: "aquafaba" },
    { amount: "1/2", unit: "oz", item: "oat milk" },
    { amount: "1", unit: "", item: "lime" },
  ];
  assert.deepEqual(ingredient_instruction_findings(recipe), []);
});

test("partial portions, equivalent fractions and distinct ingredients do not trigger excess-amount errors", () => {
  const recipe = {
    ingredients: [
      { amount: "1/2", unit: "cup", item: "butter, divided" },
      { amount: "1", unit: "tsp", item: "sesame oil" },
    ],
    steps: ["Add ¼ cup butter and cook.", "Add ½ cup butter to the pan.", "Heat 2 tsp neutral oil in a wok."],
  };
  assert.deepEqual(ingredient_instruction_findings(recipe), []);
});

test("the built Eggnog version flags ordinary vanilla extract and accepts alcohol-free flavoring", () => {
  const base = structuredClone(catalog.eggnog.recipe);
  const alcohol_free = curated_non_alcoholic(parse_recipe(base));
  assert.ok(alcohol_free.ingredients.some(({ item }) => item === "alcohol-free vanilla flavoring"));
  assert.deepEqual(variant_findings(alcohol_free, "cocktail", "non-alcoholic"), []);
  base.ingredients.find(({ item }) => item === "alcohol-free vanilla flavoring").item = "vanilla extract";
  assert.ok(variant_findings(curated_non_alcoholic(parse_recipe(base)), "cocktail", "non-alcoholic")
    .some(([code]) => code === "alcohol-free-ingredient"));
});

test("the method-only Death Flip detects a whole egg that has no pasteurization instruction", () => {
  const base = structuredClone(catalog["death-flip"].recipe);
  const version = curated_non_alcoholic(parse_recipe(base));
  assert.ok(version.allergens.includes("eggs"));
  assert.match(version.steps[0], /pasteurized whole egg/);
  assert.deepEqual(variant_findings(version, "cocktail", "non-alcoholic"), []);
  base.cocktail.non_alcoholic_version = base.cocktail.non_alcoholic_version.replace("the pasteurized whole egg", "a whole egg");
  assert.ok(variant_findings(curated_non_alcoholic(parse_recipe(base)), "cocktail", "non-alcoholic")
    .some(([code]) => code === "alcohol-free-raw-egg"));
});

test("a written egg omission passes but raw egg carried into another step is flagged", () => {
  const version = curated_non_alcoholic(parse_recipe(catalog.illegal.recipe));
  assert.deepEqual(variant_findings(version, "cocktail", "non-alcoholic"), []);
  version.steps.push("From the original: 1 tsp egg white.");
  assert.ok(variant_findings(version, "cocktail", "non-alcoholic")
    .some(([code]) => code === "alcohol-free-raw-egg"));
});

test("vegan is not sufficient for a nut-free claim and ordinary enchilada sauce is not necessarily gluten-free", () => {
  const elote = parse_recipe(catalog.elote.variants.vegan);
  assert.deepEqual(variant_findings(elote, "meal", "vegan"), []);
  elote.ingredients.find(({ item }) => item.includes("feta-style")).item = "vegan feta-style cheese";
  assert.ok(variant_findings(elote, "meal", "vegan").some(([code, detail]) =>
    code === "unverified-diet-label" && detail.startsWith("nut-free")));

  const enchiladas = parse_recipe(catalog["chicken-enchiladas"].recipe);
  assert.deepEqual(variant_findings(enchiladas, "meal", "regular"), []);
  enchiladas.ingredients.find(({ item }) => item === "gluten-free red enchilada sauce").item = "red enchilada sauce";
  assert.ok(variant_findings(enchiladas, "meal", "regular").some(([code, detail]) =>
    code === "unverified-diet-label" && detail.startsWith("gluten-free")));
});

test("the advisory pass reports an unreferenced new ingredient, a removed ingredient and quantity drift", () => {
  const previous = {
    servings: 2,
    ingredients: [{ amount: "1", unit: "tsp", item: "salt" }, { amount: "1", unit: "", item: "onion" }],
    steps: ["Fry the onion and add salt."],
  };
  const recipe = {
    ...previous,
    ingredients: [{ amount: "4", unit: "tsp", item: "salt" }, { amount: "1", unit: "cup", item: "chocolate" }],
  };
  const results = editor_suggestions(recipe, "meal", previous, true);
  assert.ok(results.some((finding) => finding.includes("method uses 1 cup chocolate")));
  assert.ok(results.some((finding) => finding.includes("removed ingredient onion")));
  assert.ok(results.some((finding) => finding.includes("Quantity changed from 1 tsp salt to 4 tsp salt")));
});

test("the advisory pass reports a large shift in a cocktail's measured base-to-mixer ratio", () => {
  const previous = { servings: 1, ingredients: [{ amount: "1", unit: "oz", item: "gin" }, { amount: "4", unit: "oz", item: "tonic water" }],
    steps: ["Mix gin and tonic water."], cocktail: { alcoholic: true } };
  const recipe = structuredClone(previous);
  recipe.ingredients[0].amount = "4";
  assert.ok(editor_suggestions(recipe, "cocktail", previous, true).some((finding) => finding.includes("base-to-mixer ratio")));
});

test("the checked-in catalog has no new or grandfathered contradictions", () => {
  const script = new URL("scripts/check_recipe_editorial.mjs", root);
  const result = spawnSync(process.execPath, [script.pathname, catalog_url.pathname], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /0 new contradictions\. 0 known issues\. 0 records scanned/);
});
