// The app re-checks everything the server sends before showing or saving it.
import {
  type AiUsage,
  type Allowance,
  type CocktailDetails,
  type DishImage,
  type Guess,
  type Identification,
  type Ingredient,
  type Kind,
  NO_IMAGE,
  type Nutrition,
  type PantryIdea,
  type PantryIdeas,
  type Recipe,
  type RecipeCard,
  type SavedRecipe,
  type UsageCount,
} from "./types";

const is_object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 600): string => {
  if (typeof v !== "string" || v.length > max) throw new Error("Invalid recipe");
  return v;
};
const whole = (v: unknown, max: number): number => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > max) throw new Error("Invalid recipe");
  return v;
};
const list = <T>(v: unknown, max: number, each: (x: unknown) => T): T[] => {
  if (!Array.isArray(v) || v.length > max) throw new Error("Invalid recipe");
  return v.map(each);
};

function ingredient(v: unknown): Ingredient {
  if (!is_object(v)) throw new Error("Invalid recipe");
  return { amount: str(v.amount, 40), unit: str(v.unit, 40), item: str(v.item, 200) };
}

function cocktail(v: unknown): CocktailDetails | null {
  if (v === null) return null;
  if (!is_object(v) || typeof v.alcoholic !== "boolean") throw new Error("Invalid recipe");
  return {
    glass: str(v.glass, 80),
    garnish: str(v.garnish, 120),
    alcoholic: v.alcoholic,
    non_alcoholic_version: v.non_alcoholic_version === null ? null : str(v.non_alcoholic_version),
  };
}

export function parse_recipe(v: unknown): Recipe {
  if (!is_object(v)) throw new Error("Invalid recipe");
  const recipe: Recipe = {
    title: str(v.title, 120),
    description: str(v.description),
    servings: whole(v.servings, 100),
    prep_minutes: whole(v.prep_minutes, 2880),
    cook_minutes: whole(v.cook_minutes, 2880),
    ...(v.wait_minutes === undefined || v.wait_minutes === 0
      ? {}
      : { wait_minutes: whole(v.wait_minutes, 10080), wait_for: str(v.wait_for, 60) }),
    ingredients: list(v.ingredients, 40, ingredient),
    steps: list(v.steps, 30, (s) => str(s)),
    // The nine major allergens, plus up to three a cook wrote in on their own recipe ("sulfites").
    allergens: list(v.allergens, 12, (s) => str(s, 30)),
    cocktail: cocktail(v.cocktail),
    note: str(v.note),
    tips: v.tips === undefined ? [] : list(v.tips, 8, (s) => str(s, 300)),
    make_ahead: v.make_ahead === undefined ? "" : str(v.make_ahead),
    variations: v.variations === undefined ? [] : list(v.variations, 6, (s) => str(s, 300)),
  };
  // Only a written alcohol-free drink (curatedVersions.ts) may list everything in its method instead of ingredients.
  const written_drink = recipe.cocktail !== null && !recipe.cocktail.alcoholic;
  if (!recipe.title || (!recipe.ingredients.length && !written_drink) || !recipe.steps.length) throw new Error("Invalid recipe");
  return recipe;
}

/** Only library addresses from our own server are accepted; anything else is treated as "no photo". */
export function parse_dish_image(v: unknown): DishImage {
  if (!is_object(v)) return NO_IMAGE;
  if (v.status === "ready" && typeof v.url === "string" && /^\/images\/[a-f0-9]{32}\.jpg$/.test(v.url))
    return { status: "ready", url: v.url };
  if (v.status === "pending") return { status: "pending", url: null };
  return NO_IMAGE;
}

function guess(v: unknown): Guess {
  if (!is_object(v) || !["high", "medium", "low"].includes(v.confidence as string)) throw new Error("Invalid guess");
  return { name: str(v.name, 120), confidence: v.confidence as Guess["confidence"], image: parse_dish_image(v.image) };
}

const photos_left = (v: unknown): number | null => (v === null ? null : whole(v, 1000));

export function parse_identification(v: unknown): Identification {
  if (!is_object(v)) throw new Error("Invalid reply");
  const common = { free_photos_left: photos_left(v.free_photos_left), premium: v.premium === true };
  if (v.kind === "not_food")
    return { kind: "not_food", guesses: [], ...common, ...(v.reason === "unusable" ? { reason: "unusable" as const } : {}) };
  if (v.kind !== "meal" && v.kind !== "cocktail") throw new Error("Invalid reply");
  const guesses = list(v.guesses, 3, guess);
  if (!guesses.length) throw new Error("Invalid reply");
  // Only names: the app looks them up in Recipeak's recipes, and asks before making one with AI.
  return { kind: v.kind, guesses, ...common };
}

export function parse_allowance(v: unknown): Allowance {
  if (!is_object(v)) throw new Error("Invalid reply");
  const ai_usage = parse_ai_usage(v.ai_usage);
  return {
    premium: v.premium === true,
    free_photos_left: photos_left(v.free_photos_left),
    free_photos_total: whole(v.free_photos_total, 1000),
    ...(ai_usage && { ai_usage }),
  };
}

