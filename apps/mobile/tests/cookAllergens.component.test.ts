// Cook mode warns about brand-dependent allergens the same way the recipe screen and shared text do
// (2026-11-27 E2E regression test of main, finding F1).
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import "./reanimatedMock";
import { afterEach, expect, it, vi } from "vitest";
import { recipe_as_text } from "../src/recipes/format";
import type { Recipe } from "../src/recipes/types";

type Rendered = { toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({ current: null as unknown, params: {} as { servings?: string } }));
vi.mock("../src/AppContext", () => ({ useApp: () => ({ current: mocks.current }) }));
vi.mock("expo-router", () => ({ router: { back: vi.fn() }, useLocalSearchParams: () => mocks.params }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
vi.mock("expo-speech", () => ({ speak: vi.fn(), stop: vi.fn() }));
vi.mock("../src/cook/PhotoBackdrop", () => ({ PhotoBackdrop: ({ children }: { children: ReactNode }) => children }));
vi.mock("../src/cook/phoneAlerts", async () => (await import("./notificationsMock")).module);
vi.mock("expo-keep-awake", () => ({ useKeepAwake: () => {} }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  Platform: { OS: "android" },
  PanResponder: { create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }) },
  useWindowDimensions: () => ({ width: 400, height: 800 }),
  Keyboard: { addListener: () => ({ remove: () => undefined }) },
  StyleSheet: { create: (styles: unknown) => styles },
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/KitchenHeader", () => ({ KitchenSheet: "Sheet" }));
vi.mock("../src/ui/theme", () => ({
  Button: "Button",
  useTheme: () => ({ colors: {}, type: { body: {}, muted: {}, heading: {}, title: {} } }),
  useThemedStyles: (make: (colors: object) => unknown) => make({}),
}));
const { default: CookScreen } = await import("../src/app/cook");

const drink = (allergens: string[], items: string[]): Recipe => ({
  title: "Amaretto sour",
  description: "A sour.",
  servings: 1,
  prep_minutes: 3,
  cook_minutes: 0,
  ingredients: items.map((item) => ({ amount: "1", unit: "oz", item })),
  steps: ["Shake with ice.", "Strain."],
  allergens,
  cocktail: { glass: "rocks", garnish: "cherry", alcoholic: true, non_alcoholic_version: null },
  note: "",
});
let tree: Rendered | undefined;
async function cook(recipe: Recipe) {
  mocks.current = { status: "ready", kind: "cocktail", recipe };
  await act(async () => {
    tree = create(createElement(CookScreen));
  });
  return JSON.stringify(tree!.toJSON());
}
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
  mocks.params = {};
});

it("says which servings a step's amounts are for, only when the servings changed and the step names one", async () => {
  const recipe = { ...drink([], ["butter"]), servings: 4, steps: ["Brown in 1 tbsp butter.", "Rest."] };
  mocks.params = { servings: "5" };
  expect(await cook(recipe)).toContain("Amounts named in the steps are for 4 servings. For 5, go by the ingredients list.");
  mocks.params = {};
  expect(await cook(recipe)).not.toContain("Amounts named in the steps");
  mocks.params = { servings: "5" };
  expect(await cook({ ...recipe, steps: ["Heat to 165°F for 5 minutes."] })).not.toContain("Amounts named in the steps");
});

it("shows the May-contain line that the recipe screen and shared text show", async () => {
  const recipe = drink([], ["amaretto", "lemon juice"]);
  const screen = await cook(recipe);
  expect(screen).toContain("None listed");
  expect(screen).toContain("May contain tree nuts (amaretto)");
  expect(recipe_as_text(recipe)).toContain("May contain tree nuts (amaretto)");
});

it("adds nothing when the allergen is already listed or the line says nut-free", async () => {
  expect(await cook(drink(["tree nuts"], ["amaretto", "lemon juice"]))).not.toContain("May contain");
  await act(async () => tree?.unmount());
  expect(await cook(drink([], ["nut-free amaretto", "lemon juice"]))).not.toContain("May contain");
});
