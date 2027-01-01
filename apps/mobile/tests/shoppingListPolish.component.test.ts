// The shopping list after the 2026-12-13 emulator test: neutral boxes that fill with the accent when checked (A1),
// items checked where they are (A2), a selection bar with Remove, asked first, and Undo (A3), Check all + Remove
// clearing the list (A4), a ⋯ menu that opens every time (A5), Share in the header (A6), passing notices (A7),
// "For 3 recipes" (A8) and amounts with fraction characters that a screen reader says in words (A9).
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { day_key, type PlannedRecipe } from "../src/planner/mealPlan";
import { create_shopping_list, shopping_label, type ShoppingList } from "../src/planner/shoppingList";
import { contrast_ratio } from "../src/ui/contrast";
import { ACCENT_COLORS, palette_for } from "../src/ui/palette";
import type { Recipe } from "../src/recipes/types";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;

  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
  findAllByProps: (p: Record<string, unknown>) => Instance[];
  findAllByType: (t: unknown) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  shopping: null as unknown,
  plan: null as unknown,
  saved: { list: async () => [] },
  pantry: { list: async () => [] },
  announce: vi.fn(),
  share: vi.fn(),
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useFocusEffect: (fn: () => void) => useEffect(fn, [fn]),
    useLocalSearchParams: () => ({}),
    router: { push: vi.fn(), navigate: vi.fn() },
  };
});
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  PanResponder: { create: (handlers: unknown) => ({ panHandlers: handlers }) },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  Modal: "Modal",
  AccessibilityInfo: { isScreenReaderEnabled: vi.fn(async () => false), announceForAccessibility: mocks.announce },
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  Platform: { OS: "ios" },
  ActivityIndicator: "Spinner",
  Share: { share: mocks.share },
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", async () => {
  const { palette_for: colors_for } = await import("../src/ui/palette");
  const colors = colors_for("light");
  return {
    useTheme: () => ({ colors, type: {} }),
    useThemedStyles: (f: (c: object) => unknown) => f(colors),
    Button: (props: { label: string }) => createElement("Button", props),
    Notice: (props: { children: string }) => createElement("Notice", null, props.children),
    Chip: (props: { label: string }) => createElement("Chip", props),
  };
});
vi.mock("../src/planner/RecipePicker", () => ({ RecipePicker: (props: { title: string }) => createElement("Picker", props) }));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: true, require_premium: async () => true }) }));
vi.mock("../src/AppContext", () => ({
  useApp: () => ({ shopping: mocks.shopping, plan: mocks.plan, saved: mocks.saved, pantry: mocks.pantry }),
}));
const { ShoppingView } = await import("../src/planner/ShoppingView");
const { UndoBar } = await import("../src/ui/UndoBar");
const light = palette_for("light");

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let n = 0;
const ids = () => `k${++n}`;
let tree: Rendered;
let storage: ReturnType<typeof memory>;
let shopping: ShoppingList;
const shown = () => JSON.stringify(tree.toJSON());
const all = (label: string) =>
  [...tree.root.findAllByProps({ accessibilityLabel: label }), ...tree.root.findAllByProps({ label })].filter(
    (x) => typeof x.props.onPress === "function",
  );
const by_label = (label: string) => all(label)[0];
const press = async (label: string, which = 0) => {
  const target = all(label)[which];
  if (!target) throw new Error(`No control "${label}" in ${shown()}`);
  await act(async () => {
    await (target.props.onPress as () => Promise<void> | void)();
  });
};
const checkbox = (label: string) => tree.root.findAllByProps({ accessibilityRole: "checkbox", accessibilityLabel: label })[0];
const render = async () => {
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
};
const sheet_open = () => tree.root.findAllByType("Modal").length > 0;
const bar = () => tree.root.findAllByProps({ testID: "selection-bar" })[0];

beforeEach(() => {
  vi.clearAllMocks();
  storage = memory();
  shopping = create_shopping_list(storage, "a", { new_id: ids });
  mocks.shopping = shopping;
  mocks.plan = { list: async () => [] };
});

