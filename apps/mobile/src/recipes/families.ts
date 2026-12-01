// Recipe families: reviewed groups of separate recipes that are versions of the same drink or dish (the Margaritas,
// the Old Fashioneds, the Tacos). A family only groups recipes for browsing and switching: every member keeps its own
// ID, photo, ingredients, allergens, labels and place in Saved and the meal plan. Never inferred from names or photos.
// Reviewed and approved by the owner on 2026-12-01 (Documents/Codex/relish-recipe-families-DRAFT.md, "use your
// picks"). The first member is the family's classic. Checked by tests/families.test.ts.
import { COLLECTION, type CollectionDish } from "./collectionPhotos";
import type { Kind } from "./types";

export type RecipeFamily = {
  id: string;
  title: string;
  kind: Kind;
  /** Members in display order, the classic first. */
  members: readonly string[];
  /** The family's own word at the end of a member's name ("Sour"), left off its short label ("Whiskey"). */
  suffix?: RegExp;
};

export const RECIPE_FAMILIES: readonly RecipeFamily[] = [
  // Cocktails
  {
    id: "classic-sours",
    title: "Classic sours",
    kind: "cocktail",
    suffix: /\s+sour$/i,
    members: ["whiskey-sour", "pisco-sour", "amaretto-sour", "new-york-sour", "midori-sour", "continental-sour", "trinidad-sour"],
  },
  {
    id: "fruit-herb-sours",
    title: "Fruit & herb sours",
    kind: "cocktail",
    suffix: /\s+sour$/i,
    members: [
      "strawberry-basil-tequila-sour",
      "cranberry-orange-bourbon-sour",
      "cherry-vanilla-bourbon-sour",
      "mango-coconut-rum-sour",
      "blueberry-sage-whiskey-sour",
      "apricot-black-tea-whiskey-sour",
      "plum-ginger-brandy-sour",
      "rhubarb-rose-gin-sour",
      "yuzu-honey-gin-sour",
      "pear-ginger-apple-brandy-sour",
      "mango-tamarind-tequila-sour",
      "orange-blossom-rum-sour",
      "raspberry-mint-brandy-sour",
      "blackberry-balsamic-gin-sour",
      "hibiscus-grapefruit-vodka-sour",
      "date-orange-bourbon-sour",
      "pomegranate-vanilla-brandy-sour",
      "grapefruit-ginger-rye-sour",
      "plum-basil-vodka-sour",
      "apricot-rosemary-tequila-sour",
      "clementine-thyme-vodka-sour",
    ],
  },
  {
    id: "classic-fizzes",
    title: "Classic fizzes",
    kind: "cocktail",
    suffix: /\s+fizz$/i,
    members: ["gin-fizz", "ramos-gin-fizz", "silver-fizz", "sloe-gin-fizz"],
  },
  {
    id: "fruit-herb-fizzes",
    title: "Fruit & herb fizzes",
    kind: "cocktail",
    suffix: /\s+fizz$/i,
    members: [
      "pear-cardamom-bourbon-fizz",
      "pomegranate-rosemary-gin-fizz",
      "passion-fruit-mint-rum-fizz",
      "strawberry-ginger-bourbon-fizz",
      "clementine-vanilla-rum-fizz",
      "cranberry-sage-vodka-fizz",
      "plum-rosemary-gin-fizz",
      "passion-fruit-rosemary-tequila-fizz",
      "lychee-lime-gin-fizz",
      "kiwi-mint-rum-fizz",
    ],
  },
  {
    id: "collins",
    title: "Collins",
    kind: "cocktail",
    suffix: /\s+collins$/i,
    members: [
      "tom-collins",
      "john-collins",
      "blueberry-lemon-gin-collins",
      "tangerine-pink-pepper-gin-collins",
      "pear-green-tea-gin-collins",
      "pomegranate-black-tea-vodka-collins",
      "guava-ginger-vodka-collins",
      "apple-fennel-vodka-collins",
      "apricot-thyme-rum-collins",
    ],
  },
  {
    id: "coolers",
    title: "Coolers",
    kind: "cocktail",
    suffix: /\s+cooler$/i,
    members: [
      "cucumber-lime-vodka-cooler",
      "watermelon-mint-rum-cooler",
      "coconut-pineapple-lime-cooler",
      "coconut-lemongrass-rum-cooler",
      "cucumber-melon-gin-cooler",
      "grapefruit-thyme-tequila-cooler",
      "guava-lime-rum-cooler",
      "kiwi-cucumber-tequila-cooler",
      "cantaloupe-lime-gin-cooler",
      "pineapple-coconut-water-tequila-cooler",
      "honeydew-basil-vodka-cooler",
      "pineapple-turmeric-rum-cooler",
      "strawberry-chamomile-gin-cooler",
    ],
  },
  {
    id: "smashes",
    title: "Smashes",
    kind: "cocktail",
    suffix: /\s+smash$/i,
    members: [
      "bourbon-smash",
      "gin-basil-smash",
      "blackberry-sage-bourbon-smash",
      "raspberry-ginger-whiskey-smash",
      "strawberry-balsamic-bourbon-smash",
      "blueberry-maple-rye-smash",
      "peach-black-pepper-rum-smash",
      "pineapple-basil-vodka-smash",
      "blueberry-thyme-tequila-smash",
      "fig-lemon-brandy-smash",
    ],
  },
  {
    id: "highballs",
    title: "Highballs",
    kind: "cocktail",
    suffix: /\s+highball$/i,
    members: [
      "pineapple-ginger-rum-highball",
      "apple-cinnamon-whiskey-highball",
      "tangerine-ginger-bourbon-highball",
      "cranberry-ginger-gin-highball",
      "pear-rosemary-vodka-highball",
      "grapefruit-cardamom-rum-highball",
      "blood-orange-black-tea-rum-highball",
      "pineapple-jalapeno-tequila-highball",
      "cucumber-green-tea-tequila-highball",
    ],
  },
  {
    id: "martinis",
    title: "Martinis",
    kind: "cocktail",
    suffix: /\s+martini$/i,
    members: ["martini", "dirty-martini", "breakfast-martini"],
  },
  {
    id: "tini-drinks",
    title: "-tini drinks",
    kind: "cocktail",
    suffix: /\s+martini$/i,
    members: ["espresso-martini", "french-martini", "pornstar-martini", "blackberry-martini"],
  },
  {
    id: "old-fashioneds",
    title: "Old Fashioneds",
    kind: "cocktail",
    suffix: /\s+old fashioned$/i,
    members: [
      "old-fashioned",
      "oaxaca-old-fashioned",
      "benton-s-old-fashioned",
      "fig-maple-bourbon-old-fashioned",
      "cherry-cacao-rye-old-fashioned",
    ],
  },
  {
    id: "spritzes",
    title: "Spritzes",
    kind: "cocktail",
    suffix: /\s+spritz$/i,
    members: [
      "aperol-spritz",
      "hugo-spritz",
      "grapefruit-rosemary-gin-spritz",
      "blood-orange-basil-vodka-spritz",
      "grape-basil-vodka-spritz",
    ],
  },
  {
    id: "margaritas",
    title: "Margaritas",
    kind: "cocktail",
    suffix: /\s+margarita$/i,
    members: ["margarita", "tommy-s-margarita", "grand-margarita", "mango-chile-margarita"],
  },
  {
    id: "daiquiris",
    title: "Daiquiris",
    kind: "cocktail",
    suffix: /\s+daiquiri$/i,
    members: ["daiquiri", "hemingway-daiquiri", "dons-special-daiquiri"],
  },
  {
    id: "manhattans",
    title: "Manhattans",
    kind: "cocktail",
    suffix: /\s+manhattan$/i,
    members: ["manhattan", "perfect-manhattan", "dry-manhattan"],
  },
  { id: "negronis", title: "Negronis", kind: "cocktail", suffix: /\s+negroni$/i, members: ["negroni", "mezcal-negroni", "boulevardier"] },
  { id: "mules", title: "Mules", kind: "cocktail", suffix: /\s+mule$/i, members: ["moscow-mule", "kentucky-mule", "gin-gin-mule"] },
  { id: "flips", title: "Flips", kind: "cocktail", suffix: /\s+flip$/i, members: ["porto-flip", "sherry-flip", "death-flip"] },
  { id: "russians", title: "Russians", kind: "cocktail", suffix: /\s+russian$/i, members: ["black-russian", "white-russian"] },
  { id: "juleps", title: "Juleps", kind: "cocktail", suffix: /\s+julep$/i, members: ["mint-julep", "cynar-julep"] },
  { id: "swizzles", title: "Swizzles", kind: "cocktail", suffix: /\s+swizzle$/i, members: ["queen-s-park-swizzle", "chartreuse-swizzle"] },
  // Meals
  {
    id: "tacos",
    title: "Tacos",
    kind: "meal",
    suffix: /\s+tacos$/i,
    members: ["beef-tacos", "chicken-tacos", "fish-tacos", "tacos-al-pastor", "roasted-cauliflower-tacos-with-lime-crema"],
  },
  {
    id: "curries",
    title: "Curries",
    kind: "meal",
    suffix: /\s+curry$/i,
    members: ["thai-green-curry", "massaman-curry", "japanese-curry", "crispy-tofu-katsu-curry"],
  },
  {
    id: "chili",
    title: "Chili",
    kind: "meal",
    suffix: /\s+chili$/i,
    members: ["chili-con-carne", "sweet-potato-kale-black-bean-chili", "roasted-red-pepper-turkey-chili"],
  },
  { id: "risotto", title: "Risotto", kind: "meal", suffix: /\s+risotto$/i, members: ["mushroom-risotto", "green-pea-spinach-risotto"] },
  { id: "shakshuka", title: "Shakshuka", kind: "meal", suffix: /\s+shakshuka$/i, members: ["shakshuka", "chickpea-spinach-shakshuka"] },
  { id: "pizza", title: "Pizza", kind: "meal", suffix: /\s+pizza$/i, members: ["margherita-pizza", "pepperoni-pizza"] },
  { id: "dumplings", title: "Dumplings", kind: "meal", members: ["dumplings", "xiaolongbao", "momos", "mantu"] },
  {
    id: "noodle-soups",
    title: "Noodle soups",
    kind: "meal",
    suffix: /\s+noodle soup$/i,
    members: ["ramen", "pho", "taiwanese-beef-noodle-soup", "chicken-noodle-soup"],
  },
  {
    id: "pancakes-waffles",
    title: "Pancakes & waffles",
    kind: "meal",
    members: ["buttermilk-pancakes", "belgian-waffles", "french-toast"],
  },
];

