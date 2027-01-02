import { motion_mock } from "./motionControl";
// Explore with no search or filters: "For your goals" (with goals), "Meals" and "Drinks", each collection once. Cards
// show "Healthy choice" or "Alcohol-free" first and the person's goal badges (one in a row, two in a grid), read once
// as part of the card, from the version a Premium vegan will open. The "Veggie-packed" filter, search and the
// Meals/Drinks chips keep working.
import { createRequire } from "node:module";
import { createElement, useEffect, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import recipes from "../src/recipes/collection.json";
import type { Recipe } from "../src/recipes/types";
import { COLLECTION } from "../src/recipes/collectionPhotos";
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
  pantry: { list: vi.fn() },
  storage: new Map<string, string>(),
  params: {} as Record<string, string>,
  photos_left: 3 as number | null | undefined,
  diets: [] as string[],
  width: 320,
  font_scale: 1,
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), navigate: vi.fn(), setParams: vi.fn() },
  useLocalSearchParams: () => mocks.params,
  useFocusEffect: (effect: () => () => void) => useEffect(effect, [effect]),
}));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: "Icon" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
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
    Keyboard: { dismiss: () => undefined, addListener: () => ({ remove: () => undefined }) },
    Switch: "Switch",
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
  useThemedStyles: (make: (colors: object) => unknown) => make({}),
  fonts: {},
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
    pantry: mocks.pantry,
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
const badge_text = (id: string) => {
  const group = row(id).findAll((node) => node.props.testID === "card-badges")[0];
  return group ? text_of(group).replace(/\u200b/g, "") : "";
};
const headers = () => nodes((node) => node.type === "Text" && node.props.accessibilityRole === "header").map(text_of);
const see_alls = () =>
  nodes((node) => node.type === "Pressable" && String(node.props.accessibilityLabel).startsWith("See all ")).map((node) =>
    String(node.props.accessibilityLabel).replace("See all ", ""),
  );
const with_answers = async (answers: { goals?: HealthGoal[]; show_calories?: boolean }) => {
  const value = { loaded: true, values: { ...DEFAULT_ONBOARDING, done: true, ...answers }, update: () => {} };
  await act(async () => {
    tree = create(createElement(OnboardingContext.Provider, { value }, createElement(ExploreScreen)));
  });
};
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
  tap(nodes((node) => node.type === "Pressable" && node.props.testID === "explore-filters")[0].props.accessibilityLabel as string);
const focus = () =>
  act(async () => {
    (nodes((node) => node.type === "TextInput")[0].props.onFocus as () => void)();
  });
const show = () =>
  act(async () => {
    tree!.update(createElement(ExploreScreen));
  });
beforeEach(() => {
  // Explore adds a "Dry January" row in January, so the date is fixed for tests that list the rows.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 5, 12));
  mocks.params = {};
  mocks.photos_left = 3;
  mocks.diets = [];
  mocks.width = 320;
  mocks.font_scale = 1;
  mocks.storage.clear();
  mocks.current.mockClear();
  mocks.pantry.list.mockReset().mockResolvedValue([]);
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
  vi.useRealTimers();
});

it("adds the Dry January row in January", async () => {
  vi.setSystemTime(new Date(2027, 0, 5, 12));
  await render();
  expect(see_alls()).toContain("Dry January");
  expect(new Set(see_alls()).size).toBe(see_alls().length);
});

