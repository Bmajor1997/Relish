// "Clear the list" asks first: Cancel leaves the list as it was, "Yes, clear the list" empties it, and an empty list
// offers nothing to clear. An empty list that still remembers planned meals offers to let them be added again.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { create_shopping_list } from "../src/planner/shoppingList";

type Instance = { props: Record<string, unknown>; findAllByProps: (p: Record<string, unknown>) => Instance[] };
type Rendered = { root: Instance; toJSON: () => unknown; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  shopping: null as unknown,
  // The same objects every render, as the app's context gives them.
  saved: { list: async () => [] },
  pantry: { list: async () => [] },
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return { useFocusEffect: (fn: () => void) => useEffect(fn, [fn]), useLocalSearchParams: () => ({}), router: { push: vi.fn() } };
});
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  ScrollView: "ScrollView",
  TextInput: "TextInput",
  Modal: "Modal",
  ActivityIndicator: "Spinner",
  Share: { share: vi.fn() },
  StyleSheet: { create: (v: unknown) => v },
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  Button: (props: { label: string }) => createElement("Button", props),
  Notice: (props: { children: string }) => createElement("Notice", null, props.children),
  Chip: (props: { label: string }) => createElement("Chip", props),
}));
vi.mock("../src/planner/RecipePicker", () => ({ RecipePicker: () => null }));
vi.mock("../src/AppContext", () => ({
  useApp: () => ({ shopping: mocks.shopping, saved: mocks.saved, pantry: mocks.pantry }),
}));
const { ShoppingView } = await import("../src/planner/ShoppingView");

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let tree: Rendered;
const shown = () => JSON.stringify(tree.toJSON());
const button = (label: string) => tree.root.findAllByProps({ label })[0];
const press = async (label: string) =>
  act(async () => {
    await (button(label).props.onPress as () => Promise<void> | void)();
  });
const render = async () =>
  act(async () => {
    tree = create(createElement(ShoppingView));
  });

beforeEach(async () => {
  const list = create_shopping_list(memory(), "alice");
  await list.add_item("milk");
  await list.add_item("eggs");
  mocks.shopping = list;
});

it("asks before clearing, and Cancel leaves every item", async () => {
  await render();
  await press("Clear the list");
  expect(shown()).toContain("Remove all 2 items from your shopping list");
  expect(button("Yes, clear the list")).toBeTruthy();
  await press("Cancel");
  expect(button("Yes, clear the list")).toBeUndefined();
  expect(shown()).toContain("milk");
  expect(shown()).toContain("eggs");
  expect(await (mocks.shopping as ReturnType<typeof create_shopping_list>).list()).toHaveLength(2);
});

it("clears only after 'Yes, clear the list'", async () => {
  await render();
  await press("Clear the list");
  expect(await (mocks.shopping as ReturnType<typeof create_shopping_list>).list()).toHaveLength(2);
  await press("Yes, clear the list");
  expect(await (mocks.shopping as ReturnType<typeof create_shopping_list>).list()).toEqual([]);
  expect(shown()).toContain("Your list is empty");
  expect(button("Clear the list")).toBeUndefined();
});

it("offers nothing to clear on an empty list", async () => {
  mocks.shopping = create_shopping_list(memory(), "alice");
  await render();
  expect(button("Clear the list")).toBeUndefined();
  expect(shown()).toContain("Your list is empty");
});

it("an empty list that remembers planned meals offers to let them be added again", async () => {
  const list = create_shopping_list(memory(), "alice");
  const meal = { title: "Rice bowl", servings: 1, ingredients: [{ amount: "1", unit: "cup", item: "rice" }] };
  await list.add_planned([{ id: "p1", recipe: meal as never }]);
  for (const i of await list.list()) await list.toggle(i.id);
  await list.clear_checked();
  mocks.shopping = list;
  await render();
  expect(shown()).toContain("1 planned meal was added before");
  await press("Let planned meals be added again");
  expect(await list.planned_meals()).toBe(0);
  expect(button("Let planned meals be added again")).toBeUndefined();
  expect(shown()).toContain("now adds every planned meal again");
  expect((await list.add_planned([{ id: "p1", recipe: meal as never }])).added).toBe(1);
});

it("an empty list with no planned meals remembered doesn't offer it", async () => {
  mocks.shopping = create_shopping_list(memory(), "alice");
  await render();
  expect(button("Let planned meals be added again")).toBeUndefined();
});
