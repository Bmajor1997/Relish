// Kitchen's Pantry: a summary near the top that counts every match and jumps to "What you can make"; match cards that
// lead with the recipe and an honest coverage line ("to check" is never counted as had), with Have / To check /
// Missing behind Show ingredients; and "Add missing ingredients" that says what happened, offers View shopping list, and never
// doubles the list when tapped again.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { PantryItem } from "../src/planner/pantryInventory";
import { create_shopping_list, shopping_label, type ShoppingList } from "../src/planner/shoppingList";
import type { SavedRecipe } from "../src/recipes/types";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
  findAllByProps: (p: Record<string, unknown>) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement, options?: { createNodeMock?: (e: { type: unknown }) => unknown }) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  keyboard: new Map<string, (event: unknown) => void>(),
  resume: null as null | ((state: string) => void),
  focus_epoch: 0,
  navigate: vi.fn(),
  premium: true,
  scroll_to: vi.fn(),
  focus: vi.fn(),
}));
const app = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useFocusEffect: (fn: () => void) => useEffect(fn, [fn, mocks.focus_epoch]),
    router: { push: vi.fn(), navigate: mocks.navigate },
  };
});
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  PanResponder: { create: (handlers: unknown) => ({ panHandlers: handlers }) },
  AppState: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- native AppState interface
    addEventListener: (_event: string, listener: (state: string) => void) => {
      mocks.resume = listener;
      return {
        remove: () => {
          mocks.resume = null;
        },
      };
    },
  },
  Image: "Image",
  AccessibilityInfo: { isScreenReaderEnabled: vi.fn(async () => false), announceForAccessibility: vi.fn() },
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  Modal: "Modal",
  Keyboard: {
    dismiss: () => undefined,
    addListener: (name: string, listener: (event: unknown) => void) => {
      mocks.keyboard.set(name, listener);
      return { remove: () => mocks.keyboard.delete(name) };
    },
  },
  Platform: { OS: "ios" },
  ActivityIndicator: "Spinner",
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", () => ({
  fonts: {},
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  Button: (props: { label: string }) => createElement("Button", props),
  Notice: (props: { children: string }) => createElement("Notice", null, props.children),
  Chip: (props: { label: string }) => createElement("Chip", props),
}));
vi.mock("../src/recipes/collectionPhotos", () => ({ COLLECTION: [] }));
vi.mock("../src/recipes/bundled", () => ({
  bundled_photo_uri: async () => null,
  bundled_recipe: () => null,
  find_bundled_dish: () => null,
}));
vi.mock("../src/planner/PantryPhoto", () => ({ PantryPhoto: () => null }));
vi.mock("../src/paywall/usePremium", () => ({
  usePremium: () => ({ premium: mocks.premium, require_premium: async () => mocks.premium }),
}));
vi.mock("../src/AppContext", () => ({ useApp: () => app.value }));
const { PantryView } = await import("../src/planner/PantryView");

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
const saved = (title: string, items: [string, string, string][]): SavedRecipe =>
  ({
    id: title,
    kind: "meal",
    saved_at: "2026-11-30T00:00:00.000Z",
    recipe: {
      title,
      description: "",
      servings: 2,
      prep_minutes: 5,
      cook_minutes: 10,
      ingredients: items.map(([amount, unit, item]) => ({ amount, unit, item })),
      steps: ["Cook."],
      allergens: [],
      cocktail: null,
      note: "",
    },
  }) as unknown as SavedRecipe;
const pantry_item = (name: string): PantryItem => ({
  id: name,
  name,
  quantity: "",
  unit: "",
  updated_at: "2026-11-30",
  added_at: "2026-11-30",
});

let tree: Rendered;
let shopping: ShoppingList;
let pantry_items: PantryItem[];
const shown = () => JSON.stringify(tree.toJSON());
const by = (props: Record<string, unknown>) =>
  tree.root.findAllByProps(props).filter((n) => typeof n.type !== "function" || n.type === undefined);