it("A1: draws an unchecked box with a gray outline and no accent; a checked one filled with the accent and its paired check", async () => {
  await shopping.add_item("milk");
  await render();
  const box = () => checkbox("milk").findAllByProps({ testID: "shopping-checkbox" })[0];
  const style = () => Object.assign({}, ...(box().props.style as object[]));
  expect(style()).toMatchObject({ borderColor: light.muted, backgroundColor: light.transparent });
  // No accent anywhere on an unchecked row.
  const row = JSON.stringify([
    box().props.style,
    checkbox("milk")
      .findAllByType("Icon")
      .map((icon) => icon.props.color),
  ]);
  expect(row).not.toContain(light.accent);
  expect(row).not.toContain(light.accentInk);
  expect(checkbox("milk").findAllByProps({ name: "checkmark" })).toHaveLength(0);
  await press("milk");
  expect(style()).toMatchObject({ borderColor: light.accentInk, backgroundColor: light.accent });
  expect(checkbox("milk").findAllByProps({ name: "checkmark" })[0].props.color).toBe(light.accentText);
});

it.each(["light", "dark"] as const)("A1: keeps the boxes readable with every accent in the %s theme", (scheme) => {
  for (const accent of ACCENT_COLORS) {
    const colors = palette_for(scheme, accent);
    // The check mark on the filled box, as text-level contrast.
    expect(contrast_ratio(colors.accentText, colors.accent), accent).toBeGreaterThanOrEqual(4.5);
    // The checked box's edge and the empty box's outline against the page, as non-text contrast.
    expect(contrast_ratio(colors.accentInk, colors.background), accent).toBeGreaterThanOrEqual(3);
  }
  expect(contrast_ratio(palette_for(scheme).muted, palette_for(scheme).background)).toBeGreaterThanOrEqual(3);
});

it("A2: checks an item where it is, struck through in its aisle, and unchecks it; the text still opens it for editing", async () => {
  for (const name of ["lime", "gin", "cheddar"]) await shopping.add_item(name);
  await render();
  const order = () => tree.root.findAllByProps({ accessibilityRole: "checkbox" }).map((x) => x.props.accessibilityLabel);
  const before = order();
  await press("gin");
  expect(checkbox("gin").props.accessibilityState).toEqual({ checked: true });
  expect(order()).toEqual(before);
  expect(shown()).not.toContain("In the cart");
  const name = tree.root.findAllByProps({ accessibilityLabel: "Edit gin" })[0].findAllByType("Text")[0];
  expect(Object.assign({}, ...(name.props.style as object[]).filter(Boolean))).toMatchObject({
    textDecorationLine: "line-through",
    color: light.muted,
  });
  await press("Edit gin");
  expect(shown()).toContain("Change item");
  await press("Cancel");
  await press("gin");
  expect(checkbox("gin").props.accessibilityState).toEqual({ checked: false });
  expect(bar()).toBeUndefined();
});

it("A3: shows the selection bar with the count, says it once, and Check all / Uncheck all change every item", async () => {
  for (const name of ["lime", "gin", "cheddar"]) await shopping.add_item(name);
  await render();
  expect(bar()).toBeUndefined();
  await press("lime");
  expect(bar()).toBeTruthy();
  expect(shown()).toContain("1 checked");
  expect(mocks.announce).toHaveBeenCalledWith(expect.stringContaining("1 checked"));
  await press("gin");
  expect(shown()).toContain("2 checked");
  await press("Check all");
  expect(shown()).toContain("3 checked");
  expect(by_label("Check all")).toBeUndefined();
  await press("Uncheck all");
  expect(bar()).toBeUndefined();
  expect((await shopping.list()).every((i) => !i.checked)).toBe(true);
  // The bar's buttons are neutral and big enough.
  await press("lime");
  for (const label of ["Uncheck all", "Check all", "Remove"]) {
    const style = by_label(label).props.style as { minHeight: number; backgroundColor: string };
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    expect(style.backgroundColor).not.toBe(light.accent);
  }
});

