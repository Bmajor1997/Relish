// The family switcher under a recipe's title: the family's name and size, a chip per version with its short name,
// the one on screen selected (and not tappable), and a tap on another opening that recipe. Nothing for a recipe that
// isn't in a family.
import { createRequire } from "node:module";
import { createElement, type ReactElement } from "react";
import { expect, it, vi } from "vitest";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; toJSON: () => unknown };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView" }));
vi.mock("../src/ui/theme", () => ({ useTheme: () => ({ colors: {}, type: {} }) }));
const { FamilySwitcher } = await import("../src/recipes/FamilySwitcher");

const text_of = (node: Instance | string): string => (typeof node === "string" ? node : node.children.map((c) => text_of(c)).join(""));
const render = async (bundled_id: string | undefined, on_open = vi.fn()) => {
  let tree!: Rendered;
  await act(async () => {
    tree = create(createElement(FamilySwitcher, { bundled_id, on_open }));
  });
  return { tree, on_open };
};
const chips = (tree: Rendered) => tree.root.findAll((i) => i.type === "Pressable");

it("shows the family with a chip per version, the current one selected", async () => {
  const { tree } = await render("tommy-s-margarita");
  expect(text_of(tree.root.findAll((i) => i.type === "Text" && i.props.accessibilityRole === "header")[0])).toBe("MARGARITAS · 4");
  expect(chips(tree).map((c) => text_of(c))).toEqual(["Classic", "Tommy's", "Grand", "Mango Chile"]);
  const current = chips(tree)[1];
  expect(current.props.accessibilityState).toEqual({ selected: true });
  expect(current.props.disabled).toBe(true);
  expect(current.props.accessibilityLabel).toBe("Tommy's Margarita, showing now");
  expect(chips(tree)[2].props.accessibilityLabel).toBe("Open Grand Margarita");
  // A row to swipe through, for long families.
  expect(tree.root.findAll((i) => i.type === "ScrollView" && i.props.horizontal === true)).toHaveLength(1);
});

it("opens another version when its chip is tapped", async () => {
  const { tree, on_open } = await render("margarita");
  await act(async () => (chips(tree)[2].props.onPress as () => void)());
  expect(on_open).toHaveBeenCalledWith(expect.objectContaining({ id: "grand-margarita", name: "Grand Margarita" }));
});

it("shows nothing for a recipe without a family, or one not from the collection", async () => {
  for (const id of ["mojito", "cheeseburger", undefined, "not-a-recipe"]) {
    const { tree } = await render(id);
    expect(tree.toJSON(), String(id)).toBeNull();
  }
});
