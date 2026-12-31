import { createRequire } from "node:module";
import { createElement } from "react";
import { expect, it, vi } from "vitest";
import { DietAllergens } from "../src/recipes/DietAllergens";
import { MakeItRow } from "../src/recipes/MakeItRow";
import { make_it_chips } from "../src/recipes/makeIt";
import type { Recipe } from "../src/recipes/types";
const { act, create } = createRequire(import.meta.url)("react-test-renderer");
Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
});
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Modal: "Modal",
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (s: unknown) => s },
  AccessibilityInfo: {
    isScreenReaderEnabled: vi.fn(async () => false),
    announceForAccessibility: vi.fn(),
    sendAccessibilityEvent: vi.fn(),
  },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("@expo/vector-icons/MaterialCommunityIcons", () => ({ default: "Icon" }));
vi.mock("../src/ui/haptics", () => ({ tick_haptic: vi.fn() }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: { text: "black", muted: "gray", surface: "white" }, type: { heading: {}, body: {}, muted: {} } }),
  useThemedStyles: (f: (c: object) => object) => f({}),
}));
const base = {
  kind: "meal" as const,
  diets: ["vegan", "gluten-free"] as const,
  additions: [] as const,
  lighter: { detail: "390 cal (was 464)" },
  diet: null,
  addition: null,
  lighter_showing: false,
};
const recipe = { title: "Soup", steps: [], ingredients: [], allergens: ["milk", "eggs"] } as unknown as Recipe;

it("shows only real Lighter and Alcohol-free changes as Make it cards, with no row when neither exists", async () => {
  const chips = make_it_chips(base);
  let tree: ReturnType<typeof create>;
  await act(async () => {
    tree = create(createElement(MakeItRow, { chips, plan: "premium" as const, busy: false, on_choose: vi.fn() }));
  });
  const content = JSON.stringify(tree!.toJSON());
  expect(content).toContain("390 cal (was 464)");
  expect(content).not.toContain("Vegan");
  await act(async () => {
    tree.update(
      createElement(MakeItRow, {
        chips: chips.filter((c) => c.key !== "lighter"),
        plan: "premium" as const,
        busy: false,
        on_choose: vi.fn(),
      }),
    );
  });
  expect(tree!.toJSON()).toBeNull();
  const free = make_it_chips({ ...base, kind: "cocktail", diets: ["non-alcoholic"], lighter: null });
  await act(async () => {
    tree.update(createElement(MakeItRow, { chips: free, plan: "premium" as const, busy: false, on_choose: vi.fn() }));
  });
  expect(JSON.stringify(tree!.toJSON())).toContain("Alcohol-free");
  await act(async () => tree.unmount());
});
it("reads Fits and Contains as words, opens allergen help and shows every version status and the lock path", async () => {
  const choose = vi.fn();
  const versions = make_it_chips({ ...base, diets: ["vegan", "gluten-free"], lighter: null });
  let tree: ReturnType<typeof create>;
  await act(async () => {
    tree = create(
      createElement(DietAllergens, {
        recipe,
        kind: "meal" as const,
        fits: ["vegetarian"],
        versions,
        plan: "free" as const,
        busy: false,
        mine: false,
        on_choose: choose,
      }),
    );
  });
  const press = async (label: string) =>
    act(async () =>
      tree.root
        .findAllByProps({ accessibilityLabel: label })
        .find((n: { props: { onPress?: unknown } }) => n.props.onPress)
        .props.onPress(),
    );
  expect(JSON.stringify(tree!.toJSON())).toContain("Fits Vegetarian");
  expect(JSON.stringify(tree!.toJSON())).toContain("Contains milk");
  await press("About allergens");
  expect(JSON.stringify(tree!.toJSON())).toContain("A photo can't show every ingredient");
  await press("Close sheet");
  await press("Diet versions");
  expect(tree!.root.findAllByProps({ accessibilityLabel: "Vegetarian. No meat or fish. Already fits" })[0].props.disabled).toBe(true);
  expect(tree!.root.findAllByProps({ accessibilityLabel: "Dairy-free. No dairy. Not available" })[0].props.disabled).toBe(true);
  expect(tree!.root.findAllByProps({ accessibilityLabel: "Gluten-free. No gluten. Version available" })[0].props.disabled).toBe(false);
  await press("Vegan. No animal products. Premium");
  expect(choose).toHaveBeenCalledWith(expect.objectContaining({ key: "vegan", premium: true }));
  expect(tree!.root.findAllByProps({ accessibilityLabel: "Close sheet" })).toHaveLength(0);
  await act(async () => tree.unmount());
});
