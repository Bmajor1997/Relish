import { createRequire } from "node:module";
import { createElement, useEffect, type ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { create_meal_plan } from "../src/planner/mealPlan";
import type { MealPlanStore } from "../src/planner/mealPlan";
type Node = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Node | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- renderer API
  findAll: (predicate: (node: Node) => boolean) => Node[];
};
type Tree = { root: Node; update: (node: ReactElement) => void; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Tree;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const mocks = vi.hoisted(() => ({
  plan: null as MealPlanStore | null,
  premium: true,
  open: vi.fn(),
  require: vi.fn(),
  focused: true,
  current: vi.fn(),
  changed: vi.fn(),
}));
vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => () => void) => {
    const focused = mocks.focused;
    useEffect(() => (focused ? effect() : undefined), [effect, focused]);
  },
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- Expo API
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("react-native", () => ({
  AccessibilityInfo: { isScreenReaderEnabled: vi.fn(async () => false), announceForAccessibility: vi.fn() },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  Image: "Image",
  useWindowDimensions: () => ({ width: 411 }),
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("../src/ui/theme", () => ({ fonts: {}, useTheme: () => ({ colors: {}, type: {} }) }));
vi.mock("../src/AppContext", () => ({
  useApp: () => ({ plan: mocks.plan, set_current: mocks.current, api: { image_uri: (path: string | null) => path } }),
}));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: mocks.premium, require_premium: mocks.require }) }));
vi.mock("../src/recipes/useOpenWallDish", () => ({ useOpeningDiet: () => () => null }));
vi.mock("../src/planner/candidates", () => ({ open_candidate: mocks.open }));
const { TonightCard, pairing_title } = await import("../src/home/TonightCard");
const { tonights_pick, local_day } = await import("../src/recipes/shelves");
const { tonights_drink } = await import("../src/health/tonight");
const { drink_for_night } = await import("../src/health/pairing");
const { bundled_recipe } = await import("../src/recipes/bundled");
const now = new Date(2026, 11, 7, 18);
const pairing = tonights_pick(0);
const drink_on = (date: Date) => tonights_drink(pairing, bundled_recipe(pairing.drink), drink_for_night(local_day(date), []));
/** The first evening from `now` whose drink is of this kind. */
const evening_with = (version: string) =>
  Array.from({ length: 7 }, (_, i) => new Date(2026, 11, 7 + i, 18)).find((date) => drink_on(date).version === version)!;
const cocktail_night = evening_with("cocktail");
const drink = drink_on(now);
const drink_words = `${drink.version === "alcohol-free" ? "alcohol-free " : ""}${drink.name}`;
let tree: Tree;
const text_of = (node: Node | string): string => (typeof node === "string" ? node : node.children.map(text_of).join(""));
const render = (on = now, pairing_shown: typeof pairing = pairing) =>
  act(async () => {
    tree = create(createElement(TonightCard, { pairing: pairing_shown, now: on, saved_items: [], on_plan_change: mocks.changed }));
  });
