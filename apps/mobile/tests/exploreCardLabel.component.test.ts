// Explore's cards show "Vegetable-forward" under the photo for qualifying meals, before anything is opened: never on
// a drink or a meal that doesn't qualify, once for screen readers, and from the version a Premium vegan will open.
// The "Vegetable-forward meals" filter, search and Meals/Cocktails chips keep working.
import { createRequire } from "node:module";
import { createElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import type { CollectionDish } from "../src/recipes/collectionPhotos";

type Instance = {
  type: unknown;
  props: Record<string, unknown>;
  children: (Instance | string)[];
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's own method name
  findAll: (f: (i: Instance) => boolean) => Instance[];
};
type Rendered = { root: Instance; unmount: () => void };
const { act, create } = createRequire(import.meta.url)("react-test-renderer") as {
  act: (fn: () => void | Promise<void>) => Promise<void>;
  create: (node: ReactElement) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  photos_left: 3 as number | null,
  diets: [] as string[],
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), setParams: vi.fn() },
  useLocalSearchParams: () => mocks.params,
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: CollectionDish[] };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    TextInput: "TextInput",
    Image: "Image",
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
    useWindowDimensions: () => ({ width: 320, height: 568 }),
    FlatList: (p: ListProps) => {
      const render_item = p["renderItem"] as (x: { item: CollectionDish }) => ReactNode;
      return h("List", null, ...p.data.map((item) => h("Row", { key: item.id, id: item.id }, render_item({ item }))));
    },
  };
});
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  Chip: (props: { label: string }) => createElement("Chip", props),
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

beforeEach(() => {
  mocks.params = {};
  mocks.photos_left = 3;
  mocks.diets = [];
});

it("shows the label on a qualifying meal's card before it is opened, and not on others", async () => {
  await render();
  expect(has_label("chana-masala")).toBe(true);
  expect(text_of(row("chana-masala"))).toContain("Vegetable-​forward");
  for (const id of ["ropa-vieja", "fish-and-chips", "old-fashioned", "mojito"]) expect(has_label(id), id).toBe(false);
  tree.unmount();
});

it("says the label once in the card's spoken label, and the label itself is hidden from screen readers", async () => {
  await render();
  const spoken = card("chana-masala").props.accessibilityLabel as string;
  expect(spoken).toBe("Open Chana masala recipe, meal, vegetable-forward");
  expect(spoken.match(/vegetable-forward/gi)).toHaveLength(1);
  const pill = row("chana-masala").findAll((i) => i.props.testID === "card-label")[0];
  expect(pill.props.accessibilityElementsHidden).toBe(true);
  expect(card("old-fashioned").props.accessibilityLabel).toBe("Open Old Fashioned recipe, cocktail");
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

it("keeps search, the Meals/Cocktails chips and the Vegetable-forward meals filter working", async () => {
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