it("A3: Remove asks first, Cancel keeps everything, and Remove then Undo puts the items back exactly", async () => {
  for (const name of ["lime", "gin", "cheddar", "rice"]) await shopping.add_item(name);
  const [, gin, , rice] = await shopping.list();
  await shopping.toggle(gin.id);
  await shopping.toggle(rice.id);
  const original = await shopping.list();
  await render();
  await press("Remove");
  expect(shown()).toContain("Remove 2 items from your list?");
  await press("Cancel");
  expect(await shopping.list()).toEqual(original);
  await press("Remove");
  await press("Remove");
  expect((await shopping.list()).map((i) => i.name)).toEqual(["lime", "cheddar"]);
  expect(shown()).toContain("Removed 2 items");
  expect(bar()).toBeUndefined();
  await press("Undo removing 2 items");
  expect(await shopping.list()).toEqual(original);
  expect(shown()).toContain("2 checked");
});

it("A3: keeps checks through a restart, and single swipe-to-delete still has Undo", async () => {
  for (const name of ["lime", "gin"]) await shopping.add_item(name);
  await render();
  await press("gin");
  tree.unmount();
  // A new store on the same storage: the app restarted.
  mocks.shopping = create_shopping_list(storage, "a", { new_id: ids });
  await render();
  expect(checkbox("gin").props.accessibilityState).toEqual({ checked: true });
  const edit = tree.root.findAllByProps({ accessibilityLabel: "Edit lime" })[0];
  await act(async () => (edit.props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: "delete" } }));
  expect(shown()).toContain("Removed lime");
  await press("Undo removing lime");
  expect((await shopping.list()).map((i) => i.name)).toEqual(["lime", "gin"]);
});

it("A4: Check all then Remove clears everything, and Clear the list is still in the ⋯ menu, asked first", async () => {
  for (const name of ["lime", "gin", "cheddar"]) await shopping.add_item(name);
  await render();
  await press("lime");
  await press("Check all");
  await press("Remove");
  expect(shown()).toContain("Remove 3 items from your list?");
  await press("Remove");
  expect(await shopping.list()).toEqual([]);
  await press("Undo removing 3 items");
  await press("Shopping list actions");
  await press("Clear the list");
  expect(shown()).toContain("Remove all 3 items from your shopping list");
  await press("Yes, clear the list");
  expect(await shopping.list()).toEqual([]);
});

it("A5: the ⋯ menu opens every time: after adding the plan's ingredients, after another sheet closed, and after a swipe-delete", async () => {
  const recipe: Recipe = {
    title: "Curry",
    description: "",
    servings: 2,
    prep_minutes: 5,
    cook_minutes: 10,
    ingredients: [{ amount: "1", unit: "cup", item: "rice" }],
    steps: ["Cook."],
    allergens: [],
    cocktail: null,
    note: "",
  };
  const entry: PlannedRecipe = { id: "p1", day: day_key(new Date()), meal: "dinner", kind: "meal", recipe };
  mocks.plan = { list: async () => [entry] };
  await render();
  const open_and_close_menu = async () => {
    await press("Shopping list actions");
    expect(sheet_open()).toBe(true);
    expect(shown()).toContain("Shopping list actions");
    await press("Close sheet");
    expect(sheet_open()).toBe(false);
  };
  await open_and_close_menu();
  // Right after adding the plan's ingredients.
  await press("Add ingredients for 1 planned meal");
  await open_and_close_menu();
  // Right after another sheet (editing an item) closed, by Save and by Cancel.
  await press("Edit 1 cup rice");
  await press("Cancel");
  await open_and_close_menu();
  await press("Edit 1 cup rice");
  await act(async () => (tree.root.findAllByProps({ label: "Save" })[0].props.onPress as () => void)());
  await open_and_close_menu();
  // Right after a swipe-delete.
  const edit = tree.root.findAllByProps({ accessibilityLabel: "Edit 1 cup rice" })[0];
  await act(async () => (edit.props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: "delete" } }));
  await open_and_close_menu();
  // And twice in a row.
  await open_and_close_menu();
});

