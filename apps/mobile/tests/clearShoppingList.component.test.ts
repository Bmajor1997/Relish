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
  // Android's back button: the handlers listening now, newest last.
  back: [] as (() => boolean)[],
  // Cleanups of the screen's focus effects, run when the screen is left (another tab is opened).
  leave: [] as (() => void)[],
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  // Like the real one, each focus effect's cleanup runs when the screen loses focus (`leave` below), not only on unmount.
  const useFocusEffect = (fn: () => void | (() => void)) =>
    useEffect(() => {
      const cleanup = fn();
      if (cleanup) mocks.leave.push(cleanup);
      return () => {
        if (cleanup && mocks.leave.includes(cleanup)) {
          mocks.leave = mocks.leave.filter((c) => c !== cleanup);
          cleanup();
        }
      };
    }, [fn]);
  return { useFocusEffect, useLocalSearchParams: () => ({}), router: { push: vi.fn() } };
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
  Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
  ActivityIndicator: "Spinner",
  Share: { share: vi.fn() },
  StyleSheet: { create: (v: unknown) => v },
  BackHandler: {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- React Native's own method name
    addEventListener: (_: string, handler: () => boolean) => {
      mocks.back.push(handler);
      return { remove: () => void (mocks.back = mocks.back.filter((h) => h !== handler)) };
    },
  },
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
vi.mock("../src/paywall/usePremium", () => ({ usePremium: () => ({ premium: true, require_premium: async () => true }) }));
vi.mock("../src/AppContext", () => ({
  useApp: () => ({ shopping: mocks.shopping, saved: mocks.saved, pantry: mocks.pantry }),
}));
vi.mock("../src/planner/RecipePreview", () => ({ RecipePreview: () => null }));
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
const button = (label: string) => tree.root.findAllByProps({ label })[0] ?? tree.root.findAllByProps({ accessibilityLabel: label })[0];
const press = async (label: string) => {
  if (label === "Clear the list" && !button(label))
    await act(async () => {
      (button("Shopping list actions").props.onPress as () => void)();
    });
  await act(async () => {
    await (button(label).props.onPress as () => Promise<void> | void)();
  });
};
const render = async (initial_note?: string) =>
  act(async () => {
    tree = create(createElement(ShoppingView as (props: { initial_note?: string | null }) => ReactElement, { initial_note }));
  });

beforeEach(async () => {
  mocks.back = [];
  mocks.leave = [];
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
  expect(button("Reset planned meal additions")).toBeUndefined();
  expect((await list.add_planned([{ id: "p1", recipe: meal as never }])).added).toBe(0);
  await press("Shopping list actions");
  expect(shown()).toContain("prevent duplicate ingredients");
  await press("Reset planned meal additions");
  expect(await list.planned_meals()).toBe(0);
  expect(button("Reset planned meal additions")).toBeUndefined();
  expect(shown()).toContain("You can add ingredients from Meal plan again");
  expect((await list.add_planned([{ id: "p1", recipe: meal as never }])).added).toBe(1);
});

it("an empty list with no planned meals remembered doesn't offer it", async () => {
  mocks.shopping = create_shopping_list(memory(), "alice");
  await render();
  expect(button("Reset planned meal additions")).toBeUndefined();
});

// Found on the emulator, 2026-11-30: after clearing, the planner's note was still shown over the empty list.
it("replaces the planner's note when the list is cleared", async () => {
  await render("This week's recipes are already on your list.");
  expect(shown()).toContain("already on your list");
  await press("Clear the list");
  await press("Yes, clear the list");
  expect(shown()).not.toContain("already on your list");
  expect(shown()).toContain("Cleared your shopping list.");
});

// Found on the emulator: Back left the Kitchen tab with the question still open, and it was still open on return.
it("lets Android's back button close the question, without clearing anything", async () => {
  await render();
  await press("Clear the list");
  expect(mocks.back).toHaveLength(1);
  let handled = false;
  await act(async () => {
    handled = mocks.back[mocks.back.length - 1]();
  });
  expect(handled).toBe(true);
  expect(shown()).not.toContain("Yes, clear the list");
  expect(shown()).toContain("milk");
  expect(mocks.back).toHaveLength(0);
});

it("closes the question when the list is left, so it isn't waiting on return", async () => {
  await render();
  await press("Clear the list");
  // The Kitchen tab stays loaded when Home is opened: the screen loses focus but isn't unmounted.
  await act(async () => {
    const cleanups = mocks.leave;
    mocks.leave = [];
    cleanups.forEach((c) => c());
  });
  expect(shown()).not.toContain("Yes, clear the list");
  expect(shown()).toContain("eggs");
  expect(mocks.back).toHaveLength(0);
});
