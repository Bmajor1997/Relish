import { motion_mock } from "./motionControl";
// Explore's cards show "Plant-packed" under the photo for qualifying meals, before anything is opened: never on
// a drink or a meal that doesn't qualify, once for screen readers, and from the version a Premium vegan will open.
// The "Plant-packed meals" filter, search and Meals/Cocktails chips keep working.
import { createRequire } from "node:module";
import { createElement, useEffect, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SavedRecipes } from "../src/saved/savedRecipes";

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
  create: (
    node: ReactElement,
    options?: { createNodeMock: (node: { type: unknown; props: Record<string, unknown> }) => unknown },
  ) => Rendered;
};
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const mocks = vi.hoisted(() => ({
  saved: undefined as unknown as SavedRecipes,
  current: vi.fn(),
  allowance: vi.fn(),
  storage: new Map<string, string>(),
  params: {} as Record<string, string>,
  photos_left: 3 as number | null | undefined,
  diets: [] as string[],
  width: 320,
  font_scale: 1,
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), setParams: vi.fn() },
  useLocalSearchParams: () => mocks.params,
  useFocusEffect: (effect: () => () => void) => useEffect(effect, [effect]),
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
vi.mock("react-native", async () => {
  const { createElement: h } = await import("react");
  type ListProps = Record<string, unknown> & { data: unknown[] };
  return {
    View: "View",
    Text: "Text",
    Pressable: "Pressable",
    TextInput: "TextInput",
    Image: "Image",
    ScrollView: "ScrollView",
    Modal: "Modal",
    StyleSheet: { create: (v: unknown) => v, absoluteFill: {} },
    useWindowDimensions: () => ({ width: mocks.width, height: 568, fontScale: mocks.font_scale }),
    FlatList: (p: ListProps) => {
      const key_extractor = p["keyExtractor"] as (item: unknown) => string;
      const render_item = p["renderItem"] as (x: { item: unknown }) => ReactNode;
      return h(
        "List",
        { horizontal: p.horizontal, initial: p.initialNumToRender, window: p.windowSize },
        p.ListHeaderComponent as ReactNode,
        ...(p.data.length
          ? p.data.map((item) => h("Row", { key: key_extractor(item) }, render_item({ item })))
          : [p.ListEmptyComponent as ReactNode]),
      );
    },
  };
});
vi.mock("../src/ui/theme", () => ({
  useTheme: () => ({ colors: {}, type: {} }),
  Chip: (props: { label: string }) => createElement("Chip", props),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => mocks.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      mocks.storage.set(key, value);
    },
    removeItem: async (key: string) => {
      mocks.storage.delete(key);
    },
  },
}));
vi.mock("../src/AppContext", () => ({
  // recipe_requests: opening a dish checks it is still the latest open, as the app's provider allows.
  useApp: () => ({
    api: { allowance: mocks.allowance },
    saved: mocks.saved,
    saved_sync: null,
    set_current: mocks.current,
    recipe_requests: { capture: () => () => true, invalidate: () => undefined },
  }),
}));
vi.mock("../src/camera/CameraProvider", () => ({ useCamera: () => ({ photosLeft: mocks.photos_left }) }));
vi.mock("../src/onboarding/OnboardingProvider", () => ({ useOnboarding: () => ({ values: { diets: mocks.diets } }) }));
const { create_saved_recipes } = await import("../src/saved/savedRecipes");
const { router } = await import("expo-router");
const { default: ExploreScreen } = await import("../src/app/(tabs)/explore");
const { OnboardingContext } = await import("../src/onboarding/onboardingContext");
const { DEFAULT_ONBOARDING } = await import("../src/onboarding/onboarding");
type HealthGoal = import("../src/health/goals").HealthGoal;

let tree: Rendered | undefined;
const render = async () =>
  act(async () => {
    tree = create(createElement(ExploreScreen), {
      createNodeMock: (node) =>
        node.type === "TextInput"
          ? {
              focus: () => {
                (node.props.onFocus as () => void)();
              },
              blur: () => {
                (node.props.onBlur as () => void)();
              },
            }
          : null,
    });
  });
