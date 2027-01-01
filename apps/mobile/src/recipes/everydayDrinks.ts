// Everyday drinks: iced tea, lemonade and other drinks made without alcohol in the first place, which Home's "Tonight's
// pick" suggests on most nights instead of a cocktail. They ship before they have a photo (everydayDrinks.json, made by
// scripts/make_collection.py); a drink joins Explore, and shows its photo here, once the photo is in the collection.
import { dish_by_id } from "./dishById";
import { normalize_dish_name } from "./dishName";
import drinks from "./everydayDrinks.json";
import { parse_recipe } from "./parse";
import type { Recipe } from "./types";

export type EverydayDrink = { id: string; name: string; recipe: Recipe; /** Its photo, or null until it has one. */ source: number | null };

const RECIPES = drinks as Record<string, { title: string }>;
export const EVERYDAY_DRINK_IDS: readonly string[] = Object.keys(RECIPES);

export function everyday_drink(id: string): EverydayDrink | null {
  if (!Object.hasOwn(RECIPES, id)) return null;
  const recipe = parse_recipe(RECIPES[id]);
  return { id, name: recipe.title, recipe, source: dish_by_id(id)?.source ?? null };
}

const ids = new Map(Object.entries(RECIPES).map(([id, recipe]) => [normalize_dish_name(recipe.title), id]));

/** The id of the everyday drink with this name, or null. */
export const everyday_drink_id = (title: string): string | null => ids.get(normalize_dish_name(title)) ?? null;

/** Whether a drink is one of these by its name, so a card without a photo shows a plain glass and not a wine glass. */
export const is_everyday_drink = (title: string): boolean => everyday_drink_id(title) !== null;
