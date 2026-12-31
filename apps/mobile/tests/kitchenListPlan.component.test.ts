// Kitchen's List and Plan as a person uses them, with the real shopping list kept in memory: Undo after removing an
// item, a list that can't be loaded (Try again, never shown as empty), the empty list's next step, Clear still
// asking first, and "Shopping list for the next 7 days" tapped again (nothing doubled; the same recipe planned twice
// still counts twice).
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { day_key, type PlannedRecipe } from "../src/planner/mealPlan";
import { create_shopping_list, shopping_label, type ShoppingList } from "../src/planner/shoppingList";
import type { Recipe } from "../src/recipes/types";

type Instance = { type: unknown; props: Record<string, unknown>; findAllByProps: (p: Record<string, unknown>) => Instance[] };
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  keyboard: new Map<string, (event: unknown) => void>(),
  shopping: null as unknown,
  plan: null as unknown,
  saved: { list: async () => [] },
  pantry: { list: async () => [] },
  navigate: vi.fn(),
  push: vi.fn(),
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useFocusEffect: (fn: () => void) => useEffect(fn, [fn]),
    useLocalSearchParams: () => ({}),
    router: { push: mocks.push, navigate: mocks.navigate },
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
  AccessibilityInfo: { isScreenReaderEnabled: vi.fn(async () => false), announceForAccessibility: vi.fn() },
  Keyboard: {
    dismiss: () => undefined,
    addListener: (name: string, listener: (event: unknown) => void) => {
      mocks.keyboard.set(name, listener);
      return { remove: () => mocks.keyboard.delete(name) };
    },
  },
  Platform: { OS: "ios" },
  ActivityIndicator: "Spinner",
  Share: { share: vi.fn() },
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
  BackHandler: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  Button: (props: { label: string }) => createElement("Button", props),
  Notice: (props: { children: string }) => createElement("Notice", null, props.children),
  Chip: (props: { label: string }) => createElement("Chip", props),
}));
vi.mock("../src/planner/RecipePicker", () => ({ RecipePicker: (props: { title: string }) => createElement("Picker", props) }));
vi.mock("../src/planner/PlanSheet", () => ({ PlanSheet: () => null }));
vi.mock("../src/planner/candidates", () => ({ open_candidate: vi.fn(), all_candidates: () => [], library_candidates: () => [] }));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own class name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: true, require_premium: async () => true }) }));
vi.mock("../src/AppContext", () => ({
  useApp: () => ({ shopping: mocks.shopping, plan: mocks.plan, saved: mocks.saved, pantry: mocks.pantry, set_current: vi.fn() }),
}));
vi.mock("../src/planner/RecipePreview", () => ({ RecipePreview: () => null }));
const { ShoppingView } = await import("../src/planner/ShoppingView");
const { PlanView: Plan } = await import("../src/planner/PlanView");
const PlanView = Plan as (props: { on_list_ready?: (note: string) => void }) => ReactElement;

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
const recipe = (title: string, items: [string, string, string][], servings = 2): Recipe => ({
  title,
  description: "",
  servings,
  prep_minutes: 5,
  cook_minutes: 10,
  ingredients: items.map(([amount, unit, item]) => ({ amount, unit, item })),
  steps: ["Cook."],
  allergens: [],
  cocktail: null,
  note: "",
});

let tree: Rendered;
const shown = () => JSON.stringify(tree.toJSON());
const by_label = (label: string) => tree.root.findAllByProps({ label })[0] ?? tree.root.findAllByProps({ accessibilityLabel: label })[0];
const press = async (label: string) => {
  if (label.startsWith("Remove ")) {
    const name = label.slice(7);
    const edit = tree.root
      .findAllByProps({ accessibilityRole: "button" })
      .filter((node) => typeof node.props.onAccessibilityAction === "function")
      .find((node) => String(node.props.accessibilityLabel).endsWith(name));
    if (!edit) throw new Error(`No delete action for ${name}`);
    await act(async () => {
      (edit.props.onAccessibilityAction as (e: unknown) => void)({ nativeEvent: { actionName: "delete" } });
    });
    return;
  }
  if (label === "Clear the list" && !by_label(label))
    await act(async () => {
      (by_label("Shopping list actions").props.onPress as () => void)();
    });
  const target = by_label(label);
  if (!target) throw new Error(`No control "${label}" in ${shown()}`);
  await act(async () => {
    await (target.props.onPress as () => Promise<void> | void)();
  });
};
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));