const press = async (props: Record<string, unknown>) => {
  const [target] = tree.root.findAllByProps(props);
  if (!target) throw new Error(`No ${JSON.stringify(props)} in ${shown()}`);
  await act(async () => {
    await (target.props.onPress as () => Promise<void> | void)();
  });
};
const render = async () =>
  act(async () => {
    tree = create(createElement(PantryView), {
      createNodeMock: (e) =>
        e.type === "ScrollView" ? { scrollTo: mocks.scroll_to } : e.type === "TextInput" ? { focus: mocks.focus } : null,
    });
  });

beforeEach(() => {
  mocks.premium = true;
  vi.clearAllMocks();
  shopping = create_shopping_list(memory(), "a");
  pantry_items = [pantry_item("rice"), pantry_item("chicken")];
  const recipes = [
    saved("Plain rice", [["1", "cup", "rice"]]),
    saved("Chicken rice", [
      ["1", "cup", "rice"],
      ["1", "lb", "chicken thighs"],
      ["1", "", "onion"],
    ]),
    saved("Salad", [["1", "", "lettuce"]]),
  ];
  app.value = {
    pantry: { list: async () => pantry_items },
    saved: { list: async () => recipes },
    shopping,
    set_current: vi.fn(),
  };
});

it("keeps ingredient entry first and one Explore action beside the recipe section", async () => {
  await render();
  expect(shown()).toContain("2 in your pantry");
  expect(shown()).toContain("Ready to cook");
  expect(shown()).toContain("Almost there");
  expect(shown()).not.toContain("Find recipes for your pantry");
  expect(shown().indexOf("Add to pantry")).toBeLessThan(shown().indexOf("Explore recipes"));
  expect(by({ accessibilityLabel: "Find recipes in Explore" })).toHaveLength(1);
});

it("opens Explore in pantry mode from a free account's pantry", async () => {
  mocks.premium = false;
  await render();
  await press({ accessibilityLabel: "Find recipes in Explore" });
  expect(mocks.navigate).toHaveBeenCalledWith({ pathname: "/explore", params: { pantry: expect.any(String) } });
});

it("leads each match with the recipe and an honest coverage line, with the details behind Show ingredients", async () => {
  await render();
  const card = shown();
  expect(card).toContain("Chicken rice");
  // A similar name is "to check", never counted as had; quantities aren't claimed.
  expect(card).toContain("Meal. Have 1 of 3, 1 to check, 1 missing");
  expect(card).toContain("Meal. Have 1 of 1");
  await press({ accessibilityLabel: "About this section" });
  expect(shown()).toContain("Matches compare names, not quantities");
  await press({ accessibilityLabel: "Close sheet" });
  expect(card).toContain("Missing: onion");
  const toggle = tree.root.findAllByProps({ accessibilityLabel: "Show ingredients for Chicken rice" })[0];
  expect(toggle.props.accessibilityState).toEqual({ expanded: false });
  await press({ accessibilityLabel: "Show ingredients for Chicken rice" });
  expect(shown()).toContain("Have: rice");
  expect(shown()).toContain("To check: chicken thighs (you have chicken)");
  expect(shown()).toContain("Missing: onion");
  expect(tree.root.findAllByProps({ accessibilityLabel: "Hide ingredients for Chicken rice" })[0].props.accessibilityState).toEqual({
    expanded: true,
  });
});

it("adds missing ingredients once, says so on the card, and offers View shopping list", async () => {
  await shopping.add_item("coffee");
  await render();
  await press({ title: "Add missing ingredients" });
  expect(shown()).toContain("Added 1 missing ingredient to your shopping list.");
  await press({ title: "Add missing ingredients" });
  expect(shown()).toContain("The missing ingredient is already on your shopping list.");
  expect((await shopping.list()).map(shopping_label)).toEqual(["coffee", "1 onion"]);
  await press({ title: "View shopping list" });
  expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ params: expect.objectContaining({ section: "list" }) }));
});

it("lets the first tap on a recipe card work while the keyboard is open", async () => {
  await render();
  const lists = tree.root.findAllByProps({ horizontal: true });
  expect(lists.length).toBeGreaterThan(0);
  for (const list of lists) expect(list.props.keyboardShouldPersistTaps).toBe("handled");
});

