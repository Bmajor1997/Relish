// The recipe page's "Plant-packed" label and Home's photo cards: shown only when the rule is met, said in full by
// screen readers (with "not a nutrition rating"), and "What counts?" opens in place. On a photo card the label has
// its own strip under the photo, never over it, and screen readers hear it once, in the card's own label.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";
import type { Ingredient } from "../src/recipes/types";
import type { RuleRecipe } from "../src/recipes/vegetableForward";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  Image: "Image",
  StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
}));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("../src/ui/theme", () => ({ useTheme: () => ({ colors: {}, type: {} }), fonts: {} }));
const { VegetableForwardLabel } = await import("../src/recipes/VegetableForwardLabel");
const { PhotoCard } = await import("../src/ui/PhotoCard");

const ing = (amount: string, unit: string, item: string): Ingredient => ({ amount, unit, item });
const STEW: RuleRecipe = {
  servings: 4,
  ingredients: [
    ing("1", "cup", "red lentils"),
    ing("1", "can", "tomatoes"),
    ing("4", "cups", "spinach"),
    ing("1", "", "onion"),
    ing("", "", "salt"),
  ],
  steps: ["Simmer until the lentils are soft."],
  cocktail: null,
};
const text_of = (node: Instance | string): string => (typeof node === "string" ? node : node.children.map((c) => text_of(c)).join(""));

const render = async (node: ReactElement) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node);
  });
  return tree;
};

it("shows the label with what it means, and says it isn't a nutrition rating to screen readers", async () => {
  const tree = await render(createElement(VegetableForwardLabel, { recipe: STEW, kind: "meal" }));
  const texts = tree.root.findAll((i) => i.type === "Text").map((t) => text_of(t));
  // The same green badge as the cards, then what it means.
  expect(texts[0]).toBe("Plant-​packed");
  expect(texts[1]).toBe("Ingredient-based selection. From the ingredient list. Not a nutrition rating or medical advice.");
  expect(tree.root.findAll((i) => i.props.testID === "card-label")).toHaveLength(1);
  const spoken = tree.root.findAll((i) => i.type === "View" && typeof i.props.accessibilityLabel === "string")[0];
  expect(spoken.props.accessibilityLabel).toBe("Plant-packed. From the ingredient list. Not a nutrition rating or medical advice.");
  expect(JSON.stringify(tree.toJSON())).not.toMatch(/\bhealthy\b|calorie/i);
});

it("opens and closes 'What counts?' in place, with the rules and their sources", async () => {
  const tree = await render(createElement(VegetableForwardLabel, { recipe: STEW, kind: "meal" }));
  const button = () => tree.root.findAll((i) => i.type === "Pressable")[0];
  expect(button().props.accessibilityState).toEqual({ expanded: false });
  expect(JSON.stringify(tree.toJSON())).not.toContain("Not deep-fried");
  await act(async () => (button().props.onPress as () => void)());
  expect(button().props.accessibilityState).toEqual({ expanded: true });
  const shown = JSON.stringify(tree.toJSON());
  expect(shown).toContain("Not deep-fried");
  expect(shown).toContain("No processed meat");
  expect(shown).toContain("USDA MyPlate");
  await act(async () => (button().props.onPress as () => void)());
  expect(JSON.stringify(tree.toJSON())).not.toContain("Not deep-fried");
});

it("shows nothing for a drink, a recipe that doesn't qualify, or one with too little to go on", async () => {
  for (const [recipe, kind] of [
    [STEW, "cocktail"],
    [{ ...STEW, ingredients: [...STEW.ingredients, ing("6", "slices", "bacon")] }, "meal"],
    [{ ...STEW, ingredients: STEW.ingredients.slice(0, 2) }, "meal"],
  ] as const) {
    const tree = await render(createElement(VegetableForwardLabel, { recipe: recipe as RuleRecipe, kind }));
    expect(tree.toJSON()).toBeNull();
  }
});

it("draws 'Plant-packed' in a strip under a photo card's photo, and screen readers hear it once", async () => {
  const card = (label?: string | null) =>
    render(
      createElement(PhotoCard, {
        title: "Chana Masala",
        kind: "meal",
        minutes: 35,
        photoUri: null,
        photoSource: 1,
        width: 150,
        height: 180,
        onPress: () => undefined,
        label,
      }),
    );
  const plain = await card();
  const none = await card(null);
  const labelled = await card("Plant-packed");
  expect(labelled.toJSON()).toMatchSnapshot();
  const spoken = (t: Rendered) => t.root.findAll((i) => i.type === "Pressable")[0].props.accessibilityLabel as string;
  expect(spoken(plain)).toBe("Chana Masala. Meal. 35 min.");
  expect(spoken(none)).toBe("Chana Masala. Meal. 35 min.");
  expect(spoken(labelled)).toBe("Chana Masala. Meal. Plant-packed. 35 min.");
  expect(spoken(labelled).match(/Plant-packed/g)).toHaveLength(1);

  const drawn = (t: Rendered) => t.root.findAll((i) => i.type === "Text").map((x) => text_of(x));
  expect(drawn(plain)).toEqual(["Chana Masala", "35 min"]);
  // A zero-width space after the hyphen: on a narrow card or with large text it breaks as "Vegetable-" / "forward",
  // never in the middle of a word.
  expect(drawn(labelled)).toEqual(["Chana Masala", "35 min", "Plant-​packed"]);
  // The label is its own strip after the photo (not inside it, so it covers nothing), with a sparkle and the words.
  const pill = labelled.root.findAll((i) => i.props.testID === "card-label")[0];
  const card_children = labelled.root.findAll((i) => i.type === "Pressable")[0].children as Instance[];
  expect(card_children).toHaveLength(2);
  expect(card_children[0].findAll((i) => i.props.testID === "card-label")).toHaveLength(0);
  expect(card_children[1].findAll((i) => i.props.testID === "card-label")).toHaveLength(1);
  expect(pill.findAll((i) => i.type === "Icon")[0].props.name).toBe("sparkles");
  // Hidden from screen readers itself (the card already says it), and never cut short at large text sizes.
  expect(pill.props.accessibilityElementsHidden).toBe(true);
  expect(pill.props.importantForAccessibility).toBe("no-hide-descendants");
  const word = pill.findAll((i) => i.type === "Text")[0];
  expect(word.props.numberOfLines).toBeUndefined();
  expect(plain.root.findAll((i) => i.props.testID === "card-label")).toHaveLength(0);
});
