// Explore's cards show "Plant-packed" under the photo for qualifying meals, before anything is opened: never on
// a drink or a meal that doesn't qualify, once for screen readers, and from the version a Premium vegan will open.
// The "Plant-packed meals" filter, search and Meals/Cocktails chips keep working.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ExploreResult } from "../src/recipes/exploreCatalog";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; unmount: () => void; update: (node: ReactElement) => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  photos_left: 3 as number | null,
  diets: [] as string[],
  width: 320,
  font_scale: 1,
}));
const router_push = vi.hoisted(() => vi.fn());
vi.mock("expo-router", () => ({
  router: { push: router_push, setParams: vi.fn() },
  useLocalSearchParams: () => mocks.params,
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: ExploreResult[] };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    TextInput: "TextInput",
    Image: "Image",
    ScrollView: "ScrollView",
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
    useWindowDimensions: () => ({ width: mocks.width, height: 568, fontScale: mocks.font_scale }),
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: ExploreResult }) => ReactNode;
      return h(
        "List",
        { columns: p.numColumns },
        p.ListHeaderComponent as ReactNode,
        ...(p.data.length
          ? p.data.map((item) => h("Row", { key: item.dish.id, id: item.dish.id }, render_item({ item })))
          : [p.ListEmptyComponent as ReactNode]),
      );
    },
  };
});
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  Chip: (props: { label: string }) => createElement("Chip", props),
  Button: (props: { label: string }) => createElement("Button", props),
}));
vi.mock("../src/AppContext", () => ({ useApp: () => ({ api: {}, set_current: vi.fn() }) }));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ photosLeft: mocks.photos_left }) }));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ({ values: { diets: mocks.diets } }) }));
const { default: ExploreScreen } = await import("../src/app/(tabs)/explore");

let tree: Rendered;
const render = async () =>
  act(async () => {
    tree = create(createElement(ExploreScreen));
  });
const text_of = (node: Instance | string): string => (typeof node === "string" ? node : node.children.map((c) => text_of(c)).join(""));
const row = (id: string) => tree.root.findAll((i) => i.type === "Row" && i.props.id === id)[0];
const card = (id: string) => row(id).findAll((i) => i.type === "Pressable")[0];
const has_label = (id: string) => row(id).findAll((i) => i.props.testID === "card-label").length === 1;
const search = async (text: string) =>
  act(async () => {
    (tree.root.findAll((i) => i.type === "TextInput")[0].props.onChangeText as (t: string) => void)(text);
  });

const tap_chip = async (label: string) =>
  act(async () => {
    const chip = tree.root.findAll((i) => i.type === "Chip" && i.props.label === label)[0];
    expect(chip, label).toBeDefined();
    (chip.props.onPress as () => void)();
  });
const tap_action = async (label: string) =>
  act(async () => {
    const button = tree.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === label)[0];
    expect(button, label).toBeDefined();
    (button.props.onPress as () => void)();
  });
const row_ids = () => tree.root.findAll((i) => i.type === "Row").map((r) => r.props.id);

beforeEach(() => {
  mocks.params = {};
  mocks.photos_left = 3;
  mocks.diets = [];
  mocks.width = 320;
  mocks.font_scale = 1;
});

it("shows the label on a qualifying meal's card before it is opened, and not on others", async () => {
  await render();
  expect(has_label("chana-masala")).toBe(true);
  expect(text_of(row("chana-masala"))).toContain("Plant-​packed");
  for (const id of ["ropa-vieja", "fish-and-chips", "old-fashioned", "mojito"]) expect(has_label(id), id).toBe(false);
  tree.unmount();
});

it("says the label once in the card's spoken label, and the label itself is hidden from screen readers", async () => {
  await render();
  const spoken = card("chana-masala").props.accessibilityLabel as string;
  expect(spoken).toBe("Open Chana masala recipe, meal, Total 45 min, plant-packed");
  expect(spoken.match(/plant-packed/gi)).toHaveLength(1);
  const pill = row("chana-masala").findAll((i) => i.props.testID === "card-label")[0];
  expect(pill.props.accessibilityElementsHidden).toBe(true);
  expect(card("old-fashioned").props.accessibilityLabel).toBe("Open Old Fashioned recipe, cocktail, Total 3 min");
  tree.unmount();
});