it("gives an empty pantry its explanation and a first step, without an empty matches section", async () => {
  pantry_items = [];
  await render();
  expect(shown()).toContain("Nothing yet.");
  expect(shown()).toContain("Add ingredients above");
  expect(shown()).not.toContain("recipe match");
  expect(by({ accessibilityLabel: "Ingredient" })).toHaveLength(1);
  expect(by({ label: "Add your first ingredient" })).toHaveLength(0);
  await press({ accessibilityLabel: "Find recipes in Explore" });
  expect(mocks.navigate).toHaveBeenCalledWith({ pathname: "/explore", params: { pantry: expect.any(String) } });
});

it("keeps each ingredient's row to one 44-point target that opens it, with Delete for a screen reader", async () => {
  const { create_pantry } = await import("../src/planner/pantryInventory");
  const pantry = create_pantry(memory(), "alice");
  await pantry.add({ name: "rice", quantity: "", unit: "" });
  app.value = { ...(app.value as object), pantry };
  await render();
  const row = by({ accessibilityLabel: "Edit rice" })[0];
  expect((row.props.style as { minHeight: number }).minHeight).toBeGreaterThanOrEqual(44);
  expect(by({ accessibilityLabel: "Remove rice" })).toHaveLength(0);
  expect(by({ accessibilityLabel: "Add amount for rice" })).toHaveLength(0);
  // The arrow shows that the row opens, opens it too, and is not a second stop for a screen reader.
  const arrow = by({ testID: "pantry-open" })[0];
  expect(arrow.props.accessible).toBe(false);
  await press({ testID: "pantry-open" });
  expect(by({ label: "Remove from pantry" }).length).toBeGreaterThan(0);
  await press({ label: "Cancel" });
  expect(row.props.accessibilityActions).toEqual([{ name: "delete", label: "Delete" }]);
  await act(async () => (row.props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: "delete" } }));
  expect(await pantry.list()).toEqual([]);
  await press({ accessibilityLabel: "Undo removing rice" });
  expect((await pantry.list()).map((item) => item.name)).toEqual(["rice"]);
  // A swipe to the left removes it too.
  const swipe = tree.root.findAll((i) => typeof i.type === "string" && typeof i.props.onPanResponderRelease === "function")[0];
  await act(async () => (swipe.props.onPanResponderRelease as (e: unknown, g: unknown) => void)({}, { dx: -70 }));
  expect(await pantry.list()).toEqual([]);
});

it("adds with one field, then edits an optional amount, with removal and Undo", async () => {
  const { create_pantry } = await import("../src/planner/pantryInventory");
  const pantry = create_pantry(memory(), "alice");
  app.value = { ...(app.value as object), pantry };
  await render();
  expect(by({ accessibilityLabel: "Amount, optional" })).toHaveLength(0);
  const input = by({ accessibilityLabel: "Ingredient" })[0];
  await act(async () => {
    (input.props.onChangeText as (s: string) => void)("lime");
  });
  await press({ accessibilityLabel: "Add to pantry" });
  expect((await pantry.list())[0].name).toBe("lime");
  await press({ accessibilityLabel: "Edit lime" });
  await act(async () => {
    (by({ accessibilityLabel: "Amount, optional" })[0].props.onChangeText as (s: string) => void)("2");
  });
  await press({ label: "Save" });
  const [item] = await pantry.list();
  expect(item.quantity).toBe("2");
  await press({ accessibilityLabel: "Edit 2 lime" });
  await press({ label: "Remove from pantry" });
  expect(await pantry.list()).toEqual([]);
  await press({ accessibilityLabel: "Undo removing lime" });
  expect(await pantry.list()).toEqual([item]);
});

it("offers See all and excludes recipes needing four or more ingredients", async () => {
  app.value = {
    ...(app.value as object),
    saved: {
      list: async () => [
        saved("Near rice", [
          ["1", "cup", "rice"],
          ["1", "", "onion"],
        ]),
        saved("Far rice", [
          ["1", "cup", "rice"],
          ["1", "", "onion"],
          ["1", "", "lemon"],
          ["1", "", "parsley"],
          ["1", "", "carrot"],
        ]),
      ],
    },
  };
  await render();
  expect(shown()).toContain("Near rice");
  expect(shown()).not.toContain("Far rice");
  await press({ accessibilityLabel: "See all ready to cook recipes" });
  expect(shown()).toContain("Close sheet");
});