let shopping: ShoppingList;
beforeEach(() => {
  vi.clearAllMocks();
  shopping = create_shopping_list(memory(), "a", { new_id: ids });
  mocks.shopping = shopping;
});

it("offers Undo after removing an item, and Undo puts back that exact item once", async () => {
  await shopping.add_ingredients(
    [
      { amount: "1", unit: "cup", item: "rice" },
      { amount: "2", unit: "", item: "limes" },
      { amount: "1", unit: "", item: "onion" },
    ],
    "Rice bowl",
  );
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  await press("Remove limes");
  expect(shown()).toContain("Removed limes");
  expect((await shopping.list()).map((i) => i.name)).toEqual(["rice", "onion"]);
  // Undo stays below the scrolling list, within reach.
  await press("Undo removing limes");
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 cup rice", "2 limes", "1 onion"]);
  expect(shown()).not.toContain("Removed limes");
  expect(tree.root.findAllByProps({ accessibilityLabel: "Undo removing limes" })).toHaveLength(0);
});

it("ends the chance to undo once the list changes again, so Undo can't bring back a stale copy", async () => {
  await shopping.add_ingredients([{ amount: "1", unit: "cup", item: "rice" }], "Rice bowl");
  await shopping.add_item("milk");
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  await press("Remove rice");
  expect(shown()).toContain("Removed rice");
  await press("milk");
  expect(tree.root.findAllByProps({ accessibilityLabel: "Undo removing rice" })).toHaveLength(0);
  expect((await shopping.list()).map((i) => i.name)).toEqual(["milk"]);
});

it("keeps Undo when the last item is removed, under the empty list", async () => {
  await shopping.add_item("milk");
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  await press("Remove milk");
  expect(shown()).toContain("Your list is empty");
  expect(tree.root.findAllByProps({ accessibilityLabel: "Undo removing milk" })).toHaveLength(1);
  await press("Undo removing milk");
  expect((await shopping.list()).map((i) => i.name)).toEqual(["milk"]);
});

it("says the list couldn't load (not that it is empty) and loads it with Try again", async () => {
  const items = [{ id: "x", name: "rice", unit: "", quantity: null, extra: [], checked: false, from: [] }];
  const list = vi.fn().mockRejectedValueOnce(new Error("disk")).mockResolvedValue(items);
  mocks.shopping = { ...shopping, list };
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  expect(shown()).toContain("Couldn't load your shopping list");
  expect(shown()).not.toContain("Your list is empty");
  expect(tree.root.findAllByProps({ label: "Clear the list" })).toHaveLength(0);
  await press("Try again");
  expect(shown()).not.toContain("Couldn't load");
  expect(shown()).toContain("Edit rice");
});

it("gives an empty list a next step, and still asks before clearing (Cancel keeps the list)", async () => {
  mocks.plan = { list: async () => [] };
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  expect(shown()).toContain("Your list is empty");
  // One visible next step; the meal plan remains available in More.
  expect(by_label("Add from a saved recipe")).toBeDefined();
  expect(by_label("Add ingredients for 1 planned meal")).toBeUndefined();
  await press("Shopping list actions");
  await press("Open meal plan");
  expect(mocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ params: expect.objectContaining({ section: "plan" }) }));

  await act(async () => {
    (by_label("Type an item to add").props.onChangeText as (t: string) => void)("eggs");
  });
  await press("Add item");
  await press("Clear the list");
  expect(shown()).toContain("Remove all 1 item from your shopping list");
  await press("Cancel");
  expect((await shopping.list()).map((i) => i.name)).toEqual(["eggs"]);
  await press("Clear the list");
  await press("Yes, clear the list");
  expect(await shopping.list()).toEqual([]);
});