it("opens with Meals and Drinks rows, each collection once, with accessible See all and bounded horizontal lists", async () => {
  await render();
  expect(headers()).toContain("Meals");
  expect(headers()).toContain("Drinks");
  expect(headers()).not.toContain("For your goals");
  expect(headers().indexOf("Meals")).toBeLessThan(headers().indexOf("Drinks"));
  // Every collection is a row, so the top Collections cards aren't needed.
  expect(texts()).not.toContain("Collections");
  expect(new Set(see_alls()).size).toBe(see_alls().length);
  expect(see_alls()).toEqual([
    "Healthy choices",
    "High-protein dinners",
    "Under 500 calories",
    "Fiber-rich meals",
    "30 minutes or less",
    "Weekend projects",
    "Brunch",
    "More meals",
    "Alcohol-free drinks",
    "Low-sugar drinks",
    "Classic drinks",
    "More drinks",
  ]);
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
  expect(headers()).toContain("Meals");
});
it("shows Healthy choice once in spoken labels, quiet fixed-ratio covers, titles with two lines and total time", async () => {
  await render();
  await tap("Meals");
  expect(badge_text("greek-salad")).toBe("Healthy choice");
  expect(String(card("greek-salad").props.accessibilityLabel).match(/healthy choice/g)).toHaveLength(1);
  // Without goals a card shows only Healthy choice or Alcohol-free.
  expect(badge_text("chana-masala")).toBe("");
  expect(card("chana-masala").props.accessibilityLabel).toBe("Chana masala, Meal, 45 min, 303 calories");
  expect(row("greek-salad").findAll((node) => node.props.testID === "card-badges")[0].props.accessibilityElementsHidden).toBe(true);
  expect(row("chana-masala").findAll((node) => node.type === "Text" && node.props.numberOfLines === 2)).toHaveLength(1);
  expect(text_of(row("chana-masala"))).toContain("45 min · 303 cal");
  expect(text_of(row("chana-masala"))).not.toContain("Total");
});
it("shows at most two badges on a grid card and one on a row card, from the person's goals", async () => {
  await with_answers({ goals: ["more-vegetables"] });
  // Rows: one badge each.
  for (const group of tree!.root.findAll((node) => node.props.testID === "card-badges"))
    expect(group.findAll((node) => node.type === "Text").length).toBeLessThanOrEqual(1);
  await tap("Meals");
  const badges = row("chana-masala").findAll((node) => node.props.testID === "card-badges")[0];
  expect(badges.props.accessibilityElementsHidden).toBe(true);
  expect(badge_text("chana-masala")).toBe("Veggie-packedFiber-rich");
  expect(card("chana-masala").props.accessibilityLabel).toBe("Chana masala, Meal, 45 min, 303 calories, veggie-packed, fiber-rich");
  for (const group of tree!.root.findAll((node) => node.props.testID === "card-badges"))
    expect(group.findAll((node) => node.type === "Text").length).toBeLessThanOrEqual(2);
});
it("labels and saves the Premium vegan version that opens; free accounts keep the regular version", async () => {
  mocks.photos_left = null;
  mocks.diets = ["vegan"];
  await render();
  await search("momos");
  expect(badge_text("momos")).toBe("Healthy choice");
  await search("ropa vieja");
  await tap("Save Ropa Vieja");
  expect((await mocks.saved.list())[0].recipe.title).toMatch(/vegan/i);
  await act(async () => {
    (card("ropa-vieja").props.onPress as () => void)();
  });
  expect(mocks.current.mock.calls.at(-1)?.[0]).toMatchObject({ status: "ready", diet: "vegan" });
  mocks.photos_left = 3;
  await show();
  await search("momos");
  expect(badge_text("momos")).toBe("");
});
it("keeps meal/drink counts, recipe opening and combined filters, resetting incompatible filters on kind changes", async () => {
  await render();
  await tap("Meals");
  expect(row_ids()).toHaveLength(COLLECTION.filter((dish) => dish.kind === "meal").length);
  await filters();
  await tap("30 min or less");
  await tap("Veggie-packed");
  expect(row_ids().length).toBeGreaterThan(0);
  expect(row_ids()).not.toContain("chana-masala");
  expect(nodes((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Filters, 2 on")).toHaveLength(1);
  const count = row_ids().length;
  expect(texts()).toContain(`Show ${count} recipes`);
  await tap(`Show ${count} recipes`);
  await tap("Meals");
  expect(row_ids()).toHaveLength(count);
  await tap("Drinks");
  expect(row_ids()).toHaveLength(COLLECTION.filter((dish) => dish.kind === "cocktail").length);
  await filters();
  await tap("Gin");
  expect(row_ids()).toContain("negroni");
  expect(row_ids()).not.toContain("margarita");
  await tap("Clear all");
  expect(headers()).toContain("Meals");
  await tap(`Show ${COLLECTION.length} recipes`);
  expect(row_ids()).toHaveLength(COLLECTION.length);
});
it("groups search by names and ingredients, hides empty headings and preserves the query when clearing filters", async () => {
  await render();
  await search("chicken");
  expect(texts()).toContain("Results for “chicken”");
  expect(texts()).toContain("Also made with chicken");
  await tap("Meals");
  await search("Cointreau");
  expect(row_ids()).toHaveLength(0);
  await tap("Search all recipes");
  expect(row_ids()).toHaveLength(17);
  expect(texts()).not.toContain("Results for “Cointreau”");
  expect(texts()).toContain("Made with Cointreau");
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
  const expected = COLLECTION.filter(({ id, kind }) => {
    const cocktail = (recipes as Record<string, Pick<Recipe, "cocktail">>)[id]?.cocktail;
    return kind === "cocktail" && cocktail?.alcoholic && cocktail.non_alcoholic_version?.trim();
  }).map(({ id }) => id);
  expect(row_ids().sort()).toEqual(expected.sort());
  expect(texts()).toContain("Open a drink and choose its alcohol-free version.");
});
it("offers spelling recovery and collection cards on no results", async () => {
  await render();
  await search("chiken");
  expect(row_ids()).toHaveLength(0);
  expect(texts()).toContain("No recipes found for “chiken”.");
  expect(texts()).toContain("Did you mean");
  expect(texts()).toContain("Browse collections");
  await tap("Chicken");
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
  await act(async () => {
    (nodes((node) => node.type === "TextInput")[0].props.onBlur as () => void)();
  });
  expect(mocks.storage.size).toBe(0);
  await focus();
  await tap("Chana masala");
  expect(nodes((node) => node.type === "TextInput")[0].props.value).toBe("Chana masala");
  await tap("Clear search");
  await focus();
  expect(nodes((node) => node.type === "Chip" && node.props.label === "Chana masala")).toHaveLength(1);
  await tap("Clear recent searches");
  expect(nodes((node) => node.type === "Chip" && node.props.label === "Chana masala")).toHaveLength(0);
});
it("searches for everything in the box, even letters typed too fast for the screen to have drawn yet", async () => {
  await render();
  await search("Fr");
  const box = nodes((node) => node.props.accessibilityLabel === "Search meals, drinks and ingredients")[0];
  await act(async () =>
    (box.props.onSubmitEditing as (event: { nativeEvent: { text: string } }) => void)({ nativeEvent: { text: "French Toast" } }),
  );
  expect(nodes((node) => node.props.accessibilityLabel === "Search meals, drinks and ingredients")[0].props.value).toBe("French Toast");
});
const use_pantry = (on: boolean) =>
  act(async () => {
    const toggle = nodes(
      (node) => node.type === "Pressable" && node.props.accessibilityRole === "switch" && node.props.accessibilityLabel === "Use my pantry",
    )[0];
    expect(toggle.props.accessibilityState).toMatchObject({ checked: !on });
    (toggle.props.onPress as () => void)();
  });
it("keeps Use my pantry in Filters, with no button for it under the search", async () => {
  mocks.pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
  await render();
  const chips = () => nodes((node) => node.type === "Chip").map((node) => node.props.label);
  expect(chips()).not.toContain("Use my pantry");
  await focus();
  expect(chips()).not.toContain("Use my pantry");
  await filters();
  await use_pantry(true);
  await tap("Close sheet");
  expect(row_ids()).toContain("chana-masala");
  expect(chips()).not.toContain("Use my pantry");
  expect(chips()).not.toContain("Open Pantry");
});
it("opens the pantry, sliding in, from the line that says where the recipes come from", async () => {
  mocks.params = { pantry: "1" };
  mocks.pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
  await render();
  await tap("Your pantry, 1 item");
  expect(router.navigate).toHaveBeenLastCalledWith({
    pathname: "/saved",
    params: expect.objectContaining({ section: "pantry", slide: "1" }),
  });
});

it("uses Kitchen pantry ingredients to filter Explore and shows coverage for the matching recipe", async () => {
  mocks.params = { pantry: "1" };
  mocks.pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
  await render();
  await search("chana");
  expect(mocks.pantry.list).toHaveBeenCalled();
  expect(card("chana-masala").props.accessibilityLabel).toMatch(/Have 1 of \d+/i);
  expect(text_of(row("chana-masala"))).toMatch(/1 of \d+.*✓/);
  expect(text_of(row("chana-masala"))).not.toContain("Have 1");
  await search("margarita");
  expect(row_ids()).toHaveLength(0);
  await filters();
  await use_pantry(false);
  await tap("Close sheet");
  expect(row_ids()).toContain("margarita");
});
// Codex, #190: "Clear all" and "Clear filters" left "Use my pantry" on, still counted and still filtering.
it("clearing filters also turns off Use my pantry", async () => {
  mocks.params = { pantry: "1" };
  mocks.pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
  await render();
  await search("margarita");
  expect(row_ids()).toHaveLength(0);
  await filters();
  await tap("Clear all");
  await tap("Close sheet");
  await search("margarita");
  expect(row_ids()).toContain("margarita");
  expect(text_of(row("margarita"))).not.toMatch(/✓/);
});
// Codex, #190: a drink card with a two-line title, the drink tag and the pantry tag overflowed the fixed height.
describe("card heights and the bookmark (F1)", () => {
  const style_of = (node: Instance) =>
    Object.assign(
      {},
      ...[typeof node.props.style === "function" ? node.props.style({ pressed: false }) : node.props.style].flat(3).filter(Boolean),
    );
  it("sizes cards to their content, stretches a grid row's cards to its tallest, and has no empty badge area", async () => {
    await render();
    await search("chana");
    const card = row("chana-masala");
    expect(style_of(card).height).toBeUndefined();
    const grid = nodes((node) => node.props.testID === "explore-grid-row")[0];
    expect(style_of(grid)).toMatchObject({ flexDirection: "row", alignItems: "stretch" });
    // No reserved space for badges a card doesn't have.
    for (const view of card.findAll((node) => node.type === "View" && !node.findAll((n) => n.type === "Image").length))
      expect(style_of(view).minHeight ?? 0).toBe(0);
  });
  it("gives the pantry count its own line, never cut short, on a card as tall as one without it", async () => {
    mocks.params = { pantry: "1" };
    mocks.pantry.list.mockResolvedValue([{ name: "chickpeas" }]);
    await render();
    await search("chana");
    const detail = () => row("chana-masala").findAll((node) => node.props.testID === "photo-card-detail")[0];
    const match = () => row("chana-masala").findAll((node) => node.props.testID === "photo-card-match");
    expect(String(match()[0].props.children)).toMatch(/^\d+ of \d+ ✓$/);
    expect(match()[0].props.numberOfLines).toBeUndefined();
    expect(String(detail().props.children)).not.toContain("✓");
    const label = row("chana-masala").findAll((node) => node.props.testID === "photo-card")[0].props.accessibilityLabel;
    expect(String(label)).toMatch(/, have \d+ of \d+/i);
    const tagged_height = style_of(row("chana-masala")).minHeight;
    mocks.params = {};
    await render();
    await search("chana");
    expect(match()).toHaveLength(0);
    expect(style_of(row("chana-masala")).minHeight).toBe(tagged_height);
  });
  it("draws a 32-point bookmark with a subtle background inside a 44-point touch area", async () => {
    await render();
    await search("chana");
    const bookmark = row("chana-masala").findAll((node) => node.props.testID === "explore-bookmark")[0];
    expect(style_of(bookmark)).toMatchObject({ width: 44, height: 44 });
    const circle = bookmark.findAll((node) => node.props.testID === "explore-bookmark-circle")[0];
    expect(style_of(circle)).toMatchObject({ width: 32, height: 32, borderRadius: 16 });
    expect(style_of(circle)).toHaveProperty("backgroundColor");
  });
});

const { active_filters_text } = await import("../src/app/(tabs)/explore");
describe("the Filters sheet (F2)", () => {
  const in_scroll = (node: Instance) => {
    for (let at: Instance | null = node; at; at = (at as unknown as { parent: Instance | null }).parent)
      if (at.type === "ScrollView") return true;
    return false;
  };
  it("puts Sort first, pins Clear all and Show N recipes under the list, and shows × only on chips that are on and not the default", async () => {
    await render();
    await filters();
    const sheet_headers = headers().slice(headers().indexOf("Filters") + 1);
    expect(sheet_headers[0]).toBe("Sort");
    const footer = nodes((node) => node.props.testID === "filters-footer")[0];
    expect(in_scroll(footer)).toBe(false);
    expect(
      footer.findAll((node) => node.props.accessibilityLabel === "Clear all" && typeof node.props.onPress === "function"),
    ).toHaveLength(1);
    expect(footer.findAll((node) => /^Show \d+ recipes?$/.test(String(node.props.accessibilityLabel)))).toHaveLength(1);
    const chip = (label: string) => nodes((node) => node.type === "Chip" && node.props.label === label)[0];
    expect(chip("Any time").props.selected).toBe(true);
    expect(chip("Any time").props.removable).toBe(false);
    expect(chip("30 min or less").props.removable).toBe(true);
    // A single chip sits in a wrapping row, so it keeps its own width.
    const veggie = nodes((node) => node.props.testID === "filters-veggie")[0];
    expect(veggie.props.style).toMatchObject({ flexDirection: "row", flexWrap: "wrap" });
    expect(text_of(footer)).toContain("No active filters");
    await tap("30 min or less");
    expect(text_of(nodes((node) => node.props.testID === "filters-footer")[0])).toContain("1 active filter");
  });
  it("writes active filters with correct plurals", () => {
    expect(active_filters_text(0)).toBe("No active filters");
    expect(active_filters_text(1)).toBe("1 active filter");
    expect(active_filters_text(2)).toBe("2 active filters");
  });
});
it("bookmarks save and unsave, guard double taps, and route to the existing paywall at the free Saved limit", async () => {
  await render();
  await search("chana");
  await tap("Save Chana masala");
  const saved = await mocks.saved.list();
  expect(saved).toHaveLength(1);
  await tap("Remove Chana masala from Saved");
  expect(await mocks.saved.list()).toHaveLength(0);
  for (let index = 0; index < 7; index++) {
    await mocks.saved.save("meal", { ...saved[0].recipe, title: `Saved meal ${index}` }, null);
  }
  for (const name of ["Chana masala", "Ropa Vieja", "Fish and chips"]) {
    await search(name);
    await tap(`Save ${name}`);
  }
  await search("Old Fashioned");
  await tap("Save Old Fashioned");
  expect(await mocks.saved.list()).toHaveLength(10);
  expect(router.push).toHaveBeenCalledWith({ pathname: "/upgrade", params: { reason: "saved" } });
});
it("uses one column at large font sizes and retains Home route reset behavior", async () => {
  mocks.width = 411;
  mocks.params = { shelf: "quick", open: "1" };
  await render();
  expect(nodes((node) => node.props.testID === "explore-grid-row")[0].props.accessibilityLabel).toBe("2 column recipe grid");
  await filters();
  await tap("Veggie-packed");
  await search("lentil");
  await show();
  expect(nodes((node) => node.type === "TextInput")[0].props.value).toBe("lentil");
  mocks.params = { shelf: "quick", open: "2" };
  mocks.font_scale = 1.8;
  await show();
  expect(nodes((node) => node.type === "TextInput")[0].props.value).toBe("");
  expect(nodes((node) => node.props.testID === "explore-grid-row")[0].props.accessibilityLabel).toBe("1 column recipe grid");
  expect(nodes((node) => node.type === "Pressable" && node.props.accessibilityLabel === "Filters, 1 on")).toHaveLength(1);
});
it("uses Drinks display wording in controls, headings and shared card metadata", async () => {
  await render();
  await tap("Drinks");
  await filters();
  const labels = nodes((node) => node.type === "Text" || node.type === "Chip").map((node) => String(node.props.label ?? text_of(node)));
  // Explore adapts display titles too, while opening and saving retain the bundled identity.
  expect(labels.filter((label) => /\bcocktails?\b/i.test(label))).toEqual([]);
  await search("Old Fashioned");
  expect(card("old-fashioned").props.accessibilityLabel).toBe("Old Fashioned, Drink, 3 min, 154 calories, 1.5 standard drinks");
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
  const collection_labels = () =>
    nodes((node) => node.type === "Pressable" && node.props.accessibilityHint === "Opens this collection").map(
      (node) => node.props.accessibilityLabel as string,
    );
  it("shows each row only with 6 or more recipes, with See all", async () => {
    await render();
    for (const title of [
      "Healthy choices",
      "High-protein dinners",
      "Under 500 calories",
      "Fiber-rich meals",
      "Low-sugar drinks",
      "Alcohol-free drinks",
    ])
      expect(
        nodes((node) => node.props.accessibilityLabel === `See all ${title}`),
        title,
      ).toHaveLength(1);
    for (const list of nodes((node) => node.type === "List" && Boolean(node.props.horizontal)))
      expect(list.findAll((node) => node.type === "Row").length).toBeGreaterThanOrEqual(6);
    await tap("See all High-protein dinners");
    expect(row_ids().length).toBeGreaterThanOrEqual(6);
    expect(row_ids()).not.toContain("margarita");
  });
  it("puts the rows that match the person's goals first, under For your goals, and doesn't repeat them", async () => {
    await with_answers({ goals: ["more-protein"] });
    expect(headers()[headers().indexOf("For your goals") + 1]).toBe("High-protein dinners");
    expect(see_alls()[0]).toBe("High-protein dinners");
    expect(see_alls().filter((t) => t === "High-protein dinners")).toHaveLength(1);
    await act(async () => tree!.unmount());
    await with_answers({ goals: ["less-sugar"] });
    expect(see_alls()[0]).toBe("Low-sugar drinks");
  });
  it("opens a drink in Alcohol-free drinks as its alcohol-free version, named as one", async () => {
    await render();
    const list = nodes((node) => node.type === "List" && Boolean(node.props.horizontal)).find((l) =>
      l
        .findAll((node) => String(node.props.testID).startsWith("explore-card-"))
        .some((n) => /alcohol-free version/.test(String(n.findAll((x) => x.type === "Pressable")[0]?.props.accessibilityLabel))),
    );
    expect(list).toBeDefined();
    const first = list!.findAll(
      (node) => node.type === "Pressable" && /alcohol-free version/.test(String(node.props.accessibilityLabel)),
    )[0];
    await act(async () => {
      (first.props.onPress as () => void)();
    });
    expect(mocks.current.mock.calls.at(-1)?.[0]).toMatchObject({ status: "ready", diet: "non-alcoholic" });
  });
  it("saves the alcohol-free version a card in Alcohol-free drinks shows, and marks that version as saved", async () => {
    await render();
    const af_card = () =>
      nodes((node) => String(node.props.testID).startsWith("explore-card-")).find((card) =>
        /alcohol-free version/.test(String(card.findAll((x) => x.type === "Pressable")[0]?.props.accessibilityLabel)),
      )!;
    const save = af_card().findAll((node) => node.type === "Pressable" && /^Save /.test(String(node.props.accessibilityLabel)))[0];
    expect(save).toBeDefined();
    const title = String(save.props.accessibilityLabel).replace(/^Save /, "");
    await act(async () => {
      (save.props.onPress as () => void)();
    });
    const [item] = await mocks.saved.list();
    expect(item.recipe.title).toBe(title);
    expect(item.recipe.cocktail?.alcoholic).toBe(false);
    expect(
      af_card().findAll((node) => node.type === "Pressable" && /from Saved$/.test(String(node.props.accessibilityLabel))),
    ).toHaveLength(1);
  });
  it("with Show calories off, no card or row mentions calories", async () => {
    await with_answers({ show_calories: false });
    expect(collection_labels().some((l) => /calorie/i.test(l))).toBe(false);
    await tap("Meals");
    expect(texts().join(" ")).not.toMatch(/calorie/i);
    expect(nodes((node) => /calorie/i.test(String(node.props.accessibilityLabel ?? "")))).toHaveLength(0);
  });
});

it("puts full-width tabs above search, a filter icon with a count badge in the search bar, and pins them while the title scrolls", async () => {
  await render();
  const list = nodes((node) => node.props.ListHeaderComponent !== undefined && node.props.data !== undefined)[0];
  // The title is the list's header (scrolls away); the tabs and search are the sticky row right after it.
  expect(list.props.stickyHeaderIndices).toEqual([1]);
  expect((list.props.data as { id: string }[])[0].id).toBe("pinned");
  const pinned = nodes((node) => node.props.testID === "explore-pinned" && node.type === "View")[0];
  expect(pinned.findAll((n) => n.props.accessibilityRole === "header")).toHaveLength(0);
  const tabs = pinned.findAll((node) => node.props.accessibility_label === "Recipe type")[0];
  const search = pinned.findAll((node) => node.props.accessibilityLabel === "Search meals, drinks and ingredients")[0];
  expect(tabs).toBeDefined();
  expect(search).toBeDefined();
  const order = nodes(() => true);
  expect(order.indexOf(tabs)).toBeLessThan(order.indexOf(search));
  // The filter button sits inside the search bar, next to the text field.
  const bar = pinned.findAll(
    (node) =>
      node !== pinned &&
      node.findAll((n) => n === search).length > 0 &&
      node.findAll((n) => n.props.testID === "explore-filters").length > 0 &&
      node.findAll((n) => n === tabs).length === 0,
  )[0];
  const filter = () => bar.findAll((node) => node.props.testID === "explore-filters" && node.type === "Pressable")[0];
  expect(filter()).toBeDefined();
  expect(texts()).not.toContain("Filters");
  expect(filter().props.accessibilityLabel).toBe("Filters");
  expect(nodes((node) => node.props.testID === "explore-filter-count")).toHaveLength(0);
  await filters();
  await tap("30 min or less");
  const badge = nodes((node) => node.props.testID === "explore-filter-count" && node.type === "View")[0];
  expect(badge.findAll((n) => n.props.children === 1)).not.toHaveLength(0);
  expect(nodes((node) => node.props.testID === "explore-filters" && node.type === "Pressable")[0].props.accessibilityLabel).toBe(
    "Filters, 1 on",
  );
});

it("keeps card details together, rows equal in height, and pantry progress small with a counted filter switch", async () => {
  await render();
  await search("gin");
  const cards = nodes((node) => node.type === "View" && String(node.props.testID).startsWith("explore-card-"));
  expect(new Set(cards.map((node) => (node.props.style as { height: number }).height)).size).toBe(1);
  const details = cards[0].findAll((node) => node.type === "Text" && /min · \d+ cal/.test(text_of(node)));
  expect(details.length).toBeGreaterThan(0);
  expect(text_of(details[0])).not.toMatch(/Meal|Drink|standard/);
  expect(details[0].props.numberOfLines).toBe(1);
  await filters();
  const toggle = nodes(
    (node) => node.type === "Pressable" && node.props.accessibilityRole === "switch" && node.props.accessibilityLabel === "Use my pantry",
  )[0];
  await act(async () => (toggle.props.onPress as () => void)());
  expect(nodes((node) => node.props.testID === "explore-filter-count").length).toBeGreaterThan(0);
  await tap("Close sheet");
  expect(nodes((node) => node.type === "Pressable" && String(node.props.accessibilityLabel).startsWith("Your pantry"))).toHaveLength(1);
});