it("A6: puts Share in the header next to ⋯ with its word, and not again in the ⋯ menu", async () => {
  await shopping.add_item("milk");
  await render();
  const share = by_label("Share list");
  expect(share.props.accessibilityRole).toBe("button");
  expect(JSON.stringify(tree.root.findAllByProps({ accessibilityLabel: "Share list" })[0].findAllByType("Text")[0].props.children)).toBe(
    '"Share"',
  );
  // Next to ⋯, which carries its word too, above the list.
  const text = shown();
  expect(text.indexOf('"Share"')).toBeLessThan(text.indexOf('"More"'));
  expect(text.indexOf('"More"')).toBeLessThan(text.indexOf("milk"));
  await press("Share list");
  expect(mocks.share).toHaveBeenCalledTimes(1);
  await press("Shopping list actions");
  expect(shown()).toContain("Clear the list");
  expect(tree.root.findAll((i) => i.props.title === "Share list")).toHaveLength(0);
});

it("A7: shows the message from adding ingredients as a passing notice that is read out and goes away", async () => {
  const recipe = { title: "Curry", servings: 2, ingredients: [{ amount: "1", unit: "cup", item: "rice" }] } as unknown as Recipe;
  mocks.plan = { list: async () => [{ id: "p1", day: day_key(new Date()), meal: "dinner", kind: "meal", recipe }] };
  await render();
  await press("Add ingredients for 1 planned meal");
  const notice = () => tree.root.findAllByType(UndoBar).find((u) => u.props.message);
  expect(notice()!.props.message).toBe("Added ingredients for 1 recipe.");
  // Not a lasting paragraph at the top, and no Undo on it.
  expect(tree.root.findAllByType("Notice")).toHaveLength(0);
  expect(notice()!.props.on_undo).toBeUndefined();
  expect(mocks.announce).toHaveBeenCalledWith("Added ingredients for 1 recipe.");
  await act(async () => (notice()!.props.on_expire as () => void)());
  expect(notice()).toBeUndefined();
  expect(shown()).not.toContain("Added ingredients for 1 recipe.");
});

it("A8: shortens 'For' to 'For 3 recipes' with a chevron that opens the names, and keeps one or two recipes as names", async () => {
  const add = (title: string) => shopping.add_ingredients([{ amount: "1", unit: "", item: "onion" }], title);
  for (const title of ["Curry", "Dal", "Soup"]) await add(title);
  await shopping.add_ingredients([{ amount: "1", unit: "cup", item: "rice" }], "Curry");
  await shopping.add_ingredients([{ amount: "1", unit: "cup", item: "rice" }], "Dal");
  await render();
  const toggle = () => by_label("For 3 recipes");
  expect(toggle().props.accessibilityState).toEqual({ expanded: false });
  expect(shown()).not.toContain("Curry, Dal, Soup");
  await press("For 3 recipes");
  expect(toggle().props.accessibilityState).toEqual({ expanded: true });
  expect(shown()).toContain("Curry, Dal, Soup");
  await press("For 3 recipes");
  expect(shown()).not.toContain("Curry, Dal, Soup");
  // Two recipes: the names, wrapping to at most two lines.
  const for_two = tree.root.findAllByType("Text").find((t) => JSON.stringify(t.props.children).includes("Curry, Dal"));
  expect(for_two!.props.numberOfLines).toBe(2);
});

it("A9: shows amounts with fraction characters and reads them in words, without changing what is stored", async () => {
  await shopping.add_ingredients(
    [
      { amount: "1 1/2", unit: "lb", item: "shrimp" },
      { amount: "3/4", unit: "tsp", item: "salt" },
    ],
    "Shrimp",
  );
  await render();
  const amount = (text: string) => tree.root.findAllByType("Text").find((t) => t.props.children === text);
  expect(amount("1½ lb")!.props.accessibilityLabel).toBe("1 and a half pounds");
  expect(amount("¾ tsp")!.props.accessibilityLabel).toBe("three quarters of a teaspoon");
  expect(checkbox("1 and a half pounds shrimp")).toBeTruthy();
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 1/2 lb shrimp", "3/4 tsp salt"]);
});