const nodes = (predicate: (node: Instance) => boolean) => tree!.root.findAll(predicate);
const text_of = (node: Instance | string): string => (typeof node === "string" ? node : node.children.map(text_of).join(""));
const texts = () => nodes((node) => node.type === "Text").map(text_of);
const row = (id: string) => nodes((node) => node.type === "View" && node.props.testID === `explore-card-${id}`)[0];
const card = (id: string) => row(id).findAll((node) => node.type === "Pressable")[0];
const has_label = (id: string) => row(id).findAll((node) => node.props.testID === "card-label").length === 1;
const row_ids = () =>
  nodes((node) => node.type === "View" && String(node.props.testID).startsWith("explore-card-")).map((node) =>
    String(node.props.testID).replace("explore-card-", ""),
  );
const search = async (value: string) =>
  act(async () => {
    (nodes((node) => node.type === "TextInput")[0].props.onChangeText as (text: string) => void)(value);
  });
const tap = async (label: string) =>
  act(async () => {
    const node = nodes(
      (node) =>
        (node.type === "Chip" && node.props.label === label) ||
        (node.type === "Pressable" &&
          (node.props.accessibilityLabel === label || String(node.props.accessibilityLabel).startsWith(`${label}, tab,`))),
    )[0];
    expect(node, label).toBeDefined();
    await (node.props.onPress as () => void | Promise<void>)();
  });
const filters = () =>
  tap(
    nodes((node) => node.type === "Pressable" && String(node.props.accessibilityLabel).startsWith("Filters ·"))[0].props
      .accessibilityLabel as string,
  );
const focus = () =>
  act(async () => {
    (nodes((node) => node.type === "TextInput")[0].props.onFocus as () => void)();
  });
const show = () =>
  act(async () => {
    tree!.update(createElement(ExploreScreen));
  });
beforeEach(() => {
  mocks.params = {};
  mocks.photos_left = 3;
  mocks.diets = [];
  mocks.width = 320;
  mocks.font_scale = 1;
  mocks.storage.clear();
  mocks.current.mockClear();
  vi.mocked(router.push).mockClear();
  mocks.saved = create_saved_recipes(
    {
      getItem: async (key) => mocks.storage.get(key) ?? null,
      setItem: async (key, value) => {
        mocks.storage.set(key, value);
      },
      removeItem: async (key) => {
        mocks.storage.delete(key);
      },
    },
    "explore-test",
  );
});
afterEach(async () => {
  await act(async () => tree?.unmount());
  tree = undefined;
});

