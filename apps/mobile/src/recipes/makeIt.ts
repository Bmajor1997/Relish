// The recipe page's "Make it" row: every version a recipe has, as one set of chips high on the page (Lighter,
// Alcohol-free, Vegetarian, Vegan, Dairy-free, Gluten-free, the other diets, and the "add meat or seafood / dairy or
// eggs" versions of a vegetarian or vegan meal). A version the recipe doesn't have isn't offered; with none, no row.
import type { Addition } from "./premiumVersions";
import { version_needs_premium } from "./premiumVersions";
import type { Diet, Kind } from "./types";

export type MakeItKey = "lighter" | Diet | Addition;

export type MakeItChip = {
  key: MakeItKey;
  /** The chip's name: "Lighter", "Alcohol-free", "Vegetarian". */
  label: string;
  /** What the chip does, for screen readers ("Shows a lighter version of this recipe"). */
  hint: string;
  /**
   * A decorative icon (Ionicons name). Two aren't Ionicons: "no-drinks" is a wine glass with a line through it and
   * "no-gluten" a stalk of grain with a line through it.
   */
  icon: string;
  /** Part of Premium: a free account sees a small lock and the existing Premium path. */
  premium: boolean;
  /** This version is on screen. */
  selected: boolean;
  /** A small second line: Lighter's "390 cal (was 464)". */
  detail?: string;
  /** The banner under the title while this version shows: "Lighter version". */
  banner: string;
};

const NAMES: Record<MakeItKey, string> = {
  lighter: "Lighter",
  "non-alcoholic": "Alcohol-free",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  "dairy-free": "Dairy-free",
  "gluten-free": "Gluten-free",
  "nut-free": "Nut-free",
  "low-carb": "Low-carb",
  "non-vegetarian": "Add meat or seafood",
  "non-vegan": "Add dairy or eggs",
};

const ICONS: Record<MakeItKey, string> = {
  lighter: "leaf-outline",
  "non-alcoholic": "no-drinks",
  vegetarian: "nutrition-outline",
  vegan: "flower-outline",
  "dairy-free": "water-outline",
  "gluten-free": "no-gluten",
  "nut-free": "shield-checkmark-outline",
  "low-carb": "trending-down-outline",
  "non-vegetarian": "fish-outline",
  "non-vegan": "egg-outline",
};

const BANNERS: Record<MakeItKey, string> = {
  lighter: "Lighter version",
  "non-alcoholic": "Alcohol-free version",
  vegetarian: "Vegetarian version",
  vegan: "Vegan version",
  "dairy-free": "Dairy-free version",
  "gluten-free": "Gluten-free version",
  "nut-free": "Nut-free version",
  "low-carb": "Low-carb version",
  "non-vegetarian": "Version with meat or seafood",
  "non-vegan": "Version with dairy or eggs",
};

/** One line on what each version is, for the Diet versions sheet ("No meat or fish"). */
export const DESCRIPTIONS: Record<MakeItKey, string> = {
  lighter: "Fewer calories",
  "non-alcoholic": "No alcohol",
  vegetarian: "No meat or fish",
  vegan: "No animal products",
  "dairy-free": "No dairy",
  "gluten-free": "No gluten",
  "nut-free": "No nuts or peanuts",
  "low-carb": "Fewer carbs",
  "non-vegetarian": "Adds meat or seafood",
  "non-vegan": "Adds dairy or eggs",
};

/** A version's small icon (Ionicons outline, or the two drawn ones), the same in the Make it row and the sheet. */
export const version_icon = (key: MakeItKey): string => ICONS[key];

/** "Shows a lighter version of this recipe", "Shows an alcohol-free version of this drink". */
function hint_for(key: MakeItKey, kind: Kind): string {
  const thing = kind === "cocktail" ? "drink" : "recipe";
  if (key === "non-vegetarian") return "Shows this recipe with meat or seafood that goes well with it";
  if (key === "non-vegan") return "Shows this recipe with dairy or eggs that go well with it";
  const name = NAMES[key].toLowerCase();
  return `Shows ${/^[aeiou]/.test(name) ? "an" : "a"} ${name} version of this ${thing}`;
}

/** The order the row lists versions in: what people look for most first. */
const ORDER: MakeItKey[] = [
  "lighter",
  "non-alcoholic",
  "vegetarian",
  "vegan",
  "dairy-free",
  "gluten-free",
  "nut-free",
  "low-carb",
  "non-vegetarian",
  "non-vegan",
];

export function make_it_chips({
  kind,
  diets,
  additions,
  lighter,
  diet,
  addition,
  lighter_showing,
  bundled_id,
}: {
  kind: Kind;
  /** The diet versions this recipe has (or the one showing). */
  diets: readonly Diet[];
  /** "Add meat or seafood" / "Add dairy or eggs", for a vegetarian or vegan meal. */
  additions: readonly Addition[];
  /** The written Lighter version, when the recipe has one, with its comparison line ("390 cal (was 464)"). */
  lighter: { detail: string } | null;
  /** The version on screen. */
  diet: Diet | null;
  addition: Addition | null;
  lighter_showing: boolean;
  bundled_id?: string;
}): MakeItChip[] {
  const has = new Set<MakeItKey>([...(lighter ? (["lighter"] as const) : []), ...diets, ...additions]);
  return ORDER.filter((key) => has.has(key)).map((key) => ({
    key,
    label: NAMES[key],
    hint: hint_for(key, kind),
    icon: ICONS[key],
    premium: version_needs_premium(bundled_id, key),
    selected: key === "lighter" ? lighter_showing : key === diet || key === addition,
    ...(key === "lighter" && lighter?.detail ? { detail: lighter.detail } : {}),
    banner: BANNERS[key],
  }));
}
