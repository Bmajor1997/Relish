// "Use soon": fresh produce in the pantry is pointed out after a typical number of days in the fridge, so recipes that
// use it come first. A plain reminder, never a "spoiled" warning; tapping the item says it's still fresh.
import { aisle_for } from "../planner/aisles";
import { USE_SOON_DAYS } from "./rules";

export type ProduceKind = keyof typeof USE_SOON_DAYS;

const LEAFY =
  /\b(?:lettuce|spinach|kale|arugula|rocket|chard|watercress|greens|salad|mesclun|bok choy|herbs?|parsley|cilantro|coriander|basil|mint|dill|chives|tarragon|sprouts?|scallions?|spring onions?)\b/;
const BERRIES = /\b(?:berries|strawberr(?:y|ies)|blueberr(?:y|ies)|raspberr(?:y|ies)|blackberr(?:y|ies)|cherries|grapes?|figs?)\b/;
const FIRM =
  /\b(?:apples?|pears?|oranges?|lemons?|limes?|grapefruit|clementines?|tangerines?|carrots?|potato(?:es)?|sweet potato(?:es)?|onions?|shallots?|garlic|ginger|beets?|beetroot|turnips?|parsnips?|radishes?|cabbage|squash|pumpkin|celery root|celeriac|rutabaga|yams?)\b/;

/** What kind of produce an item is, for its "Use soon" days; null for anything that isn't fresh produce. */
export function produce_kind(name: string): ProduceKind | null {
  const text = name.toLowerCase();
  if (/\b(?:dried|frozen|canned|tinned|powder|ground|juice|jam|paste|sauce|pickled)\b/.test(text)) return null;
  if (aisle_for(name) !== "Produce" && !LEAFY.test(text) && !BERRIES.test(text)) return null;
  if (LEAFY.test(text)) return "leafy";
  if (BERRIES.test(text)) return "berries";
  if (FIRM.test(text)) return "firm";
  return "vegetable";
}

/** Whole days between two times (local midnight to local midnight is not needed: 24-hour days are close enough). */
const days_between = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / 86400000);

/** Whether a pantry item should say "Use soon": produce that has been there its typical number of days or more. */
export function use_soon(item: { name: string; added_at?: string }, now: Date): boolean {
  const kind = produce_kind(item.name);
  if (!kind || !item.added_at) return false;
  const added = new Date(item.added_at);
  if (Number.isNaN(added.getTime())) return false;
  return days_between(added, now) >= USE_SOON_DAYS[kind];
}