it("labels a Premium vegan's card from the vegan version that opens", async () => {
  await render();
  expect(has_label("ropa-vieja")).toBe(false);
  tree.unmount();
  mocks.photos_left = null; // a subscriber
  mocks.diets = ["vegan"];
  await render();
  expect(has_label("ropa-vieja")).toBe(true);
  tree.unmount();
  // A free account with the same diet opens the regular recipe, so its card has no label.
  mocks.photos_left = 3;
  await render();
  expect(has_label("ropa-vieja")).toBe(false);
  tree.unmount();
});

it("keeps search, the Meals/Cocktails chips and the Plant-packed meals filter working", async () => {
  mocks.params = { shelf: "vegetable-forward" };
  await render();
  const rows = tree.root.findAll((i) => i.type === "Row");
  expect(rows.length).toBeGreaterThan(30);
  for (const r of rows)
    expect(
      r.findAll((i) => i.props.testID === "card-label"),
      String(r.props.id),
    ).toHaveLength(1);
  await search("chana");
  expect(tree.root.findAll((i) => i.type === "Row").map((r) => r.props.id)).toEqual(["chana-masala"]);
  tree.unmount();

  mocks.params = {};
  await render();
  const cocktails = tree.root.findAll((i) => i.type === "Chip" && i.props.label === "Cocktails")[0];
  await act(async () => (cocktails.props.onPress as () => void)());
  expect(tree.root.findAll((i) => i.props.testID === "card-label")).toHaveLength(0);
  tree.unmount();
});

it("keeps PR 128's rounded search count and shows exact result counts and times", async () => {
  await render();
  expect(tree.root.findAll((i) => i.type === "TextInput")[0].props.placeholder).toBe("Search by recipe or ingredient");
  expect(tree.root.findAll((i) => i.type === "Text" && i.props.accessibilityLiveRegion === "polite").map(text_of)).toContain("800 recipes");
  await tap_chip("Meals");
  expect(row_ids()).toHaveLength(394);
  expect(text_of(row("chana-masala"))).toContain("Total 45 min");
  expect(text_of(row("chana-masala"))).not.toContain("Meal ·");
  tree.unmount();
});

it("combines meal filters and clears them on an explicit kind change", async () => {
  await render();
  await tap_chip("Meals");
  await tap_chip("30 min or less");
  await tap_chip("Plant-packed");
  expect(row_ids().length).toBeGreaterThan(0);
  expect(row_ids()).not.toContain("chana-masala");
  expect(row_ids()).not.toContain("old-fashioned");
  const narrowed = row_ids();
  await tap_chip("Meals");
  expect(row_ids()).toEqual(narrowed);
  await tap_chip("Cocktails");
  expect(row_ids()).toHaveLength(406);
  await tap_chip("Gin");
  expect(row_ids()).toContain("negroni");
  expect(row_ids()).not.toContain("margarita");
  tree.unmount();
});

it("finds ingredients, explains empty results and offers recovery without discarding search", async () => {
  await render();
  await tap_chip("Meals");
  await search("Cointreau");
  expect(row_ids()).toHaveLength(0);
  expect(
    tree.root
      .findAll((i) => i.type === "Text")
      .map(text_of)
      .join(" "),
  ).toContain("Active filters: Meals");
  await tap_chip("Search all recipes");
  expect(row_ids()).toHaveLength(17);
  expect(text_of(row("margarita"))).toContain("Ingredient match");
  // Screen readers hear why it matched, as sighted people see it.
  expect(card("margarita").props.accessibilityLabel).toMatch(/matched by ingredient/);
  expect(tree.root.findAll((i) => i.type === "TextInput")[0].props.value).toBe("Cointreau");
  await tap_action("Clear search");
  expect(row_ids()).toHaveLength(800);
  tree.unmount();
});

it("opens collections directly and resets to the complete catalog with Clear all", async () => {
  await render();
  await tap_chip("Classic cocktails");
  expect(row_ids()).toContain("martini");
  expect(row_ids()).not.toContain("chana-masala");
  await tap_action("Sort recipes: A–Z");
  await tap_chip("Quickest");
  expect(tree.root.findAll((i) => i.type === "Pressable" && i.props.accessibilityLabel === "Sort recipes: Quickest")).toHaveLength(1);
  await search("gin");
  await tap_action("Clear search and all filters");
  expect(row_ids()).toHaveLength(800);
  expect(tree.root.findAll((i) => i.type === "TextInput")[0].props.value).toBe("");
  tree.unmount();
});

