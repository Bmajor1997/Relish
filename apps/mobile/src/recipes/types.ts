export type Ingredient = { amount: string; unit: string; item: string };

export type CocktailDetails = {
  glass: string;
  garnish: string;
  alcoholic: boolean;
  non_alcoholic_version: string | null;
};

export type Recipe = {
  title: string;
  description: string;
  servings: number;
  prep_minutes: number;
  cook_minutes: number;
  /** Hands-off waiting the recipe can't skip (marinating, chilling, soaking), counted in the total time. */
  wait_minutes?: number;
  /** What the wait is for, e.g. "marinating". */
  wait_for?: string;
  ingredients: Ingredient[];
  steps: string[];
  allergens: string[];
  cocktail: CocktailDetails | null;
  note: string;
  /** Why key steps work and what to look for. Older and server recipes may not have these. */
  tips?: string[];
  /** How far ahead it can be made and how to store it. */
  make_ahead?: string;
  variations?: string[];
};

export type Kind = "meal" | "cocktail";
/** A shared cover photo from the server library: ready (with its address), still being created, or not available. */
export type DishImage = { status: "ready" | "pending" | "unavailable"; url: string | null };
export const NO_IMAGE: DishImage = { status: "unavailable", url: null };

export type Guess = { name: string; confidence: "high" | "medium" | "low"; image: DishImage };

export type Identification =
  | { kind: "not_food"; guesses: []; free_photos_left: number | null; premium: boolean; reason?: "unusable" }
  | { kind: Kind; guesses: Guess[]; free_photos_left: number | null; premium: boolean };

export type Allowance = { premium: boolean; free_photos_left: number | null; free_photos_total: number };

/**
 * AI credits, as the server counts them: the month's allowance, what's been used, what's left, when it renews and what
 * creating a recipe costs. Only "Create a recipe" uses credits; editing and everything else is unchanged.
 */
export type CreditBalance = {
  premium: boolean;
  allowance: number;
  used: number;
  balance: number;
  renews_at: string;
  costs: { meal: number; cocktail: number };
};

/** A recipe the person made or changed: "created" with AI from their description, or a "copy" of a Relish recipe. */
export type PersonalRecipe = {
  origin: "created" | "copy";
  /** The Relish recipe a copy came from, by its title. */
  source_title?: string;
  /** The diet labels and allergens come from the person's own edits and haven't been checked by Relish. */
  edited?: boolean;
};

export const DIETS = ["vegetarian", "vegan", "gluten-free", "dairy-free", "nut-free", "low-carb", "non-alcoholic"] as const;
export type Diet = (typeof DIETS)[number];

/** photo_uri points at a photo kept privately on this phone, or null when the recipe has no photo. */
export type SavedRecipe = {
  id: string;
  saved_at: string;
  kind: Kind;
  recipe: Recipe;
  photo_uri: string | null;
  /** Made with AI, so reopening it still shows the reminder to check ingredients and allergens. */
  ai?: boolean;
  /** The bundled collection dish it came from: its photo ships with the app, so it never needs a copy. */
  bundled_id?: string;
  /** The shared library photo's path on the server (/images/….jpg), to recover the cover if the copy is missing. */
  image_url?: string;
  /** The Saved folder it is in (Premium), such as "Weeknight". */
  folder?: string;
  /** When it was last changed (saved again or moved to a folder), so syncing keeps the newest change. */
  updated_at?: string;
  /** The person's own recipe (created or a personal copy), kept apart from Relish's catalog. */
  personal?: PersonalRecipe;
};

/** Nutrition for one serving, estimated by the server from the ingredients (Premium). */
export type Nutrition = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  confidence: "high" | "medium" | "low";
  note: string;
};

/** "What can I make?": what a fridge or pantry photo shows, and dishes that use it (Premium). */
export type PantryIdea = { name: string; kind: Kind; uses: string[]; missing: string[] };
export type PantryIdeas =
  | { kind: "food"; ingredients: string[]; ideas: PantryIdea[] }
  | { kind: "not_food"; reason: "not_food" | "unusable"; ingredients: []; ideas: [] };
