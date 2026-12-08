// The Portion log from end to end: "Add to log" on a recipe makes an entry (and nothing else does), Kitchen's Log
// lists it and opens it, and the entry opens the recipe as it was logged. Also the recipe page's nutrition panel:
// the build's USDA numbers per serving for a bundled meal, and the Premium AI estimate, labelled, for anything else.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  navigate: vi.fn(),
  params: {} as Record<string, string>,
  app: {} as Record<string, unknown>,
  premium: true,
}));
vi.mock("expo-router", () => ({
  router: { push: mocks.push, back: mocks.back, navigate: mocks.navigate },
  useLocalSearchParams: () => mocks.params,
  useFocusEffect: (fn: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require("react") as typeof import("react");
    useEffect(() => fn(), [fn]);
  },
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method names
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: "file:///cover.jpg" }) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  TextInput: "TextInput",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  Modal: "Modal",
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", async () => {
  const { createElement: h } = await import("react");
  return {
    useTheme: () => ({ colors: {}, type: {} }),
    useThemedStyles: (f: (c: object) => unknown) => f({}),
    Button: ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) =>
      h("Pressable", { accessibilityLabel: label, onPress, disabled, testID: `button:${label}` }, h("Text", null, label)),
    Notice: ({ children }: { children: string }) => h("Text", null, children),
  };
});
vi.mock("../src/AppContext", () => ({ useApp: () => mocks.app }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium, require_premium: async () => true }) }));

const recipes = (await import("../src/recipes/collection.json")).default as unknown as Record<string, unknown>;
const { parse_recipe } = await import("../src/recipes/parse");
const { create_portion_log } = await import("../src/log/portionLog");
const { AddToLog } = await import("../src/log/AddToLog");
const { LogView } = await import("../src/log/LogView");
const { default: LogEntryScreen } = await import("../src/app/log-entry");
const { NutritionPanel, per_serving_basis } = await import("../src/recipes/NutritionPanel");
const { built_facts } = await import("../src/recipes/nutrition");

const CHANA = parse_recipe(recipes["chana-masala"]);
function memory_storage() {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
}
const press = async (tree: Rendered, label: string) => {
  const found = tree.root.findAllByProps({ accessibilityLabel: label }).filter((i) => typeof i.props.onPress === "function");
  expect(found.length, label).toBeGreaterThan(0);
  await act(async () => (found[0].props.onPress as () => void)());
};
const render = async (node: ReactElement) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(node);
  });
  return tree;
};

beforeEach(() => {
  mocks.push.mockReset();
  mocks.back.mockReset();
  mocks.params = {};
});

it("goes from a recipe into the log and from Kitchen back to the entry and its recipe", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  const set_current = vi.fn();
  mocks.app = { log, set_current };

  // 1. The recipe page's "Add to log": one serving, now, by default; choose 1½ and log it.
  const page = await render(createElement(AddToLog, { kind: "meal", recipe: CHANA, diet: null, bundled_id: "chana-masala" }));
  expect(await log.list()).toEqual([]);
  await press(page, "Add to log");
  expect(JSON.stringify(page.toJSON())).toContain("1 serving");
  await press(page, "More servings");
  await press(page, "More servings");
  await press(page, "Log 1½ servings");
  const [entry] = await log.list();
  if (!entry || entry.manual) throw new Error("Expected a logged recipe.");
  expect(entry).toMatchObject({ kind: "meal", amount: 1.5, version: "Regular", bundled_id: "chana-masala" });
  expect(JSON.stringify(page.toJSON())).toContain("Logged 1½ servings of Chana Masala.");
  page.unmount();

  // 2. Kitchen's Log lists it and opens it.
  const kitchen = await render(createElement(LogView));
  expect(JSON.stringify(kitchen.toJSON())).toContain("Chana Masala");
  await press(kitchen, "About this section");
  expect(JSON.stringify(kitchen.toJSON())).toContain("never sent to Relish's servers");
  await press(kitchen, "Close sheet");
  const row = kitchen.root.findAllByProps({ testID: `log-entry-${entry.id}` })[0];
  await act(async () => (row.props.onPress as () => void)());
  expect(mocks.push).toHaveBeenCalledWith({ pathname: "/log-entry", params: { id: entry.id } });
  kitchen.unmount();

  // 3. The entry: nutrition for 1½ servings from the logged copy, edit, then back to the recipe as logged.
  mocks.params = { id: entry.id };
  const screen = await render(createElement(LogEntryScreen));
  const text = JSON.stringify(screen.toJSON());
  expect(text).toContain("For 1½ servings, from the recipe as you logged it.");
  const calories = Math.round(built_facts(CHANA)!.nutrition!.per_serving.calories! * 1.5);
  expect(text).toContain(String(calories));
  await press(screen, "Fewer servings");
  await press(screen, "Save changes");
  expect(await log.get(entry.id)).toMatchObject({ amount: 1.25 });
  await press(screen, "Open recipe");
  expect(set_current).toHaveBeenCalledWith(
    expect.objectContaining({
      status: "ready",
      recipe: CHANA,
      coverDishId: "chana-masala",
      loggedVersion: "Regular",
      loggedRecipe: entry.recipe,
    }),
  );
  expect(mocks.push).toHaveBeenLastCalledWith("/recipe");
  await press(screen, "Delete entry");
  expect(await log.list()).toHaveLength(0);
  await press(screen, `Undo removing ${CHANA.title}`);
  expect(await log.list()).toHaveLength(1);
  await press(screen, "Delete entry");
  expect(await log.list()).toEqual([]);
});