it("opens with curated rows and photo collections, with accessible See all and bounded horizontal lists", async () => {
  await render();
  expect(texts()).toContain("Collections");
  expect(row_ids().length).toBeLessThan(150);
  expect(nodes((node) => node.props.testID === "explore-grid-row")).toHaveLength(0);
  expect(nodes((node) => node.type === "List" && Boolean(node.props.horizontal)).every((node) => Number(node.props.initial) <= 3)).toBe(
    true,
  );
  await tap("See all Classic drinks");
  expect(row_ids()).toHaveLength(20);
  expect(row_ids()).toContain("martini");
  expect(row_ids()).not.toContain("chana-masala");
  await tap("All");
  expect(texts()).toContain("Collections");
});
it("shows Plant-packed once in spoken labels, quiet fixed-ratio covers, titles with two lines and total time", async () => {
  await render();
  await tap("Meals");
  expect(has_label("chana-masala")).toBe(true);
  expect(has_label("ropa-vieja")).toBe(false);
  expect(card("chana-masala").props.accessibilityLabel).toBe(
    "Chana masala, Meal, 45 min, 303 calories, plant-packed, fiber-rich, under 500 calories",
  );
  expect(row("chana-masala").findAll((node) => node.props.testID === "card-label")[0].props.accessibilityElementsHidden).toBe(true);
  expect(row("chana-masala").findAll((node) => node.type === "Text" && node.props.numberOfLines === 2)).toHaveLength(1);
  expect(text_of(row("chana-masala"))).toContain("Meal · 45 min");
  expect(text_of(row("chana-masala"))).not.toContain("Total");
});
it("shows at most two factual badges on a card, as words hidden from screen readers (the card says them)", async () => {
  await render();
  await tap("Meals");
  const badges = row("chana-masala").findAll((node) => node.props.testID === "card-badges")[0];
  expect(badges.props.accessibilityElementsHidden).toBe(true);
  expect(text_of(badges).replace(/​/g, "")).toContain("Fiber-rich");
  expect(text_of(badges)).toContain("Under 500 calories");
  for (const group of tree!.root.findAll((node) => node.props.testID === "card-badges"))
    expect(group.findAll((node) => node.type === "Text").length).toBeLessThanOrEqual(2);
});
it("labels and saves the Premium vegan version that opens; free accounts keep the regular version", async () => {
  mocks.photos_left = null;
  mocks.diets = ["vegan"];
  await render();
  await search("ropa vieja");
  expect(has_label("ropa-vieja")).toBe(true);
  await tap("Save Ropa Vieja");
  expect((await mocks.saved.list())[0].recipe.title).toMatch(/vegan/i);
  await act(async () => {
    (card("ropa-vieja").props.onPress as () => void)();
  });
  expect(mocks.current.mock.calls.at(-1)?.[0]).toMatchObject({ status: "ready", diet: "vegan" });
  mocks.photos_left = 3;
  await show();
  expect(has_label("ropa-vieja")).toBe(false);
});
it("keeps meal/drink counts, recipe opening and combined filters, resetting incompatible filters on kind changes", async () => {
  await render();
  await tap("Meals");
  expect(row_ids()).toHaveLength(393);
  await filters();
  await tap("30 min or less");
  await tap("Plant-packed");
  expect(row_ids().length).toBeGreaterThan(0);
  expect(row_ids()).not.toContain("chana-masala");
  expect(nodes((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Filters · 2")).toHaveLength(1);
  const count = row_ids().length;
  expect(texts()).toContain(`Show ${count} recipes`);
  await tap(`Show ${count} recipes`);
  await tap("Meals");
  expect(row_ids()).toHaveLength(count);
  await tap("Drinks");
  expect(row_ids()).toHaveLength(405);
  await filters();
  await tap("Gin");
  expect(row_ids()).toContain("negroni");
  expect(row_ids()).not.toContain("margarita");
  await tap("Clear all");
  expect(texts()).toContain("Collections");
  await tap("Show 798 recipes");
  expect(row_ids()).toHaveLength(798);
});
it("groups search by names and ingredients, hides empty headings and preserves the query when clearing filters", async () => {
  await render();
  await search("chicken");
  expect(texts()).toContain("Recipes named chicken");
  expect(texts()).toContain("Recipes that use chicken");
  await tap("Meals");
  await search("Cointreau");
  expect(row_ids()).toHaveLength(0);
  await tap("Search all recipes");
  expect(row_ids()).toHaveLength(17);
  expect(texts()).not.toContain("Recipes named Cointreau");
  expect(texts()).toContain("Recipes that use Cointreau");
  expect(card("margarita").props.accessibilityLabel).toContain("matched by ingredient");
  expect(nodes((node) => node.type === "TextInput")[0].props.value).toBe("Cointreau");
  expect(
    nodes((node) => node.type === "Text" && node.props.accessibilityLiveRegion === "polite" && text_of(node) === "17 recipes"),
  ).toHaveLength(1);
});
it("distinguishes alcohol-free originals from adaptations and provides recovery", async () => {
  await render();
  await tap("Drinks");
  await filters();
  await tap("Alcohol-free");
  await tap("Show 0 recipes");
  expect(row_ids()).toHaveLength(0);
  await tap("Show drinks with alcohol-free versions");
  expect(row_ids()).toHaveLength(281);
  expect(texts()).toContain("Open a drink and choose its alcohol-free version.");
});
it("offers spelling recovery and collection cards on no results", async () => {
  await render();
  await search("chiken");
  expect(row_ids()).toHaveLength(0);
  expect(texts()).toContain("No recipes found for “chiken”.");
  expect(texts()).toContain("Did you mean");
  expect(texts()).toContain("Browse collections");
  await tap("chicken");
  expect(row_ids().length).toBeGreaterThan(0);
});
it("offers suggestions while typing and recent/popular searches without writing on every key", async () => {
  await render();
  await focus();
  expect(texts()).toContain("Recent");
  expect(texts()).toContain("Popular");
  await search("chana");
  expect(texts()).toContain("Suggestions");
  expect(mocks.storage.size).toBe(0);
  await tap("Chana masala");
  expect(nodes((node) => node.type === "TextInput")[0].props.value).toBe("Chana masala");
  await tap("Clear search");
  await focus();
  expect(nodes((node) => node.type === "Chip" && node.props.label === "Chana masala")).toHaveLength(1);
  await tap("Clear recent searches");
  expect(nodes((node) => node.type === "Chip" && node.props.label === "Chana masala")).toHaveLength(0);
});
it("bookmarks save and unsave, guard double taps, and route to the existing paywall at the free Saved limit", async () => {
  await render();
  await search("chana");
  await tap("Save Chana masala");
  expect(await mocks.saved.list()).toHaveLength(1);
  await tap("Remove Chana masala from Saved");
  expect(await mocks.saved.list()).toHaveLength(0);
  for (const name of ["Chana masala", "Ropa Vieja", "Fish and chips"]) {
    await search(name);
    await tap(`Save ${name}`);
  }
  await search("Old Fashioned");
  await tap("Save Old Fashioned");
  expect(await mocks.saved.list()).toHaveLength(3);
  expect(router.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "saved" } });
});
it("uses one column at large font sizes and retains Home route reset behavior", async () => {
  mocks.width = 411;
  mocks.params = { shelf: "quick", open: "1" };
  await render();
  expect(nodes((node) => node.props.testID === "explore-grid-row")[0].props.accessibilityLabel).toBe("2 column recipe grid");
  await filters();
  await tap("Plant-packed");
  await search("lentil");
  await show();
  expect(nodes((node) => node.type === "TextInput")[0].props.value).toBe("lentil");
  mocks.params = { shelf: "quick", open: "2" };
  mocks.font_scale = 1.8;
  await show();
  expect(nodes((node) => node.type === "TextInput")[0].props.value).toBe("");
  expect(nodes((node) => node.props.testID === "explore-grid-row")[0].props.accessibilityLabel).toBe("1 column recipe grid");
  expect(nodes((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Filters · 1")).toHaveLength(1);
});
it("uses Drinks display wording in controls, headings and shared card metadata", async () => {
  await render();
  await tap("Drinks");
  await filters();
  const labels = nodes((node) => node.type === "Text" || node.type === "Chip").map((node) => String(node.props.label ?? text_of(node)));
  // Explore adapts display titles too, while opening and saving retain the bundled identity.
  expect(labels.filter((label) => /\bcocktails?\b/i.test(label))).toEqual([]);
  await search("Old Fashioned");
  expect(card("old-fashioned").props.accessibilityLabel).toBe("Old Fashioned, Drink, 3 min, 154 calories, 1.5 standard drinks, low sugar");
});
it("ignores repeated bookmark taps while a save is pending", async () => {
  const save = vi.spyOn(mocks.saved, "save");
  await render();
  await search("chana");
  await act(async () => {
    const button = nodes((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Save Chana masala")[0];
    (button.props.onPress as () => void)();
    (button.props.onPress as () => void)();
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(await mocks.saved.list()).toHaveLength(1);
});
it("cancels a pending plan check on account switch and never saves it into either account", async () => {
  let finish: (result: { premium: boolean }) => void = () => {};
  mocks.photos_left = undefined;
  mocks.allowance.mockReturnValue(
    new Promise<{ premium: boolean }>((resolve) => {
      finish = resolve;
    }),
  );
  const original = mocks.saved;
  await render();
  await search("chana");
  await tap("Save Chana masala");
  expect(mocks.allowance).toHaveBeenCalled();
  mocks.saved = create_saved_recipes({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }, "other-account");
  await show();
  await act(async () => finish({ premium: true }));
  expect(await original.list()).toHaveLength(0);
  expect(await mocks.saved.list()).toHaveLength(0);
  expect(nodes((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Save Chana masala")).toHaveLength(1);
});

it("Home's search doorway focuses the native search input and shows Recent and Popular", async () => {
  mocks.params = { search: "home-search-1" };
  await render();
  expect(texts()).toContain("Recent");
  expect(texts()).toContain("Popular");
});

it("uses the shared moving pill in both Explore directions", async () => {
  await render();
  const layout = nodes((node) => node.type === "View" && typeof node.props.onLayout === "function")[0];
  await act(async () => {
    (layout.props.onLayout as (event: unknown) => void)({ nativeEvent: { layout: { width: 300, height: 48 } } });
  });
  motion_mock.spring.mockClear();
  await tap("Meals");
  expect(motion_mock.spring).toHaveBeenCalledTimes(2);
  motion_mock.spring.mockClear();
  await tap("All");
  expect(motion_mock.spring).toHaveBeenCalledTimes(2);
  expect(nodes((node) => node.props.label === "Back to Explore")).toHaveLength(0);
});

describe("the healthier rows", () => {
  const with_answers = async (answers: { goals?: HealthGoal[]; show_calories?: boolean }) => {
    const value = { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, ...answers }, update: () => {} };
    await act(async () => {
      tree = create(createElement(OnboardingContext.Provider, { value }, createElement(ExploreScreen)));
    });
  };
  const collection_labels = () =>
    nodes((node) => node.type === "Pressable" && node.props.accessibilityHint === "Opens this collection").map(
      (node) => node.props.accessibilityLabel as string,
    );
  it("shows each row only with 6 or more recipes, with See all", async () => {
    await render();
    const labels = collection_labels();
    for (const title of [
      "High-protein dinners",
      "Under 500 calories",
      "Fiber-rich meals",
      "Low-sugar drinks",
      "Alcohol-free and mocktails",
    ]) {
      const label = labels.find((l) => l.startsWith(`${title}, `));
      expect(label, title).toBeDefined();
      expect(Number(/, (\d+) recipes$/.exec(label!)![1])).toBeGreaterThanOrEqual(6);
      expect(nodes((node) => node.props.accessibilityLabel === `See all ${title}`)).toHaveLength(1);
    }
    for (const label of labels) expect(Number(/, (\d+) recipes$/.exec(label)![1])).toBeGreaterThanOrEqual(6);
    await tap("See all High-protein dinners");
    expect(row_ids().length).toBeGreaterThanOrEqual(6);
    expect(row_ids()).not.toContain("margarita");
  });
  it("puts rows that match the person's goals first", async () => {
    await with_answers({ goals: ["more-protein"] });
    expect(collection_labels()[0]).toMatch(/^High-protein dinners, /);
    await act(async () => tree!.unmount());
    await with_answers({ goals: ["less-sugar"] });
    expect(collection_labels()[0]).toMatch(/^Low-sugar drinks, /);
  });
  it("with Show calories off, no card or row mentions calories", async () => {
    await with_answers({ show_calories: false });
    expect(collection_labels().some((l) => /calorie/i.test(l))).toBe(false);
    await tap("Meals");
    expect(texts().join(" ")).not.toMatch(/calorie/i);
    expect(nodes((node) => /calorie/i.test(String(node.props.accessibilityLabel ?? "")))).toHaveLength(0);
  });
});