function parse_ai_usage(v: unknown): AiUsage | undefined {
  if (!is_object(v)) return undefined;
  // A legacy or malformed usage block must not affect the plan or gate the camera and Premium tools.
  try {
    const { nutrition_estimates, recipe_followups, monthly_usage } = v;
    if (!is_object(nutrition_estimates) || !is_object(monthly_usage)) return undefined;
    const percent = monthly_usage.percent_remaining;
    if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100) return undefined;
    return {
      nutrition_estimates: { ...usage_count(nutrition_estimates), resets_at: reset_time(nutrition_estimates.resets_at) },
      recipe_followups: recipe_followups === null ? null : usage_count(recipe_followups),
      monthly_usage: { percent_remaining: percent, resets_at: reset_time(monthly_usage.resets_at) },
    };
  } catch {
    return undefined;
  }
}

function usage_count(v: unknown): UsageCount {
  if (!is_object(v)) throw new Error("Invalid usage count");
  const total = whole(v.total, Number.MAX_SAFE_INTEGER);
  return { total, remaining: whole(v.remaining, total) };
}

function reset_time(v: unknown): string {
  const timestamp = str(v, 32);
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime()) || date.toISOString() !== timestamp) throw new Error("Invalid usage reset");
  return timestamp;
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

const NUTRIENT_LIMITS = { calories: 5000, protein_g: 500, carbs_g: 1000, fat_g: 500, fiber_g: 200, sugar_g: 1000, sodium_mg: 20000 };

/** The server's nutrition estimate for one serving, checked again. */
export function parse_nutrition(v: unknown): Nutrition {
  if (!is_object(v) || !["high", "medium", "low"].includes(v.confidence as string)) throw new Error("Invalid reply");
  const out = { confidence: v.confidence as Nutrition["confidence"], note: typeof v.note === "string" ? v.note.slice(0, 300) : "" };
  for (const [name, max] of Object.entries(NUTRIENT_LIMITS)) {
    const n = v[name];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max) throw new Error("Invalid reply");
    (out as Record<string, unknown>)[name] = n;
  }
  return out as Nutrition;
}

const words = (v: unknown, max_items: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 60).slice(0, max_items) : [];

/** "What can I make?" ideas from a pantry photo, checked again. */
export function parse_pantry(v: unknown): PantryIdeas {
  if (!is_object(v)) throw new Error("Invalid reply");
  if (v.kind === "not_food")
    return { kind: "not_food", reason: v.reason === "unusable" ? "unusable" : "not_food", ingredients: [], ideas: [] };
  if (v.kind !== "food" || !Array.isArray(v.ideas)) throw new Error("Invalid reply");
  const ideas = v.ideas.slice(0, 5).flatMap((idea): PantryIdea[] => {
    if (!is_object(idea) || typeof idea.name !== "string" || !idea.name.trim() || idea.name.length > 120) return [];
    if (idea.kind !== "meal" && idea.kind !== "cocktail") return [];
    return [{ name: idea.name.trim(), kind: idea.kind, uses: words(idea.uses, 12), missing: words(idea.missing, 12) }];
  });
  if (!ideas.length) throw new Error("Invalid reply");
  return { kind: "food", ingredients: words(v.ingredients, 20), ideas };
}

/** The server's reading of a recipe card, checked again. */
export function parse_recipe_card(v: unknown): RecipeCard {
  if (!is_object(v)) throw new Error("Invalid reply");
  const left = { free_photos_left: v.free_photos_left === undefined ? null : photos_left(v.free_photos_left) };
  if (v.kind === "not_recipe") return { kind: "not_recipe", reason: v.reason === "unusable" ? "unusable" : "not_recipe", ...left };
  if (v.kind !== "recipe" || (v.dish_kind !== "meal" && v.dish_kind !== "cocktail")) throw new Error("Invalid reply");
  return { kind: "recipe", dish_kind: v.dish_kind, recipe: parse_recipe(v.recipe), ...left };
}

/** Saved data on the phone can be old or damaged; skip anything that doesn't check out rather than crash. */
/** A shared library photo on the recipe server. */
export const LIBRARY_IMAGE = /^\/images\/[a-z0-9-]+\.jpg$/;

export function parse_saved_list(v: unknown): SavedRecipe[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((item) => {
    try {
      if (!is_object(item) || (item.kind !== "meal" && item.kind !== "cocktail")) return [];
      // Only a file on this phone counts as a photo; anything else (or nothing, from older saves) means no photo.
      const photo =
        typeof item.photo_uri === "string" && /^file:\/\//.test(item.photo_uri) && item.photo_uri.length < 600 ? item.photo_uri : null;
      return [
        {
          id: str(item.id, 64),
          saved_at: str(item.saved_at, 40),
          kind: item.kind as Kind,
          recipe: parse_recipe(item.recipe),
          photo_uri: photo,
          ...(item.ai === true ? { ai: true } : {}),
          ...(item.unchecked === true ? { unchecked: true } : {}),
          ...(item.mine === true ? { mine: true } : {}),
          ...(typeof item.bundled_id === "string" && /^[a-z0-9-]{1,80}$/.test(item.bundled_id) ? { bundled_id: item.bundled_id } : {}),
          ...(typeof item.image_url === "string" && LIBRARY_IMAGE.test(item.image_url) ? { image_url: item.image_url } : {}),
          ...(typeof item.folder === "string" && item.folder.trim() && item.folder.length <= 40 ? { folder: item.folder.trim() } : {}),
          ...(typeof item.updated_at === "string" && ISO_TIME.test(item.updated_at) ? { updated_at: item.updated_at } : {}),
        },
      ];
    } catch {
      return [];
    }
  });
}