it("adds a manual drink and updates today's total and optional goal", async () => {
  const log = create_portion_log(memory_storage(), "u1");
  mocks.app = { log };
  const kitchen = await render(createElement(LogView));
  const type_into = async (label: string, value: string) => {
    const input = kitchen.root.findAllByProps({ accessibilityLabel: label }).find((node) => typeof node.props.onChangeText === "function")!;
    await act(async () => (input.props.onChangeText as (text: string) => void)(value));
  };
  await press(kitchen, "Set a calorie goal");
  await type_into("Daily calorie goal", "2000");
  await press(kitchen, "Save goal");
  await press(kitchen, "Add food or drink");
  await press(kitchen, "Drink");
  await type_into("Food or drink name", "Smoothie");
  await type_into("Calories eaten or drunk", "220");
  await press(kitchen, "Save entry");
  expect(await log.list()).toMatchObject([{ manual: true, kind: "cocktail", name: "Smoothie", calories: 220 }]);
  const shown = JSON.stringify(kitchen.toJSON());
  expect(shown).toContain("220 calories");
  expect(shown).toContain("1,780 calories left");
  await act(async () => kitchen.unmount());
});

it("asks a signed-out person to sign in instead of logging", async () => {
  mocks.app = { log: null, set_current: vi.fn() };
  const page = await render(createElement(AddToLog, { kind: "cocktail", recipe: CHANA, diet: null }));
  await press(page, "Add to log");
  expect(mocks.push).toHaveBeenCalledWith("/sign-in");
});

it("shows the build's per-serving nutrition for a bundled meal, and the AI estimate only as a labelled fallback", async () => {
  const on_estimate = vi.fn();
  const nutrition = vi.fn(async () => ({
    calories: 180,
    protein_g: 7,
    carbs_g: 20,
    fat_g: 8,
    fiber_g: 1,
    sugar_g: 1,
    sodium_mg: 40,
    confidence: "medium",
    note: "",
  }));
  mocks.app = { api: { nutrition } };
  const built = await render(createElement(NutritionPanel, { recipe: CHANA, kind: "meal" }));
  const shown = JSON.stringify(built.toJSON());
  expect(built.root.findAllByProps({ testID: "built-nutrition" })).toHaveLength(1);
  expect(shown).toContain(per_serving_basis(CHANA.servings));
  // Calories, protein, carbs and fat first; the rest behind "See all nutrition facts".
  expect(shown).toContain("Calories");
  expect(shown).toContain("Protein");
  expect(shown).not.toContain('"Saturated fat"');
  await press(built, "See all nutrition facts");
  expect(JSON.stringify(built.toJSON())).toContain("Saturated fat");
  expect(JSON.stringify(built.toJSON())).toContain("Sodium");
  expect(shown).not.toContain("Estimate nutrition");
  await press(built, "How it's worked out");
  expect(JSON.stringify(built.toJSON())).toContain("USDA FoodData Central");

  const edited = { ...CHANA, ingredients: CHANA.ingredients.map((i, n) => (n ? i : { ...i, amount: "7" })) };
  const estimate = await render(createElement(NutritionPanel, { recipe: edited, kind: "meal", on_estimate }));
  expect(estimate.root.findAllByProps({ testID: "built-nutrition" })).toHaveLength(0);
  expect(JSON.stringify(estimate.toJSON())).toContain("An AI estimate");
  expect(nutrition).not.toHaveBeenCalled();
  await press(estimate, "Estimate nutrition");
  expect(on_estimate).toHaveBeenCalledWith(180);
});

it("Undo expiry cannot close a recipe opened above the deleted log entry", async () => {
  const log = create_portion_log(memory_storage(), "alice");
  const entry = await log.add({
    kind: "meal",
    recipe: CHANA,
    amount: 1,
    version: "Regular",
    at: "2026-12-07T18:00",
    bundled_id: "chana-masala",
  });
  mocks.app = { log, set_current: vi.fn() };
  mocks.params = { id: entry.id };
  const screen = await render(createElement(LogEntryScreen));
  vi.useFakeTimers();
  try {
    await press(screen, "Delete entry");
    await press(screen, "Open recipe");
    expect(mocks.push).toHaveBeenLastCalledWith("/recipe");
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(mocks.back).not.toHaveBeenCalled();
    expect(JSON.stringify(screen.toJSON())).toContain("isn't in your log any more");
    expect(await log.list()).toEqual([]);
  } finally {
    await act(async () => screen.unmount());
    vi.useRealTimers();
  }
});