it("distinguishes alcohol-free recipes from options and helps recover when no originals exist", async () => {
  await render();
  await tap_chip("Cocktails");
  await tap_chip("Alcohol-free");
  expect(row_ids()).toHaveLength(0);
  await tap_chip("Show cocktails with alcohol-free versions");
  expect(row_ids()).toHaveLength(281);
  expect(
    tree.root
      .findAll((i) => i.type === "Text")
      .map(text_of)
      .join(" "),
  ).toContain("Open a cocktail and choose its alcohol-free version");
  tree.unmount();
});

it("switches to one column for narrow screens and larger accessibility text", async () => {
  mocks.width = 411;
  await render();
  expect(tree.root.findAll((i) => i.type === "List")[0].props.columns).toBe(2);
  await act(async () => {
    mocks.font_scale = 1.8;
    // A state change makes the renderer read the new device setting.
    (tree.root.findAll((i) => i.type === "TextInput")[0].props.onChangeText as (t: string) => void)("chana");
  });
  expect(tree.root.findAll((i) => i.type === "List")[0].props.columns).toBe(1);
  expect(has_label("chana-masala")).toBe(true);
  tree.unmount();
});

it("selected filter chips give screen readers their name, not a ×, and are marked removable", async () => {
  await render();
  await tap_chip("Meals");
  for (const name of ["30 min or less", "Plant-packed", "Vegetarian"]) await tap_chip(name);
  await tap_chip("Classic cocktails");
  await tap_chip("Cocktails");
  await tap_chip("Gin");
  await tap_chip("Alcoholic");
  const chips = tree.root.findAll((i) => i.type === "Chip");
  const selected = chips.filter((c) => c.props.selected);
  expect(selected.length).toBeGreaterThanOrEqual(3);
  for (const c of chips) expect(String(c.props.label), String(c.props.label)).not.toContain("×");
  for (const c of selected.filter((c) => !["All", "Meals", "Cocktails"].includes(String(c.props.label))))
    expect(c.props.removable, String(c.props.label)).toBe(true);
  tree.unmount();
});

it("a second See all of the same row starts afresh; coming back by the tab keeps the filters", async () => {
  const selected = () =>
    tree.root
      .findAll((i) => i.type === "Chip" && Boolean(i.props.selected))
      .map((c) => String(c.props.label))
      .sort();
  const query = () => tree.root.findAll((i) => i.type === "TextInput")[0].props.value;
  const show = async () => act(async () => tree.update(createElement(ExploreScreen)));
  mocks.params = { shelf: "quick", open: "1" };
  await render();
  expect(selected()).toEqual(["30 minutes or less", "Meals"]);
  await tap_chip("Plant-packed");
  await search("lentil");
  // Back to Explore by the tab bar: the same link, so the person's filters and search stay.
  await show();
  expect(selected()).toEqual(["30 minutes or less", "Meals", "Plant-packed"]);
  expect(query()).toBe("lentil");
  // Home's See all again, for the same row: it opens that row afresh.
  mocks.params = { shelf: "quick", open: "2" };
  await show();
  expect(selected()).toEqual(["30 minutes or less", "Meals"]);
  expect(query()).toBe("");
  // Another row: only that row.
  await tap_chip("Vegetarian");
  mocks.params = { shelf: "brunch", open: "3" };
  await show();
  expect(selected()).toContain("Brunch");
  expect(selected()).not.toContain("Vegetarian");
  expect(selected()).not.toContain("30 minutes or less");
  mocks.params = {};
  tree.unmount();
});

it("offers Create a recipe in the header and when a search finds nothing, carrying the search and kind over", async () => {
  await render();
  const header = tree.root.findAll((i) => i.props.accessibilityLabel === "Create a recipe")[0];
  await act(async () => (header.props.onPress as () => void)());
  expect(router_push).toHaveBeenLastCalledWith({ pathname: "/create", params: {} });
  await tap_chip("Cocktails");
  await search("smoky pineapple fizz thing");
  expect(row_ids()).toHaveLength(0);
  const button = tree.root.findAll((i) => i.type === "Button" && i.props.label === "Create a recipe")[0];
  await act(async () => (button.props.onPress as () => void)());
  expect(router_push).toHaveBeenLastCalledWith({
    pathname: "/create",
    params: { describe: "smoky pineapple fizz thing", kind: "cocktail" },
  });
  tree.unmount();
});