const tap = (label: string) =>
  act(async () => {
    const button = tree.root.findAll((node) => node.type === "Pressable" && node.props.accessibilityLabel === label)[0];
    expect(button, label).toBeDefined();
    await (button.props.onPress as () => void | Promise<void>)();
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.premium = true;
  mocks.focused = true;
  mocks.require.mockResolvedValue(true);
  const data = new Map<string, string>();
  mocks.plan = create_meal_plan(
    {
      getItem: async (key) => data.get(key) ?? null,
      setItem: async (key, value) => {
        data.set(key, value);
      },
      removeItem: async (key) => {
        data.delete(key);
      },
    },
    "home",
    { now: () => now },
  );
});
afterEach(() => act(async () => tree?.unmount()));
it("shows the full pairing title without ellipsis and opens the meal or the drink independently", async () => {
  await render();
  const title = tree.root.findAll((node) => node.type === "Text" && text_of(node) === pairing_title(pairing, drink))[0];
  expect(title).toBeDefined();
  expect(title.props.numberOfLines).toBeUndefined();
  expect(text_of(title)).not.toContain("…");
  const hero = tree.root.findAll(
    (node) => node.type === "Pressable" && String(node.props.accessibilityLabel).startsWith("Tonight's pick:"),
  )[0];
  await act(async () => {
    (hero.props.onPress as () => void)();
  });
  expect(mocks.open.mock.calls[0][0].bundled_id).toBe(pairing.meal.id);
  await tap(`Open ${drink_words} recipe, Drink`);
  expect(mocks.open).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
  await render();
  await tap(`Open ${drink_words} recipe, Drink`);
  expect(mocks.open.mock.calls.at(-1)?.[0].bundled_id).toBe(drink.id);
  await act(async () => tree.unmount());
  await render();
  await tap(`Cook ${pairing.meal.name} tonight`);
  expect(mocks.open.mock.calls.at(-1)?.[3]).toBe("/cook");
});
it("suggests an everyday drink on most evenings, with a plain glass until it has a photo, and plans it with the meal", async () => {
  const evening = evening_with("everyday");
  const { everyday } = pairing;
  await render(evening);
  expect(text_of(tree.root)).toContain(`${pairing.meal.name}, with ${everyday.name}`);
  expect(text_of(tree.root)).not.toContain(pairing.drink.name);
  const icon = tree.root.findAll((node) => node.props.testID === "recipe-cover-icon");
  expect(icon).toHaveLength(everyday.source === null ? 1 : 0);
  expect(tree.root.findAll((node) => node.type === "Icon" && node.props.name === "wine-outline")).toHaveLength(0);
  await tap(`Open ${everyday.name} recipe, Drink`);
  const opened = mocks.open.mock.calls[0][0];
  expect([opened.bundled_id, opened.kind, opened.recipe.cocktail.alcoholic]).toEqual([everyday.id, "cocktail", false]);
  await tap(`Add ${pairing.meal.name} to tonight's plan`);
  expect((await mocks.plan!.list()).map((entry) => entry.recipe.title)).toContain(everyday.name);
});
it("names juice from the pantry beside the meal, with no recipe to open, and plans only the meal", async () => {
  const { tonights_pick_for } = await import("../src/health/tonight");
  const evening = evening_with("everyday");
  const pick = tonights_pick_for(local_day(evening), [], ["Orange juice"]);
  await render(evening, pick);
  expect(text_of(tree.root)).toContain(`${pick.meal.name}, with orange juice`);
  expect(text_of(tree.root)).toContain("In your pantry: Orange juice");
  expect(tree.root.findAll((node) => /recipe, Drink$/.test(String(node.props.accessibilityLabel)))).toHaveLength(0);
  await tap(`Add ${pick.meal.name} to tonight's plan`);
  expect((await mocks.plan!.list()).map((entry) => entry.kind)).toEqual(["meal"]);
});
it("still suggests the cocktail on a cocktail evening", async () => {
  await render(cocktail_night);
  expect(text_of(tree.root)).toContain(pairing.drink.name);
  await tap(`Open ${pairing.drink.name} recipe, Drink`);
  expect(mocks.open.mock.calls[0][0].recipe.cocktail.alcoholic).toBe(true);
});
it("adds both recipes to today's dinner, shows the planned meal and Undo, then undoes exactly that pairing", async () => {
  await render();
  await tap(`Add ${pairing.meal.name} to tonight's plan`);
  expect(mocks.require).toHaveBeenCalledWith("planner");
  const entries = await mocks.plan!.list();
  expect(entries).toHaveLength(2);
  expect(mocks.changed).toHaveBeenCalledTimes(1);
  expect(entries.every((entry) => entry.day === "2026-12-07" && entry.meal === "dinner")).toBe(true);
  expect(text_of(tree.root)).toContain("Added to tonight's dinner");
  expect(text_of(tree.root)).toContain(`Tonight: ${entries[0].recipe.title}`);
  expect(text_of(tree.root)).toContain(`Or try: ${pairing_title(pairing, drink)}`);
  await tap("Undo adding tonight's dinner");
  expect(await mocks.plan!.list()).toHaveLength(0);
});
it("shows an existing personal dinner with a placeholder and keeps the suggestion as Or try", async () => {
  const { explore_entries } = await import("../src/recipes/exploreCatalog");
  const recipe = { ...explore_entries(null)[0].recipe, title: "Grandma's supper" };
  await mocks.plan!.add({ day: "2026-12-07", meal: "dinner" }, { kind: "meal", recipe, mine: true, saved_id: "own-recipe" });
  await render();
  expect(text_of(tree.root)).toContain("Tonight: Grandma's supper");
  expect(text_of(tree.root)).toContain(`Or try: ${pairing_title(pairing, drink)}`);
  await tap("Open Grandma's supper recipe");
  expect(mocks.open.mock.calls[0][0]).toMatchObject({ mine: true, saved_id: "own-recipe" });
});
it("shows the recipe journal for a planned personal dinner, and never on the app's own suggestion", async () => {
  const { explore_entries } = await import("../src/recipes/exploreCatalog");
  const engraved = () =>
    tree.root
      .findAll((node) => node.type === "Text" && node.props.testID === "own-recipe-cover-name")
      .map((node) => text_of(node).replace(/\n/g, " "));
  await render();
  expect(engraved()).toEqual([]);
  await act(async () => tree.unmount());
  // Named like a dish in the library, which must not lend it its photo.
  const recipe = { ...explore_entries(null)[0].recipe, title: pairing.meal.name };
  await mocks.plan!.add({ day: "2026-12-07", meal: "dinner" }, { kind: "meal", recipe, mine: true, saved_id: "own-recipe" });
  await render();
  expect(text_of(tree.root)).toContain(`Tonight: ${pairing.meal.name}`);
  expect(engraved()).toEqual([pairing.meal.name]);
  expect(tree.root.findAll((node) => node.props.testID === "recipe-cover-icon")).toHaveLength(0);
  // The journal is the only picture: every bundled photo is the same stand-in here, so they are counted.
  expect(tree.root.findAll((node) => node.type === "Image")).toHaveLength(1);
});
it("does not write a plan when Premium access is denied", async () => {
  mocks.premium = false;
  mocks.require.mockResolvedValue(false);
  await render();
  await tap(`Add ${pairing.meal.name} to tonight's plan`);
  expect(await mocks.plan!.list()).toHaveLength(0);
});
it("does not add a pairing after Home loses focus while its Premium check is pending", async () => {
  let finish: (allowed: boolean) => void = () => {};
  mocks.require.mockReturnValue(
    new Promise<boolean>((resolve) => {
      finish = resolve;
    }),
  );
  await render();
  await tap(`Add ${pairing.meal.name} to tonight's plan`);
  mocks.focused = false;
  await act(async () => {
    tree.update(createElement(TonightCard, { pairing, now, saved_items: [], on_plan_change: mocks.changed }));
  });
  await act(async () => {
    finish(true);
  });
  expect(await mocks.plan!.list()).toHaveLength(0);
});