it("says to type an item and sends it with an arrow; a whole recipe is a small link under the list", async () => {
  await shopping.add_item("milk");
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  const input = by_label("Type an item to add");
  expect(input.props.placeholder).toBe("Type an item to add");
  const send = by_label("Add item");
  expect(send.findAllByProps({ name: "arrow-forward" })).not.toHaveLength(0);
  expect(send.findAllByProps({ name: "add" })).toHaveLength(0);
  expect(shown()).not.toContain('"or"');
  expect(by_label("Add all of a recipe's ingredients")).toBeUndefined();
  // The link sits under the items; Share is an icon button in the header, next to ⋯, not a button under the list.
  const text = shown();
  expect(text.indexOf("Add from a saved recipe")).toBeGreaterThan(text.indexOf("milk"));
  expect(by_label("Shopping list actions")).toBeTruthy();
  expect(text.indexOf('"Share"')).toBeLessThan(text.indexOf("milk"));
  expect(by_label("Add from a saved recipe").props.accessibilityRole).toBe("button");
});

it("gives the editable row and tick box 44-point targets", async () => {
  await shopping.add_item("milk");
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  for (const label of ["milk"]) {
    const style = by_label(label).props.style as { width: number; height: number };
    expect(style.width).toBeGreaterThanOrEqual(44);
    expect(style.height).toBeGreaterThanOrEqual(44);
  }
});

const today = day_key(new Date());
const curry = recipe("Curry", [
  ["1", "cup", "rice"],
  ["2", "", "onions"],
]);
const entry = (id: string, servings?: number): PlannedRecipe => ({ id, day: today, meal: "dinner", kind: "meal", recipe: curry, servings });

it("adds the week once: a repeated tap, or coming back to Plan, adds nothing again", async () => {
  mocks.plan = { list: async () => [entry("p1")] };
  const notes: string[] = [];
  await act(async () => {
    tree = create(createElement(PlanView, { on_list_ready: (note: string) => void notes.push(note) }));
  });
  expect(shown()).toContain("1 planned recipe in the next 7 days");
  const make = tree.root.findAllByProps({ label: "Add ingredients to shopping list" })[0];
  // Two taps before the first finishes.
  await act(async () => {
    void (make.props.onPress as () => void)();
    void (make.props.onPress as () => void)();
  });
  await settle();
  // Leaving and coming back (a new Plan screen) and tapping again.
  tree.unmount();
  await act(async () => {
    tree = create(createElement(PlanView, { on_list_ready: (note: string) => void notes.push(note) }));
  });
  await press("Add ingredients to shopping list");
  expect((await shopping.list()).map(shopping_label)).toEqual(["1 cup rice", "2 onions"]);
  expect(notes[0]).toBe("Added ingredients for 1 recipe.");
  expect(notes.at(-1)).toBe("This week's recipes are already on your list.");
});

it("keeps what was already on the list, and counts the same recipe planned on two days twice", async () => {
  await shopping.add_item("coffee");
  mocks.plan = { list: async () => [entry("p1"), { ...entry("p2"), day: day_key(new Date(Date.now() + 86400000)) }] };
  await act(async () => {
    tree = create(createElement(PlanView, { on_list_ready: () => undefined }));
  });
  await press("Add ingredients to shopping list");
  expect((await shopping.list()).map(shopping_label)).toEqual(["coffee", "2 cups rice", "4 onions"]);
  await press("Add ingredients to shopping list");
  expect((await shopping.list()).map(shopping_label)).toEqual(["coffee", "2 cups rice", "4 onions"]);
});

it("explains an empty week with a first step, and offers Try again when the plan can't load", async () => {
  mocks.plan = { list: async () => [] };
  await act(async () => {
    tree = create(createElement(PlanView));
  });
  expect(shown()).toContain("Plan your week");
  await press("Add a dinner for today");
  expect(shown()).toContain("Add to Dinner, Today");

  const list = vi
    .fn()
    .mockRejectedValueOnce(new Error("disk"))
    .mockResolvedValue([entry("p1")]);
  mocks.plan = { list };
  tree.unmount();
  await act(async () => {
    tree = create(createElement(PlanView));
  });
  expect(shown()).toContain("Couldn't load your plan");
  expect(shown()).not.toContain("Plan your week");
  await press("Try again");
  expect(shown()).not.toContain("Couldn't load your plan");
  expect(shown()).toContain("Curry");
});