// Built on first use, and again if the collection changes (tests add dishes).
let built_for = -1;
const family_of_id = new Map<string, RecipeFamily>();
const by_id = new Map<string, CollectionDish>();
function build() {
  if (built_for === COLLECTION.length) return;
  built_for = COLLECTION.length;
  family_of_id.clear();
  by_id.clear();
  for (const dish of COLLECTION) by_id.set(dish.id, dish);
  for (const family of RECIPE_FAMILIES) for (const id of family.members) family_of_id.set(id, family);
}

/** The family a bundled recipe belongs to, or null. */
export function family_of(id: string | undefined): RecipeFamily | null {
  if (!id) return null;
  build();
  return family_of_id.get(id) ?? null;
}

/** A family's recipes that are in the collection, in display order. */
export function family_members(family: RecipeFamily): CollectionDish[] {
  build();
  return family.members.flatMap((id) => {
    const dish = by_id.get(id);
    return dish ? [dish] : [];
  });
}

/**
 * A member's short name in its family: the family's word is left off ("Tommy's" for Tommy's Margarita, "Whiskey" for
 * Whiskey Sour), the member that is just that word is "Classic" (the Margarita), and any other name stays whole
 * ("Tacos al Pastor", "Ramen").
 */
export function short_label(family: RecipeFamily, dish: CollectionDish): string {
  const name = dish.name.trim();
  if (!family.suffix) return name;
  if (family.suffix.test(name)) return name.replace(family.suffix, "").trim();
  if (family.suffix.test(` ${name}`)) return "Classic";
  return name;
}