it("marks produce kept its typical days as Use soon, puts recipes that use it first, and a tap marks it fresh", async () => {
  const { create_pantry } = await import("../src/planner/pantryInventory");
  const store = create_pantry(memory(), "a");
  await store.add({ name: "rice" });
  await store.add({ name: "chicken" });
  await store.add({ name: "spinach" });
  const old = new Date(Date.now() - 6 * 86400000).toISOString();
  pantry_items = (await store.list()).map((i) => (i.name === "spinach" ? { ...i, added_at: old } : i));
  const mark_fresh = vi.fn(
    async (id: string) => (pantry_items = pantry_items.map((i) => (i.id === id ? { ...i, added_at: new Date().toISOString() } : i))),
  );
  const recipes = [
    saved("Chicken rice", [
      ["1", "cup", "rice"],
      ["1", "lb", "chicken thighs"],
      ["1", "", "onion"],
    ]),
    saved("Spinach rice", [
      ["1", "cup", "rice"],
      ["4", "cups", "spinach"],
      ["1", "", "onion"],
    ]),
  ];
  app.value = { ...(app.value as object), pantry: { list: async () => pantry_items, mark_fresh }, saved: { list: async () => recipes } };
  await render();
  const order = () =>
    tree.root
      .findAllByProps({ accessibilityRole: "button" })
      .map((n) => String(n.props.accessibilityLabel))
      .filter((l) => /^Open (Chicken|Spinach) rice\./.test(l));
  expect(order()[0]).toMatch(/^Open Spinach rice\. Meal\. .*Uses spinach, to use soon$/);
  expect(order()[1]).toMatch(/^Open Chicken rice\./);
  const spinach = pantry_items.find((i) => i.name === "spinach")!;
  const tag = tree.root.findAllByProps({ testID: `use-soon-${spinach.id}` })[0];
  expect(tag.props.accessibilityLabel).toBe("spinach: use soon. Mark as fresh");
  expect(tag.props.accessibilityHint).toBe("Starts its use soon date again from today");
  expect(tree.root.findAllByProps({ testID: `use-soon-${pantry_items.find((i) => i.name === "rice")!.id}` })).toHaveLength(0);
  await press({ testID: `use-soon-${spinach.id}` });
  expect(mark_fresh).toHaveBeenCalledWith(spinach.id);
  expect(tree.root.findAllByProps({ testID: `use-soon-${spinach.id}` })).toHaveLength(0);
  expect(order().some((l) => l.includes("to use soon"))).toBe(false);
});

it("refreshes Use soon on app resume and tab focus without remounting Pantry", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date(2026, 11, 5, 12));
    const spinach = { ...pantry_item("spinach"), added_at: "2026-12-02T12:00:00" };
    pantry_items = [spinach];
    await render();
    expect(tree.root.findAllByProps({ testID: `use-soon-${spinach.id}` })).toHaveLength(0);
    vi.setSystemTime(new Date(2026, 11, 6, 13));
    await act(async () => mocks.resume!("active"));
    expect(tree.root.findAllByProps({ testID: `use-soon-${spinach.id}` })).toHaveLength(1);
    vi.setSystemTime(new Date(2026, 11, 5, 12));
    mocks.focus_epoch += 1;
    await act(async () => {
      (tree as Rendered & { update: (element: ReactElement) => void }).update(createElement(PantryView));
    });
    expect(tree.root.findAllByProps({ testID: `use-soon-${spinach.id}` })).toHaveLength(0);
    await act(async () => tree.unmount());
  } finally {
    vi.useRealTimers();
  }
});

it("lifts Change ingredient above the keyboard while it is open", async () => {
  await render();
  await press({ accessibilityLabel: "Edit rice" });
  await act(async () => mocks.keyboard.get("keyboardWillShow")?.({ endCoordinates: { height: 291 } }));
  const [sheet] = tree.root.findAllByProps({ accessibilityViewIsModal: true });
  const { paddingBottom } = Object.assign({}, ...(sheet.props.style as object[])) as { paddingBottom: number };
  expect(paddingBottom).toBeGreaterThanOrEqual(291);
});