it("choosing one picker result plans it and closes the picker in one step", async () => {
  // The picker is its own pop-up (RecipePicker, a Modal): whether a tap reaches a result while the keyboard is up is
  // set on the list inside it, and tested in recipePicker.component.test.ts. Here: one choice does the whole job.
  const candidate = { kind: "meal", recipe: { title: "Chana Masala", ingredients: [] }, bundled_id: "chana-masala" };
  const add = vi.fn(async () => []);
  mocks.plan = { list: async () => [], add };
  await act(async () => {
    tree = create(createElement(PlanView));
  });
  await press("Add a dinner for today");
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  type Node = { type: unknown; props: Record<string, unknown>; findAll: (f: (n: Node) => boolean) => Node[] };
  const picker = () => (tree.root as unknown as Node).findAll((n) => n.type === "Picker");
  expect(picker()).toHaveLength(1);
  await act(async () => (picker()[0].props.on_pick as (c: unknown) => void)(candidate));
  expect(add).toHaveBeenCalledTimes(1);
  expect(add).toHaveBeenCalledWith(expect.objectContaining({ meal: "dinner" }), candidate);
  expect(picker()).toHaveLength(0);
  tree.unmount();
});

it("adds this week's planned meals from an empty list without leaving it, once", async () => {
  mocks.plan = { list: async () => [entry("p1"), { ...entry("p2"), day: day_key(new Date(Date.now() + 30 * 86400000)) }] };
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  // Only the meal in the next 7 days counts.
  expect(shown()).not.toContain("Nothing planned?");
  await press("Add ingredients for 1 planned meal");
  expect(mocks.navigate).not.toHaveBeenCalled();
  expect((await shopping.list()).map((i) => i.name).sort()).toEqual(["onions", "rice"]);
  expect(shown()).toContain("Added ingredients for 1 recipe.");
  // Found on the emulator, 2026-12-07: clearing the list offered the planned meal again, not "Nothing planned?".
  await press("Clear the list");
  await press("Yes, clear the list");
  await act(async () => {});
  expect(shown()).not.toContain("Nothing planned?");
  expect(shown()).toContain("Add ingredients for 1 planned meal");
});

it("groups shopping by aisle and keeps a checked item in its aisle, struck through", async () => {
  for (const name of ["gin", "lime", "chicken broth", "cheddar"]) await shopping.add_item(name);
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  const text = shown();
  expect(text.indexOf('"Produce"')).toBeLessThan(text.indexOf('"Dairy & eggs"'));
  expect(text.indexOf('"Dairy & eggs"')).toBeLessThan(text.indexOf('"Pantry staples"'));
  expect(text.indexOf('"Pantry staples"')).toBeLessThan(text.indexOf('"Drinks & bar"'));
  await press("gin");
  // Checked in place: still under Drinks & bar, still editable, with no "In the cart" section.
  expect(by_label("Edit gin")).toBeTruthy();
  expect(shown().indexOf('"Drinks & bar"')).toBeLessThan(shown().indexOf("Edit gin"));
  expect(shown()).not.toContain("In the cart");
  await press("Shopping list actions");
  await press("Share list");
  const { Share } = await import("react-native");
  expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ title: "Shopping list" }));
  // The selection bar's Remove (asked first) takes the checked items off.
  await press("Remove");
  await press("Remove");
  expect((await shopping.list()).map((item) => item.name)).not.toContain("gin");
});

