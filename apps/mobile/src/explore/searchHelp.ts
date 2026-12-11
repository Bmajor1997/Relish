import { explore_title, search_text, type ExploreEntry, type ExploreFilters, type ExploreResult } from "../recipes/exploreCatalog";
import type { KeyValueStorage } from "../saved/savedRecipes";

/** "Results for “gin”" (names), then "Also made with gin" (ingredients), or just "Made with gin" when no name matches. */
export function search_sections(results: ExploreResult[], query: string) {
  const term = query.trim();
  const named = results.filter((entry) => !entry.ingredient_match);
  const used = results.filter((entry) => entry.ingredient_match);
  return [
    { title: `Results for “${term}”`, entries: named },
    { title: named.length ? `Also made with ${term}` : `Made with ${term}`, entries: used },
  ].filter((section) => section.entries.length);
}
export function active_filter_count(filters: ExploreFilters): number {
  return [
    filters.collection,
    filters.quick || filters.max_minutes,
    filters.plant,
    filters.diet,
    filters.spirit,
    filters.alcohol,
    filters.sort !== "recommended",
  ].filter(Boolean).length;
}
export function search_suggestions(entries: ExploreEntry[], query: string): string[] {
  const term = search_text(query);
  if (!term) return [];
  const names = entries.filter((entry) => entry.names.some((name) => name.includes(term))).map((entry) => explore_title(entry.dish.name));
  const ingredients = entries
    .flatMap((entry) => entry.recipe.ingredients.map((ingredient) => ingredient.item))
    .filter((item) => search_text(item).includes(term));
  const seen = new Set<string>();
  return [...names, ...ingredients]
    .filter((item) => {
      const key = search_text(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}
export function edit_distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const row = [i + 1];
    for (let j = 0; j < b.length; j++) row.push(Math.min(row[j] + 1, previous[j + 1] + 1, previous[j] + Number(a[i] !== b[j])));
    previous = row;
  }
  return previous[b.length];
}
export function spelling_suggestions(entries: ExploreEntry[], query: string): string[] {
  const term = search_text(query).slice(0, 120);
  if (term.length < 3) return [];
  const words = new Set(entries.flatMap((entry) => [...entry.names, ...entry.ingredient_words]));
  return [...words]
    .filter((word) => Math.abs(word.length - term.length) <= 2)
    .map((word) => ({ word, distance: edit_distance(term, word) }))
    .filter(({ distance }) => distance > 0 && distance <= (term.length > 6 ? 2 : 1))
    .sort((a, b) => a.distance - b.distance || a.word.localeCompare(b.word))
    .slice(0, 3)
    .map(({ word }) => word);
}

const RECENT_KEY = "mealsandmixers.explore.searches.v1";
export function create_recent_searches(storage: KeyValueStorage) {
  let queue: Promise<unknown> = Promise.resolve();
  const read = async (): Promise<string[]> => {
    try {
      const value: unknown = JSON.parse((await storage.getItem(RECENT_KEY)) ?? "[]");
      return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && !!item.trim()).slice(0, 8) : [];
    } catch {
      return [];
    }
  };
  const write = (query: string | null): Promise<string[]> => {
    const task = queue.then(async () => {
      const cleaned = query?.trim().slice(0, 120);
      const values = cleaned ? [cleaned, ...(await read()).filter((item) => search_text(item) !== search_text(cleaned))].slice(0, 8) : [];
      await storage.setItem(RECENT_KEY, JSON.stringify(values));
      return values;
    });
    queue = task.catch(() => {});
    return task;
  };
  return { list: () => queue.then(read), add: (query: string) => write(query), clear: () => write(null) };
}
