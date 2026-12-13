// The recipe picker (Plan's "Add a dinner", the List's "Add from a saved recipe") rises above the keyboard while you
// search. On Android it is drawn edge to edge, so its window doesn't shrink for the keyboard, and the whole sheet used to
// sit hidden behind it (found on the emulator, 2026-11-30). Search, choosing and closing still work.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import type { Candidate } from "../src/planner/pantryMatch";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  parent: Instance | null;
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: Candidate[] };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    TextInput: "TextInput",
    Modal: "Modal",
    Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
    KeyboardAvoidingView: "KeyboardAvoidingView",
    StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: Candidate }) => ReactNode;
      return h(
        "List",
        { style: p["style"], keyboardShouldPersistTaps: p["keyboardShouldPersistTaps"] },
        ...(p.data.length ? p.data.map((item) => render_item({ item })) : [p["ListEmptyComponent"] as ReactNode]),
      );
    },
  };
});
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  useThemedStyles: (f: (c: object) => unknown) => f({}),
  Button: (props: { label: string }) => createElement("Button", props),
  Chip: (props: { label: string }) => createElement("Chip", props),
}));
const recipe = (title: string) => ({
  title,
  description: "",
  servings: 4,
  prep_minutes: 5,
  cook_minutes: 10,
  ingredients: [],
  steps: [],
  allergens: [],
  cocktail: null,
  note: "",
});
vi.mock("../src/planner/candidates", () => ({
  library_candidates: () => [
    { kind: "meal", recipe: recipe("Chana Masala"), bundled_id: "chana-masala" },
    { kind: "cocktail", recipe: recipe("Margarita"), bundled_id: "margarita" },
  ],
  saved_candidates: () => [],
}));
const { RecipePicker } = await import("../src/planner/RecipePicker");

const render = async (on_pick = vi.fn(), on_close = vi.fn()) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(RecipePicker, { title: "Add to Dinner, Today", items: [], on_pick, on_close }));
  });
  return { tree, on_pick, on_close };
};
const ancestors = (i: Instance) => {
  const out: Instance[] = [];
  for (let p = i.parent; p; p = p.parent) out.push(p);
  return out;
};

it("keeps the search box, results and Cancel above the keyboard", async () => {
  const { tree } = await render();
  const avoid = tree.root.findAll((i) => i.type === "KeyboardAvoidingView");
  expect(avoid).toHaveLength(1);
  expect(avoid[0].props.behavior).toBe("padding");
  expect(ancestors(avoid[0]).some((a) => a.type === "Modal")).toBe(true);
  for (const part of ["TextInput", "List", "Button"]) {
    const found = tree.root.findAll((i) => i.type === part)[0];
    expect(ancestors(found), part).toContain(avoid[0]);
  }
  // The results give up room first on a short screen, so the search box and Cancel stay on it.
  expect(tree.root.findAll((i) => i.type === "List")[0].props.style).toMatchObject({ maxHeight: 340, flexShrink: 1 });
  tree.unmount();
});

it("still searches, chooses and closes", async () => {
  const { tree, on_pick, on_close } = await render();
  await act(async () => (tree.root.findAll((i) => i.type === "TextInput")[0].props.onChangeText as (t: string) => void)("chana"));
  const choices = tree.root.findAll((i) => i.type === "Pressable" && String(i.props.accessibilityLabel).startsWith("Choose "));
  expect(choices.map((c) => c.props.accessibilityLabel)).toEqual(["Choose Chana Masala"]);
  await act(async () => (choices[0].props.onPress as () => void)());
  expect(on_pick).toHaveBeenCalledWith(expect.objectContaining({ bundled_id: "chana-masala" }));
  await act(async () => (tree.root.findAll((i) => i.type === "Button")[0].props.onPress as () => void)());
  expect(on_close).toHaveBeenCalledTimes(1);
  await act(async () => (tree.root.findAll((i) => i.type === "Modal")[0].props.onRequestClose as () => void)());
  expect(on_close).toHaveBeenCalledTimes(2);
  tree.unmount();
});

it("a result can be chosen with one tap while the keyboard is up: nothing between the pop-up and it swallows the tap", async () => {
  const { tree, on_pick } = await render();
  await act(async () => (tree.root.findAll((i) => i.type === "TextInput")[0].props.onChangeText as (t: string) => void)("marg"));
  const result = tree.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Choose Margarita")[0];
  expect(result).toBeDefined();
  // Every scrolling container between the Modal (its own window) and the result lets a tap through to the result.
  const containers = ancestors(result).filter((a) => ["List", "ScrollView"].includes(String(a.type)));
  expect(containers.length).toBeGreaterThan(0);
  for (const c of containers) expect(["handled", "always"]).toContain(c.props.keyboardShouldPersistTaps);
  expect(ancestors(result).some((a) => a.type === "Modal")).toBe(true);
  await act(async () => (result.props.onPress as () => void)());
  expect(on_pick).toHaveBeenCalledTimes(1);
  expect(on_pick).toHaveBeenCalledWith(expect.objectContaining({ bundled_id: "margarita" }));
  tree.unmount();
});