it("shows seven date tabs with planned dots, allows day selection and later weeks", async () => {
  const tomorrow = day_key(new Date(Date.now() + 86400000));
  mocks.plan = {
    list: async () => [entry("today"), { ...entry("tomorrow"), day: tomorrow, recipe: { ...curry, title: "Tomorrow curry" } }],
  };
  await act(async () => {
    tree = create(createElement(PlanView));
  });
  const dates = tree.root.findAllByProps({ accessibilityRole: "tab" });
  expect(dates).toHaveLength(7);
  expect(dates[0].props.accessibilityState).toEqual({ selected: true });
  expect(String(dates[0].props.accessibilityLabel)).toContain("1 planned meal");
  expect(JSON.stringify(dates[0].props.accessibilityLabel)).toContain("1 planned meal");
  expect(shown()).toContain("•");
  await act(async () => {
    (dates[1].props.onPress as () => void)();
  });
  expect(shown()).toContain("Tomorrow curry");
  expect(tree.root.findAllByProps({ accessibilityRole: "tab" })[1].props.accessibilityState).toEqual({ selected: true });
  await press("Next week");
  expect(tree.root.findAllByProps({ accessibilityRole: "tab" })).toHaveLength(7);
  await press("Previous week");
  expect(shown()).toContain("Curry");
});

it("removes a planned meal with Undo, and offers a separate recipe swap and day move", async () => {
  const { create_meal_plan } = await import("../src/planner/mealPlan");
  const plan = create_meal_plan(memory(), "alice");
  await plan.add({ day: today, meal: "dinner" }, { kind: "meal", recipe: curry });
  mocks.plan = plan;
  await act(async () => {
    tree = create(createElement(PlanView));
  });
  // Plan removal is a visible button, while shopping deletion is a row accessibility action.
  const remove = by_label("Remove Curry from Dinner");
  await act(async () => {
    (remove.props.onPress as () => void)();
  });
  expect(await plan.list()).toEqual([]);
  await press("Undo removing Curry");
  expect(await plan.list()).toHaveLength(1);
  expect(by_label("Move Curry")).toBeTruthy();
  await press("Swap Curry");
  const picker = tree.root.findAllByProps({ title: "Add to Dinner, Today" })[0];
  await act(async () => {
    (picker.props.on_pick as (c: unknown) => void)({ kind: "meal", recipe: { ...curry, title: "New curry" } });
  });
  expect((await plan.list())[0].recipe.title).toBe("New curry");
});

it("a failed swap cannot replace the old target when Add is used afterward", async () => {
  const { create_meal_plan } = await import("../src/planner/mealPlan");
  const plan = create_meal_plan(memory(), "alice");
  const soup = { kind: "meal" as const, recipe: { ...curry, title: "Soup" } };
  await plan.add({ day: today, meal: "dinner" }, { kind: "meal", recipe: curry });
  await plan.add({ day: today, meal: "dinner" }, soup);
  mocks.plan = plan;
  await act(async () => {
    tree = create(createElement(PlanView));
  });
  await press("Swap Curry");
  const picker = () => tree.root.findAllByProps({ title: "Add to Dinner, Today" })[0];
  await act(async () => {
    (picker().props.on_pick as (c: unknown) => void)(soup);
  });
  expect(shown()).toContain("already planned for this meal");
  await press("Add a recipe to Lunch, Today");
  const lunch = tree.root.findAllByProps({ title: "Add to Lunch, Today" })[0];
  await act(async () => {
    (lunch.props.on_pick as (c: unknown) => void)({ kind: "meal", recipe: { ...curry, title: "Salad" } });
  });
  const entries = await plan.list();
  expect(entries.filter((e) => e.meal === "dinner").map((e) => e.recipe.title)).toEqual(["Curry", "Soup"]);
  expect(entries.find((e) => e.meal === "lunch")?.recipe.title).toBe("Salad");
});

it("lifts Change item above the keyboard while it is open", async () => {
  await shopping.add_item("rice");
  await act(async () => {
    tree = create(createElement(ShoppingView));
  });
  await press("Edit rice");
  await act(async () => mocks.keyboard.get("keyboardWillShow")?.({ endCoordinates: { height: 291 } }));
  const [sheet] = tree.root.findAllByProps({ accessibilityViewIsModal: true });
  const { paddingBottom } = Object.assign({}, ...(sheet.props.style as object[])) as { paddingBottom: number };
  expect(paddingBottom).toBeGreaterThanOrEqual(291);
});
